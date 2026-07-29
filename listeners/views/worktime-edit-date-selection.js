import debugLog from "../../utils/debugLogger.js";

// Group entries by exact-match composite key (date + taskCode + startTime + endTime).
// Returns true if any group has 2+ entries.
const _hasDuplicates = (entries) => {
  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.date}|${entry.taskCode}|${entry.startTime}|${entry.endTime}`;
    groups.set(key, (groups.get(key) || 0) + 1);
  }
  return [...groups.values()].some((count) => count >= 2);
};

const buildEntryListView = ({ selectedDate, dateEntries, userEmail, userName, spreadsheetId }) => {
  const options = dateEntries.map((e, i) => ({
    text: { type: "plain_text", text: `${e.date}  ${e.taskCode}  ${e.startTime}~${e.endTime}` },
    value: String(i),
  }));

  const blocks = [
    { type: "section", text: { type: "mrkdwn", text: `*${selectedDate}* 수정할 기록을 선택해주세요.` } },
  ];

  if (_hasDuplicates(dateEntries)) {
    blocks.push({
      type: "actions",
      block_id: "remove_duplicates_block",
      elements: [
        {
          type: "button",
          action_id: "remove_duplicate_entries",
          text: { type: "plain_text", text: "중복 기록 삭제" },
          style: "danger",
          value: JSON.stringify({ selectedDate, userEmail, spreadsheetId }),
        },
      ],
    });
  }

  blocks.push({
    type: "input",
    block_id: "entry_selection_block",
    label: { type: "plain_text", text: "기록 선택" },
    element: {
      type: "static_select",
      action_id: "selected_entry",
      placeholder: { type: "plain_text", text: "기록 선택" },
      options,
    },
  });

  return {
    type: "modal",
    callback_id: "worktime_edit_selection_modal",
    title: { type: "plain_text", text: "기록 수정" },
    submit: { type: "plain_text", text: "수정하기" },
    close: { type: "plain_text", text: "취소" },
    private_metadata: JSON.stringify({ entries: dateEntries, userEmail, userName, spreadsheetId }),
    blocks,
  };
};

const worktimeEditDateSelectionCallback = async ({ ack, view }) => {
  const { entries, userEmail, userName, spreadsheetId } = JSON.parse(view.private_metadata || "{}");
  const selectedDate = view.state.values.date_selection_block.selected_date.selected_option.value;

  const dateEntries = entries.filter((e) => e.date === selectedDate);

  debugLog("worktime-edit-date-selection: date selected", { selectedDate, entryCount: dateEntries.length });

  await ack({
    response_action: "update",
    view: buildEntryListView({ selectedDate, dateEntries, userEmail, userName, spreadsheetId }),
  });
};

export { worktimeEditDateSelectionCallback, buildEntryListView };
