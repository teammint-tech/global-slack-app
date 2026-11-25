import { createWorktimeEntryView } from "./view-utils.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import {
  isWithinOvertimeDeadline,
  OVERTIME_DEADLINE_MESSAGE,
} from "../../utils/overtimeDeadline.js";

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
    // /request-overtime에서 열린 경우 mode === "overtime"
    const { mode } = JSON.parse(view.private_metadata || "{}");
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

    if (mode === "overtime" && !isWithinOvertimeDeadline(createdDate)) {
      errors.created_date_block = OVERTIME_DEADLINE_MESSAGE;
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

    // 프로젝트 목록 + 작업 코드 (작업 코드가 없는 프로젝트는 선택 단계 생략)
    const projects = await sheetsClient.getProjects();
    const taskCodes = await sheetsClient.getTaskCodes(Object.keys(projects));

    const workingPlaceLabel =
      WORKING_PLACE_LABELS[workingPlace] || workingPlace;

    // Build task code selection blocks for each selected project
    const taskCodeBlocks = [];

    selectedProjects.forEach((project) => {
      const projectInfo = projects[project.value];
      const options = (taskCodes[project.value] || []).map((code) => ({
        text: { type: "plain_text", text: code },
        value: code,
      }));
      if (!projectInfo || options.length === 0) return;

      if (taskCodeBlocks.length > 0) {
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
        hint: {
          type: "plain_text",
          text: "여러 개를 선택하면 다음 화면에서 작업 코드마다 시간을 하나씩 차례로 입력합니다.",
        },
        element: {
          type: "multi_static_select",
          action_id: "task_codes",
          placeholder: {
            type: "plain_text",
            text: "Select task codes for this project",
          },
          options,
        },
      });
    });

    // If no task code blocks were created, none of the selected projects have task codes (e.g. GlobalTeam)
    if (taskCodeBlocks.length === 0) {
      const projectTaskCodePairs = selectedProjects.map((p) => ({
        project: p.value,
        taskCode: "",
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
          mode,
          projects,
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
          mode,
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

export { projectSelectionWorktimeCallback, WORKING_PLACE_LABELS };
