import sheetsClient from "../../utils/googleSheetsClient.js";
import {
  OVERTIME_SPREADSHEET_ID,
  OVERTIME_TAB,
  _status,
  _hhmm,
  _cell,
} from "../actions/overtime-approval.js";

// 시트 날짜 "2026-09-28", "2026. 9. 28", "2026.09.28" → "2026-09-28"
const _date = (d = "") => {
  const m = d.replace(/\s/g, "").match(/^(\d{4})[.-](\d{1,2})[.-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : d;
};

// 이번 달(VN 기준) 본인 초과근무 행(A:P) → markdown 표 블록, 없으면 null
const buildOvertimeMyHourBlocks = (rows, email, now = new Date()) => {
  const month = new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 7);
  const mine = rows
    .filter((r) => r[1]?.toLowerCase() === email.toLowerCase() && _date(r[0]).startsWith(month))
    .sort((a, b) => _date(a[0]).localeCompare(_date(b[0])));
  if (mine.length === 0) return null;

  const table =
    "| 날짜 | 프로젝트 | 작업 코드 | 시간 | 상태 |\n|---|---|---|---|---|\n" +
    mine
      .map(
        (r) =>
          `| ${_date(r[0])} | ${_cell(r[3])} | ${_cell(r[6])} | ${_hhmm(r[7])} ~ ${_hhmm(r[8])} | ${_cell(_status(r[14]))} |`,
      )
      .join("\n");

  return [
    { type: "header", text: { type: "plain_text", text: "초과근무 기록", emoji: false } },
    { type: "section", text: { type: "mrkdwn", text: `*${email}*  이번 달 (${month}) ${mine.length}건` } },
    // markdown 블록 12,000자 제한
    { type: "markdown", text: table.slice(0, 11000) },
  ];
};

const respondWithOvertimeMyHour = async ({ userId, respond, client, logger }) => {
  try {
    const { user } = await client.users.info({ user: userId });
    const email = user?.profile?.email;
    if (!email) {
      await respond({ text: "이메일 주소를 불러올 수 없습니다.", response_type: "ephemeral" });
      return;
    }
    const rows = await sheetsClient.readSheetData(OVERTIME_SPREADSHEET_ID, `${OVERTIME_TAB}!A2:P`);
    const blocks = buildOvertimeMyHourBlocks(rows || [], email);
    await respond(
      blocks
        ? { blocks, text: "초과근무 기록", response_type: "ephemeral" }
        : { text: `이번 달 초과근무 기록이 없습니다. (${email})`, response_type: "ephemeral" },
    );
  } catch (error) {
    logger.error("Error fetching overtime records:", error);
    await respond({
      text: "초과근무 기록을 불러오는 중 오류가 발생했습니다. 관리자에게 문의해주세요.",
      response_type: "ephemeral",
    });
  }
};

export { buildOvertimeMyHourBlocks, respondWithOvertimeMyHour };
