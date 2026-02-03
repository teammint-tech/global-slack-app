import sheetsClient from "../../utils/googleSheetsClient.js";

/**
 * /my-hour command handler
 * Displays the user's personal worktime records from Google Sheets
 */
const myHourCommandCallback = async ({
  command,
  ack,
  respond,
  client,
  logger,
}) => {
  try {
    // Acknowledge the command immediately
    await ack();

    // Get user's email from their Slack profile
    const userId = command.user_id;

    try {
      const userInfo = await client.users.info({ user: userId });
      const userEmail = userInfo.user?.profile?.email;
      const userName = userInfo.user?.profile?.real_name || userInfo.user?.name;

      if (!userEmail) {
        await respond({
          text: "❌ Could not retrieve your email address from your Slack profile.",
          response_type: "ephemeral",
        });
        return;
      }

      // Fetch worktime records from Google Sheets
      logger.info(`Fetching worktime records for ${userEmail}`);
      const records = await sheetsClient.getWorktimeRecords(userEmail, {
        limit: 20,
      });

      if (records.length === 0) {
        await respond({
          text: `📊 No worktime records found for ${userEmail}.\n\nThis could mean:\n• You haven't logged any worktime yet\n• Your email in Slack doesn't match the email in the worktime sheet`,
          response_type: "ephemeral",
        });
        return;
      }

      // Calculate total hours
      const totalHours = records.reduce((sum, record) => {
        const hours = parseFloat(record.workingDuration) || 0;
        return sum + hours;
      }, 0);

      // Format the response with Slack Block Kit
      const blocks = [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "📊 Your Worktime Records",
            emoji: true,
          },
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*👤 ${userName}*\n📧 ${userEmail}\n⏱️ *Total Hours:* ${totalHours.toFixed(2)} hours\n📝 *Showing:* ${records.length} most recent entries`,
          },
        },
        {
          type: "divider",
        },
      ];

      // Add each record
      records.forEach((record, index) => {
        // Truncate task summary if too long
        const taskSummary =
          record.taskSummary.length > 150
            ? record.taskSummary.substring(0, 150) + "..."
            : record.taskSummary;

        // Determine working place emoji
        const placeEmoji = record.workingPlace.includes("재택") ? "🏠" : "🏢";

        const recordText = [
          `*📅 ${record.date}* | ${placeEmoji} ${record.workingPlace}`,
          `⏰ ${record.startTime} - ${record.endTime} *(${record.workingDuration} hours)*`,
          `📁 ${record.projectName || record.projectCode}`,
          record.taskSummary ? `📝 ${taskSummary}` : "",
        ]
          .filter(Boolean)
          .join("\n");

        blocks.push({
          type: "section",
          text: {
            type: "mrkdwn",
            text: recordText,
          },
        });

        // Add divider between records (but not after the last one)
        if (index < records.length - 1) {
          blocks.push({
            type: "divider",
          });
        }
      });

      // Add footer with date range
      if (records.length > 0) {
        const firstDate = records[records.length - 1].date;
        const lastDate = records[0].date;

        blocks.push(
          {
            type: "divider",
          },
          {
            type: "context",
            elements: [
              {
                type: "mrkdwn",
                text: `📆 Date range: ${firstDate} - ${lastDate}`,
              },
            ],
          },
        );
      }

      await respond({
        blocks,
        text: `Your Worktime Records - Total: ${totalHours.toFixed(2)} hours`,
        response_type: "ephemeral",
      });

      logger.info(`Successfully sent worktime records to ${userEmail}`);
    } catch (error) {
      logger.error("Error fetching worktime records:", error);

      // Provide user-friendly error message
      let errorMessage =
        "❌ Sorry, there was an error retrieving your worktime records.";

      if (error.message?.includes("GOOGLE_WORKTIME_SPREADSHEET_ID")) {
        errorMessage +=
          "\n\n_The worktime spreadsheet is not configured. Please contact your administrator._";
      } else if (error.message?.includes("Email column not found")) {
        errorMessage +=
          "\n\n_The worktime sheet format is incorrect. Please contact your administrator._";
      } else {
        errorMessage +=
          "\n\n_Please try again later or contact your administrator if the problem persists._";
      }

      await respond({
        text: errorMessage,
        response_type: "ephemeral",
      });
    }
  } catch (error) {
    logger.error("Error in my-hour command:", error);
  }
};

export { myHourCommandCallback };
