import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { toMinutes } from '../../utils/sheetFormat.js';
import { WORKTIME_TAB } from '../../utils/sheets/constants.js';
import { findDuplicateGroups, markRowsToDelete } from './duplicates.js';

// 첫 제출 키를 30초간 기억 — 재시도 감지용 (인스턴스 내)
const _submitted = new Map();
const _markSubmitted = (key) => {
  _submitted.set(key, true);
  setTimeout(() => _submitted.delete(key), 30_000);
};
const _wasSubmitted = (key) => _submitted.has(key);

const _hasOverlap = (existing, start, end) => {
  const s = toMinutes(start);
  const e = toMinutes(end);
  return existing.some(({ startTime, endTime }) => {
    const es = toMinutes(startTime);
    const ee = toMinutes(endTime);
    return s < ee && e > es;
  });
};

const _makeResultView = ({ isAllSuccess, resultText }) => ({
  type: 'modal',
  callback_id: 'worktime_result_modal',
  title: { type: 'plain_text', text: isAllSuccess ? '제출 완료' : '일부 실패' },
  close: { type: 'plain_text', text: '닫기' },
  blocks: [{ type: 'section', text: { type: 'mrkdwn', text: resultText } }],
});

const worktimeConfirmationSubmissionCallback = async ({ ack, view, body, client }) => {
  const {
    bufferedEntries = [],
    userEmail,
    userName,
    createdDate,
    spreadsheetId,
  } = JSON.parse(view.private_metadata || '{}');
  const userId = body.user.id;

  if (!(bufferedEntries.length && spreadsheetId)) {
    await ack();
    return;
  }

  const first = bufferedEntries[0];
  const submitKey = `${userId}:${createdDate}:${first?.taskCode}:${first?.startTime}`;

  // 재시도 감지: 같은 인스턴스에서 이미 처리한 제출이면 Sheets로 중복 확인
  if (_wasSubmitted(submitKey)) {
    debugLog('Retry detected — checking Sheets for existing entries', { submitKey });
    let existingEntries = [];
    try {
      existingEntries = await sheetsClient.getWorktimeEntriesForDate(userEmail, createdDate, spreadsheetId);
    } catch (err) {
      debugLog('Pre-write overlap check failed', err);
    }
    if (bufferedEntries.every((e) => _hasOverlap(existingEntries, e.startTime, e.endTime))) {
      debugLog('All entries already in Sheets — returning success', { submitKey });
      const summaryLines = bufferedEntries
        .map((r, i) => `${i + 1}. ${r.project} - ${r.taskCode}  ${r.startTime}~${r.endTime}`)
        .join('\n');
      const resultText = `:확인1: *파트타임 근무 기록이 저장되었습니다!*\n\n*날짜:* ${createdDate}\n*제출 항목:*\n${summaryLines}`;
      await ack({ response_action: 'update', view: _makeResultView({ isAllSuccess: true, resultText }) });
      return;
    }
  }

  _markSubmitted(submitKey);
  debugLog('=== CONFIRMATION SUBMISSION: uploading buffered entries ===', { count: bufferedEntries.length });

  const tabName = WORKTIME_TAB;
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

  // Post-write check: newly appended rows may duplicate earlier rows (e.g. a network
  // retry re-submitted the same entry). Delete the newly inserted duplicate, keep the original.
  if (uploadResults.some((r) => r.success)) {
    try {
      const dateEntries = await sheetsClient.getWorktimeEntriesForDate(userEmail, createdDate, spreadsheetId, {
        withRowIndex: true,
      });
      const duplicateGroups = findDuplicateGroups(dateEntries);
      const rowsToDelete = duplicateGroups.flatMap(markRowsToDelete);
      if (rowsToDelete.length > 0) {
        await sheetsClient.deleteWorktimeRows(rowsToDelete, spreadsheetId);
        debugLog('Post-write duplicate cleanup: deleted rows', { rowsToDelete });
      }
    } catch (err) {
      debugLog('Post-write duplicate check failed', err);
    }
  }

  const successCount = uploadResults.filter((r) => r.success).length;
  const failedResults = uploadResults.filter((r) => !r.success);

  const isAllSuccess = failedResults.length === 0;
  const summaryLines = uploadResults
    .filter((r) => r.success)
    .map((r, i) => `${i + 1}. ${r.project} - ${r.taskCode}  ${r.startTime}~${r.endTime}`)
    .join('\n');

  const resultText = isAllSuccess
    ? `:확인1: *파트타임 근무 기록이 저장되었습니다!*\n\n*날짜:* ${createdDate}\n*제출 항목:*\n${summaryLines}`
    : `*⚠️ 일부 항목 저장에 실패했습니다.*\n*성공:* ${successCount}건 / *실패:* ${failedResults.length}건\n\n*실패 항목:*\n${failedResults.map((f) => `- ${f.project} / ${f.taskCode}`).join('\n')}\n\n관리자에게 문의해주세요.`;

  await ack({ response_action: 'update', view: _makeResultView({ isAllSuccess, resultText }) });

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
      .map((r) => `- *${r.project}* / ${r.taskCode} (${r.startTime}~${r.endTime})`)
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
