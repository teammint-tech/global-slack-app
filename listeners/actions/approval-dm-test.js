import debugLog from '../../utils/debugLogger.js';

// ponytail: 테스트용 승인자 1명 하드코딩, 초과근무 적용 시 Jiyoon/Seyoung ID로 교체
const TEST_APPROVER_EMAIL = 'hoan@team-mint.io';

// 승인 요청 DM 발송 (Approve / Reject 버튼 포함)
const sendApprovalRequestDm = async ({ client, requesterId, userName, createdDate, summaryLines }) => {
  const { user } = await client.users.lookupByEmail({ email: TEST_APPROVER_EMAIL });
  // 버튼 value 2000자 제한 → 요청자 ID만 전달, 내용은 메시지 블록에 유지
  const value = JSON.stringify({ requesterId });

  await client.chat.postMessage({
    channel: user.id,
    text: `[테스트] ${userName}님의 승인 요청`,
    blocks: [
      {
        type: 'section',
        text: { type: 'mrkdwn', text: `*[테스트] 승인 요청*\n\n*신청자:* ${userName}\n*날짜:* ${createdDate}\n\n${summaryLines}` },
      },
      {
        type: 'actions',
        block_id: 'approval_actions',
        elements: [
          { type: 'button', style: 'primary', text: { type: 'plain_text', text: '승인' }, action_id: 'approval_approve', value },
          { type: 'button', style: 'danger', text: { type: 'plain_text', text: '반려' }, action_id: 'approval_reject', value },
        ],
      },
    ],
  });
};

// 승인/반려 클릭 처리: 버튼 제거 후 결과 표시, 신청자에게 DM
const approvalDecisionCallback = async ({ ack, body, client, logger }) => {
  await ack();

  const isApprove = body.actions[0].action_id === 'approval_approve';
  const { requesterId } = JSON.parse(body.actions[0].value);
  const approverName = body.user.name;
  const resultText = isApprove ? `✅ ${approverName}님이 승인했습니다.` : `❌ ${approverName}님이 반려했습니다.`;

  try {
    const blocks = body.message.blocks
      .filter((b) => b.block_id !== 'approval_actions')
      .concat({ type: 'context', elements: [{ type: 'mrkdwn', text: resultText }] });

    await client.chat.update({ channel: body.channel.id, ts: body.message.ts, text: resultText, blocks });

    await client.chat.postMessage({
      channel: requesterId,
      text: isApprove
        ? `신청이 승인되었습니다. (승인자: ${approverName})`
        : `신청이 반려되었습니다. (반려자: ${approverName})`,
    });
    debugLog('approval decision', { isApprove, requesterId, approverName });
  } catch (error) {
    logger.error('Error handling approval decision:', error);
  }
};

export { sendApprovalRequestDm, approvalDecisionCallback };
