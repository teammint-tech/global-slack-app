import debugLog from '../../utils/debugLogger.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { WORKTIME_TAB } from '../../utils/sheets/constants.js';
import { WORKING_PLACE_LABELS } from '../shared/project-selection.js';

const worktimeEditSubmissionCallback = async ({ ack, view, body, client }) => {
  const { entry, userEmail, userName, spreadsheetId } = JSON.parse(view.private_metadata || '{}');
  const formValues = view.state.values;

  const newStartTime = formValues.time_start_block.time_start.selected_time;
  const newEndTime = formValues.time_end_block.time_end.selected_time;
  const newReason = formValues.reason_block?.reason?.value || entry.reason;

  const userId = body.user.id;

  // Find the row index in the sheet using the original entry's composite key
  const rowIndex = await sheetsClient.findWorktimeRowIndex(
    userEmail,
    entry.date,
    entry.taskCode,
    entry.startTime,
    spreadsheetId,
  );

  if (rowIndex === -1) {
    await ack({
      response_action: 'errors',
      errors: { time_end_block: '원본 기록을 찾을 수 없습니다. 이미 수정되었거나 삭제된 기록일 수 있습니다.' },
    });
    return;
  }

  await ack();

  const tabName = WORKTIME_TAB;
  const updatedEntry = {
    date: entry.date,
    email: userEmail,
    name: userName,
    project: entry.project || '',
    projectCode: entry.projectCode || '',
    projectName: entry.projectName || '',
    taskCode: entry.taskCode,
    startTime: newStartTime,
    endTime: newEndTime,
    workingFormat: entry.workingFormat || 'N/A',
    reason: newReason,
  };

  try {
    await sheetsClient.updateTimeRecord(rowIndex, updatedEntry, spreadsheetId, tabName);
    debugLog('Edit SUCCESS', { rowIndex, taskCode: entry.taskCode });
  } catch (err) {
    debugLog('Edit FAILED', err);
    await client.chat.postMessage({
      channel: userId,
      text: `기록 수정에 실패했습니다 (${entry.taskCode}). 관리자에게 문의해주세요.`,
    });
    return;
  }

  await client.chat.postMessage({
    channel: userId,
    text: `*:확인1: 기록이 수정되었습니다.*\n*날짜:* ${entry.date}  *작업 코드:* ${entry.taskCode}\n*시간:* ${newStartTime} ~ ${newEndTime}`,
  });
};

export { worktimeEditSubmissionCallback };
