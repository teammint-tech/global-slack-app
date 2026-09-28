import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';

// ponytail: 테스트용 시트 하드코딩, 확정 후 env(GOOGLE_SPREADSHEET_ID_OVERTIME)로 교체
const OVERTIME_SPREADSHEET_ID = '18dzqO31_ozzh0-AEuTx_ffcqnTWtC3nQxTgP5-YQhus';
const OVERTIME_TAB = "'Overtime의 사본'";
// 승인자 이메일 → 이름. 여기 있는 승인자에게만 승인 요청 DM 발송 (주석 처리로 on/off)
const APPROVERS = {
  // 'jyj6070@team-mint.io': '윤지윤',
  // 'sykwon@team-mint.io': '권세영',
  'hoan@team-mint.io': '호안',
};


const STATUS = { PENDING: 'PENDING', APPROVED: 'APPROVED', REJECTED: 'REJECTED' };

// N열: Approver (이름), O열: Approval Status, P열: Rejection Reason
const approvalRange = (row) => `${OVERTIME_TAB}!N${row}:P${row}`;

// 한 신청(여러 프로젝트 행)의 승인 상태를 모든 행에 기록
const _writeApproval = (rows, values) =>
  Promise.all(rows.map((row) => sheetsClient.updateRange(OVERTIME_SPREADSHEET_ID, approvalRange(row), [values])));

// 이미 처리된 요청이면 { handledBy, status }, 대기 중이면 null. 한 신청의 행들은 항상 함께 갱신되므로 첫 행만 확인
// ponytail: 읽기→쓰기 사이 동시 클릭(1초 내)은 막지 못함, 필요 시 Redis SETNX 등 원자적 락으로 교체
const _findDecision = async (rows) => {
  const [[handledBy, status] = []] = await sheetsClient.readSheetData(OVERTIME_SPREADSHEET_ID, approvalRange(rows[0]));
  return status && status.toUpperCase() !== STATUS.PENDING ? { handledBy, status } : null;
};

const _handledText = ({ handledBy, status }) => `ℹ️ ${handledBy}님이 이미 처리한 요청입니다. (${status.toUpperCase()})`;

// 카드 body는 200자 제한 → 카드에는 요약만, 항목 상세는 카드 아래 section(3000자 제한)에 표시
// 승인 요청 카드 (actions 없으면 결과 표시용)
const _approvalCard = ({ title, subtitle, body }, actions) => ({
  type: 'card',
  block_id: 'overtime_approval_card',
  title: { type: 'mrkdwn', text: title },
  subtitle: { type: 'mrkdwn', text: subtitle },
  body: { type: 'mrkdwn', text: body },
  ...(actions && { actions }),
});

const _detailsSection = (text) => ({
  type: 'section',
  block_id: 'overtime_entries',
  text: { type: 'mrkdwn', text: text.slice(0, 2900) },
});

// 클릭된 메시지에서 카드(title/subtitle/body)와 항목 상세 추출
const _cardFromMessage = (message) => {
  const card = message.blocks.find((b) => b.block_id === 'overtime_approval_card') ?? {};
  return { title: card.title?.text ?? '', subtitle: card.subtitle?.text ?? '', body: card.body?.text ?? '' };
};
const _detailsFromMessage = (message) =>
  message.blocks.find((b) => b.block_id === 'overtime_entries')?.text?.text ?? '';

// 승인자 DM의 버튼을 결과 문구로 교체
const _closeApprovalMessage = (client, { channel, ts, card, details }, resultText) =>
  client.chat.update({
    channel,
    ts,
    text: resultText,
    blocks: [
      _approvalCard(card),
      _detailsSection(details),
      { type: 'context', elements: [{ type: 'mrkdwn', text: resultText }] },
    ],
  });

