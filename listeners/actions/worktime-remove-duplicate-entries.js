import debugLog from "../../utils/debugLogger.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import { findDuplicateGroups, markRowsToDelete } from "../../utils/worktimeDuplicates.js";
import { buildEntryListView } from "../views/worktime-edit-date-selection.js";

const removeDuplicateEntriesCallback = async ({ ack, body, client, logger }) => {
  await ack();

  const { selectedDate, userEmail, userName, spreadsheetId } = JSON.parse(body.actions[0].value);
  const { entries: currentEntries } = JSON.parse(body.view.private_metadata || "{}");

  try {
    await client.views.update({
      view_id: body.view.id,
      hash: body.view.hash,
      view: buildEntryListView({
        selectedDate,
        dateEntries: currentEntries,
        userEmail,
        userName,
        spreadsheetId,
        loadingActionId: "remove_duplicate_entries",
      }),
    });

    const allEntries = await sheetsClient.getAllWorktimeEntries(userEmail, spreadsheetId);
    const dateEntries = allEntries.filter((e) => e.date === selectedDate);
    const rowsToDelete = findDuplicateGroups(dateEntries).flatMap(markRowsToDelete);

    if (rowsToDelete.length > 0) {
      await sheetsClient.deleteWorktimeRows(rowsToDelete, spreadsheetId);
      debugLog("worktime-edit: duplicates removed", { userEmail, selectedDate, rowsToDelete });
    }

    const remainingEntries = await sheetsClient.getAllWorktimeEntries(userEmail, spreadsheetId);
    const remainingDateEntries = remainingEntries.filter((e) => e.date === selectedDate);

    await client.views.update({
      view_id: body.view.id,
      view: buildEntryListView({
        selectedDate,
        dateEntries: remainingDateEntries,
        userEmail,
        userName,
        spreadsheetId,
      }),
    });
  } catch (error) {
    logger.error("Error removing duplicate entries:", error);
  }
};

export { removeDuplicateEntriesCallback };
