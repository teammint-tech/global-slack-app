import sheetsClient from "../../utils/googleSheetsClient.js";
import { buildEntryListView } from "../views/worktime-edit-date-selection.js";

const refreshEntryListCallback = async ({ ack, body, client, logger }) => {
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
        loadingActionId: "refresh_entry_list",
      }),
    });

    const entries = await sheetsClient.getAllWorktimeEntries(userEmail, spreadsheetId);
    const dateEntries = entries.filter((e) => e.date === selectedDate);

    await client.views.update({
      view_id: body.view.id,
      view: buildEntryListView({ selectedDate, dateEntries, userEmail, userName, spreadsheetId }),
    });
  } catch (error) {
    logger.error("Error refreshing entry list:", error);
  }
};

export { refreshEntryListCallback };
