import sheetsClient from '../../utils/googleSheetsClient.js';
import debugLog from '../../utils/debugLogger.js';

const worktimeEditCommandCallback = async ({ ack, body, client, logger }) => {
  await ack();

  const userId = body.user_id;
  const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;

  if (!spreadsheetId) {
    logger.error('Missing GOOGLE_SPREADSHEET_ID_WORKTIME');
    return;
  }

  const userInfo = await client.users.info({ user: userId });
  const userEmail = userInfo.user.profile.email || '';
  const userName = userInfo.user.profile.real_name || userInfo.user.name || '';

  const entries = await sheetsClient.getRecentWorktimeEntries(userEmail, spreadsheetId);

  if (entries.length === 0) {
    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal',
        callback_id: 'worktime_edit_empty_modal',
        title: { type: 'plain_text', text: '기록 수정' },
        close: { type: 'plain_text', text: '닫기' },
        blocks: [
          {
            type: 'section',
            text: { type: 'mrkdwn', text: '최근 7일 내 파트타임 기록이 없습니다.' },
          },
        ],
      },
    });
    return;
  }

  const options = entries.map((e, i) => ({
    text: { type: 'plain_text', text: `${e.date}  ${e.taskCode}  ${e.startTime}~${e.endTime}` },
    value: String(i),
  }));

  await client.views.open({
    trigger_id: body.trigger_id,
    view: {
      type: 'modal',
      callback_id: 'worktime_edit_selection_modal',
      title: { type: 'plain_text', text: '기록 수정' },
      submit: { type: 'plain_text', text: '수정하기' },
      close: { type: 'plain_text', text: '취소' },
      private_metadata: JSON.stringify({ entries, userEmail, userName, spreadsheetId }),
      blocks: [
        {
          type: 'section',
          text: { type: 'mrkdwn', text: '수정할 기록을 선택해주세요 (최근 7일).' },
        },
        {
          type: 'input',
          block_id: 'entry_selection_block',
          label: { type: 'plain_text', text: '기록 선택' },
          element: {
            type: 'static_select',
            action_id: 'selected_entry',
            placeholder: { type: 'plain_text', text: '기록 선택' },
            options,
          },
        },
      ],
    },
  });

  debugLog('worktime-edit modal opened', { userEmail, entryCount: entries.length });
};

export { worktimeEditCommandCallback };
