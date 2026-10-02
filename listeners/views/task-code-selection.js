import { WORKING_PLACE_LABELS } from "./project-selection-worktime.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import { createWorktimeEntryView } from "./view-utils.js";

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
      mode,
    } = metadata;

    // Extract task codes for each project
    const projectTaskCodePairs = [];

    selectedProjects.forEach((projectKey) => {
      const blockId = `task_codes_${projectKey}`;
      // 작업 코드가 없어 선택 블록이 없는 프로젝트 (e.g. GlobalTeam)
      if (!formValues[blockId]) {
        projectTaskCodePairs.push({
          project: projectKey,
          taskCode: "",
        });
        return;
      }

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

    // Get first pair info
    const firstPair = projectTaskCodePairs[0];

    const projects = await sheetsClient.getProjects();
    const workingPlaceLabel =
      WORKING_PLACE_LABELS[workingPlace] || workingPlace;

    // Acknowledge and update to time entry modal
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
      `Time entry modal opened for ${firstPair.project} - ${firstPair.taskCode}`,
    );
  } catch (error) {
    logger.error("Error handling task code selection:", error);
  }
};

export { taskCodeSelectionCallback };
