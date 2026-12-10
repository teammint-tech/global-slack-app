import debugLog from "../../utils/debugLogger.js";
import { createClient } from "@vercel/flags-core";
import sheetsClient from "../../utils/googleSheetsClient.js";

// 운영 중인 초과근무 탭 (하드코딩)
const OVERTIME_SPREADSHEET_ID = "18dzqO31_ozzh0-AEuTx_ffcqnTWtC3nQxTgP5-YQhus";
const OVERTIME_TAB = "'Overtime_260929'";
// 승인자 이메일 → 이름 (시트/메시지 표기용)
const APPROVER_NAMES = {
  "jyj6070@team-mint.io": "윤지윤",
  "sykwon@team-mint.io": "권세영",
  "hoan@team-mint.io": "호안",
};
// 승인 요청 DM(버튼) 수신자
const DEFAULT_APPROVERS = ["jyj6070@team-mint.io", "sykwon@team-mint.io"];
// 승인/반려 확정 알림 수신자 (클릭한 승인자 포함)
const OT_REQUEST_RECEIVERS = [...DEFAULT_APPROVERS, "ghjoe@team-mint.io"];
// 테스트 모드에서는 모든 승인자용 DM을 호안에게만 발송
const TEST_RECEIVERS = ["hoan@team-mint.io"];

// Vercel Flags 클라이언트 (Vercel에서는 OIDC 인증, 첫 evaluate 때 연결)
const flags = createClient();

// Vercel Flags `overtime-test-mode`. 요청마다 평가하므로 대시보드에서 바꾸면 재배포 없이 반영
// 평가 실패 시 false (실제 수신자에게 발송)
const _isTestMode = async () => {
  // node --test: 네트워크 연결 없이 실제 수신자
  if (process.env.NODE_TEST_CONTEXT) return false;
  try {
    const { value } = await flags.evaluate("overtime-test-mode", false);
    return value === true;
  } catch (error) {
    debugLog("overtime-test-mode flag evaluation failed", { error: error.message });
    return false;
  }
};

const getApprovers = async () => ((await _isTestMode()) ? TEST_RECEIVERS : DEFAULT_APPROVERS);
const getRequestReceivers = async () => ((await _isTestMode()) ? TEST_RECEIVERS : OT_REQUEST_RECEIVERS);

// O열 저장 값 (한국어)
const STATUS = {
  PENDING: "대기",
  APPROVED: "승인",
  REJECTED: "반려",
  ARCHIVED: "보관", // 48시간 내 미처리 시 크론이 기록
  DUPLICATE: "중복", // 동시에 두 번 제출된 신청의 나중 행 (승인 요청 안 함, my-hour에서 제외)
};
// ponytail: 이전에 영어로 저장된 행 호환용, 기존 행 정리 후 삭제
const LEGACY_STATUS = {
  PENDING: STATUS.PENDING,
  APPROVED: STATUS.APPROVED,
  REJECTED: STATUS.REJECTED,
  ARCHIVED: STATUS.ARCHIVED,
};
const _status = (value = "") =>
  LEGACY_STATUS[value.toUpperCase()] || value;

// N열: Approver (이름), O열: Approval Status, P열: Rejection Reason, R열: Request ID
const approvalRange = (row) => `${OVERTIME_TAB}!N${row}:P${row}`;
const requestIdRange = (row) => `${OVERTIME_TAB}!R${row}:R${row}`;

// 한 신청(여러 프로젝트 행)의 승인 상태를 모든 행에 기록 (한 번의 요청). extra: 같이 기록할 범위
const _writeApproval = (rows, values, extra = []) =>
  sheetsClient.batchUpdateRanges(OVERTIME_SPREADSHEET_ID, [
    ...rows.map((row) => ({ range: approvalRange(row), values: [values] })),
    ...extra,
  ]);

