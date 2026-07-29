import debugLog from "../../utils/debugLogger.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import { findDuplicateGroups, markRowsToDelete, keptRowIndex } from "../../utils/worktimeDuplicates.js";

const MAX_BLOCKS = 95; // Slack modal cap is 100; leave headroom for header/footer blocks

const openDuplicateCheckModal = async ({ triggerId, userEmail, spreadsheetId, client }) => {
  const scanAll = !userEmail;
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
            text: { type: "mrkdwn", text: `중복된 기록이 없습니다.${scanAll ? "" : `\n(${userEmail})`}` },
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
        text: scanAll
          ? `*중복 기록 ${duplicateGroups.length}건 발견 (전체 사용자)*\n각 그룹에서 가장 먼저 제출된 기록만 남기고 나머지를 삭제합니다.`
          : `*중복 기록 ${duplicateGroups.length}건 발견* (${userEmail})\n각 그룹에서 가장 먼저 제출된 기록만 남기고 나머지를 삭제합니다.`,
      },
    },
    { type: "divider" },
  ];

  let lastEmail = null;
  let shownGroups = 0;

  for (const group of duplicateGroups) {
    const [first] = group;
    const toDeleteRows = markRowsToDelete(group);

    // Reserve blocks for the trailing divider + total context block
    if (blocks.length >= MAX_BLOCKS - 2) break;

    if (scanAll && first.email !== lastEmail) {
      blocks.push({
        type: "section",
        text: { type: "mrkdwn", text: `*${first.email}*` },
      });
      lastEmail = first.email;
      if (blocks.length >= MAX_BLOCKS - 2) break;
    }

    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${first.date}*  ${first.taskCode}  ${first.startTime}~${first.endTime}\n삭제 예정: Row ${toDeleteRows.join(", ")} (Row ${keptRowIndex(group)}에서 중복됨)`,
      },
    });
    shownGroups += 1;
  }

  blocks.push({ type: "divider" });

  const hiddenGroups = duplicateGroups.length - shownGroups;
  const totalText =
    hiddenGroups > 0
      ? `총 *${rowsToDelete.length}건* 삭제 예정 (그룹 ${duplicateGroups.length}개 중 ${hiddenGroups}개는 화면에 표시되지 않음). 삭제하기를 누르면 표시되지 않은 항목도 함께 삭제됩니다.`
      : `총 *${rowsToDelete.length}건* 삭제 예정: Row ${rowsToDelete.join(", ")}`;

  blocks.push({
    type: "context",
    elements: [{ type: "mrkdwn", text: totalText }],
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

  debugLog("worktime-duplicate modal opened", {
    userEmail: userEmail || "all",
    groupCount: duplicateGroups.length,
    shownGroups,
    rowsToDelete,
  });
};

export { openDuplicateCheckModal };
