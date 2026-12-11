import debugLog from "../../utils/debugLogger.js";
import { APPROVER_NAMES, STATUS, getApprovers, getRequestReceivers } from "./config.js";
import { _loadRequest, _writeApproval } from "./sheet.js";
import {
  _handledText,
  _summary,
  _entriesTable,
  _card,
  _headline,
  _reasonText,
  _requestBlocks,
  _closeApprovalMessage,
  CONFIRM_TAG,
} from "./messages.js";

// 시트/메시지에는 이름만 기록. 맵에 없으면 Slack 이름 사용
const _approverName = async (client, userId) => {
  const { user } = await client.users.info({ user: userId });
  return APPROVER_NAMES[user.profile.email] || user.profile.real_name || user.name;
};

// 확정 알림: OT_REQUEST_RECEIVERS 전원에게 신청 내용과 결과 발송 (한 명 실패해도 나머지는 발송)
const _notifyReceivers = async ({ client, request, approverName, isApprove, reason, subtitle }) => {
  const headline = `${approverName}님이 ${request.name}님의 신청을 ${isApprove ? "승인" : "반려"}했습니다`;
  const receivers = await getRequestReceivers();
  const results = await Promise.allSettled(
    receivers.map(async (email) => {
      const { user } = await client.users.lookupByEmail({ email });
      await client.chat.postMessage({
        channel: user.id,
        text: `[${CONFIRM_TAG}] ${headline}`,
        blocks: [
          _headline(headline, isApprove ? "" : _reasonText(reason), CONFIRM_TAG),
          _card({
            title: `${request.name} (${request.email})`,
            subtitle: `${request.date} · ${subtitle}`,
            body: _summary(request),
          }),
          { type: "divider" },
          _entriesTable(request),
        ],
      });
    }),
  );
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      debugLog("Overtime decision notice failed", { email: receivers[i], error: r.reason?.message });
    }
  });
};

// 승인/반려 확정: 상태 재확인 → 시트 N:P 기록 → 승인자 DM 갱신 → 수신자 전원 확정 알림 → 신청자 DM
const _decide = async ({
  client,
  rows,
  requesterId,
  approverId,
  isApprove,
  reason = "",
  message,
}) => {
  const approverName = await _approverName(client, approverId);

  const { request, decided } = await _loadRequest(rows);
  if (decided) {
    await _closeApprovalMessage(
      client,
      message,
      request,
      _handledText(decided),
    );
    debugLog("Overtime approval skipped: already handled", {
      rows,
      ...decided,
    });
    return;
  }

  const status = isApprove ? STATUS.APPROVED : STATUS.REJECTED;
  await _writeApproval(rows, [approverName, status, reason]);

  // 동시 클릭: 두 승인자가 모두 대기를 읽고 각자 기록하면 시트에는 마지막 기록만 남음
  // 기록 후 다시 읽어 내 결정이 남아 있을 때만 알림 발송 (남은 결정만 알림, 겹치는 구간이 줄 뿐 완전히 막지는 못함)
  const after = (await _loadRequest(rows)).decided;
  if (after && (after.handledBy !== approverName || after.status !== status)) {
    await _closeApprovalMessage(client, message, request, _handledText(after));
    debugLog("Overtime decision overwritten by a concurrent click", { rows, mine: status, kept: after });
    return;
  }

  await _closeApprovalMessage(
    client,
    message,
    request,
    // 이 문구는 클릭한 승인자 본인 DM에만 표시됨
    (isApprove ? "내가 승인했습니다." : "내가 반려했습니다.") +
      (isApprove ? "" : _reasonText(reason)),
  );

  const subtitle = `${isApprove ? "승인자" : "반려자"}: ${approverName}`;
  await _notifyReceivers({ client, request, approverName, isApprove, reason, subtitle });

  const headline = isApprove
    ? "신청이 승인되었습니다"
    : "신청이 반려되었습니다";
  // 신청자 결과 DM: 승인 ✅ / 반려 ❌ (알림 미리보기 text 에도 표시)
  const icon = isApprove ? ":white_check_mark:" : ":x:";
  await client.chat.postMessage({
    channel: requesterId,
    text: `${icon} [초과근무] ${headline} (${subtitle})`,
    blocks: [
      _headline(headline, isApprove ? "" : _reasonText(reason), "초과근무", icon),
      _card({
        title: `초과근무 신청 · ${request.date}`,
        subtitle,
        body: _summary(request),
      }),
      { type: "divider" },
      _entriesTable(request),
    ],
  });
  debugLog("Overtime approval decision", { rows, status, approverName });
};

