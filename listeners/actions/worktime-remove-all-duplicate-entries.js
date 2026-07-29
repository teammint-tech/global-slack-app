import debugLog from "../../utils/debugLogger.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import { findDuplicateGroups, markRowsToDelete } from "../../utils/worktimeDuplicates.js";
import { buildDateSelectionView } from "../views/worktime-edit-date-selection.js";

const removeAllDuplicateEntriesCallback = async ({ ack, body, client, logger }) => {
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
        loadingActionId: "remove_all_duplicate_entries",
      }),
    });

    const rowsToDelete = findDuplicateGroups(currentEntries).flatMap(markRowsToDelete);

    if (rowsToDelete.length > 0) {
      await sheetsClient.deleteWorktimeRows(rowsToDelete, spreadsheetId);
      debugLog("worktime-edit: all duplicates removed", { userEmail, rowsToDelete });
    }

    const remainingEntries = await sheetsClient.getRecentWorktimeEntries(userEmail, spreadsheetId, { withRowIndex: true });

    await client.views.update({
      view_id: body.view.id,
      view: buildDateSelectionView({ entries: remainingEntries, userEmail, userName, spreadsheetId }),
    });
  } catch (error) {
    logger.error("Error removing all duplicate entries:", error);
  }
};

export { removeAllDuplicateEntriesCallback };
