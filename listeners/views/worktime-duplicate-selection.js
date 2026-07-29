import debugLog from "../../utils/debugLogger.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import { findDuplicateGroups, markRowsToDelete } from "../../utils/worktimeDuplicates.js";

const openDuplicateCheckModal = async ({ triggerId, userEmail, spreadsheetId, client }) => {
  const entries = await sheetsClient.getAllWorktimeEntries(userEmail, spreadsheetId);
  const duplicateGroups = findDuplicateGroups(entries);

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

  const rowsToDelete = duplicateGroups.flatMap(markRowsToDelete);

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
    const [first] = group;
    const toDeleteRows = markRowsToDelete(group);

    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${first.date}*  ${first.taskCode}  ${first.startTime}~${first.endTime}\n삭제 예정: Row ${toDeleteRows.join(", ")}`,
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

export { openDuplicateCheckModal };
