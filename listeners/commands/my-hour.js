import sheetsClient from "../../utils/googleSheetsClient.js";

// Shared logic: fetch and respond with worktime records for a given userId
const respondWithMyHour = async ({ userId, respond, client, logger }) => {
  try {
    const userInfo = await client.users.info({ user: userId });
    const userEmail = userInfo.user?.profile?.email;
    const userName = userInfo.user?.profile?.real_name || userInfo.user?.name;

    if (!userEmail) {
      await respond({ text: "이메일 주소를 불러올 수 없습니다.", response_type: "ephemeral" });
      return;
    }

    logger.info(`Fetching worktime records for ${userEmail}`);
    const records = await sheetsClient.getWorktimeRecords(userEmail, { limit: 20 });

    if (records.length === 0) {
      await respond({
        text: `최근 파트타임 기록이 없습니다. (${userEmail})`,
        response_type: "ephemeral",
      });
      return;
    }

    const blocks = [
      {
        type: "header",
        text: { type: "plain_text", text: "파트타임 근무 기록", emoji: false },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${userName}* (${userEmail})\n최근 ${records.length}건`,
        },
      },
      { type: "divider" },
    ];

    records.forEach((record, index) => {
      const reason = record.reason?.length > 100
        ? record.reason.substring(0, 100) + "..."
        : record.reason;

      const lines = [
        `*${record.date}*  ${record.projectName || record.projectCode}  ${record.taskCode}`,
        `${record.startTime} ~ ${record.endTime}  ${record.workingPlace}`,
        reason ? reason : null,
      ].filter(Boolean).join("\n");

      blocks.push({ type: "section", text: { type: "mrkdwn", text: lines } });

      if (index < records.length - 1) {
        blocks.push({ type: "divider" });
      }
    });

    const firstDate = records[records.length - 1].date;
    const lastDate = records[0].date;
    blocks.push(
      { type: "divider" },
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: `:calendar: Date range: ${firstDate} - ${lastDate}` }],
      }
    );

    await respond({ blocks, text: "파트타임 근무 기록", response_type: "ephemeral" });
    logger.info(`Sent worktime records to ${userEmail}`);
  } catch (error) {
    logger.error("Error fetching worktime records:", error);
    await respond({ text: "근무 기록을 불러오는 중 오류가 발생했습니다. 관리자에게 문의해주세요.", response_type: "ephemeral" });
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
