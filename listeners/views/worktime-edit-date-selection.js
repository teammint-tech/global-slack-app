import debugLog from "../../utils/debugLogger.js";

// Group entries by exact-match composite key (date + taskCode + startTime + endTime).
// Returns a Map of index -> index of the first (original) entry in its group,
// for every entry that is itself a later duplicate.
const _duplicateOfIndex = (entries) => {
  const groups = new Map();
  entries.forEach((entry, i) => {
    const key = `${entry.date}|${entry.taskCode}|${entry.startTime}|${entry.endTime}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  });

  const duplicateOf = new Map();
  for (const indexes of groups.values()) {
    if (indexes.length < 2) continue;
    const [firstIndex, ...rest] = indexes;
    rest.forEach((i) => duplicateOf.set(i, firstIndex));
  }
  return duplicateOf;
};

const worktimeEditDateSelectionCallback = async ({ ack, view }) => {
  const { entries, userEmail, userName, spreadsheetId } = JSON.parse(view.private_metadata || "{}");
  const selectedDate = view.state.values.date_selection_block.selected_date.selected_option.value;

  const dateEntries = entries.filter((e) => e.date === selectedDate);
  const duplicateOf = _duplicateOfIndex(dateEntries);

  const options = dateEntries.map((e, i) => {
    const label = `${e.date}  ${e.taskCode}  ${e.startTime}~${e.endTime}`;
    const originalNumber = duplicateOf.has(i) ? duplicateOf.get(i) + 1 : null;
    return {
      text: {
        type: "plain_text",
        text: originalNumber ? `${label} (${originalNumber}번 기록과 중복)` : label,
      },
      value: String(i),
    };
  });

  debugLog("worktime-edit-date-selection: date selected", { selectedDate, entryCount: dateEntries.length });

  await ack({
    response_action: "update",
    view: {
      type: "modal",
      callback_id: "worktime_edit_selection_modal",
      title: { type: "plain_text", text: "기록 수정" },
      submit: { type: "plain_text", text: "수정하기" },
      close: { type: "plain_text", text: "취소" },
      private_metadata: JSON.stringify({ entries: dateEntries, userEmail, userName, spreadsheetId }),
      blocks: [
        { type: "section", text: { type: "mrkdwn", text: `*${selectedDate}* 수정할 기록을 선택해주세요.` } },
        {
          type: "input",
          block_id: "entry_selection_block",
          label: { type: "plain_text", text: "기록 선택" },
          element: {
            type: "static_select",
            action_id: "selected_entry",
            placeholder: { type: "plain_text", text: "기록 선택" },
            options,
          },
        },
      ],
    },
  });
};

export { worktimeEditDateSelectionCallback };
