/**
 * Handler for task code selection modal submission
 * Creates an array of project-task_code pairs and opens time entry modals for each
 */
const taskCodeSelectionCallback = async ({
  ack,
  view,
  body,
  client,
  logger,
}) => {
  try {
    const formValues = view.state.values;
    const metadata = JSON.parse(view.private_metadata);

    const {
      selectedProjects = [],
      createdDate,
      userEmail,
      userName,
      workingPlace,
    } = metadata;

    // Extract task codes for each project
    const projectTaskCodePairs = [];

    selectedProjects.forEach((projectKey) => {
      const blockId = `task_codes_${projectKey}`;
      const selectedTaskCodes =
        formValues[blockId]?.task_codes?.selected_options || [];

      selectedTaskCodes.forEach((taskCodeOption) => {
        projectTaskCodePairs.push({
          project: projectKey,
          taskCode: taskCodeOption.value,
        });
      });
    });

    logger.info("Project-task code pairs:", projectTaskCodePairs);

    if (projectTaskCodePairs.length === 0) {
      // No task codes selected, acknowledge and close
      await ack({
        response_action: "errors",
        errors: {
          [`task_codes_${selectedProjects[0]}`]:
            "Please select at least one task code",
        },
      });
      return;
    }

    // Acknowledge and close the task code selection modal
    await ack({
      response_action: "clear",
    });

    // Open time entry modal for the first project-task code pair
    const userId = body.user.id;
    const firstPair = projectTaskCodePairs[0];

    const PROJECT_INFO = {
      craver: {
        code: "MTM2601320",
        name: "Craver",
        displayName: "MTM_크레이버코퍼레이션_SKIN1004_2601",
      },
      lg: {
        code: "MTN2511221",
        name: "LG전자",
        displayName: "THM_엘지전자_LG전자소셜_2511",
      },
      encar: {
        code: "MTM2501940",
        name: "Encar",
        displayName: "MTM_엔카닷컴_엔카_2501",
      },
    };

    const WORKING_PLACE_LABELS = {
      remote: "재택 근무",
      office: "사무실 근무",
    };

    const projectInfo = PROJECT_INFO[firstPair.project];
    const workingPlaceLabel =
      WORKING_PLACE_LABELS[workingPlace] || workingPlace;

    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: "modal",
        callback_id: "worktime_entry_modal",
        title: {
          type: "plain_text",
          text: "파트타임 근무 기록",
        },
        submit: {
          type: "plain_text",
          text: "제출",
        },
        close: {
          type: "plain_text",
          text: "취소",
        },
        private_metadata: JSON.stringify({
          projectTaskCodePairs,
          currentPairIndex: 0,
          createdDate,
          userEmail,
          userName,
          workingPlace,
        }),
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*프로젝트:* ${projectInfo.displayName}\\n*Task Code:* ${firstPair.taskCode}\\n*날짜:* ${createdDate}\\n*근무 장소:* ${workingPlaceLabel}`,
            },
          },
          {
            type: "divider",
          },
          {
            type: "input",
            block_id: "time_start_block",
            label: {
              type: "plain_text",
              text: "시작 시간",
            },
            element: {
              type: "timepicker",
              action_id: "time_start",
              placeholder: {
                type: "plain_text",
                text: "시간 선택",
              },
            },
          },
          {
            type: "input",
            block_id: "time_end_block",
            label: {
              type: "plain_text",
              text: "종료 시간",
            },
            element: {
              type: "timepicker",
              action_id: "time_end",
              placeholder: {
                type: "plain_text",
                text: "시간 선택",
              },
            },
          },
          {
            type: "input",
            block_id: "reason_block",
            optional: true,
            label: {
              type: "plain_text",
              text: "진행 업무",
            },
            element: {
              type: "plain_text_input",
              action_id: "reason",
              multiline: true,
              placeholder: {
                type: "plain_text",
                text: "오늘 진행한 업무 리스트를 간략하게 작성해주세요.",
              },
            },
          },
        ],
      },
    });

    logger.info(
      `Time entry modal opened for ${firstPair.project} - ${firstPair.taskCode}`,
    );
  } catch (error) {
    logger.error("Error handling task code selection:", error);
  }
};

export { taskCodeSelectionCallback };
