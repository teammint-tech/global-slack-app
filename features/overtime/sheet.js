import sheetsClient from "../../utils/googleSheetsClient.js";
import { OVERTIME_SPREADSHEET_ID, OVERTIME_TAB, STATUS, _status, approvalRange, requestIdRange } from "./config.js";
import { toHHMM } from "../../utils/sheetFormat.js";

// 한 신청(여러 프로젝트 행)의 승인 상태를 모든 행에 기록 (한 번의 요청). extra: 같이 기록할 범위
const _writeApproval = (rows, values, extra = []) =>
  sheetsClient.batchUpdateRanges(OVERTIME_SPREADSHEET_ID, [
    ...rows.map((row) => ({ range: approvalRange(row), values: [values] })),
    ...extra,
  ]);

// 한 신청의 시트 행들(A:P 배열) → { date, email, name, entries }
const _toRequest = (picked) => {
  const [date, email, name] = picked[0];
  return {
    date,
    email,
    name,
    entries: picked.map((r) => ({
      project: r[3],
      taskCode: r[6],
      startTime: toHHMM(r[7]),
      endTime: toHHMM(r[8]),
      reason: r[10],
    })),
  };
};

// 버튼 클릭 후에는 메시지 블록을 되읽을 수 없으므로(markdown 블록은 block_id 미보존) 시트 행에서 신청 내용을 복원
// A:P = Date, Email, Name, Project, Project Name, Project Code, Task Code, Start, End, Place, OT Reason, Created, Duration, Approver, Status, Rejection Reason
const _loadRequest = async (rows) => {
  const first = Math.min(...rows);
  const data = await sheetsClient.readSheetData(
    OVERTIME_SPREADSHEET_ID,
    `${OVERTIME_TAB}!A${first}:P${Math.max(...rows)}`,
  );
  const picked = rows.map((row) => data[row - first] ?? []);
  const [handledBy, status] = [picked[0][13], picked[0][14]];
  return {
    request: _toRequest(picked),
    // 이미 처리된 요청이면 { handledBy, status }, 대기 중이면 null. 한 신청의 행들은 항상 함께 갱신되므로 첫 행만 확인
    decided:
      status && _status(status) !== STATUS.PENDING
        ? { handledBy, status: _status(status) }
        : null,
  };
};

// 신청 행 전체에 대기(N:P) + 신청 ID(R) 기록, 한 번의 요청. extra: 같이 기록할 범위
const markOvertimePending = (rows, requestId, extra = []) =>
  _writeApproval(rows, ["", STATUS.PENDING, ""], [
    ...rows.map((row) => ({ range: requestIdRange(row), values: [[requestId]] })),
    ...extra,
  ]);

export { _writeApproval, _toRequest, _loadRequest, markOvertimePending };
