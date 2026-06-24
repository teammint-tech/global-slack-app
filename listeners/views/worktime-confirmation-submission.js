import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { PROJECT_INFO } from './project-selection-worktime.js';

// "HH:MM" or Korean "오전/오후 H:MM:SS" -> minutes
const _toMinutes = (t) => {
  if (!t) return 0;
  const ko = t.match(/^(오전|오후)\s+(\d{1,2}):(\d{2})/);
  if (ko) {
    const isPm = ko[1] === '오후';
    let h = Number(ko[2]);
    const m = Number(ko[3]);
    if (isPm && h !== 12) h += 12;
    if (!isPm && h === 12) h = 0;
    return h * 60 + m;
  }
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

const _hasOverlap = (existing, start, end) => {
  const s = _toMinutes(start);
  const e = _toMinutes(end);
  return existing.some(({ startTime, endTime }) => {
    const es = _toMinutes(startTime);
    const ee = _toMinutes(endTime);
    return s < ee && e > es;
  });
};

const worktimeConfirmationSubmissionCallback = async ({ ack, view, body, client }) => {
  const { bufferedEntries = [], userEmail, userName, createdDate, spreadsheetId } =
    JSON.parse(view.private_metadata || '{}');
  const userId = body.user.id;

  if (!bufferedEntries.length || !spreadsheetId) {
    await ack();
    return;
  }

  // 중복 제출 방지: 제출 전 기존 시트 데이터와 겹침 여부 확인
  // 네트워크 단절로 인한 재시도 시 이미 기록된 항목이면 조용히 성공 처리
  let existingEntries = [];
  try {
    existingEntries = await sheetsClient.getWorktimeEntriesForDate(userEmail, createdDate, spreadsheetId);
  } catch (err) {
    debugLog('Pre-write overlap check failed', err);
    // 확인 실패 시 차단하지 않고 진행 (최선)
  }

  const alreadyWritten = bufferedEntries.every((e) => _hasOverlap(existingEntries, e.startTime, e.endTime));
  if (alreadyWritten) {
    debugLog('All entries already exist in Sheets — treating as duplicate submission', { userEmail, createdDate });
    // 이미 저장된 상태이므로 성공 모달 표시
    const summaryLines = bufferedEntries
      .map((r, i) => `${i + 1}. ${PROJECT_INFO[r.projectKey]?.name || r.projectKey} - ${r.taskCode}  ${r.startTime}~${r.endTime}`)
      .join('\n');
    await ack({
      response_action: 'update',
      view: {
        type: 'modal',
        callback_id: 'worktime_result_modal',
        title: { type: 'plain_text', text: '제출 완료' },
        close: { type: 'plain_text', text: '닫기' },
        blocks: [
          { type: 'section', text: { type: 'mrkdwn', text: `:확인1: *파트타임 근무 기록이 저장되었습니다!*\n\n*날짜:* ${createdDate}\n*제출 항목:*\n${summaryLines}` } },
        ],
      },
    });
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
