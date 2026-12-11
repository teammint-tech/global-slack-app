import sheetsClient from "../../utils/googleSheetsClient.js";
import debugLog from "../../utils/debugLogger.js";
import { buildDateSelectionView } from "./edit-date-selection.js";
import { worktimeSpreadsheetId } from "../../utils/sheets/constants.js";

// /part-time edit: 최근 7일 기록의 날짜 선택 모달
const _openEditModal = async ({ body, client, logger }) => {
  const userId = body.user_id;
  const spreadsheetId = worktimeSpreadsheetId();

  if (!spreadsheetId) {
    logger.error("Missing GOOGLE_SPREADSHEET_ID_WORKTIME");
    return;
  }

  const userInfo = await client.users.info({ user: userId });
  const userEmail = userInfo.user.profile.email || "";
  const userName = userInfo.user.profile.real_name || userInfo.user.name || "";
  const entries = await sheetsClient.getRecentWorktimeEntries(
    userEmail,
    spreadsheetId,
    { withRowIndex: true },
  );

  if (entries.length === 0) {
    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: "modal",
        callback_id: "worktime_edit_empty_modal",
        title: { type: "plain_text", text: "기록 수정" },
        close: { type: "plain_text", text: "닫기" },
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: "최근 7일 내 파트타임 기록이 없습니다.",
            },
          },
        ],
      },
    });
    return;
  }

  await client.views.open({
    trigger_id: body.trigger_id,
    view: buildDateSelectionView({ entries, userEmail, userName, spreadsheetId }),
  });

  debugLog("worktime-edit date modal opened", {
    userEmail,
    entryCount: entries.length,
  });
};

export { _openEditModal };