// 승인자 전원에게 승인/반려 버튼이 있는 DM 발송 (최초 요청, 24시간 리마인더 공용)
// 버튼에는 시트 행 번호들과 신청자 ID만 전달 (value 2000자 제한)
// request: { name, email, date, entries: [{ project, taskCode, startTime, endTime, reason }] }
const _sendToApprovers = async ({
  client,
  rows,
  requesterId,
  request,
  headline,
}) => {
  const value = JSON.stringify({ rows, requesterId });

  for (const email of await getApprovers()) {
    try {
      const { user } = await client.users.lookupByEmail({ email });
      await client.chat.postMessage({
        channel: user.id,
        text: `새로운 초과근무 승인 요청: ${request.name}`,
        blocks: _requestBlocks(
          request,
          [
            {
              type: "button",
              style: "danger",
              text: { type: "plain_text", text: "반려" },
              action_id: "overtime_reject",
              value,
            },
            {
              type: "button",
              style: "primary",
              text: { type: "plain_text", text: "승인" },
              action_id: "overtime_approve",
              value,
            },
          ],
          headline,
        ),
      });
    } catch (e) {
      debugLog(`Overtime approval DM failed: ${email}`, e);
    }
  }
};

// 승인 클릭: 바로 확정. 반려 클릭: 이미 처리됐는지 확인 후 반려 사유 모달 열기
const overtimeApprovalCallback = async ({ ack, body, client, logger }) => {
  await ack();

  const isApprove = body.actions[0].action_id === "overtime_approve";
  const { rows, requesterId } = JSON.parse(body.actions[0].value);
  const message = { channel: body.channel.id, ts: body.message.ts };

  try {
    if (isApprove) {
      await _decide({
        client,
        rows,
        requesterId,
        approverId: body.user.id,
        isApprove: true,
        message,
      });
      return;
    }

    const { request, decided } = await _loadRequest(rows);
    if (decided) {
      await _closeApprovalMessage(
        client,
        message,
        request,
        _handledText(decided),
      );
      return;
    }

    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: "modal",
        callback_id: "overtime_reject_modal",
        title: { type: "plain_text", text: "초과근무 반려" },
        submit: { type: "plain_text", text: "반려" },
        close: { type: "plain_text", text: "취소" },
        private_metadata: JSON.stringify({ rows, requesterId, message }),
        blocks: [
          {
            type: "input",
            block_id: "rejection_reason_block",
            label: { type: "plain_text", text: "반려 사유" },
            element: {
              type: "plain_text_input",
              action_id: "rejection_reason",
              multiline: true,
            },
          },
        ],
      },
    });
  } catch (error) {
    logger.error("Error handling overtime approval:", error);
  }
};

// 반려 사유 모달 제출: 사유 필수 → 반려 확정 (제출 시점에 상태 재확인)
const overtimeRejectSubmissionCallback = async ({
  ack,
  view,
  body,
  client,
  logger,
}) => {
  const reason =
    view.state.values.rejection_reason_block?.rejection_reason?.value?.trim();
  if (!reason) {
    await ack({
      response_action: "errors",
      errors: { rejection_reason_block: "반려 사유를 입력해주세요." },
    });
    return;
  }
  await ack();

  const { rows, requesterId, message } = JSON.parse(view.private_metadata);
  try {
    await _decide({
      client,
      rows,
      requesterId,
      approverId: body.user.id,
      isApprove: false,
      reason,
      message,
    });
  } catch (error) {
    logger.error("Error handling overtime rejection:", error);
  }
};

export { _sendToApprovers, overtimeApprovalCallback, overtimeRejectSubmissionCallback };
