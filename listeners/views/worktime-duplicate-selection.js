import debugLog from "../../utils/debugLogger.js";
import sheetsClient from "../../utils/googleSheetsClient.js";

// Group entries by exact-match composite key (date + taskCode + startTime + endTime).
// Returns only groups with 2+ rows.
const _findDuplicateGroups = (entries) => {
  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.date}|${entry.taskCode}|${entry.startTime}|${entry.endTime}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  return [...groups.values()].filter((group) => group.length >= 2);
};

const openDuplicateCheckModal = async ({ triggerId, userEmail, spreadsheetId, client }) => {
  const entries = await sheetsClient.getAllWorktimeEntries(userEmail, spreadsheetId);
  const duplicateGroups = _findDuplicateGroups(entries);

  if (duplicateGroups.length === 0) {
    await client.views.open({
      trigger_id: triggerId,
      view: {
        type: "modal",
        callback_id: "worktime_duplicate_empty_modal",
        title: { type: "plain_text", text: "중복 기록 확인" },
        close: { type: "plain_text", text: "닫기" },
        blocks: [
          {
            type: "section",
            text: { type: "mrkdwn", text: `중복된 기록이 없습니다.\n(${userEmail})` },
          },
        ],
      },
    });
    return;
  }

  const blocks = [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*중복 기록 ${duplicateGroups.length}건 발견* (${userEmail})\n각 그룹에서 삭제할 기록을 선택해주세요. 최소 1건은 남겨두어야 합니다.`,
      },
    },
    { type: "divider" },
  ];

  duplicateGroups.forEach((group, groupIndex) => {
    const first = group[0];
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${first.date}*  ${first.taskCode}  ${first.startTime}~${first.endTime}  (${group.length}건 중복)`,
      },
    });
    blocks.push({
      type: "input",
      block_id: `duplicate_group_${groupIndex}`,
      optional: true,
      label: { type: "plain_text", text: "삭제할 기록 선택" },
      element: {
        type: "checkboxes",
        action_id: "selected_rows",
        options: group.map((entry) => ({
          text: {
            type: "plain_text",
            text: `Row ${entry.rowIndex} · ${entry.workingPlace || "-"} · ${entry.reason?.slice(0, 40) || "-"}`,
          },
          value: String(entry.rowIndex),
        })),
      },
    });
  });

  await client.views.open({
    trigger_id: triggerId,
    view: {
      type: "modal",
      callback_id: "worktime_duplicate_selection_modal",
      title: { type: "plain_text", text: "중복 기록 삭제" },
      submit: { type: "plain_text", text: "삭제하기" },
      close: { type: "plain_text", text: "취소" },
      private_metadata: JSON.stringify({ duplicateGroups, userEmail, spreadsheetId }),
      blocks,
    },
  });

  debugLog("worktime-duplicate modal opened", { userEmail, groupCount: duplicateGroups.length });
};

export { openDuplicateCheckModal, _findDuplicateGroups };
