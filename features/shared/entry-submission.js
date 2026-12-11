import { randomUUID } from 'node:crypto';
import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { worktimeSpreadsheetId } from '../../utils/sheets/constants.js';
import { WORKING_PLACE_LABELS } from './project-selection.js';
import { createWorktimeEntryView } from './view-utils.js';
import { getOverlapError } from './overlap.js';
import { toMinutes } from '../../utils/sheetFormat.js';

// Dedup guard: locks (userId, pairIndex, startTime, endTime) for 3s to block double-clicks
const _inFlight = new Map();
const DEDUPE_TTL_MS = 3000;

const _acquireSubmit = (key) => {
  if (_inFlight.has(key)) return false;
  _inFlight.set(key, true);
  setTimeout(() => _inFlight.delete(key), DEDUPE_TTL_MS);
  return true;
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
      bufferedEntries = [],
      previousEndTime,
      mode,
    } = metadata;
    const isOvertime = mode === 'overtime';

    const currentPairIndex = Number.parseInt(rawPairIndex, 10);
    const formValues = view.state.values;

    // selected_time is null when user leaves the pre-filled initial_time untouched
    const timeStart = formValues.time_start_block?.time_start?.selected_time
      ?? previousEndTime
      ?? "07:30";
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
      const durationMinutes = toMinutes(timeEnd) - toMinutes(timeStart);
      if (durationMinutes <= 0) {
        await ack({
          response_action: 'errors',
          errors: {
            time_end_block: '종료 시간이 시작 시간보다 빠릅니다. 시간을 다시 확인해주세요.',
          },
        });
        return;
      }
    }

    // Guard: block if new time range overlaps an existing entry for the same user+date
    // 초과근무는 파트타임 시트와 비교하지 않고, 이번 신청 내 항목끼리만 겹침 확인
    const spreadsheetId = worktimeSpreadsheetId();
    if (timeStart && timeEnd && (spreadsheetId || isOvertime)) {
      let existingEntries = [];
      if (!isOvertime) {
        const emailForCheck = userEmail || (await client.users.info({ user: userId })).user.profile.email;
        try {
          existingEntries = await sheetsClient.getWorktimeEntriesForDate(emailForCheck, createdDate, spreadsheetId);
        } catch (fetchErr) {
          debugLog('Overlap check fetch failed — blocking submission', fetchErr);
          await ack({
            response_action: 'errors',
            errors: {
              time_end_block: '기존 기록을 확인하는 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
            },
          });
          return;
        }
      }
      const overlapError = getOverlapError({
        savedEntries: existingEntries,
        bufferedEntries,
        timeStart,
        timeEnd,
        createdDate,
      });
      if (overlapError) {
        await ack({ response_action: 'errors', errors: { time_end_block: overlapError } });
        return;
      }
    }

    // 사용자 정보 없으면 Slack에서 가져오기
    if (!userEmail || !userName) {
      debugLog('Fetching user info from Slack', { userId });
      const userInfo = await client.users.info({ user: userId });
      userEmail = userInfo.user.profile.email || 'N/A';
      userName = userInfo.user.profile.real_name || userInfo.user.name || 'N/A';
    }

    const currentPair = projectTaskCodePairs[currentPairIndex];
    if (!currentPair) throw new Error(`Invalid pair index ${currentPairIndex}`);

    const projects = await sheetsClient.getProjects();
    const projectInfo = projects[currentPair.project];
    const workingPlaceLabel = workingPlace ? WORKING_PLACE_LABELS[workingPlace] || workingPlace : 'N/A';

    // Buffer the entry — upload happens only after confirmation
    bufferedEntries.push({
      date: createdDate,
      email: userEmail,
      name: userName,
      project: projectInfo?.name || currentPair.project,
      projectKey: currentPair.project,
      projectCode: projectInfo?.code || currentPair.project,
      projectName: projectInfo?.displayName || projectInfo?.name || currentPair.project,
      taskCode: currentPair.taskCode,
      startTime: timeStart,
      endTime: timeEnd,
      workingFormat: workingPlaceLabel,
      reason: reason,
    });

    const nextPairIndex = currentPairIndex + 1;
    const isLastPair = nextPairIndex >= projectTaskCodePairs.length;

    if (!isLastPair) {
      await ack({
        response_action: 'update',
        view: createWorktimeEntryView({
          projectTaskCodePairs,
          currentPairIndex: nextPairIndex,
          createdDate,
          userEmail,
          userName,
          workingPlace,
          bufferedEntries,
          previousEndTime: timeEnd,
          mode,
          projects,
        }),
      });
      return;
    }

    // All pairs collected — show confirmation modal
    const summaryLines = bufferedEntries.map((e, i) =>
      `${i + 1}. *${e.project}* / ${e.taskCode}  ${e.startTime} ~ ${e.endTime}`
    ).join('\n');

    await ack({
      response_action: 'update',
      view: {
        type: 'modal',
        callback_id: isOvertime ? 'overtime_confirmation_modal' : 'worktime_confirmation_modal',
        title: { type: 'plain_text', text: '제출 내용 확인' },
        submit: { type: 'plain_text', text: '확인 후 제출' },
        close: { type: 'plain_text', text: '취소' },
        // requestId: 초과근무 신청 ID, 이 확인 창에서 다시 제출해도 같은 값 (중복 제출 확인용)
        private_metadata: JSON.stringify({
          bufferedEntries,
          userEmail,
          userName,
          createdDate,
          spreadsheetId,
          ...(isOvertime && { requestId: randomUUID().slice(0, 8) }),
        }),
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `아래 내용을 확인 후 제출해주세요.\n\n*날짜:* ${createdDate}\n*근무자:* ${userName}\n*이메일:* ${userEmail}\n\n${summaryLines}`,
            },
          },
          {
            type: 'context',
            elements: [{ type: 'mrkdwn', text: '취소 시 모든 항목이 저장되지 않습니다.' }],
          },
        ],
      },
    });
  } catch (error) {
    debugLog('HANDLER CRITICAL ERROR', error);
    await ack();
  }
};

export { worktimeEntrySubmissionCallback };
