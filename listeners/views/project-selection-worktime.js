// 프로젝트 매핑 정보
const PROJECT_INFO = {
  MTM2503360: { code: 'MTM2503360', name: 'MTM*크레이버코퍼레이션_SKIN1004_2503' },
  MTN2501651: { code: 'MTN2501651', name: 'SOM*엘지전자*LG전자YT_2501' },
  MTM2501940: { code: 'MTM2501940', name: 'MTM*엔카닷컴_엔카_2501' },
};

const projectSelectionWorktimeCallback = async ({ ack, view, body, client, logger }) => {
  try {
    // Extract selected projects
    const formValues = view.state.values;
    const selectedProjects = formValues.project_selection_block.selected_projects.selected_options;

    if (!selectedProjects || selectedProjects.length === 0) {
      // Show error if no projects selected
      await ack({
        response_action: 'errors',
        errors: {
          project_selection_block: '최소 1개의 프로젝트를 선택해주세요',
        },
      });
      return;
    }

    // Get user information
    const userId = body.user.id;
    const userInfo = await client.users.info({ user: userId });
    const userEmail = userInfo.user.profile.email || 'N/A';
    const userName = userInfo.user.profile.real_name || userInfo.user.name || 'N/A';

    // Open time entry modal for the first project
    const firstProject = selectedProjects[0].value;
    const projectInfo = PROJECT_INFO[firstProject];

    // Acknowledge with push response to open the next modal
    await ack({
      response_action: 'push',
      view: {
        type: 'modal',
        callback_id: 'worktime_entry_modal',
        title: {
          type: 'plain_text',
          text: '파트타임 근무 기록',
        },
        submit: {
          type: 'plain_text',
          text: '제출',
        },
        close: {
          type: 'plain_text',
          text: '취소',
        },
        private_metadata: JSON.stringify({
          selectedProjects: selectedProjects.map((p) => p.value),
          currentProjectIndex: 0,
          userEmail,
          userName,
        }),
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*프로젝트:* ${projectInfo.name}`,
            },
          },
          {
            type: 'divider',
          },
          {
            type: 'input',
            block_id: 'created_date_block',
            label: {
              type: 'plain_text',
              text: '날짜',
            },
            element: {
              type: 'datepicker',
              action_id: 'created_date',
              placeholder: {
                type: 'plain_text',
                text: '날짜 선택',
              },
            },
          },
          {
            type: 'input',
            block_id: 'time_start_block',
            label: {
              type: 'plain_text',
              text: '시작 시간',
            },
            element: {
              type: 'timepicker',
              action_id: 'time_start',
              placeholder: {
                type: 'plain_text',
                text: '시간 선택',
              },
            },
          },
          {
            type: 'input',
            block_id: 'time_end_block',
            label: {
              type: 'plain_text',
              text: '종료 시간',
            },
            element: {
              type: 'timepicker',
              action_id: 'time_end',
              placeholder: {
                type: 'plain_text',
                text: '시간 선택',
              },
            },
          },
          {
            type: 'input',
            block_id: 'reason_block',
            label: {
              type: 'plain_text',
              text: '진행 업무',
            },
            element: {
              type: 'plain_text_input',
              action_id: 'reason',
              multiline: true,
              placeholder: {
                type: 'plain_text',
                text: '오늘 진행한 업무 리스트를 간략하게 작성해주세요.',
              },
            },
          },
        ],
      },
    });

    logger.info(`Worktime entry modal opened for project ${firstProject} by user ${userId}`);
  } catch (error) {
    logger.error('Error handling project selection for worktime:', error);
    await ack();
  }
};

export { projectSelectionWorktimeCallback, PROJECT_INFO };
