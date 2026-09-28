import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { OVERTIME_SPREADSHEET_ID, OVERTIME_TAB, sendOvertimeApprovalDm } from '../actions/overtime-approval.js';

// 초과근무 확인 모달 제출: 프로젝트/작업 코드별로 한 행씩 저장 → 저장된 행 전체에 대해 승인 요청 DM 1건
// ponytail: 파트타임과 달리 재시도 중복 방지 없음, Slack 재시도로 중복 행이 생기면 worktime-confirmation의 _submitted 방식 도입
// "HH:MM" → 분
const _minutes = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

const overtimeConfirmationSubmissionCallback = async ({ ack, view, body, client, logger }) => {
  const { bufferedEntries = [], userEmail, userName, createdDate } = JSON.parse(view.private_metadata || '{}');
  const userId = body.user.id;

  if (!bufferedEntries.length) {
    await ack();
    return;
  }

  const saved = [];
  const failed = [];
  for (const entry of bufferedEntries) {
    try {
      const result = await sheetsClient.appendTimeRecord({ ...entry, isOvertime: true }, OVERTIME_SPREADSHEET_ID, OVERTIME_TAB);
      // 추가된 행 번호 추출 (예: "'Overtime의 사본'!A331:L331" → 331)
      saved.push({ ...entry, row: Number(result.updates.updatedRange.match(/!A(\d+)/)[1]) });
    } catch (err) {
      failed.push(entry);
      logger.error(`Overtime upload FAILED: ${entry.projectKey} / ${entry.taskCode}`, err);
    }
  }

  const lines = (entries) =>
    entries.map((e, i) => `${i + 1}. *${e.project}* / ${e.taskCode}  ${e.startTime} ~ ${e.endTime}\n    사유: ${e.reason}`).join('\n');

  // 승인 DM용: 항목마다 "✦ 프로젝트 · 시간 / 작업 코드 / 사유" 세 줄
  const details = saved
    .map((e) => [`✦ *${e.project}* · ${e.startTime} ~ ${e.endTime}`, e.taskCode, `사유: ${e.reason}`].filter(Boolean).join('\n'))
    .join('\n\n');
  const totalMinutes = saved.reduce((sum, e) => sum + _minutes(e.endTime) - _minutes(e.startTime), 0);

  const resultText = failed.length === 0
    ? `:확인1: *초과근무 신청이 제출되었습니다. 승인 대기 중입니다.*\n\n*날짜:* ${createdDate}\n${lines(saved)}`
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
      card: {
        title: `🕐 초과근무 승인 요청: ${userName}`,
        subtitle: `${userEmail} · ${createdDate}`,
        body: `${saved.length}건 · 총 ${Number((totalMinutes / 60).toFixed(2))}시간`,
      },
      details,
    });
  } catch (err) {
    logger.error('Failed to request overtime approval:', err);
  }
  debugLog('Overtime submission complete', { saved: saved.length, failed: failed.length });
};

export { overtimeConfirmationSubmissionCallback };
