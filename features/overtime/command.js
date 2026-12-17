import sheetsClient from '../../utils/googleSheetsClient.js';
import { OVERTIME_DEADLINE_MESSAGE } from '../shared/deadline.js';
import { WORKING_PLACE_LABELS } from '../shared/project-selection.js';
import { parseMonth, respondWithOvertimeMyHour } from './my-hour.js';

const EMAIL_RE = /^[^\s@<>|]+@[^\s@<>|]+\.[^\s@<>|]+$/;

// 파트타임과 같은 프로젝트 선택 모달을 overtime 모드로 연다 (이후 단계는 private_metadata.mode로 분기)
const buildOvertimeProjectSelectionView = (projects) => ({
  type: 'modal',
  callback_id: 'project_selection_worktime_modal',
  private_metadata: JSON.stringify({ mode: 'overtime' }),
  title: { type: 'plain_text', text: '초과근무 요청' },
  submit: { type: 'plain_text', text: '다음' },
  close: { type: 'plain_text', text: '취소' },
  blocks: [
    {
      type: 'input',
      block_id: 'created_date_block',
      label: { type: 'plain_text', text: '날짜' },
      hint: { type: 'plain_text', text: OVERTIME_DEADLINE_MESSAGE },
      element: {
        type: 'datepicker',
        action_id: 'created_date',
        placeholder: { type: 'plain_text', text: '날짜 선택' },
      },
    },
    {
      type: 'input',
      block_id: 'working_place_block',
      label: { type: 'plain_text', text: '근무 장소' },
      element: {
        type: 'radio_buttons',
        action_id: 'working_place_selection',
        initial_option: { text: { type: 'plain_text', text: WORKING_PLACE_LABELS.remote }, value: 'remote' },
        options: Object.entries(WORKING_PLACE_LABELS).map(([value, label]) => ({
          text: { type: 'plain_text', text: label },
          value,
        })),
      },
    },
    {
      type: 'input',
      block_id: 'project_selection_block',
      label: { type: 'plain_text', text: '진행 프로젝트' },
      element: {
        type: 'multi_static_select',
        action_id: 'selected_projects',
        placeholder: { type: 'plain_text', text: '프로젝트를 선택하세요' },
        max_selected_items: Object.keys(projects).length,
        options: Object.entries(projects).map(([key, info]) => ({
          text: { type: 'plain_text', text: info.name },
          value: key,
        })),
      },
    },
  ],
});

const timeEntryCommandCallback = async ({ ack, body, respond, client, logger }) => {
  try {
    await ack();
    // /request-overtime my-hour [month] [email] (순서 무관, "@" 있으면 email)
    const [sub, ...args] = body.text?.trim().split(/\s+/) ?? [];
    if (sub === 'my-hour') {
      const emails = args.filter((a) => a.includes('@'));
      const monthArgs = args.filter((a) => !a.includes('@'));
      const month = monthArgs[0] ? parseMonth(monthArgs[0]) : undefined;
      const badEmail = emails.length > 1 || (emails[0] && !EMAIL_RE.test(emails[0]));
      if (monthArgs.length > 1 || month === null || badEmail) {
        await respond({
          text: `사용법: /request-overtime my-hour [월] (예: 2026-10 또는 10). 입력: ${args.join(' ')}`,
          response_type: 'ephemeral',
        });
        return;
      }
      const targetEmail = emails[0];
      await respondWithOvertimeMyHour({ userId: body.user_id, targetEmail, month, respond, client, logger });
      return;
    }
    await client.views.open({
      trigger_id: body.trigger_id,
      view: buildOvertimeProjectSelectionView(await sheetsClient.getProjects()),
    });
    logger.info(`Overtime project selection modal opened by user ${body.user_id}`);
  } catch (error) {
    logger.error('Error opening overtime project selection modal:', error);
  }
};

export { buildOvertimeProjectSelectionView, timeEntryCommandCallback };