// 시트 날짜 "2026-09-28", "2026. 9. 28", "2026.09.28" → "2026-09-28"
const _date = (d = "") => {
  const m = String(d).replace(/\s/g, "").match(/^(\d{4})[.-](\d{1,2})[.-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : String(d);
};

// 시트 시간 "3:00", "18:00:00", "오후 6:00:00" → "03:00", "18:00", "18:00"
const _hhmm = (t = "") => {
  const m = String(t).match(/^(?:(오전|오후)\s+)?(\d{1,2}):(\d{2})/);
  if (!m) return t;
  let h = Number(m[2]);
  if (m[1]) h = (h % 12) + (m[1] === "오후" ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${m[3]}`;
};

const _minutes = (t) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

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
      startTime: _hhmm(r[7]),
      endTime: _hhmm(r[8]),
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

// 여러 줄 사유도 줄마다 인용 처리
const _quote = (text) =>
  text
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join("\n");

const _handledText = ({ handledBy, status }) =>
  status === STATUS.ARCHIVED
    ? `48시간 내 처리되지 않아 보관된 요청입니다. (${status})`
    : `${handledBy}님이 이미 처리한 요청입니다. (${status})`;

const _hours = (list) =>
  Number(
    (
      list.reduce(
        (sum, e) => sum + _minutes(e.endTime) - _minutes(e.startTime),
        0,
      ) / 60
    ).toFixed(2),
  );

// 합계 + 구분선 + 프로젝트별 시간 (카드 body 200자 제한)
const _summary = ({ entries }) => {
  const projects = [...new Set(entries.map((e) => e.project))];
  const lines = projects.map(
    (p) => `${p} ${_hours(entries.filter((e) => e.project === p))}시간`,
  );
  return [`${entries.length}건 · 총 ${_hours(entries)}시간`, "──────────", ...lines]
    .join("\n")
    .slice(0, 200);
};

// 표 셀: 줄바꿈/파이프가 표를 깨지 않도록 정리
const _cell = (v) =>
  String(v || "-")
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|");

// 항목 표 (markdown 블록 12,000자 제한)
const _entriesTable = ({ entries }) => ({
  type: "markdown",
  text: (
    "| 프로젝트 | 작업 코드 | 시간 | 사유 |\n|---|---|---|---|\n" +
    entries
      .map(
        (e) =>
          `| ${_cell(e.project)} | ${_cell(e.taskCode)} | ${e.startTime} ~ ${e.endTime} | ${_cell(e.reason)} |`,
      )
      .join("\n")
  ).slice(0, 11000),
});

// 카드 body는 200자 제한 → 카드에는 요약만, 항목은 카드 아래 표로 표시
const _card = ({ title, subtitle, body }, actions) => ({
  type: "card",
  title: { type: "mrkdwn", text: title },
  subtitle: { type: "mrkdwn", text: subtitle },
  body: { type: "mrkdwn", text: body },
  ...(actions && { actions }),
});

// 모바일 알림 미리보기는 카드가 아닌 첫 텍스트 블록을 보여주므로, 상태 문구를 맨 위 section에 둠
// detail: 상태 문구 바로 아래에 붙는 내용 (반려 사유 등)
// tag: 메시지 종류 표시 (기본 [초과근무], 확정 알림은 [초과근무 · 처리 확인])
// icon: 맨 앞 이모지 (신청자 결과 DM의 :white_check_mark: / :x:)
const _headline = (text, detail = "", tag = "초과근무", icon = "") => ({
  type: "section",
  text: { type: "mrkdwn", text: `${icon ? `${icon} ` : ""}*[${tag}] ${text}*${detail}` },
});

const _reasonText = (reason) => `\n*반려 사유*\n${_quote(reason)}`;

// 승인자에게 보이는 요청 문구 + 카드 + 표 (actions 없으면 결과 표시용)
const _requestBlocks = (
  request,
  actions,
  headline = "승인 요청이 도착했습니다",
) => [
  _headline(headline),
  _card(
    {
      title: `${request.name} (${request.email})`,
      subtitle: request.date,
      body: _summary(request),
    },
    actions,
  ),
  { type: "divider" },
  _entriesTable(request),
];

// 승인자 DM의 버튼을 결과 문구로 교체
const _closeApprovalMessage = (client, { channel, ts }, request, resultText) =>
  client.chat.update({
    channel,
    ts,
    text: resultText,
    blocks: [
      ..._requestBlocks(request),
      // context 블록은 인용(>)을 렌더링하지 않으므로 section 사용
      { type: "section", text: { type: "mrkdwn", text: resultText } },
    ],
  });

// 시트/메시지에는 이름만 기록. 맵에 없으면 Slack 이름 사용
const _approverName = async (client, userId) => {
  const { user } = await client.users.info({ user: userId });
  return APPROVER_NAMES[user.profile.email] || user.profile.real_name || user.name;
};

const CONFIRM_TAG = "초과근무 · 처리 확인";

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

// 신청 행 전체에 대기(N:P) + 신청 ID(R) 기록, 한 번의 요청. extra: 같이 기록할 범위
const markOvertimePending = (rows, requestId, extra = []) =>
  _writeApproval(rows, ["", STATUS.PENDING, ""], [
    ...rows.map((row) => ({ range: requestIdRange(row), values: [[requestId]] })),
    ...extra,
  ]);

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

export {
  OVERTIME_SPREADSHEET_ID,
  OVERTIME_TAB,
  OT_REQUEST_RECEIVERS,
  getApprovers,
  getRequestReceivers,
  STATUS,
  _status,
  _date,
  _hhmm,
  _hours,
  _cell,
  _toRequest,
  _writeApproval,
  _sendToApprovers,
  _headline,
  _card,
  _summary,
  _entriesTable,
  markOvertimePending,
  overtimeApprovalCallback,
  overtimeRejectSubmissionCallback,
};
