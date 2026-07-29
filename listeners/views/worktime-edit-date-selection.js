import debugLog from "../../utils/debugLogger.js";
import { findDuplicateGroups, markRowsToDelete } from "../../utils/worktimeDuplicates.js";

const BUTTON_LABELS = {
  refresh_entry_list: "새로고침",
  remove_duplicate_entries: "중복 기록 삭제",
  refresh_date_list: "새로고침",
  remove_all_duplicate_entries: "중복 기록 삭제",
};

const buildDateSelectionView = ({ entries, userEmail, userName, spreadsheetId, loadingActionId }) => {
  const duplicateGroups = findDuplicateGroups(entries);
  const rowsToDelete = duplicateGroups.flatMap(markRowsToDelete);
  const rowsToDeleteSet = new Set(rowsToDelete);

  const dates = [...new Set(entries.map((e) => e.date))].sort().reverse();
  const options = dates.map((date) => ({
    text: { type: "plain_text", text: date },
    value: date,
  }));

  const blocks = [
    { type: "section", text: { type: "mrkdwn", text: "수정할 날짜를 선택해주세요 (최근 7일)." } },
    {
      type: "input",
      block_id: "date_selection_block",
      label: { type: "plain_text", text: "날짜 선택" },
      element: {
        type: "static_select",
        action_id: "selected_date",
        placeholder: { type: "plain_text", text: "날짜 선택" },
        options,
      },
    },
  ];

  if (rowsToDelete.length > 0) {
    const previewLines = entries
      .filter((e) => rowsToDeleteSet.has(e.rowIndex))
      .map((e) => `• ${e.date}  ${e.taskCode}  ${e.startTime}~${e.endTime}`)
      .join("\n");

    blocks.push({ type: "divider" });
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: `:noduck: *삭제될 중복 기록 (${rowsToDelete.length}건)*\n${previewLines}` },
    });
  }

  const buttonText = (actionId) =>
    loadingActionId === actionId ? `⏳ ${BUTTON_LABELS[actionId]}` : BUTTON_LABELS[actionId];

  blocks.push({
    type: "actions",
    block_id: "date_list_actions_block",
    elements: [
      {
        type: "button",
        action_id: "refresh_date_list",
        text: { type: "plain_text", text: buttonText("refresh_date_list") },
        value: JSON.stringify({ userEmail, userName, spreadsheetId }),
      },
      ...(rowsToDelete.length > 0
        ? [
            {
              type: "button",
              action_id: "remove_all_duplicate_entries",
              text: { type: "plain_text", text: buttonText("remove_all_duplicate_entries") },
              style: "danger",
              value: JSON.stringify({ userEmail, userName, spreadsheetId }),
            },
          ]
        : []),
    ],
  });

  return {
    type: "modal",
    callback_id: "worktime_edit_date_modal",
    title: { type: "plain_text", text: "기록 수정" },
    submit: { type: "plain_text", text: "다음" },
    close: { type: "plain_text", text: "취소" },
    private_metadata: JSON.stringify({ entries, userEmail, userName, spreadsheetId }),
    blocks,
  };
};

const buildEntryListView = ({ selectedDate, dateEntries, userEmail, userName, spreadsheetId, loadingActionId }) => {
  const duplicateGroups = findDuplicateGroups(dateEntries);
  const rowsToDelete = duplicateGroups.flatMap(markRowsToDelete);
  const rowsToDeleteSet = new Set(rowsToDelete);

  const options = dateEntries
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => !rowsToDeleteSet.has(e.rowIndex))
    .map(({ e, i }) => ({
      text: { type: "plain_text", text: `${e.taskCode}  ${e.startTime}~${e.endTime}` },
      value: String(i),
    }));

  const blocks = [
    { type: "section", text: { type: "mrkdwn", text: `*${selectedDate}*  수정할 기록을 선택해주세요.` } },
    { type: "divider" },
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
  ];

  if (rowsToDelete.length > 0) {
    const previewLines = dateEntries
      .filter((e) => rowsToDeleteSet.has(e.rowIndex))
      .map((e) => `• ${e.taskCode}  ${e.startTime}~${e.endTime}`)
      .join("\n");

    blocks.push({ type: "divider" });
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: `:warning: *삭제될 중복 기록 (${rowsToDelete.length}건)*\n${previewLines}` },
    });
  }

  const buttonText = (actionId) =>
    loadingActionId === actionId ? `⏳ ${BUTTON_LABELS[actionId]}` : BUTTON_LABELS[actionId];

  blocks.push({
    type: "actions",
    block_id: "edit_list_actions_block",
    elements: [
      {
        type: "button",
        action_id: "refresh_entry_list",
        text: { type: "plain_text", text: buttonText("refresh_entry_list") },
        value: JSON.stringify({ selectedDate, userEmail, userName, spreadsheetId }),
      },
      ...(rowsToDelete.length > 0
        ? [
            {
              type: "button",
              action_id: "remove_duplicate_entries",
              text: { type: "plain_text", text: buttonText("remove_duplicate_entries") },
              style: "danger",
              value: JSON.stringify({ selectedDate, userEmail, userName, spreadsheetId }),
            },
          ]
        : []),
    ],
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

export { worktimeEditDateSelectionCallback, buildEntryListView, buildDateSelectionView };
