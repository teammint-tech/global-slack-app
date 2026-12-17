// 근무 장소 라벨 매핑
const WORKING_PLACE_LABELS = {
  remote: '재택 근무',
  office: '사무실 근무',
};

/**
 * Creates the modal view for worktime entry submission
 * @param {Object} params
 * @param {Array} params.projectTaskCodePairs - Array of {project, taskCode} objects
 * @param {number} params.currentPairIndex - Index of the current pair being processed
 * @param {string} params.createdDate - Date of the worktime entry
 * @param {string} params.userEmail - User's email
 * @param {string} params.userName - User's name
 * @param {string} params.workingPlace - Working place value (remote/office)
 * @param {Object} params.projects - Project map from sheetsClient.getProjects()
 * @param {string} [params.mode] - "overtime"이면 초과근무 요청용 (사유 필수, 기본 시작 시간 없음)
 * @returns {Object} Slack modal view definition
 */
const createWorktimeEntryView = ({
  projectTaskCodePairs,
  currentPairIndex,
  createdDate,
  userEmail,
  userName,
  workingPlace,
  bufferedEntries = [],
  previousEndTime,
  mode,
  projects,
}) => {
  const isOvertime = mode === 'overtime';
  const currentPair = projectTaskCodePairs[currentPairIndex];
  const projectInfo = projects[currentPair.project] || { name: currentPair.project };
  const workingPlaceLabel = WORKING_PLACE_LABELS[workingPlace] || workingPlace;

  // 작업 코드를 여러 개 고르면 코드마다 이 화면이 차례로 열림 → 진행 단계 표시
  const totalPairs = projectTaskCodePairs.length;
  const isMultiStep = totalPairs > 1;
  const isLastPair = currentPairIndex >= totalPairs - 1;
  const stepLine = isMultiStep
    ? `*작업 코드 ${currentPairIndex + 1}/${totalPairs}* (코드마다 시간을 하나씩 입력합니다)\n`
    : '';
  const upcomingPairs = projectTaskCodePairs.slice(currentPairIndex + 1);
  const upcomingBlocks =
    upcomingPairs.length > 0
      ? [
          {
            type: 'context',
            elements: [
              {
                type: 'mrkdwn',
                text: `*다음에 입력할 작업 코드:*\n${upcomingPairs
                  .map((p) => `• ${p.taskCode || projects[p.project]?.displayName || p.project}`)
                  .join('\n')}`,
              },
            ],
          },
        ]
      : [];

  // 같은 신청에서 앞서 입력한 항목 (시간 겹침 방지용 안내)
  const bufferedBlocks =
    bufferedEntries.length > 0
      ? [
          {
            type: 'context',
            elements: [
              {
                type: 'mrkdwn',
                text: `*이번 신청에 입력한 항목:*\n${bufferedEntries
                  .map((e) => `• ${e.startTime}~${e.endTime}  ${e.taskCode}`)
                  .join('\n')}`,
              },
            ],
          },
        ]
      : [];

  return {
    type: 'modal',
    callback_id: 'worktime_entry_modal',
    title: { type: 'plain_text', text: isOvertime ? '초과근무 요청' : '파트타임 근무 기록' },
    submit: {
      type: 'plain_text',
      text: isLastPair ? '제출' : `다음 (${currentPairIndex + 1}/${totalPairs})`,
    },
    close: { type: 'plain_text', text: '취소' },
    private_metadata: JSON.stringify({
      projectTaskCodePairs,
      currentPairIndex,
      createdDate,
      userEmail,
      userName,
      workingPlace,
      bufferedEntries,
      previousEndTime,
      mode,
    }),
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `${stepLine}◆ *프로젝트:* ${projectInfo.displayName || projectInfo.name}\n# *작업 코드:* ${currentPair.taskCode}\n◷ *날짜:* ${createdDate}\n⌂ *근무 장소:* ${workingPlaceLabel}`,
        },
      },
      ...bufferedBlocks,
      ...upcomingBlocks,
      { type: 'divider' },
      {
        type: 'input',
        block_id: 'time_start_block',
        label: { type: 'plain_text', text: '시작 시간' },
        element: {
          type: 'timepicker',
          action_id: 'time_start',
          ...(isOvertime
            ? previousEndTime && { initial_time: previousEndTime }
            : { initial_time: previousEndTime || '07:30' }),
        },
      },
      {
        type: 'input',
        block_id: 'time_end_block',
        label: { type: 'plain_text', text: '종료 시간' },
        element: {
          type: 'timepicker',
          action_id: 'time_end',
          placeholder: { type: 'plain_text', text: '시간 선택' },
        },
      },
      {
        type: 'input',
        block_id: 'reason_block',
        optional: !isOvertime,
        label: { type: 'plain_text', text: isOvertime ? '사유' : '진행 업무' },
        element: {
          type: 'plain_text_input',
          action_id: 'reason',
          multiline: true,
          placeholder: {
            type: 'plain_text',
            text: isOvertime ? '사유를 작성하세요' : '오늘 진행한 업무 리스트를 간략하게 작성해주세요.',
          },
        },
      },
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: ':꾸벅곰: Slack 언어를 한국어로 설정하면 24시간제로 표시됩니다.',
          },
        ],
      },
    ],
  };
};

export { createWorktimeEntryView, WORKING_PLACE_LABELS };
