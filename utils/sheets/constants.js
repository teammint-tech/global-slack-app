// 시트 ID / 탭 이름을 한 곳에서 관리 (시트나 탭이 바뀌면 여기만 수정)

// 파트타임 근무 기록 탭 (시트 ID는 env GOOGLE_SPREADSHEET_ID_WORKTIME)
export const WORKTIME_TAB = "Worktime ver2";
// 호출 시점에 읽음: dotenv 로드 순서와 테스트의 env 변경을 그대로 따름
export const worktimeSpreadsheetId = () => process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;

// 운영 중인 초과근무 탭 (하드코딩)
export const OVERTIME_SPREADSHEET_ID = "18dzqO31_ozzh0-AEuTx_ffcqnTWtC3nQxTgP5-YQhus";
export const OVERTIME_TAB = "'Overtime_260929'";

// 프로젝트 목록 / 작업 코드 시트 기본값 (env가 없을 때)
export const DEFAULT_PROJECTS_SPREADSHEET_ID = "1lLSQjmIe4yjzB6JRWZ2v_0_BQFuB0ZZqTn8h3BK8Ahc";
export const DEFAULT_PROJECTS_TAB = "PJ CODE";
export const DEFAULT_TASK_CODES_SPREADSHEET_ID = "1rE8c0ciGPbNcf0xDOucpnosM25AkQrarVu9DFISGSu4";
export const DEFAULT_TASK_CODES_TAB = "Sheet1";
