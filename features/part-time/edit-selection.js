import debugLog from '../../utils/debugLogger.js';

// Convert sheet Korean time format "오전 H:MM:SS" / "오후 H:MM:SS" to "HH:MM" for Slack timepicker
const _toSlackTime = (t) => {
  if (!t) return '00:00';
  const koMatch = t.match(/^(오전|오후)\s+(\d{1,2}):(\d{2})/);
  if (koMatch) {
    const isPm = koMatch[1] === '오후';
    let h = Number(koMatch[2]);
    const min = Number(koMatch[3]);
    if (isPm && h !== 12) h += 12;
    if (!isPm && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  return t.substring(0, 5); // already HH:MM
};

const worktimeEditSelectionCallback = async ({ ack, view }) => {
  const { entries, userEmail, userName, spreadsheetId } = JSON.parse(view.private_metadata || '{}');
  const selectedIndex = Number(view.state.values.entry_selection_block.selected_entry.selected_option.value);
  const entry = entries[selectedIndex];

  if (!entry) {
    await ack({ response_action: 'errors', errors: { entry_selection_block: '선택한 기록을 찾을 수 없습니다.' } });
    return;
  }

  debugLog('worktime-edit-selection: entry selected', entry);

  await ack({
    response_action: 'update',
    view: {
      type: 'modal',
      callback_id: 'worktime_edit_submission_modal',
      title: { type: 'plain_text', text: '기록 수정' },
      submit: { type: 'plain_text', text: '수정 완료' },
      close: { type: 'plain_text', text: '취소' },
      private_metadata: JSON.stringify({ entry, userEmail, userName, spreadsheetId }),
      blocks: [
        {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*날짜:*\n${entry.date}` },
            { type: 'mrkdwn', text: `*프로젝트:*\n${entry.projectName || entry.project || '-'}` },
            { type: 'mrkdwn', text: `*프로젝트 코드:*\n${entry.projectCode || '-'}` },
            { type: 'mrkdwn', text: `*작업 코드:*\n${entry.taskCode}` },
          ],
        },
        { type: 'divider' },
        {
          type: 'input',
          block_id: 'time_start_block',
          label: { type: 'plain_text', text: '시작 시간' },
          element: {
            type: 'timepicker',
            action_id: 'time_start',
            initial_time: _toSlackTime(entry.startTime),
          },
        },
        {
          type: 'input',
          block_id: 'time_end_block',
          label: { type: 'plain_text', text: '종료 시간' },
          element: {
            type: 'timepicker',
            action_id: 'time_end',
            initial_time: _toSlackTime(entry.endTime),
          },
        },
        {
          type: 'input',
          block_id: 'reason_block',
          optional: true,
          label: { type: 'plain_text', text: '진행 업무' },
          element: {
            type: 'plain_text_input',
            action_id: 'reason',
            multiline: true,
            initial_value: entry.reason || '',
          },
        },
        {
          type: 'context',
          elements: [{ type: 'mrkdwn', text: ':꾸벅곰: Slack 언어를 한국어로 설정하면 24시간제로 표시됩니다.' }],
        },
      ],
    },
  });
};

export { worktimeEditSelectionCallback };