// 승인/반려 확정: 상태 재확인 → 시트 N:P 기록 → 승인자 DM 갱신 → 신청자 DM
const _decide = async ({ client, rows, requesterId, approverId, isApprove, reason = '', message }) => {
  const { user } = await client.users.info({ user: approverId });
  // 시트/메시지에는 이름만 기록. 맵에 없으면 (주석 처리된 승인자 등) Slack 이름 사용
  const approverName = APPROVERS[user.profile.email] || user.profile.real_name || user.name;

  const decided = await _findDecision(rows);
  if (decided) {
    await _closeApprovalMessage(client, message, _handledText(decided));
    debugLog('Overtime approval skipped: already handled', { rows, ...decided });
    return;
  }

  const status = isApprove ? STATUS.APPROVED : STATUS.REJECTED;
  await _writeApproval(rows, [approverName, status, reason]);

  const reasonLine = isApprove ? '' : `\n*반려 사유:* ${reason}`;
  await _closeApprovalMessage(
    client,
    message,
    (isApprove ? `✅ ${approverName}님이 승인했습니다.` : `❌ ${approverName}님이 반려했습니다.`) + reasonLine,
  );

  // 신청자 결과 카드. 승인 요청 카드 subtitle("이메일 · 날짜")에서 날짜만 사용
  const title = isApprove ? '✅ 초과근무 신청이 승인되었습니다' : '❌ 초과근무 신청이 반려되었습니다';
  const subtitle = `${isApprove ? '승인자' : '반려자'}: ${approverName} · ${message.card.subtitle.split(' · ').at(-1)}`;
  await client.chat.postMessage({
    channel: requesterId,
    text: `${title} (${subtitle})`,
    blocks: [
      _approvalCard({ title, subtitle, body: message.card.body }),
      _detailsSection((isApprove ? '' : `*반려 사유:* ${reason}\n\n`) + message.details),
    ],
  });
  debugLog('Overtime approval decision', { rows, status, approverName });
};

// 승인 요청 DM 발송. 버튼에는 시트 행 번호들과 신청자 ID만 전달 (value 2000자 제한)
// card: { title, subtitle, body(요약) }, details: 항목 상세 (mrkdwn)
const sendOvertimeApprovalDm = async ({ client, rows, requesterId, card, details }) => {
  await _writeApproval(rows, ['', STATUS.PENDING, '']);
  const value = JSON.stringify({ rows, requesterId });

  for (const email of Object.keys(APPROVERS)) {
    try {
      const { user } = await client.users.lookupByEmail({ email });
      await client.chat.postMessage({
        channel: user.id,
        text: '새로운 초과근무 승인 요청',
        blocks: [
          _approvalCard(card, [
            { type: 'button', style: 'danger', text: { type: 'plain_text', text: '반려' }, action_id: 'overtime_reject', value },
            { type: 'button', style: 'primary', text: { type: 'plain_text', text: '승인' }, action_id: 'overtime_approve', value },
          ]),
          _detailsSection(details),
        ],
      });
    } catch (e) {
      debugLog(`Overtime approval DM failed: ${email}`, e);
    }
  }
};

// 승인 클릭: 바로 확정. 반려 클릭: 이미 처리됐는지 확인 후 반려 사유 모달 열기
const overtimeApprovalCallback = async ({ ack, body, client, logger }) => {
  await ack();

  const isApprove = body.actions[0].action_id === 'overtime_approve';
  const { rows, requesterId } = JSON.parse(body.actions[0].value);
  const message = {
    channel: body.channel.id,
    ts: body.message.ts,
    card: _cardFromMessage(body.message),
    details: _detailsFromMessage(body.message),
  };

  try {
    if (isApprove) {
      await _decide({ client, rows, requesterId, approverId: body.user.id, isApprove: true, message });
      return;
    }

    const decided = await _findDecision(rows);
    if (decided) {
      await _closeApprovalMessage(client, message, _handledText(decided));
      return;
    }

    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal',
        callback_id: 'overtime_reject_modal',
        title: { type: 'plain_text', text: '초과근무 반려' },
        submit: { type: 'plain_text', text: '반려' },
        close: { type: 'plain_text', text: '취소' },
        // private_metadata 3000자 제한: 항목 상세는 잘라서 저장
        private_metadata: JSON.stringify({ rows, requesterId, message: { ...message, details: message.details.slice(0, 2000) } }),
        blocks: [
          {
            type: 'input',
            block_id: 'rejection_reason_block',
            label: { type: 'plain_text', text: '반려 사유' },
            element: { type: 'plain_text_input', action_id: 'rejection_reason', multiline: true },
          },
        ],
      },
    });
  } catch (error) {
    logger.error('Error handling overtime approval:', error);
  }
};

// 반려 사유 모달 제출: 사유 필수 → 반려 확정 (제출 시점에 상태 재확인)
const overtimeRejectSubmissionCallback = async ({ ack, view, body, client, logger }) => {
  const reason = view.state.values.rejection_reason_block?.rejection_reason?.value?.trim();
  if (!reason) {
    await ack({ response_action: 'errors', errors: { rejection_reason_block: '반려 사유를 입력해주세요.' } });
    return;
  }
  await ack();

  const { rows, requesterId, message } = JSON.parse(view.private_metadata);
  try {
    await _decide({ client, rows, requesterId, approverId: body.user.id, isApprove: false, reason, message });
  } catch (error) {
    logger.error('Error handling overtime rejection:', error);
  }
};

export {
  OVERTIME_SPREADSHEET_ID,
  OVERTIME_TAB,
  sendOvertimeApprovalDm,
  overtimeApprovalCallback,
  overtimeRejectSubmissionCallback,
};
