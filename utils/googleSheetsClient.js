import { google } from "googleapis";
import dotenv from "dotenv";
import debugLog from "./debugLogger.js";
import { WorktimeSheetMethods } from "./sheets/worktime.js";
import { ProjectSheetMethods, groupTaskCodes } from "./sheets/projects.js";

dotenv.config();

/**
 * Google Sheets 클라이언트 인스턴스 생성
 * Creates Google Sheets client instance with service account authentication
 */
class GoogleSheetsClient {
  constructor() {
    this.auth = null;
    this.sheets = null;
    this._initPromise = null;
  }

  /**
   * 서비스 계정으로 인증 초기화 (동시 호출 방지 포함)
   * Initialize authentication with service account credentials (with concurrent call guard)
   */
  async initialize() {
    // 이미 초기화 중이면 기존 Promise 재사용하여 경합 조건 방지
    if (this._initPromise) {
      return this._initPromise;
    }

    this._initPromise = (async () => {
      try {
        debugLog("Sheets API initializing", {
          serviceAccountEmail: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
          hasPrivateKey: !!process.env.GOOGLE_PRIVATE_KEY,
          privateKeyLength: process.env.GOOGLE_PRIVATE_KEY?.length || 0,
        });

        const auth = new google.auth.GoogleAuth({
          credentials: {
            client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
            private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
          },
          scopes: ["https://www.googleapis.com/auth/spreadsheets"],
        });

        this.auth = await auth.getClient();
        this.sheets = google.sheets({ version: "v4", auth: this.auth });

        debugLog("Sheets API initialized successfully");
        return true;
      } catch (error) {
        // 초기화 실패 시 다음 호출에서 재시도 가능하도록 초기화
        this._initPromise = null;
        debugLog("Sheets API initialization FAILED", error);
        throw error;
      }
    })();

    return this._initPromise;
  }

  /**
   * 시트에 타임 레코드 추가 (초과 근무 또는 파트타임)
   * Append time record to the spreadsheet (overtime or worktime)
   *
   * @param {Object} timeData - 타임 데이터
   * @param {string} timeData.email - 사용자 이메일
   * @param {string} timeData.name - 사용자 이름
   * @param {string} [timeData.projectCode] - 프로젝트 코드 (optional, for worktime)
   * @param {string} [timeData.projectName] - 프로젝트 이름 (optional, for worktime)
   * @param {string} timeData.startTime - 시작 시간
   * @param {string} timeData.endTime - 종료 시간
   * @param {string} [timeData.workingFormat] - 근무 형태 (optional, for worktime - '재택 근무' or '사무실 근무')
   * @param {string} timeData.date - 날짜
   * @param {string} timeData.reason - 사유
   * @param {string} spreadsheetId - Google Spreadsheet ID
   * @param {string} tabName - 시트 탭 이름 (Sheet tab name)
   */
  async appendTimeRecord(timeData, spreadsheetId, tabName) {
    return this.appendTimeRecords([timeData], spreadsheetId, tabName);
  }

  /**
   * 타임 레코드 한 행 (A:L) 생성. 생성 시각(L)은 베트남 시간
   */
  _timeRow(timeData) {
    const {
      date,
      email,
      name,
      projectCode,
      projectName,
      startTime,
      endTime,
      workingFormat,
      reason,
    } = timeData;

    // 현재 시간 타임스탬프 추가 (베트남 시간 기준, 읽기 쉬운 형식)
    // Format: YYYY.MM.DD  HH:MM:SS (ICT)
    const now = new Date();
    const ictOffset = 7 * 60; // Vietnam is UTC+7
    const ictTime = new Date(now.getTime() + ictOffset * 60 * 1000);
    const isoString = ictTime.toISOString();

    // Extract date and time components
    const datePart = isoString.substring(0, 10).replace(/-/g, "."); // YYYY.MM.DD
    const timePart = isoString.substring(11, 19); // HH:MM:SS

    // Combine with double space and prefix with single quote to force text format in Google Sheets
    const timestamp = `'${datePart}  ${timePart}`;

    // Worktime format: Date, Email, Name, Project, Project Code, Project Name, Task Code, Start Time, End Time, Working Place, Notes, Timestamp
    // 초과근무 탭은 E/F 순서가 반대: Project Name, Project Code
    const projectSimpleName =
      timeData.project || projectName?.split("_")[0] || "N/A";
    const taskCode = timeData.taskCode || "N/A";
    const projectColumns = timeData.isOvertime
      ? [projectName, projectCode]
      : [projectCode, projectName];

    return [
      date,
      email,
      name,
      projectSimpleName,
      ...projectColumns,
      taskCode,
      startTime,
      endTime,
      workingFormat || "N/A",
      reason,
      timestamp,
    ];
  }

