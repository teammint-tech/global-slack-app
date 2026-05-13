import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { PROJECT_INFO, WORKING_PLACE_LABELS } from './project-selection-worktime.js';
import { createWorktimeEntryView } from './view-utils.js';

// Dedup guard: locks (userId, pairIndex, startTime, endTime) for 3s to block double-clicks
const _inFlight = new Map();
const DEDUPE_TTL_MS = 3000;

const _acquireSubmit = (key) => {
  if (_inFlight.has(key)) return false;
  _inFlight.set(key, true);
  setTimeout(() => _inFlight.delete(key), DEDUPE_TTL_MS);
  return true;
};

// "HH:MM" or Korean sheet format "오전 H:MM:SS" / "오후 H:MM:SS" -> minutes as integer
const _toMinutes = (t) => {
  if (!t) return 0;
  // Korean locale: "오전 12:00:00" (AM) or "오후 1:30:00" (PM)
  const koMatch = t.match(/^(오전|오후)\s+(\d{1,2}):(\d{2})/);
  if (koMatch) {
    const isPm = koMatch[1] === '오후';
    let h = Number(koMatch[2]);
    const min = Number(koMatch[3]);
    if (isPm && h !== 12) h += 12;
    if (!isPm && h === 12) h = 0; // 오전 12:xx = midnight
    return h * 60 + min;
  }
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

// Returns true if [newStart, newEnd) overlaps any existing record
const _hasOverlap = (existingRecords, newStart, newEnd) => {
  const s = _toMinutes(newStart);
  const e = _toMinutes(newEnd);
  return existingRecords.some(({ startTime, endTime }) => {
    const es = _toMinutes(startTime);
    const ee = _toMinutes(endTime);
    return s < ee && e > es;
  });
};

const worktimeEntrySubmissionCallback = async ({ ack, view, body, client, logger }) => {
  debugLog('=== WORKTIME SUBMISSION HANDLER TRIGGERED ===');
  try {
    // 1. Parse Metadata & Extract Values
    const metadata = view.private_metadata ? JSON.parse(view.private_metadata) : {};
    let {
      projectTaskCodePairs = [],
      currentPairIndex: rawPairIndex = 0,
      createdDate,
      userEmail,
      userName,
      workingPlace,
      uploadResults = [],
      previousEndTime,
    } = metadata;

    const currentPairIndex = Number.parseInt(rawPairIndex, 10);
    const formValues = view.state.values;

    const timeStart = formValues.time_start_block?.time_start?.selected_time;
    const timeEnd = formValues.time_end_block?.time_end?.selected_time;
    const reason = formValues.reason_block?.reason?.value;

    const userId = body.user.id;

    // Guard: block duplicate submissions from double-click
    const submitKey = `${userId}:${currentPairIndex}:${timeStart}:${timeEnd}`;
    if (!_acquireSubmit(submitKey)) {
      debugLog('Duplicate submission blocked', { submitKey });
      await ack();
      return;
    }

    // Guard: block negative or zero duration (wrong AM/PM selection)
    if (timeStart && timeEnd) {
      const durationMinutes = _toMinutes(timeEnd) - _toMinutes(timeStart);
      if (durationMinutes <= 0) {
        await ack({
          response_action: 'errors',
          errors: {
            time_end_block: 'AM/PM 선택을 다시 확인해주세요. 종료 시간이 시작 시간보다 빠릅니다.',
          },
        });
        return;
      }
    }

    // Guard: warn if new time range overlaps an existing entry for the same user+date
    const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;
    if (timeStart && timeEnd && spreadsheetId) {
      const existingEntries = await sheetsClient.getWorktimeEntriesForDate(
        userEmail || (await client.users.info({ user: userId })).user.profile.email,
        createdDate,
        spreadsheetId,
      );
      if (_hasOverlap(existingEntries, timeStart, timeEnd)) {
        await ack({
          response_action: 'errors',
          errors: {
            time_end_block:
              `이미 ${createdDate}에 겹치는 시간대 기록이 있습니다. 시간을 다시 확인해주세요.`,
          },
        });
        return;
      }
    }

    debugLog('Workflow State', {
      currentPairIndex,
      totalPairs: projectTaskCodePairs.length,
      previousResults: uploadResults.length,
    });

    // 2. Build entry data for current pair
    const currentPair = projectTaskCodePairs[currentPairIndex];
    if (!currentPair) {
      throw new Error(`Invalid pair index ${currentPairIndex}`);
    }

    const projectInfo = PROJECT_INFO[currentPair.project];
    const workingPlaceLabel = workingPlace ? WORKING_PLACE_LABELS[workingPlace] || workingPlace : 'N/A';

    // 사용자 정보 없으면 Slack에서 가져오기
    if (!userEmail || !userName) {
      debugLog('Fetching user info from Slack', { userId });
      const userInfo = await client.users.info({ user: userId });
      userEmail = userInfo.user.profile.email || 'N/A';
      userName = userInfo.user.profile.real_name || userInfo.user.name || 'N/A';
    }

    const entryData = {
      date: createdDate,
      email: userEmail,
      name: userName,
      project: projectInfo?.name || currentPair.project,
      projectCode: projectInfo?.code || currentPair.project,
      projectName: projectInfo?.displayName || projectInfo?.name || currentPair.project,
      taskCode: currentPair.taskCode,
      startTime: timeStart,
      endTime: timeEnd,
      workingFormat: workingPlaceLabel,
      reason: reason,
    };

    // 3. 즉시 Google Sheets에 업로드 (서버리스 환경 호환)
    const tabName = 'Worktime ver2';
    let uploadSuccess = false;

    debugLog(`Uploading entry ${currentPairIndex + 1}/${projectTaskCodePairs.length}`, {
      spreadsheetId: spreadsheetId ? `${spreadsheetId.substring(0, 8)}...` : 'MISSING',
      tabName,
      taskCode: entryData.taskCode,
      projectCode: entryData.projectCode,
    });

    if (!spreadsheetId) {
      debugLog('ERROR: Missing GOOGLE_SPREADSHEET_ID_WORKTIME env var');
    } else {
      try {
        await sheetsClient.appendTimeRecord(entryData, spreadsheetId, tabName);
        uploadSuccess = true;
        debugLog(`Upload SUCCESS: ${entryData.taskCode}`);
      } catch (uploadError) {
        debugLog(`Upload FAILED: ${entryData.taskCode}`, uploadError);
      }
    }

    // 업로드 결과 추적 (private_metadata로 전달)
    uploadResults.push({
      taskCode: currentPair.taskCode,
      project: currentPair.project,
      success: uploadSuccess,
      startTime: timeStart,
      endTime: timeEnd,
    });

    // 4. ACK - 다음 모달 또는 완료 처리
    const nextPairIndex = currentPairIndex + 1;
    const isLastPair = nextPairIndex >= projectTaskCodePairs.length;

    if (!isLastPair) {
      debugLog(`Showing next pair: ${nextPairIndex}`);

      await ack({
        response_action: 'update',
        view: createWorktimeEntryView({
          projectTaskCodePairs,
          currentPairIndex: nextPairIndex,
          createdDate,
          userEmail,
          userName,
          workingPlace,
          uploadResults,
          previousEndTime: timeEnd,
        }),
      });
      return;
    }

    // 5. 마지막 항목 - 완료 모달 표시
    const successCount = uploadResults.filter((r) => r.success).length;
    const failedResults = uploadResults.filter((r) => !r.success);

    debugLog('=== ALL UPLOADS COMPLETE ===', {
      total: uploadResults.length,
      success: successCount,
      failed: failedResults.length,
      failedTasks: failedResults.map((f) => f.taskCode),
    });

    const resultText =
      failedResults.length === 0
        ? `*✅ 모든 파트타임 근무 기록이 성공적으로 저장되었습니다!*\n\n*제출된 항목:*\n${uploadResults.map((r, i) => `${i + 1}. ${PROJECT_INFO[r.project]?.name || r.project} - ${r.taskCode}`).join('\n')}\n\n*제출 시간:* ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`
        : `*⚠️ 일부 기록 저장에 실패했습니다.*\n\n*성공:* ${successCount}건\n*실패:* ${failedResults.length}건\n\n*실패 항목:*\n${failedResults.map((f) => `- ${PROJECT_INFO[f.project]?.name || f.project} / ${f.taskCode}`).join('\n')}\n\n잠시 후 다시 시도하거나 관리자에게 문의해주세요.`;

    await ack({
      response_action: 'update',
      view: {
        type: 'modal',
        callback_id: 'worktime_completion_modal',
        title: {
          type: 'plain_text',
          text: failedResults.length === 0 ? '✅ 제출 완료' : '⚠️ 일부 실패',
        },
        close: { type: 'plain_text', text: '닫기' },
        blocks: [
          {
            type: 'section',
            text: { type: 'mrkdwn', text: resultText },
          },
        ],
      },
    });

    // 6. 알림 전송 (ack 이후, 핸들러 리턴 전에 실행)
    if (successCount > 0) {
      const recipients = process.env.TIME_ENTRY_NOTIFICATION_RECIPIENTS?.split(',') || [];

      const notificationText = uploadResults
        .filter((r) => r.success)
        .map((r) => `- *${PROJECT_INFO[r.project]?.name || r.project}* / ${r.taskCode} (${r.startTime}~${r.endTime})`)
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
  } catch (error) {
    debugLog('HANDLER CRITICAL ERROR', error);
    await ack();
  }
};

export { worktimeEntrySubmissionCallback };
