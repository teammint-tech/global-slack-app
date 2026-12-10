import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { OVERTIME_SPREADSHEET_ID, OVERTIME_TAB, sendOvertimeApprovalDm } from '../actions/overtime-approval.js';

// 초과근무 확인 모달 제출: 프로젝트/작업 코드별로 한 행씩 저장 → 저장된 행 전체에 대해 승인 요청 DM 1건
// 중복 방지: 저장+승인 DM이 Slack 3초 제한을 넘기면 사용자에게 오류가 보이지만 행은 이미 저장됨 → 재클릭 시 같은 행이 또 저장되던 문제
// 저장 전에 시트에서 같은 사람·날짜·작업 코드·시간의 대기/승인 행을 찾아 건너뜀 (인스턴스가 달라도 동작)
// ponytail: 첫 제출이 아직 쓰는 중(1~2초 내)인 재클릭은 막지 못함, 필요 시 Redis SETNX 등 원자적 락으로 교체

// 시트 날짜 "2026-09-28", "2026. 9. 28" → "2026-09-28"
const _date = (d = '') => {
  const m = String(d).replace(/\s/g, '').match(/^(\d{4})[.-](\d{1,2})[.-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : String(d);
};
// 시트 시간 "3:00", "18:00:00", "오후 6:00:00" → "03:00", "18:00", "18:00"
const _hhmm = (t = '') => {
  const m = String(t).match(/^(?:(오전|오후)\s+)?(\d{1,2}):(\d{2})/);
  if (!m) return String(t);
  let h = Number(m[2]);
  if (m[1]) h = (h % 12) + (m[1] === '오후' ? 12 : 0);
  return `${String(h).padStart(2, '0')}:${m[3]}`;
};
const _key = (date, email, taskCode, start, end) =>
  [_date(date), String(email).toLowerCase(), taskCode || 'N/A', _hhmm(start), _hhmm(end)].join('|');

// A:O 열 = 날짜, 이메일, 이름, 프로젝트, 프로젝트명, 프로젝트 코드, 작업 코드, 시작, 종료, 장소, 사유, 생성, 시간, 승인자, 상태
// 반려/보관된 행은 다시 신청할 수 있으므로 제외
const _existingKeys = async () => {
  const rows = await sheetsClient.readSheetData(OVERTIME_SPREADSHEET_ID, `${OVERTIME_TAB}!A:O`);
  return new Set(
    (rows || [])
      .filter((r) => !['반려', '보관'].includes(r[14]))
      .map((r) => _key(r[0], r[1], r[6], r[7], r[8])),
  );
};
const overtimeConfirmationSubmissionCallback = async ({ ack, view, body, client, logger }) => {
  const { bufferedEntries = [], userEmail, userName, createdDate } = JSON.parse(view.private_metadata || '{}');
  const userId = body.user.id;

  if (!bufferedEntries.length) {
    await ack();
    return;
  }

  // 이미 저장된 항목 확인 (읽기 실패 시 차단하지 않고 저장 진행)
  let existing = new Set();
  try {
    existing = await _existingKeys();
  } catch (err) {
    logger.error('Overtime duplicate check failed', err);
  }
  const isSaved = (e) => existing.has(_key(e.date || createdDate, e.email || userEmail, e.taskCode, e.startTime, e.endTime));
  const already = bufferedEntries.filter(isSaved);
  const toSave = bufferedEntries.filter((e) => !isSaved(e));
  if (already.length) debugLog('Overtime duplicate submit skipped', { userEmail, createdDate, skipped: already.length });

  const saved = [];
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
    : `*⚠️ 일부 항목 저장에 실패했습니다.*\n*성공:* ${saved.length}건 / *실패:* ${failed.length}건\n\n*실패 항목:*\n${lines(failed)}\n\n관리자에게 문의해주세요.`;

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
