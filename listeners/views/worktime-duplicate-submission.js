import debugLog from "../../utils/debugLogger.js";
import sheetsClient from "../../utils/googleSheetsClient.js";

const worktimeDuplicateSubmissionCallback = async ({ ack, view, body, client }) => {
  const { duplicateGroups, userEmail, spreadsheetId } = JSON.parse(view.private_metadata || "{}");
  const formValues = view.state.values;
  const userId = body.user.id;

  const selectedRowIndexes = [];
  const errors = {};

  duplicateGroups.forEach((group, groupIndex) => {
    const blockId = `duplicate_group_${groupIndex}`;
    const selected = formValues[blockId]?.selected_rows?.selected_options || [];
    const selectedRows = selected.map((opt) => Number(opt.value));

    if (selectedRows.length >= group.length) {
      errors[blockId] = "최소 1건은 남겨두어야 합니다.";
      return;
    }

    selectedRowIndexes.push(...selectedRows);
  });

  if (Object.keys(errors).length > 0) {
    await ack({ response_action: "errors", errors });
    return;
  }

  if (selectedRowIndexes.length === 0) {
    await ack({
      response_action: "errors",
      errors: { duplicate_group_0: "삭제할 기록을 하나 이상 선택해주세요." },
    });
    return;
  }

  await ack();

  try {
    await sheetsClient.deleteWorktimeRows(selectedRowIndexes, spreadsheetId);
    debugLog("worktime-duplicate delete SUCCESS", { userEmail, selectedRowIndexes });
    await client.chat.postMessage({
      channel: userId,
      text: `*:확인1: 중복 기록 ${selectedRowIndexes.length}건이 삭제되었습니다.*\n(${userEmail})`,
    });
  } catch (err) {
    debugLog("worktime-duplicate delete FAILED", err);
    await client.chat.postMessage({
      channel: userId,
      text: "중복 기록 삭제에 실패했습니다. 관리자에게 문의해주세요.",
    });
  }
};

export { worktimeDuplicateSubmissionCallback };
