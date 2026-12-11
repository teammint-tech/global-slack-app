import sheetsClient from "../../utils/googleSheetsClient.js";

// Korean sheet time "오전 H:MM:SS" / "오후 H:MM:SS" -> "HH:MM"
const _toHHMM = (t) => {
  if (!t) return "--:--";
  const ko = t.match(/^(오전|오후)\s+(\d{1,2}):(\d{2})/);
  if (ko) {
    const isPm = ko[1] === "오후";
    let h = Number(ko[2]);
    const m = Number(ko[3]);
    if (isPm && h !== 12) h += 12;
    if (!isPm && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }
  return t.substring(0, 5);
};

// Pad accounting for double-width Korean characters
const _pad = (str, len) => {
  const s = String(str ?? "").substring(0, len);
  const width = [...s].reduce((w, c) => w + (c.charCodeAt(0) > 0x3000 ? 2 : 1), 0);
  return s + " ".repeat(Math.max(0, len - width));
};

// Shared logic: fetch and respond with worktime records for a given userId
// targetEmail: optional override (admin only) — skips users.info lookup
const respondWithMyHour = async ({ userId, targetEmail, respond, client, logger }) => {
  try {
    let userEmail, userName;

    if (targetEmail) {
      userEmail = targetEmail;
      userName = targetEmail;
    } else {
      const userInfo = await client.users.info({ user: userId });
      userEmail = userInfo.user?.profile?.email;
      userName = userInfo.user?.profile?.real_name || userInfo.user?.name;

      if (!userEmail) {
        await respond({ text: "이메일 주소를 불러올 수 없습니다.", response_type: "ephemeral" });
        return;
      }
    }

    // 이번 달 1일부터 말일까지 조회 (말일은 다음달 0일로 계산)
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const lastDay = new Date(year, month, 0).getDate();
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    const monthLabel = `${year}-${String(month).padStart(2, "0")}`;

    logger.info(`Fetching worktime records for ${userEmail} (${startDate} ~ ${endDate})`);
    const records = await sheetsClient.getWorktimeRecords(userEmail, { startDate, endDate });

    if (records.length === 0) {
      await respond({
        text: `최근 파트타임 기록이 없습니다. (${userEmail})`,
        response_type: "ephemeral",
      });
      return;
    }

    // Build monospace table rows
    const header = `${_pad("날짜", 14)}${_pad("작업 코드", 40)}${_pad("시간", 13)}근무 장소`;
    const divider = "-".repeat(75);
    const rows = records.map((r) => {
      const time = `${_toHHMM(r.startTime)}~${_toHHMM(r.endTime)}`;
      return `${_pad(r.date, 14)}${_pad(r.taskCode, 40)}${_pad(time, 13)}${r.workingPlace}`;
    });

    // Slack section text limit: 3000 chars. Split rows into chunks to stay under.
    const chunkRows = (rows, maxChars = 2800) => {
      const chunks = [];
      let current = [];
      let currentLen = 0;
      for (const row of rows) {
        if (currentLen + row.length + 1 > maxChars && current.length > 0) {
          chunks.push(current);
          current = [];
          currentLen = 0;
        }
        current.push(row);
        currentLen += row.length + 1;
      }
      if (current.length > 0) chunks.push(current);
      return chunks;
    };

    const rowChunks = chunkRows(rows);
    const tableBlocks = rowChunks.map((chunk, i) => {
      const lines = i === 0 ? ["```", header, divider, ...chunk] : ["```", ...chunk];
      lines.push("```");
      return { type: "section", text: { type: "mrkdwn", text: lines.join("\n") } };
    });

    const firstDate = records[records.length - 1].date;
    const lastDate = records[0].date;

    const blocks = [
      {
        type: "header",
        text: { type: "plain_text", text: "파트타임 근무 기록", emoji: false },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${userName}* (${userEmail})  이번 달 ${records.length}건`,
        },
      },
      ...tableBlocks,
      { type: "divider" },
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: `:calendar: 이번 달 (${monthLabel}): ${firstDate} - ${lastDate}` }],
      },
    ];

    await respond({ blocks, text: "파트타임 근무 기록", response_type: "ephemeral" });
    logger.info(`Sent worktime records to ${userEmail}`);
  } catch (error) {
    logger.error("Error fetching worktime records:", error);
    await respond({
      text: "근무 기록을 불러오는 중 오류가 발생했습니다. 관리자에게 문의해주세요.",
      response_type: "ephemeral",
    });
  }
};

const myHourCommandCallback = async ({ command, ack, respond, client, logger }) => {
  try {
    await ack();
    await respondWithMyHour({ userId: command.user_id, respond, client, logger });
  } catch (error) {
    logger.error("Error in my-hour command:", error);
  }
};

export { myHourCommandCallback, respondWithMyHour };
