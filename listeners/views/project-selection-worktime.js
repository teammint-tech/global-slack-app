import sheetsClient from "../../utils/googleSheetsClient.js";
import { createWorktimeEntryView } from "./view-utils.js";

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
  globalTeam: {
    code: "MTX2501440",
    name: "GlobalTeam",
    displayName: "MTX_팀민트_글로벌팀_2501",
    taskCodeColumn: "globalTeam",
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

    const workingPlaceLabel =
      WORKING_PLACE_LABELS[workingPlace] || workingPlace;

    // Build task code selection blocks for each selected project
    const taskCodeBlocks = [];

    selectedProjects.forEach((project, index) => {
      // Skip task code selection for GlobalTeam
      if (project.value === "globalTeam") {
        return;
      }

      const projectInfo = PROJECT_INFO[project.value];
      const projectTaskCodePairs = taskCodes[projectInfo.taskCodeColumn] || [];
      const options = projectTaskCodePairs.map((code) => ({
        text: { type: "plain_text", text: code },
        value: code,
      }));

      if (index > 0) {
        taskCodeBlocks.push({
          type: "divider",
        });
      }

      taskCodeBlocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${projectInfo.displayName}*`,
        },
      });

      taskCodeBlocks.push({
        type: "input",
        block_id: `task_codes_${project.value}`,
        label: {
          type: "plain_text",
          text: "작업 코드",
        },
        element: {
          type: "multi_static_select",
          action_id: "task_codes",
          placeholder: {
            type: "plain_text",
            text: "Select task codes for this project",
          },
          options:
            options.length > 0
              ? options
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
      });
    });

    // If no task code blocks were created, it means only "GlobalTeam" was selected (or projects that don't need task codes)
    if (taskCodeBlocks.length === 0) {
      const projectTaskCodePairs = selectedProjects.map((p) => ({
        project: p.value,
        taskCode: "General",
      }));

      await ack({
        response_action: "update",
        view: createWorktimeEntryView({
          projectTaskCodePairs,
          currentPairIndex: 0,
          createdDate,
          userEmail,
          userName,
          workingPlace,
        }),
      });
      logger.info(
        `Directly opened time entry modal for projects ${selectedProjects.map((p) => p.value).join(", ")} by user ${userId}`,
      );
      return;
    }

    // Acknowledge with update response to open task code selection modal
    await ack({
      response_action: "update",
      view: {
        type: "modal",
        callback_id: "task_code_selection_modal",
        title: {
          type: "plain_text",
          text: "작업 코드 선택",
        },
        submit: {
          type: "plain_text",
          text: "다음",
        },
        close: {
          type: "plain_text",
          text: "취소",
        },
        private_metadata: JSON.stringify({
          selectedProjects: selectedProjects.map((p) => p.value),
          createdDate,
          userEmail,
          userName,
          workingPlace,
        }),
        blocks: taskCodeBlocks,
      },
    });

    logger.info(
      `Task code selection modal opened for projects ${selectedProjects.map((p) => p.value).join(", ")} by user ${userId}`,
    );
  } catch (error) {
    logger.error("Error handling project selection for worktime:", error);
    await ack();
  }
};

export { projectSelectionWorktimeCallback, PROJECT_INFO, WORKING_PLACE_LABELS };
