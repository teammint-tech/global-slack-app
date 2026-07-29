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

// Within each duplicate group, keep the row with the earliest timestamp
// (the original submission) and mark the rest for deletion.
const _markRowsToDelete = (group) => {
  const sorted = [...group].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return sorted.slice(1).map((entry) => entry.rowIndex);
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

  const rowsToDelete = duplicateGroups.flatMap(_markRowsToDelete);

  const blocks = [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*중복 기록 ${duplicateGroups.length}건 발견* (${userEmail})\n각 그룹에서 가장 먼저 제출된 기록만 남기고 나머지를 삭제합니다.`,
      },
    },
    { type: "divider" },
  ];

  duplicateGroups.forEach((group) => {
    const sorted = [...group].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const [keep, ...toDelete] = sorted;

    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${keep.date}*  ${keep.taskCode}  ${keep.startTime}~${keep.endTime}\n:흰색_확인_표시: 유지: Row ${keep.rowIndex} (${keep.timestamp})\n:x: 삭제: Row ${toDelete.map((e) => e.rowIndex).join(", ")}`,
      },
    });
  });

  blocks.push({ type: "divider" });
  blocks.push({
    type: "context",
    elements: [{ type: "mrkdwn", text: `총 *${rowsToDelete.length}건* 삭제 예정: Row ${rowsToDelete.join(", ")}` }],
  });

  await client.views.open({
    trigger_id: triggerId,
    view: {
      type: "modal",
      callback_id: "worktime_duplicate_selection_modal",
      title: { type: "plain_text", text: "중복 기록 삭제" },
      submit: { type: "plain_text", text: "삭제하기" },
      close: { type: "plain_text", text: "취소" },
      private_metadata: JSON.stringify({ rowsToDelete, userEmail, spreadsheetId }),
      blocks,
    },
  });

  debugLog("worktime-duplicate modal opened", { userEmail, groupCount: duplicateGroups.length, rowsToDelete });
};

export { openDuplicateCheckModal, _findDuplicateGroups, _markRowsToDelete };