  /**
   * 타임 레코드 여러 행을 한 번의 요청으로 추가 (전부 저장되거나 전부 실패)
   * 429(요청 한도, 처리되지 않음)만 2초, 4초 후 재시도. 500/503 은 이미 저장됐을 수 있어 재시도하면 중복 저장
   */
  async appendTimeRecords(entries, spreadsheetId, tabName, retries = 2) {
    if (!this.sheets) await this.initialize();
    try {
      const response = await this.sheets.spreadsheets.values.append({
        spreadsheetId,
        range: `${tabName}!A:L`,
        valueInputOption: "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        resource: { values: entries.map((e) => this._timeRow(e)) },
      });
      debugLog("Sheets append success", { tabName, updatedRange: response.data.updates?.updatedRange });
      return response.data;
    } catch (error) {
      const status = error.response?.status || error.code;
      debugLog("appendTimeRecords FAILED", {
        message: error.message,
        status,
        responseData: error.response?.data,
        tabName,
        taskCodes: entries.map((e) => e.taskCode),
      });
      if (retries > 0 && status === 429) {
        await new Promise((r) => setTimeout(r, (3 - retries) * 2000));
        return this.appendTimeRecords(entries, spreadsheetId, tabName, retries - 1);
      }
      throw error;
    }
  }

  /**
   * 여러 범위를 한 번의 요청으로 기록. data: [{ range, values }]
   */
  async batchUpdateRanges(spreadsheetId, data) {
    if (!this.sheets) await this.initialize();
    await this.sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      resource: { valueInputOption: "USER_ENTERED", data },
    });
  }

  /**
   * 시트에서 데이터 읽기 (범위 지정)
   * Read data from a sheet (with specified range)
   *
   * @param {string} spreadsheetId - Google Spreadsheet ID
   * @param {string} range - Range to read (e.g., "Worktime!A:L")
   * @returns {Array} - Array of rows from the sheet
   */
  async readSheetData(spreadsheetId, range) {
    try {
      if (!this.sheets) {
        await this.initialize();
      }

      const response = await this.sheets.spreadsheets.values.get({
        spreadsheetId,
        range,
      });

      const rows = response.data.values || [];
      console.log(`Read ${rows.length} rows from ${range}`);
      return rows;
    } catch (error) {
      console.error(`Error reading data from ${range}:`, error);
      throw error;
    }
  }

  /**
   * Overwrite an arbitrary A1 range (e.g. "'Overtime'!I5:J5")
   */
  async updateRange(spreadsheetId, range, values) {
    if (!this.sheets) await this.initialize();
    await this.sheets.spreadsheets.values.update({
      spreadsheetId,
      range,
      valueInputOption: 'USER_ENTERED',
      resource: { values },
    });
  }

  /**
   * Resolve a tab name to its numeric grid sheetId (required for batchUpdate/deleteDimension)
   *
   * @param {string} spreadsheetId
   * @param {string} tabName
   */
  async _getSheetIdByName(spreadsheetId, tabName) {
    if (!this.sheets) await this.initialize();

    const { data } = await this.sheets.spreadsheets.get({
      spreadsheetId,
      fields: 'sheets.properties',
    });
    const sheet = data.sheets.find((s) => s.properties.title === tabName);
    if (!sheet) throw new Error(`Sheet tab "${tabName}" not found`);
    return sheet.properties.sheetId;
  }

  /**
   * 시트의 헤더 행 설정 (초기 설정용)
   * Set up header row in the sheet (for initial setup)
   *
   * @param {string} spreadsheetId - Google Spreadsheet ID
   * @param {string} tabName - 시트 탭 이름 (Sheet tab name)
   * @param {boolean} includeProjectInfo - Whether to include project columns (for Worktime sheet)
   */
  async setupHeaders(spreadsheetId, tabName, includeProjectInfo = false) {
    try {
      if (!this.sheets) {
        await this.initialize();
      }

      let headers;
      let range;

      if (includeProjectInfo) {
        // Worktime headers: includes project information and working format
        headers = [
          [
            "Date",
            "Email",
            "Name",
            "Project Code",
            "Project Name",
            "Start Time",
            "End Time",
            "Working Format",
            "Reason",
            "Timestamp",
          ],
        ];
        range = `${tabName}!A1:J1`;
      } else {
        // Overtime headers: no project information
        headers = [
          [
            "Date",
            "Email",
            "Name",
            "Start Time",
            "End Time",
            "Reason",
            "Timestamp",
          ],
        ];
        range = `${tabName}!A1:G1`;
      }

      const request = {
        spreadsheetId,
        range,
        valueInputOption: "USER_ENTERED",
        resource: {
          values: headers,
        },
      };

      const response = await this.sheets.spreadsheets.values.update(request);
      console.log(`Headers set up successfully for ${tabName}:`, response.data);
      return response.data;
    } catch (error) {
      console.error(`Error setting up headers for ${tabName}:`, error);
      throw error;
    }
  }
}

// 파트타임 기록, 프로젝트/작업 코드 메서드는 utils/sheets/에 나눠 두고 같은 클라이언트에 붙임
for (const Methods of [WorktimeSheetMethods, ProjectSheetMethods]) {
  for (const name of Object.getOwnPropertyNames(Methods.prototype)) {
    if (name === "constructor") continue;
    Object.defineProperty(GoogleSheetsClient.prototype, name, Object.getOwnPropertyDescriptor(Methods.prototype, name));
  }
}

// 싱글톤 인스턴스 생성
// Create singleton instance
const sheetsClient = new GoogleSheetsClient();

export { groupTaskCodes };
export default sheetsClient;
