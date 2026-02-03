import sheetsClient from "../../utils/googleSheetsClient.js";

// 프로젝트 매핑 정보
const PROJECT_INFO = {
  craver: {
    code: "MTM2601320",
    name: "Craver",
    displayName: "MTM_크레이버코퍼레이션_SKIN1004_2601",
    taskCodeColumn: "craver",
  },
  lg: {
    code: "MTN2511221",
    name: "LG전자",
    displayName: "THM_엘지전자_LG전자소셜_2511",
    taskCodeColumn: "lg",
  },
  encar: {
    code: "MTM2501940",
    name: "Encar",
    displayName: "MTM_엔카닷컴_엔카_2501",
    taskCodeColumn: "encar",
  },
};

// 근무 장소 라벨 매핑
const WORKING_PLACE_LABELS = {
  remote: "재택 근무",
  office: "사무실 근무",
};

const projectSelectionWorktimeCallback = async ({
  ack,
  view,
  body,
  client,
  logger,
}) => {
  try {
    // Extract selected projects, date, and working place
    const formValues = view.state.values;
    const selectedProjects =
      formValues.project_selection_block.selected_projects.selected_options;
    const createdDate =
      formValues.created_date_block.created_date.selected_date;

    // Working place is optional (only in shortcut, not in command)
    const workingPlaceBlock = formValues.working_place_block;
    const workingPlaceSelection = workingPlaceBlock
      ? workingPlaceBlock.working_place_selection.selected_option
      : null;
    const workingPlace = workingPlaceSelection
      ? workingPlaceSelection.value
      : null;

    // Validation
    const errors = {};

    if (!selectedProjects || selectedProjects.length === 0) {
      errors.project_selection_block = "최소 1개의 프로젝트를 선택해주세요";
    }

    // Only validate working place if the field exists in the modal
    if (workingPlaceBlock && !workingPlace) {
      errors.working_place_block = "근무 장소를 선택해주세요";
    }

    if (Object.keys(errors).length > 0) {
      await ack({
        response_action: "errors",
        errors,
      });
      return;
    }

    // Get user information
    const userId = body.user.id;
    const userInfo = await client.users.info({ user: userId });
    const userEmail = userInfo.user.profile.email || "N/A";
    const userName =
      userInfo.user.profile.real_name || userInfo.user.name || "N/A";

    // Fetch task codes from Google Sheets
    let taskCodes = { craver: [], lg: [], encar: [] };
    try {
      taskCodes = await sheetsClient.getTaskCodes();
      logger.info("Task codes fetched successfully");
    } catch (error) {
      logger.error("Failed to fetch task codes:", error);
      // Continue with empty task codes - will show empty dropdown
    }

    // Open time entry modal for the first project
    const firstProject = selectedProjects[0].value;
    const projectInfo = PROJECT_INFO[firstProject];
    const workingPlaceLabel =
      WORKING_PLACE_LABELS[workingPlace] || workingPlace;

    // Get task codes for the current project
    const projectTaskCodes = taskCodes[projectInfo.taskCodeColumn] || [];
    const taskCodeOptions = projectTaskCodes.map((code) => ({
      text: { type: "plain_text", text: code },
      value: code,
    }));

    // Acknowledge with update response to replace the project selection modal
    await ack({
      response_action: "update",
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
          selectedProjects: selectedProjects.map((p) => p.value),
          currentProjectIndex: 0,
          createdDate,
          userEmail,
          userName,
          workingPlace,
          taskCodes: taskCodes, // Store task codes for next modal
        }),
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*프로젝트:* ${projectInfo.name}\n*날짜:* ${createdDate}\n*근무 장소:* ${workingPlaceLabel}`,
            },
          },
          {
            type: "divider",
          },
          {
            type: "input",
            block_id: "task_code_block",
            label: {
              type: "plain_text",
              text: "Task Code",
            },
            element: {
              type: "multi_static_select",
              action_id: "task_code",
              placeholder: {
                type: "plain_text",
                text: "Select task codes",
              },
              options:
                taskCodeOptions.length > 0
                  ? taskCodeOptions
                  : [
                      {
                        text: {
                          type: "plain_text",
                          text: "No task codes available",
                        },
                        value: "none",
                      },
                    ],
            },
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
      `Worktime entry modal opened for project ${firstProject} by user ${userId}`,
    );
  } catch (error) {
    logger.error("Error handling project selection for worktime:", error);
    await ack();
  }
};

export { projectSelectionWorktimeCallback, PROJECT_INFO, WORKING_PLACE_LABELS };
