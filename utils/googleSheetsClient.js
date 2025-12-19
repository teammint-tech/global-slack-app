import { google } from "googleapis";
import dotenv from "dotenv";

dotenv.config();

// 시트 탭 이름 상수
// Sheet tab name constant
const SHEET_TAB_NAME = "Overtime";

/**
 * Google Sheets 클라이언트 인스턴스 생성
 * Creates Google Sheets client instance with service account authentication
 */
class GoogleSheetsClient {
  constructor() {
    this.auth = null;
    this.sheets = null;
    this.spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;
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
   * 초과 근무 데이터를 시트에 추가
   * Append overtime work data to the spreadsheet
   *
   * @param {Object} overtimeData - 초과 근무 데이터
   * @param {string} overtimeData.email - 사용자 이메일
   * @param {string} overtimeData.name - 사용자 이름
   * @param {string} overtimeData.startTime - 시작 시간
   * @param {string} overtimeData.endTime - 종료 시간
   * @param {string} overtimeData.date - 날짜
   * @param {string} overtimeData.reason - 사유
   */
  async appendOvertimeRecord(overtimeData) {
    try {
      if (!this.sheets) {
        await this.initialize();
      }

      const { date, email, name, startTime, endTime, reason } = overtimeData;

      // 현재 시간 타임스탬프 추가
      const timestamp = new Date().toISOString();

      const values = [
        [date, email, name, startTime, endTime, reason, timestamp],
      ];

      const request = {
        spreadsheetId: this.spreadsheetId,
        range: `${SHEET_TAB_NAME}!A:G`, // 시트 이름과 범위 조정 가능
        valueInputOption: "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        resource: {
          values,
        },
      };

      const response = await this.sheets.spreadsheets.values.append(request);

      console.log("Overtime record appended successfully:", response.data);
      return response.data;
    } catch (error) {
      console.error("Error appending overtime record:", error);
      throw error;
    }
  }

  /**
   * 시트의 헤더 행 설정 (초기 설정용)
   * Set up header row in the sheet (for initial setup)
   */
  async setupHeaders() {
    try {
      if (!this.sheets) {
        await this.initialize();
      }

      const headers = [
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

      const request = {
        spreadsheetId: this.spreadsheetId,
        range: `${SHEET_TAB_NAME}!A1:G1`,
        valueInputOption: "USER_ENTERED",
        resource: {
          values: headers,
        },
      };

      const response = await this.sheets.spreadsheets.values.update(request);
      console.log("Headers set up successfully:", response.data);
      return response.data;
    } catch (error) {
      console.error("Error setting up headers:", error);
      throw error;
    }
  }
}

// 싱글톤 인스턴스 생성
// Create singleton instance
const sheetsClient = new GoogleSheetsClient();

export default sheetsClient;
