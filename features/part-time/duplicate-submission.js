import debugLog from "../../utils/debugLogger.js";
import sheetsClient from "../../utils/googleSheetsClient.js";

const worktimeDuplicateSubmissionCallback = async ({ ack, view, body, client }) => {
  const { rowsToDelete, userEmail, spreadsheetId } = JSON.parse(view.private_metadata || "{}");
  const userId = body.user.id;

  await ack();

  try {
    await sheetsClient.deleteWorktimeRows(rowsToDelete, spreadsheetId);
    debugLog("worktime-duplicate delete SUCCESS", { userEmail, rowsToDelete });
    await client.chat.postMessage({
      channel: userId,
      text: `*:확인1: 중복 기록 ${rowsToDelete.length}건이 삭제되었습니다.*${userEmail ? `\n(${userEmail})` : "\n(전체 사용자)"}`,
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
