import { google } from "googleapis";
import dotenv from "dotenv";

dotenv.config();

/**
 * Google Sheets 클라이언트 인스턴스 생성
 * Creates Google Sheets client instance with service account authentication
 */
class GoogleSheetsClient {
  constructor() {
    this.auth = null;
    this.sheets = null;
  }

  /**
   * 서비스 계정으로 인증 초기화
   * Initialize authentication with service account credentials
   */
  async initialize() {
    try {
      const auth = new google.auth.GoogleAuth({
        credentials: {
          client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
          private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
        },
        scopes: ["https://www.googleapis.com/auth/spreadsheets"],
      });

      this.auth = await auth.getClient();
      this.sheets = google.sheets({ version: "v4", auth: this.auth });

      console.log("Google Sheets API initialized successfully");
      return true;
    } catch (error) {
      console.error("Failed to initialize Google Sheets API:", error);
      throw error;
    }
  }

  /**
   * 시트에 타임 레코드 추가 (초과 근무 또는 파트타임)
   * Append time record to the spreadsheet (overtime or worktime)
   *
   * @param {Object} timeData - 타임 데이터
   * @param {string} timeData.email - 사용자 이메일
   * @param {string} timeData.name - 사용자 이름
   * @param {string} timeData.projectCode - 프로젝트 코드
   * @param {string} timeData.projectName - 프로젝트 이름
   * @param {string} timeData.startTime - 시작 시간
   * @param {string} timeData.endTime - 종료 시간
   * @param {string} timeData.date - 날짜
   * @param {string} timeData.reason - 사유
   * @param {string} spreadsheetId - Google Spreadsheet ID
   * @param {string} tabName - 시트 탭 이름 (Sheet tab name)
   */
  async appendTimeRecord(timeData, spreadsheetId, tabName) {
    try {
      if (!this.sheets) {
        await this.initialize();
      }

      const { date, email, name, projectCode, projectName, startTime, endTime, reason } = timeData;

      // 현재 시간 타임스탬프 추가 (베트남 시간 기준, 읽기 쉬운 형식)
      // Format: YYYY-MM-DD HH:MM:SS (ICT)
      const now = new Date();
      const ictOffset = 7 * 60; // Vietnam is UTC+7
      const ictTime = new Date(now.getTime() + ictOffset * 60 * 1000);
      const timestamp = ictTime.toISOString()
        .replace('T', ' ')
        .replace(/\.\d{3}Z$/, '')
        .replace(/:\d{2}$/, (match) => match); // YYYY-MM-DD HH:MM:SS format

      const values = [
        [date, email, name, projectCode, projectName, startTime, endTime, reason, timestamp],
      ];

      const request = {
        spreadsheetId,
        range: `${tabName}!A:I`,
        valueInputOption: "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        resource: {
          values,
        },
      };

      const response = await this.sheets.spreadsheets.values.append(request);

      console.log(`Time record appended to ${tabName} successfully:`, response.data);
      return response.data;
    } catch (error) {
      console.error(`Error appending time record to ${tabName}:`, error);
      throw error;
    }
  }

  /**
   * 시트의 헤더 행 설정 (초기 설정용)
   * Set up header row in the sheet (for initial setup)
   *
   * @param {string} spreadsheetId - Google Spreadsheet ID
   * @param {string} tabName - 시트 탭 이름 (Sheet tab name)
   */
  async setupHeaders(spreadsheetId, tabName) {
    try {
      if (!this.sheets) {
        await this.initialize();
      }

      const headers = [
        [
          "Date",
          "Email",
          "Name",
          "Project Code",
          "Project Name",
          "Start Time",
          "End Time",
          "Reason",
          "Created At (ICT)",
        ],
      ];

      const request = {
        spreadsheetId,
        range: `${tabName}!A1:I1`,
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
