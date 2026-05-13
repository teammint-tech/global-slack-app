import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { PROJECT_INFO } from './project-selection-worktime.js';

const worktimeConfirmationSubmissionCallback = async ({ ack, view, body, client }) => {
  const { bufferedEntries = [], userEmail, userName, createdDate, spreadsheetId } =
    JSON.parse(view.private_metadata || '{}');
  const userId = body.user.id;

  if (!bufferedEntries.length || !spreadsheetId) {
    await ack();
    return;
  }

  debugLog('=== CONFIRMATION SUBMISSION: uploading buffered entries ===', { count: bufferedEntries.length });

  const tabName = 'Worktime ver2';
  const uploadResults = [];

  for (const entry of bufferedEntries) {
    try {
      await sheetsClient.appendTimeRecord(entry, spreadsheetId, tabName);
      uploadResults.push({ ...entry, success: true });
      debugLog(`Upload SUCCESS: ${entry.taskCode}`);
    } catch (err) {
      uploadResults.push({ ...entry, success: false });
      debugLog(`Upload FAILED: ${entry.taskCode}`, err);
    }
  }

  const successCount = uploadResults.filter((r) => r.success).length;
  const failedResults = uploadResults.filter((r) => !r.success);

  // Show success/failure modal in place of confirmation modal
  const isAllSuccess = failedResults.length === 0;
  const summaryLines = uploadResults
    .filter((r) => r.success)
    .map((r, i) => `${i + 1}. ${PROJECT_INFO[r.projectKey]?.name || r.projectKey} - ${r.taskCode}  ${r.startTime}~${r.endTime}`)
    .join('\n');

  const resultText = isAllSuccess
    ? `:확인1: *파트타임 근무 기록이 저장되었습니다!*\n\n*날짜:* ${createdDate}\n*제출 항목:*\n${summaryLines}`
    : `*⚠️ 일부 항목 저장에 실패했습니다.*\n*성공:* ${successCount}건 / *실패:* ${failedResults.length}건\n\n*실패 항목:*\n${failedResults.map((f) => `- ${PROJECT_INFO[f.projectKey]?.name || f.projectKey} / ${f.taskCode}`).join('\n')}\n\n관리자에게 문의해주세요.`;

  await ack({
    response_action: 'update',
    view: {
      type: 'modal',
      callback_id: 'worktime_result_modal',
      title: { type: 'plain_text', text: isAllSuccess ? '제출 완료' : '일부 실패' },
      close: { type: 'plain_text', text: '닫기' },
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text: resultText } },
      ],
    },
  });

  // DM the submitting user with the result
  try {
    await client.chat.postMessage({ channel: userId, text: resultText });
  } catch (e) {
    debugLog('DM to user failed', e);
  }

  // Send admin notifications for successful entries
  if (successCount > 0) {
    const recipients = process.env.TIME_ENTRY_NOTIFICATION_RECIPIENTS?.split(',') || [];
    const notificationText = uploadResults
      .filter((r) => r.success)
      .map((r) => `- *${PROJECT_INFO[r.projectKey]?.name || r.projectKey}* / ${r.taskCode} (${r.startTime}~${r.endTime})`)
      .join('\n');

    for (const recipientId of recipients) {
      try {
        await client.chat.postMessage({
          channel: recipientId.trim(),
          text: '새로운 파트타임 근무 기록이 접수되었습니다',
          blocks: [
            {
              type: 'section',
              text: {
                type: 'mrkdwn',
                text: `*⏰ 새로운 파트타임 근무 기록 (${successCount}건)*\n\n*신청자:* ${userName}\n*이메일:* ${userEmail}\n*날짜:* ${createdDate}\n\n${notificationText}`,
              },
            },
          ],
        });
      } catch (e) {
        debugLog('Notification send error', e);
      }
    }
  }

  debugLog('=== CONFIRMATION UPLOAD COMPLETE ===', {
    total: uploadResults.length,
    success: successCount,
    failed: failedResults.length,
  });
};

export { worktimeConfirmationSubmissionCallback };
