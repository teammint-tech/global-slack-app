import { google } from "googleapis";
import dotenv from "dotenv";
import debugLog from "./debugLogger.js";

dotenv.config();

// 작업 코드를 "<Project>_" 접두사로 프로젝트별 분류 (가장 긴 프로젝트명 우선, 중복 제거)
export const groupTaskCodes = (cells, projectNames) => {
  const byLength = [...projectNames].sort((a, b) => b.length - a.length);
  const grouped = Object.fromEntries(projectNames.map((n) => [n, []]));
  for (const code of new Set(cells.map((c) => c?.trim()).filter(Boolean))) {
    const owner = byLength.find((n) => code.startsWith(`${n}_`));
    if (owner) grouped[owner].push(code);
  }
  return grouped;
};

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
  async appendTimeRecord(timeData, spreadsheetId, tabName, retries = 2) {
    debugLog("appendTimeRecord called", {
      spreadsheetId,
      tabName,
      taskCode: timeData.taskCode,
      projectCode: timeData.projectCode,
      sheetsInitialized: !!this.sheets,
    });

    try {
      if (!this.sheets) {
        debugLog("Sheets not initialized, calling initialize()");
        await this.initialize();
        debugLog("Initialize complete", { sheetsReady: !!this.sheets });
      }

      const values = [this._timeRow(timeData)];
      const range = `${tabName}!A:L`;

      const request = {
        spreadsheetId,
        range,
        valueInputOption: "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        resource: {
          values,
        },
      };

      debugLog("Sheets API request", {
        spreadsheetId,
        range,
        values,
      });

      const response = await this.sheets.spreadsheets.values.append(request);

      debugLog("Sheets API success", {
        updatedRange: response.data.updates?.updatedRange,
        updatedRows: response.data.updates?.updatedRows,
        taskCode: timeData.taskCode,
      });
      return response.data;
    } catch (error) {
      const errorInfo = {
        message: error.message,
        code: error.code,
        status: error.response?.status,
        statusText: error.response?.statusText,
        responseData: error.response?.data,
        errors: error.errors,
        spreadsheetId,
        tabName,
        taskCode: timeData.taskCode,
      };
      debugLog("appendTimeRecord FAILED", errorInfo);

      // 일시적 오류(429, 500, 503)에 대해 재시도
      const retryableStatus = [429, 500, 503];
      const status = error.response?.status || error.code;
      if (retries > 0 && retryableStatus.includes(status)) {
        const delay = (3 - retries) * 2000; // 2초, 4초 대기
        debugLog(`Retrying in ${delay}ms (${retries} retries left)`, {
          status,
          taskCode: timeData.taskCode,
        });
        await new Promise((r) => setTimeout(r, delay));
        return this.appendTimeRecord(timeData, spreadsheetId, tabName, retries - 1);
      }

      throw error;
    }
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
   * 여러 타임 레코드를 한 번의 요청으로 추가 (초과근무 신청 1건 = 여러 행)
   * 429/503(처리되지 않은 요청)만 1초 후 1회 재시도
   */
  async appendTimeRecords(entries, spreadsheetId, tabName, retries = 1) {
    if (!this.sheets) await this.initialize();
    try {
      const response = await this.sheets.spreadsheets.values.append({
        spreadsheetId,
        range: `${tabName}!A:L`,
        valueInputOption: "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        resource: { values: entries.map((e) => this._timeRow(e)) },
      });
      return response.data;
    } catch (error) {
      const status = error.response?.status || error.code;
      debugLog("appendTimeRecords FAILED", { message: error.message, status, rows: entries.length });
      if (retries > 0 && [429, 503].includes(status)) {
        await new Promise((r) => setTimeout(r, 1000));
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
   * 사용자 이메일로 근무 시간 레코드 조회
   * Get worktime records filtered by user email
   *
   * @param {string} email - User's email address
   * @param {Object} options - Optional filters
   * @param {string} options.spreadsheetId - Google Spreadsheet ID (default: from env)
   * @param {string} options.tabName - Tab name (default: "Worktime")
   * @param {number} options.limit - Maximum number of records to return
   * @returns {Array} - Array of worktime records for the user
   */
  async getWorktimeRecords(email, options = {}) {
    try {
      const spreadsheetId =
        options.spreadsheetId || process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;
      const tabName = options.tabName || 'Worktime ver2';
      const limit = options.limit || null;
      const startDate = options.startDate || null;
      const endDate = options.endDate || null;

      if (!spreadsheetId) {
        throw new Error("GOOGLE_SPREADSHEET_ID_WORKTIME environment variable is not set");
      }

      // A=date, B=email, C=name, D=project, E=projectCode, F=projectName,
      // G=taskCode, H=startTime, I=endTime, J=workingFormat, K=reason, L=timestamp
      const rows = await this.readSheetData(spreadsheetId, `'${tabName}'!A:L`);
      if (rows.length <= 1) return [];

      const dataRows = rows.slice(1);

      // "2026. 6. 1" -> "2026-06-01"
      const normalizeDate = (d) => {
        if (!d) return '';
        const m = d.replace(/\s/g, '').match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
        if (!m) return d;
        return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      };

      let userRecords = dataRows
        .filter((row) => row[1]?.toLowerCase() === email.toLowerCase())
        .map((row) => ({
          date: normalizeDate(row[0]),
          email: row[1] || "",
          name: row[2] || "",
          project: row[3] || "",
          projectCode: row[4] || "",
          projectName: row[5] || "",
          taskCode: row[6] || "",
          startTime: row[7] || "",
          endTime: row[8] || "",
          workingPlace: row[9] || "",
          reason: row[10] || "",
        }));

      if (startDate) userRecords = userRecords.filter((r) => r.date >= startDate);
      if (endDate) userRecords = userRecords.filter((r) => r.date <= endDate);
      if (limit) userRecords = userRecords.slice(-limit);

      userRecords = userRecords.reverse();

      console.log(`Found ${userRecords.length} worktime records for ${email}`);
      return userRecords;
    } catch (error) {
      console.error(`Error fetching worktime records for ${email}:`, error);
      throw error;
    }
  }

  /**
   * Overwrite a single row in the sheet by 1-based row index
   *
   * @param {number} rowIndex - 1-based row number in the sheet
   * @param {Object} entryData - same shape as appendTimeRecord entryData
   * @param {string} spreadsheetId
   * @param {string} tabName
   */
  async updateTimeRecord(rowIndex, entryData, spreadsheetId, tabName) {
    if (!this.sheets) await this.initialize();

    const now = new Date();
    const ictTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const iso = ictTime.toISOString();
    const timestamp = `'${iso.substring(0, 10).replace(/-/g, '.')}  ${iso.substring(11, 19)}`;

    const { date, email, name, project, projectCode, projectName, taskCode, startTime, endTime, workingFormat, reason } = entryData;
    const values = [[date, email, name, project, projectCode, projectName, taskCode, startTime, endTime, workingFormat || 'N/A', reason, timestamp]];

    await this.sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${tabName}'!A${rowIndex}:L${rowIndex}`,
      valueInputOption: 'USER_ENTERED',
      resource: { values },
    });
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
   * Find the sheet row index (1-based) for a given entry by composite key
   * Returns -1 if not found
   *
   * @param {string} email
   * @param {string} date - normalized YYYY-MM-DD
   * @param {string} taskCode
   * @param {string} startTime - HH:MM (Slack timepicker format)
   * @param {string} spreadsheetId
   */
  async findWorktimeRowIndex(email, date, taskCode, startTime, spreadsheetId) {
    try {
      if (!this.sheets) await this.initialize();

      const tabName = 'Worktime ver2';
      const rows = await this.readSheetData(spreadsheetId, `'${tabName}'!A:I`);

      const normalizeDate = (d) => {
        if (!d) return '';
        const m = d.replace(/\s/g, '').match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
        if (!m) return d;
        return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      };

      // col A=date(0), B=email(1), G=taskCode(6), H=startTime(7)
      // rows[0] is header, so data rows start at index 1 → sheet row = index + 1
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (
          normalizeDate(row[0]) === date &&
          row[1]?.toLowerCase() === email.toLowerCase() &&
          row[6] === taskCode &&
          row[7] === startTime
        ) {
          return i + 1; // 1-based sheet row index
        }
      }
      return -1;
    } catch (error) {
      debugLog('findWorktimeRowIndex failed', error);
      return -1;
    }
  }

  /**
   * Fetch last 7 days of worktime entries for a user (for /part-time edit)
   * Returns [{rowLabel, date, taskCode, startTime, endTime, reason}]
   *
   * @param {string} email
   * @param {string} spreadsheetId
   */
  async getRecentWorktimeEntries(email, spreadsheetId, options = {}) {
    try {
      if (!this.sheets) await this.initialize();

      const tabName = 'Worktime ver2';
      const rows = await this.readSheetData(spreadsheetId, `'${tabName}'!A:L`);
      if (rows.length <= 1) return [];

      const normalizeDate = (d) => {
        if (!d) return '';
        const m = d.replace(/\s/g, '').match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
        if (!m) return d;
        return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      };

      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 7);
      const cutoffStr = cutoff.toISOString().substring(0, 10);

      // 최대 20건만 반환 — Slack private_metadata 3000자 제한 초과 방지
      return rows
        .map((row, i) => ({ row, rowIndex: i + 1 }))
        .slice(1)
        .filter(({ row }) => {
          const d = normalizeDate(row[0]);
          return row[1]?.toLowerCase() === email.toLowerCase() && d >= cutoffStr;
        })
        .map(({ row, rowIndex }) => ({
          ...(options.withRowIndex ? { rowIndex } : {}),
          date: normalizeDate(row[0]),
          project: row[3] || '',
          projectCode: row[4] || '',
          projectName: row[5] || '',
          taskCode: row[6] || '',
          startTime: row[7] || '',
          endTime: row[8] || '',
          workingFormat: row[9] || '',
          reason: row[10] || '',
          ...(options.withRowIndex ? { timestamp: row[11] || '' } : {}),
        }))
        .slice(-20);
    } catch (error) {
      debugLog('getRecentWorktimeEntries failed', error);
      return [];
    }
  }

  /**
   * Fetch existing worktime entries for a specific user+date (for overlap checking)
   * Returns minimal [{startTime, endTime}] from the "Worktime ver2" tab
   *
   * @param {string} email
   * @param {string} date - "YYYY-MM-DD" or whatever format is stored in col A
   * @param {string} spreadsheetId
   * @param {Object} [options]
   * @param {boolean} [options.withRowIndex] - also include rowIndex/date/email/taskCode/timestamp (for duplicate detection)
   * @returns {Array<{startTime: string, endTime: string}>}
   */
  async getWorktimeEntriesForDate(email, date, spreadsheetId, options = {}) {
    try {
      if (!this.sheets) await this.initialize();

      const tabName = 'Worktime ver2';
      const rows = await this.readSheetData(spreadsheetId, `'${tabName}'!A:L`);
      if (rows.length <= 1) return [];

      // Sheet stores dates as "2026. 5. 13" — normalize to "YYYY-MM-DD" for comparison
      const normalizeDate = (d) => {
        if (!d) return '';
        const m = d.replace(/\s/g, '').match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
        if (!m) return d;
        return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      };

      // col A=date, col B=email, col G=taskCode(idx 6), col H=startTime(idx 7), col I=endTime(idx 8), col L=timestamp(idx 11)
      return rows
        .map((row, i) => ({ row, rowIndex: i + 1 }))
        .slice(1)
        .filter(({ row }) => normalizeDate(row[0]) === date && row[1]?.toLowerCase() === email.toLowerCase())
        .map(({ row, rowIndex }) => ({
          ...(options.withRowIndex ? { rowIndex, date: normalizeDate(row[0]), email: row[1] || '', timestamp: row[11] || '' } : {}),
          taskCode: row[6] || '',
          startTime: row[7] || '',
          endTime: row[8] || '',
        }))
        .filter((r) => r.startTime && r.endTime);
    } catch (error) {
      debugLog('getWorktimeEntriesForDate failed', error);
      throw error;
    }
  }

  /**
   * Fetch ALL worktime entries across the entire sheet history,
   * with their 1-based sheet row index attached (for /part-time duplicate)
   *
   * @param {string|null} email - filter to this user, or null/falsy for all users
   * @param {string} spreadsheetId
   * @returns {Array} - [{rowIndex, date, taskCode, startTime, endTime, ...}]
   */
  async getAllWorktimeEntries(email, spreadsheetId) {
    try {
      if (!this.sheets) await this.initialize();

      const tabName = 'Worktime ver2';
      const rows = await this.readSheetData(spreadsheetId, `'${tabName}'!A:L`);
      if (rows.length <= 1) return [];

      const normalizeDate = (d) => {
        if (!d) return '';
        const m = d.replace(/\s/g, '').match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
        if (!m) return d;
        return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      };

      return rows
        .map((row, i) => ({ row, rowIndex: i + 1 }))
        .slice(1)
        .filter(({ row }) => !email || row[1]?.toLowerCase() === email.toLowerCase())
        .map(({ row, rowIndex }) => ({
          rowIndex,
          date: normalizeDate(row[0]),
          email: row[1] || '',
          name: row[2] || '',
          project: row[3] || '',
          projectCode: row[4] || '',
          projectName: row[5] || '',
          taskCode: row[6] || '',
          startTime: row[7] || '',
          endTime: row[8] || '',
          workingPlace: row[9] || '',
          reason: row[10] || '',
          timestamp: row[11] || '',
        }));
    } catch (error) {
      debugLog('getAllWorktimeEntries failed', error);
      throw error;
    }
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
   * Delete one or more rows from the Worktime sheet by 1-based row index.
   * Deletes in descending order internally so earlier deletions don't shift
   * the row indices of rows still pending deletion.
   *
   * @param {number[]} rowIndexes - 1-based sheet row numbers to delete
   * @param {string} spreadsheetId
   */
  async deleteWorktimeRows(rowIndexes, spreadsheetId) {
    if (!rowIndexes || rowIndexes.length === 0) return;
    if (!this.sheets) await this.initialize();

    const tabName = 'Worktime ver2';
    const sheetId = await this._getSheetIdByName(spreadsheetId, tabName);

    const sortedDesc = [...rowIndexes].sort((a, b) => b - a);
    const requests = sortedDesc.map((rowIndex) => ({
      deleteDimension: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: rowIndex - 1, // 0-based, inclusive
          endIndex: rowIndex, // 0-based, exclusive
        },
      },
    }));

    await this.sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      resource: { requests },
    });

    debugLog('deleteWorktimeRows success', { rowIndexes: sortedDesc });
  }

  /**
   * 프로젝트 목록을 구글 시트(PJ CODE 탭)에서 가져오기 — 5분 캐시
   * Fetch project list from the PJ CODE tab (A=Project Code, B=Project Name, C=비고, D=Project)
   * 같은 Project가 여러 행이면 아래쪽 행(최신 코드)이 우선
   *
   * @returns {Object} - { [project]: { code, name, displayName } }
   */
  async getProjects() {
    if (this._projects && Date.now() - this._projectsAt < 5 * 60 * 1000) return this._projects;
    try {
      const spreadsheetId =
        process.env.GOOGLE_PROJECTS_SPREADSHEET_ID || "1lLSQjmIe4yjzB6JRWZ2v_0_BQFuB0ZZqTn8h3BK8Ahc";
      const tabName = process.env.GOOGLE_PROJECTS_TAB_NAME || "PJ CODE";
      const rows = await this.readSheetData(spreadsheetId, `'${tabName}'!A2:D`);

      const projects = {};
      for (const [code, displayName, , name] of rows) {
        if (!code?.trim() || !name?.trim()) continue;
        projects[name.trim()] = { code: code.trim(), name: name.trim(), displayName: displayName?.trim() || name.trim() };
      }
      if (Object.keys(projects).length === 0) throw new Error("No projects found in PJ CODE sheet");

      this._projects = projects;
      this._projectsAt = Date.now();
      return projects;
    } catch (error) {
      // 시트 장애 시 마지막으로 성공한 목록 사용
      if (this._projects) {
        console.warn("Failed to refresh projects, using cached list:", error.message);
        return this._projects;
      }
      console.error("Error fetching projects:", error);
      throw error;
    }
  }

  /**
   * Task Code 정보를 구글 시트에서 가져오기
   * Fetch task codes from Google Sheets for project selection
   * 열 위치와 무관하게 "<Project>_" 접두사로 프로젝트에 매핑 (가장 긴 접두사 우선: Craver_JP_ > Craver_)
   *
   * @param {string[]} projectNames - Project names from getProjects()
   * @param {Object} options - Optional configuration
   * @param {string} options.spreadsheetId - Google Spreadsheet ID (default: from env)
   * @param {string} options.tabName - Tab name (default: from env)
   * @returns {Object} - { [project]: string[] }
   */
  async getTaskCodes(projectNames, options = {}) {
    try {
      const spreadsheetId =
        options.spreadsheetId ||
        process.env.GOOGLE_TASK_CODES_SPREADSHEET_ID ||
        "1rE8c0ciGPbNcf0xDOucpnosM25AkQrarVu9DFISGSu4";
      const tabName =
        options.tabName || process.env.GOOGLE_TASK_CODES_TAB_NAME || "Sheet1";

      const rows = await this.readSheetData(spreadsheetId, `${tabName}!A:Z`);
      const taskCodes = groupTaskCodes(rows.flat(), projectNames);

      console.log(`Fetched task codes - ${projectNames.map((n) => `${n}: ${taskCodes[n].length}`).join(", ")}`);
      return taskCodes;
    } catch (error) {
      console.error("Error fetching task codes:", error);
      throw error;
    }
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

// 싱글톤 인스턴스 생성
// Create singleton instance
const sheetsClient = new GoogleSheetsClient();

export default sheetsClient;
