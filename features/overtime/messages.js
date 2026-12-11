import { STATUS } from "./config.js";
import { _quote, _hours, _cell } from "./format.js";

// 초과근무 DM 블록 (카드, 표, 상태 문구)
const _handledText = ({ handledBy, status }) =>
  status === STATUS.ARCHIVED
    ? `48시간 내 처리되지 않아 보관된 요청입니다. (${status})`
    : `${handledBy}님이 이미 처리한 요청입니다. (${status})`;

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

const CONFIRM_TAG = "초과근무 · 처리 확인";

export {
  _handledText,
  _summary,
  _entriesTable,
  _card,
  _headline,
  _reasonText,
  _requestBlocks,
  _closeApprovalMessage,
  CONFIRM_TAG,
};
