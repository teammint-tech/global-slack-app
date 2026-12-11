import debugLog from "../debugLogger.js";
import { WORKTIME_TAB, worktimeSpreadsheetId } from "./constants.js";

// GoogleSheetsClient 메서드 묶음 (utils/googleSheetsClient.js에서 프로토타입에 붙임, this는 시트 클라이언트)
export class WorktimeSheetMethods {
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
        options.spreadsheetId || worktimeSpreadsheetId();
      const tabName = options.tabName || WORKTIME_TAB;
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

      const tabName = WORKTIME_TAB;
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

      const tabName = WORKTIME_TAB;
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

      const tabName = WORKTIME_TAB;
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

      const tabName = WORKTIME_TAB;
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

    const tabName = WORKTIME_TAB;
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
}
