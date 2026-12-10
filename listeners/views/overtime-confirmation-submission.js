import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import {
  OVERTIME_SPREADSHEET_ID,
  OVERTIME_TAB,
  STATUS,
  _status,
  _date,
  _hhmm,
  sendOvertimeApprovalDm,
} from '../actions/overtime-approval.js';

// 초과근무 확인 모달 제출: 프로젝트/작업 코드별로 한 행씩 저장 → 저장된 행 전체에 대해 승인 요청 DM 1건
// 중복 방지: 저장+승인 DM이 Slack 3초 제한을 넘기면 사용자에게 오류가 보이지만 행은 이미 저장됨 → 재클릭 시 같은 행이 또 저장되던 문제
// 저장 전에 시트에서 같은 사람·날짜·프로젝트·작업 코드·시간의 행을 찾아 건너뜀 (인스턴스가 달라도 동작)
// 상태(O)가 빈 행은 저장만 되고 승인 요청 전에 끊긴 것: 다시 저장하지 않고 그 행으로 승인 요청을 보냄
// ponytail: 첫 제출이 아직 쓰는 중(1~2초 내)인 재클릭은 막지 못함, 필요 시 Redis SETNX 등 원자적 락으로 교체

const _key = (date, email, project, taskCode, start, end) =>
  [_date(date), String(email).toLowerCase(), project, taskCode || 'N/A', _hhmm(start), _hhmm(end)].join('|');

// A:O 열 = 날짜, 이메일, 이름, 프로젝트, 프로젝트명, 프로젝트 코드, 작업 코드, 시작, 종료, 장소, 사유, 생성, 시간, 승인자, 상태
// 반려/보관된 행은 다시 신청할 수 있으므로 제외 (예전 영어 상태값도 _status 로 맞춤)
const REOPENED = [STATUS.REJECTED, STATUS.ARCHIVED];
// 키 → { row: 시트 행 번호, status }
const _existingRows = async () => {
  const rows = await sheetsClient.readSheetData(OVERTIME_SPREADSHEET_ID, `${OVERTIME_TAB}!A:O`);
  const found = new Map();
  (rows || []).forEach((r, i) => {
    const status = _status(r[14] || '');
    if (!REOPENED.includes(status)) found.set(_key(r[0], r[1], r[3], r[6], r[7], r[8]), { row: i + 1, status });
  });
  return found;
};
const overtimeConfirmationSubmissionCallback = async ({ ack, view, body, client, logger }) => {
  const { bufferedEntries = [], userEmail, userName, createdDate } = JSON.parse(view.private_metadata || '{}');
  const userId = body.user.id;

  if (!bufferedEntries.length) {
    await ack();
    return;
  }

  // 이미 저장된 항목 확인 (읽기 실패 시 차단하지 않고 저장 진행)
  let existing = new Map();
  try {
    existing = await _existingRows();
  } catch (err) {
    logger.error('Overtime duplicate check failed', err);
  }
  const already = []; // 대기/승인 중인 행: 아무것도 하지 않음
  const unrequested = []; // 상태가 빈 행: 그 행으로 승인 요청만
  const toSave = [];
  for (const e of bufferedEntries) {
    const hit = existing.get(_key(e.date || createdDate, e.email || userEmail, e.project, e.taskCode, e.startTime, e.endTime));
    if (!hit) toSave.push(e);
    else if (hit.status) already.push(e);
    else unrequested.push({ ...e, row: hit.row });
  }
  if (already.length || unrequested.length) {
    debugLog('Overtime duplicate submit skipped', { userEmail, createdDate, skipped: already.length, unrequested: unrequested.length });
  }

  const saved = [...unrequested];
  const failed = [];
  for (const entry of toSave) {
    try {
      const result = await sheetsClient.appendTimeRecord({ ...entry, isOvertime: true }, OVERTIME_SPREADSHEET_ID, OVERTIME_TAB);
      // 추가된 행 번호 추출 (예: "'Overtime_260929'!A331:L331" → 331)
      saved.push({ ...entry, row: Number(result.updates.updatedRange.match(/!A(\d+)/)[1]) });
    } catch (err) {
      failed.push(entry);
      logger.error(`Overtime upload FAILED: ${entry.projectKey} / ${entry.taskCode}`, err);
    }
  }

  const lines = (entries) =>
    entries.map((e, i) => `${i + 1}. *${e.project}* / ${e.taskCode}  ${e.startTime} ~ ${e.endTime}\n    사유: ${e.reason}`).join('\n');

  const resultText = failed.length === 0
    ? `:확인1: *초과근무 신청이 제출되었습니다. 승인 대기 중입니다.*\n\n*날짜:* ${createdDate}\n${lines([...already, ...saved])}`
    : `*⚠️ 일부 항목 저장에 실패했습니다.*\n*성공:* ${already.length + saved.length}건 / *실패:* ${failed.length}건\n\n*실패 항목:*\n${lines(failed)}\n\n관리자에게 문의해주세요.`;

  await ack({
    response_action: 'update',
    view: {
      type: 'modal',
      callback_id: 'overtime_result_modal',
      title: { type: 'plain_text', text: failed.length === 0 ? '제출 완료' : '일부 실패' },
      close: { type: 'plain_text', text: '닫기' },
      blocks: [{ type: 'section', text: { type: 'mrkdwn', text: resultText } }],
    },
  });

  if (saved.length === 0) return;

  // 승인자에게 승인 요청 DM (실패해도 저장은 유지)
  try {
    await sendOvertimeApprovalDm({
      client,
      rows: saved.map((e) => e.row),
      requesterId: userId,
      request: { name: userName, email: userEmail, date: createdDate, entries: saved },
    });
  } catch (err) {
    logger.error('Failed to request overtime approval:', err);
  }
  debugLog('Overtime submission complete', { saved: saved.length, failed: failed.length });
};

export { overtimeConfirmationSubmissionCallback };
