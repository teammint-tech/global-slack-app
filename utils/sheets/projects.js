import {
  DEFAULT_PROJECTS_SPREADSHEET_ID,
  DEFAULT_PROJECTS_TAB,
  DEFAULT_TASK_CODES_SPREADSHEET_ID,
  DEFAULT_TASK_CODES_TAB,
} from './constants.js';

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

// 탭에 "업무 코드" + "Slack Bot 노출" 헤더가 있으면 노출 TRUE인 행의 업무 코드만, 없으면 모든 셀 (예전 탭 방식)
// 시트에서 체크박스를 끄면 Slack에서 바로 숨김 (재배포 불필요)
export const taskCodeCells = (rows) => {
  const header = (rows[0] || []).map((h) => String(h ?? '').trim());
  const codeCol = header.indexOf('업무 코드');
  const showCol = header.indexOf('Slack Bot 노출');
  if (codeCol === -1 || showCol === -1) return rows.flat();
  return rows
    .slice(1)
    .filter(
      (row) =>
        String(row[showCol] ?? '')
          .trim()
          .toUpperCase() === 'TRUE'
    )
    .map((row) => row[codeCol]);
};

// GoogleSheetsClient 메서드 묶음 (utils/googleSheetsClient.js에서 프로토타입에 붙임, this는 시트 클라이언트)
export class ProjectSheetMethods {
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
      const spreadsheetId = process.env.GOOGLE_PROJECTS_SPREADSHEET_ID || DEFAULT_PROJECTS_SPREADSHEET_ID;
      const tabName = process.env.GOOGLE_PROJECTS_TAB_NAME || DEFAULT_PROJECTS_TAB;
      const rows = await this.readSheetData(spreadsheetId, `'${tabName}'!A2:D`);

      const projects = {};
      for (const [code, displayName, , name] of rows) {
        if (!(code?.trim() && name?.trim())) continue;
        projects[name.trim()] = {
          code: code.trim(),
          name: name.trim(),
          displayName: displayName?.trim() || name.trim(),
        };
      }
      if (Object.keys(projects).length === 0) throw new Error('No projects found in PJ CODE sheet');

      this._projects = projects;
      this._projectsAt = Date.now();
      return projects;
    } catch (error) {
      // 시트 장애 시 마지막으로 성공한 목록 사용
      if (this._projects) {
        console.warn('Failed to refresh projects, using cached list:', error.message);
        return this._projects;
      }
      console.error('Error fetching projects:', error);
      throw error;
    }
  }

  /**
   * Task Code 정보를 구글 시트에서 가져오기
   * Fetch task codes from Google Sheets for project selection
   * 헤더 탭("업무 코드" + "Slack Bot 노출")은 노출 TRUE 행만 사용, 그 외 탭은 모든 셀 사용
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
        options.spreadsheetId || process.env.GOOGLE_TASK_CODES_SPREADSHEET_ID || DEFAULT_TASK_CODES_SPREADSHEET_ID;
      const tabName = options.tabName || process.env.GOOGLE_TASK_CODES_TAB_NAME || DEFAULT_TASK_CODES_TAB;

      // 탭 이름에 공백/기호가 있으면 따옴표 필요 (탭 이름 안의 ' 는 '' 로)
      const rows = await this.readSheetData(spreadsheetId, `'${tabName.replace(/'/g, "''")}'!A:Z`);
      const taskCodes = groupTaskCodes(taskCodeCells(rows), projectNames);

      console.log(`Fetched task codes - ${projectNames.map((n) => `${n}: ${taskCodes[n].length}`).join(', ')}`);
      return taskCodes;
    } catch (error) {
      console.error('Error fetching task codes:', error);
      throw error;
    }
  }
}
