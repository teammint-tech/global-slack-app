import sheetsClient from "../../utils/googleSheetsClient.js";
import {
  OVERTIME_SPREADSHEET_ID,
  OVERTIME_TAB,
  STATUS,
  _status,
  _hhmm,
  _hours,
  _cell,
} from "../actions/overtime-approval.js";

// 시트 날짜 "2026-09-28", "2026. 9. 28", "2026.09.28" → "2026-09-28"
const _date = (d = "") => {
  const m = d.replace(/\s/g, "").match(/^(\d{4})[.-](\d{1,2})[.-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : d;
};

const TABLE_ROWS = 8;
const TABLE_HEADER = "| 날짜 | 프로젝트 | 작업 코드 | 시간 | 상태 |\n|---|---|---|---|---|\n";

// 이번 달(VN 기준) "YYYY-MM"
const _currentMonth = (now = new Date()) => new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 7);

// 월 인자 "2026-10", "2026.10", "2026/10", "10" → "2026-10", 형식 오류면 null
// 연도 없는 월은 가장 최근의 그 달 (1월에 "12" → 작년 12월)
const parseMonth = (arg, now = new Date()) => {
  const m = arg.match(/^(?:(\d{4})[-./])?(\d{1,2})$/);
  if (!m || +m[2] < 1 || +m[2] > 12) return null;
  const month = m[2].padStart(2, "0");
  if (m[1]) return `${m[1]}-${month}`;
  const [year, current] = _currentMonth(now).split("-");
  return `${month > current ? +year - 1 : year}-${month}`;
};

// 해당 월 본인 초과근무 행(A:P) → markdown 표 블록, 없으면 null
const buildOvertimeMyHourBlocks = (rows, email, month) => {
  const mine = rows
    .filter((r) => r[1]?.toLowerCase() === email.toLowerCase() && _date(r[0]).startsWith(month))
    .sort((a, b) => _date(a[0]).localeCompare(_date(b[0])));
  if (mine.length === 0) return null;

  // 표가 8행을 넘으면 Slack에서 깨지므로 8행씩 나눠 표마다 헤더 반복
  const lines = mine.map(
    (r) =>
      `| ${_date(r[0])} | ${_cell(r[3])} | ${_cell(r[6])} | ${_hhmm(r[7])} ~ ${_hhmm(r[8])} | ${_cell(_status(r[14]))} |`,
  );
  const tables = [];
  let chars = 0;
  for (let i = 0; i < lines.length; i += TABLE_ROWS) {
    const text = TABLE_HEADER + lines.slice(i, i + TABLE_ROWS).join("\n");
    // markdown 블록은 메시지 전체 12,000자 제한 → 넘기 전에 중단
    if (chars + text.length > 11000) break;
    chars += text.length;
    tables.push({ type: "markdown", text });
  }

  // 요약: 총/프로젝트별 시간은 승인 건만
  const entries = mine.map((r) => ({
    project: r[3],
    status: _status(r[14]),
    startTime: _hhmm(r[7]),
    endTime: _hhmm(r[8]),
  }));
  const approved = entries.filter((e) => e.status === STATUS.APPROVED);
  const projects = [...new Set(approved.map((e) => e.project))];
  const statusCounts = [STATUS.APPROVED, STATUS.PENDING, STATUS.REJECTED, STATUS.ARCHIVED]
    .map((st) => [st, entries.filter((e) => e.status === st).length])
    .filter(([, n]) => n > 0)
    .map(([st, n]) => `${st} ${n}`);
  const summary = [
    `*${mine[0][2] || email}* (${email})`,
    `• 총 시간: ${_hours(approved)}시간`,
    `• 프로젝트별: ${projects.map((p) => `${p} ${_hours(approved.filter((e) => e.project === p))}시간`).join(", ") || "-"}`,
    `• 상태: ${statusCounts.join(" · ")}`,
  ].join("\n");

  return [
    { type: "header", text: { type: "plain_text", text: `초과근무 기록 (${month})`, emoji: false } },
    { type: "section", text: { type: "mrkdwn", text: summary } },
    ...tables,
  ];
};

// targetEmail: 다른 사용자 조회 (ADMIN_EMAILS만 가능, /part-time my-hour와 동일)
// month: "YYYY-MM", 없으면 이번 달
const respondWithOvertimeMyHour = async ({ userId, targetEmail, month = _currentMonth(), respond, client, logger }) => {
  try {
    const { user } = await client.users.info({ user: userId });
    const callerEmail = user?.profile?.email;
    if (!callerEmail) {
      await respond({ text: "이메일 주소를 불러올 수 없습니다.", response_type: "ephemeral" });
      return;
    }
    const adminEmails = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean);
    if (targetEmail && !adminEmails.includes(callerEmail)) {
      await respond({ text: "다른 사용자의 초과근무 기록을 조회할 권한이 없습니다.", response_type: "ephemeral" });
      return;
    }
    const email = targetEmail || callerEmail;
    const rows = await sheetsClient.readSheetData(OVERTIME_SPREADSHEET_ID, `${OVERTIME_TAB}!A2:P`);
    const blocks = buildOvertimeMyHourBlocks(rows || [], email, month);
    await respond(
      blocks
        ? { blocks, text: "초과근무 기록", response_type: "ephemeral" }
        : { text: `${month} 초과근무 기록이 없습니다. (${email})`, response_type: "ephemeral" },
    );
  } catch (error) {
    logger.error("Error fetching overtime records:", error);
    await respond({
      text: "초과근무 기록을 불러오는 중 오류가 발생했습니다. 관리자에게 문의해주세요.",
      response_type: "ephemeral",
    });
  }
};

export { buildOvertimeMyHourBlocks, parseMonth, respondWithOvertimeMyHour };
