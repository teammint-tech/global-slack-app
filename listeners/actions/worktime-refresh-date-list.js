import sheetsClient from "../../utils/googleSheetsClient.js";
import { buildDateSelectionView } from "../views/worktime-edit-date-selection.js";

const refreshDateListCallback = async ({ ack, body, client, logger }) => {
  await ack();

  const { userEmail, userName, spreadsheetId } = JSON.parse(body.actions[0].value);
  const { entries: currentEntries } = JSON.parse(body.view.private_metadata || "{}");

  try {
    await client.views.update({
      view_id: body.view.id,
      hash: body.view.hash,
      view: buildDateSelectionView({
        entries: currentEntries,
        userEmail,
        userName,
        spreadsheetId,
        loadingActionId: "refresh_date_list",
      }),
    });

    const entries = await sheetsClient.getRecentWorktimeEntries(userEmail, spreadsheetId, { withRowIndex: true });

    await client.views.update({
      view_id: body.view.id,
      view: buildDateSelectionView({ entries, userEmail, userName, spreadsheetId }),
    });
  } catch (error) {
    logger.error("Error refreshing date list:", error);
  }
};

export { refreshDateListCallback };
