import debugLog from "../../utils/debugLogger.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import { buildEntryListView } from "../views/worktime-edit-date-selection.js";

// Group entries by exact-match composite key (date + taskCode + startTime + endTime).
// Keeps the earliest timestamp per group, returns rowIndexes of the rest.
const _rowsToDelete = (entries) => {
  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.date}|${entry.taskCode}|${entry.startTime}|${entry.endTime}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }

  const rowsToDelete = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    rowsToDelete.push(...sorted.slice(1).map((e) => e.rowIndex));
  }
  return rowsToDelete;
};

const removeDuplicateEntriesCallback = async ({ ack, body, client, logger }) => {
  await ack();

  const { selectedDate, userEmail, spreadsheetId } = JSON.parse(body.actions[0].value);
  const { userName } = JSON.parse(body.view.private_metadata || "{}");

  try {
    const allEntries = await sheetsClient.getAllWorktimeEntries(userEmail, spreadsheetId);
    const dateEntries = allEntries.filter((e) => e.date === selectedDate);
    const rowsToDelete = _rowsToDelete(dateEntries);

    if (rowsToDelete.length > 0) {
      await sheetsClient.deleteWorktimeRows(rowsToDelete, spreadsheetId);
      debugLog("worktime-edit: duplicates removed", { userEmail, selectedDate, rowsToDelete });
    }

    const remainingEntries = await sheetsClient.getAllWorktimeEntries(userEmail, spreadsheetId);
    const remainingDateEntries = remainingEntries.filter((e) => e.date === selectedDate);

    await client.views.update({
      view_id: body.view.id,
      hash: body.view.hash,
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
