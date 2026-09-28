import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';

// ponytail: 테스트용 시트/승인자 하드코딩, 확정 후 env(GOOGLE_SPREADSHEET_ID_OVERTIME, 승인자 ID)로 교체
const OVERTIME_SPREADSHEET_ID = '18dzqO31_ozzh0-AEuTx_ffcqnTWtC3nQxTgP5-YQhus';
const OVERTIME_TAB = "'Overtime의 사본'";
const APPROVER_EMAILS = ['hoan@team-mint.io'];

// N열: Approver, O열: Approval Status
const approvalRange = (row) => `${OVERTIME_TAB}!N${row}:O${row}`;

// 한 신청(여러 프로젝트 행)의 승인 상태를 모든 행에 기록
const _writeApproval = (rows, values) =>
  Promise.all(rows.map((row) => sheetsClient.updateRange(OVERTIME_SPREADSHEET_ID, approvalRange(row), [values])));

// 승인 요청 DM 발송. 버튼에는 시트 행 번호들과 신청자 ID만 전달 (value 2000자 제한)
const sendOvertimeApprovalDm = async ({ client, rows, requesterId, summaryText }) => {
  await _writeApproval(rows, ['', 'Pending']);
  const value = JSON.stringify({ rows, requesterId });

  for (const email of APPROVER_EMAILS) {
    try {
      const { user } = await client.users.lookupByEmail({ email });
      await client.chat.postMessage({
        channel: user.id,
        text: '새로운 초과근무 승인 요청',
        blocks: [
          { type: 'section', text: { type: 'mrkdwn', text: `*🕐 초과근무 승인 요청*\n\n${summaryText}` } },
          {
            type: 'actions',
            block_id: 'overtime_approval_actions',
            elements: [
              { type: 'button', style: 'primary', text: { type: 'plain_text', text: '승인' }, action_id: 'overtime_approve', value },
              { type: 'button', style: 'danger', text: { type: 'plain_text', text: '반려' }, action_id: 'overtime_reject', value },
            ],
          },
        ],
      });
    } catch (e) {
      debugLog(`Overtime approval DM failed: ${email}`, e);
    }
  }
};

// 승인/반려 클릭: 시트 I:J 갱신 → 버튼 제거 → 신청자 DM
const overtimeApprovalCallback = async ({ ack, body, client, logger }) => {
  await ack();

  const isApprove = body.actions[0].action_id === 'overtime_approve';
  const { rows, requesterId } = JSON.parse(body.actions[0].value);

  try {
    const { user } = await client.users.info({ user: body.user.id });
    const approverName = user.profile.real_name || user.name;

    // 이미 처리된 요청이면 시트를 덮어쓰지 않음 (다른 승인자가 먼저 처리한 경우)
    // ponytail: 읽기→쓰기 사이 동시 클릭(1초 내)은 막지 못함, 필요 시 Redis SETNX 등 원자적 락으로 교체
    // 한 신청의 행들은 항상 함께 갱신되므로 첫 행만 확인
    const [[handledBy, currentStatus] = []] = await sheetsClient.readSheetData(OVERTIME_SPREADSHEET_ID, approvalRange(rows[0]));
    const alreadyDone = currentStatus && currentStatus !== 'Pending';

    const status = isApprove ? 'Approved' : 'Rejected';
    if (!alreadyDone) {
      await _writeApproval(rows, [approverName, status]);
    }

    const resultText = alreadyDone
      ? `ℹ️ ${handledBy}님이 이미 처리한 요청입니다. (${currentStatus})`
      : isApprove
        ? `✅ ${approverName}님이 승인했습니다.`
        : `❌ ${approverName}님이 반려했습니다.`;

    const blocks = body.message.blocks
      .filter((b) => b.block_id !== 'overtime_approval_actions')
      .concat({ type: 'context', elements: [{ type: 'mrkdwn', text: resultText }] });
    await client.chat.update({ channel: body.channel.id, ts: body.message.ts, text: resultText, blocks });

    if (!alreadyDone) {
      await client.chat.postMessage({
        channel: requesterId,
        text: isApprove
          ? `초과근무 신청이 승인되었습니다. (승인자: ${approverName})`
          : `초과근무 신청이 반려되었습니다. (반려자: ${approverName})`,
      });
    }
    debugLog('Overtime approval decision', { rows, status, approverName, alreadyDone });
  } catch (error) {
    logger.error('Error handling overtime approval:', error);
  }
};

export { OVERTIME_SPREADSHEET_ID, OVERTIME_TAB, sendOvertimeApprovalDm, overtimeApprovalCallback };
