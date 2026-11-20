import { WORKING_PLACE_LABELS } from '../views/project-selection-worktime.js';
import sheetsClient from '../../utils/googleSheetsClient.js';
import { OVERTIME_DEADLINE_MESSAGE } from '../../utils/overtimeDeadline.js';
import { parseMonth, respondWithOvertimeMyHour } from './overtime-my-hour.js';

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
      const targetEmail = args.find((a) => a.includes('@'));
      const monthArg = args.find((a) => !a.includes('@'));
      const month = monthArg ? parseMonth(monthArg) : undefined;
      if (month === null) {
        await respond({ text: `월 형식이 올바르지 않습니다: ${monthArg} (예: 2026-10 또는 10)`, response_type: 'ephemeral' });
        return;
      }
      await respondWithOvertimeMyHour({ userId: body.user_id, targetEmail, month, respond, client, logger });
      return;
    }
    await client.views.open({ trigger_id: body.trigger_id, view: buildOvertimeProjectSelectionView(await sheetsClient.getProjects()) });
    logger.info(`Overtime project selection modal opened by user ${body.user_id}`);
  } catch (error) {
    logger.error('Error opening overtime project selection modal:', error);
  }
};

export { timeEntryCommandCallback, buildOvertimeProjectSelectionView };
