import sheetsClient from "../../utils/googleSheetsClient.js";
import {
  PROJECT_INFO,
  WORKING_PLACE_LABELS,
} from "./project-selection-worktime.js";

const worktimeEntrySubmissionCallback = async ({
  ack,
  view,
  body,
  client,
  logger,
}) => {
  try {
    // Parse metadata first to get current project index
    const metadata = view.private_metadata
      ? JSON.parse(view.private_metadata)
      : {};
    const {
      selectedProjects = [],
      currentProjectIndex = 0,
      createdDate,
      userEmail,
      userName,
      workingPlace,
      taskCodes = { craver: [], lg: [], encar: [] }, // Task codes from metadata
    } = metadata;

    // Extract form values using dynamic block IDs (with fallback for first project)
    const formValues = view.state.values;
    const timeStartBlockId = `time_start_block_${currentProjectIndex}`;
    const timeEndBlockId = `time_end_block_${currentProjectIndex}`;
    const reasonBlockId = `reason_block_${currentProjectIndex}`;
    const taskCodeBlockId = `task_code_block_${currentProjectIndex}`;

    const timeStart = (
      formValues[timeStartBlockId] || formValues.time_start_block
    )?.time_start?.selected_time;
    const timeEnd = (formValues[timeEndBlockId] || formValues.time_end_block)
      ?.time_end?.selected_time;
    const reason = (formValues[reasonBlockId] || formValues.reason_block)
      ?.reason?.value;
    const taskCodeSelection = (
      formValues[taskCodeBlockId] || formValues.task_code_block
    )?.task_code?.selected_options;
    const taskCode = taskCodeSelection
      ? taskCodeSelection.map((opt) => opt.value).join(", ")
      : "";

    logger.info("Parsed metadata:", {
      selectedProjects,
      currentProjectIndex,
      totalProjects: selectedProjects.length,
      workingPlace,
      createdDate,
    });

    // Get current project and working place label
    const currentProject = selectedProjects[currentProjectIndex];
    const projectInfo = PROJECT_INFO[currentProject];
    const workingPlaceLabel = workingPlace
      ? WORKING_PLACE_LABELS[workingPlace] || workingPlace
      : "N/A";

    logger.info("Working place info:", {
      workingPlace,
      workingPlaceLabel,
    });

    // Get user information (fallback if not in metadata)
    const userId = body.user.id;
    let finalUserEmail = userEmail;
    let finalUserName = userName;

    if (!finalUserEmail || !finalUserName) {
      const userInfo = await client.users.info({ user: userId });
      finalUserEmail = userInfo.user.profile.email || "N/A";
      finalUserName =
        userInfo.user.profile.real_name || userInfo.user.name || "N/A";
    }

    // Log the data
    logger.info("Worktime Entry Submission:", {
      user_id: userId,
      user_name: finalUserName,
      user_email: finalUserEmail,
      project_code: currentProject,
      project_name: projectInfo?.name,
      created_date: createdDate,
      working_place: workingPlaceLabel,
      time_start: timeStart,
      time_end: timeEnd,
      reason: reason,
    });

    // Prepare worktime data for Google Sheets
    const worktimeData = {
      date: createdDate,
      email: finalUserEmail,
      name: finalUserName,
      project: projectInfo?.name || currentProject, // Simple name (Craver, LG전자, Encar)
      projectCode: projectInfo?.code || currentProject,
      projectName:
        projectInfo?.displayName || projectInfo?.name || currentProject,
      taskCode: taskCode || "N/A", // Add task code
      startTime: timeStart,
      endTime: timeEnd,
      workingFormat: workingPlaceLabel,
      reason: reason,
    };

    logger.info("Preparing to write to Google Sheets:", worktimeData);

    // Write to Google Sheets
    try {
      const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;
      const tabName = "Worktime ver2";

      if (!spreadsheetId) {
        throw new Error(
          "GOOGLE_SPREADSHEET_ID_WORKTIME is not configured in environment variables",
        );
      }

      await sheetsClient.appendTimeRecord(worktimeData, spreadsheetId, tabName);
      logger.info("Worktime record saved to Google Sheets successfully");

      // Send notifications to configured recipients
      const recipients =
        process.env.TIME_ENTRY_NOTIFICATION_RECIPIENTS?.split(",") || [];

      for (const recipientId of recipients) {
        try {
          await client.chat.postMessage({
            channel: recipientId.trim(),
            text: `새로운 파트타임 근무 기록이 접수되었습니다`,
            blocks: [
              {
                type: "section",
                text: {
                  type: "mrkdwn",
                  text: `*⏰ 새로운 파트타임 근무 기록*\n\n*신청자:* ${finalUserName}\n*이메일:* ${finalUserEmail}\n*프로젝트:* ${projectInfo?.displayName || projectInfo?.name || currentProject}\n*Task Code:* ${taskCode || "N/A"}\n*날짜:* ${createdDate}\n*근무 장소:* ${workingPlaceLabel}\n*시작 시간:* ${timeStart}\n*종료 시간:* ${timeEnd}\n*진행 업무:*\n${reason}`,
                },
              },
            ],
          });
          logger.info(`Worktime notification sent to ${recipientId}`);
        } catch (dmError) {
          logger.error(`Failed to send DM to ${recipientId}:`, dmError);
          // Don't fail the submission if notification fails
        }
      }

      // Check if there are more projects to process
      const nextProjectIndex = currentProjectIndex + 1;

      logger.info("Checking for more projects:", {
        currentProjectIndex,
        nextProjectIndex,
        totalProjects: selectedProjects.length,
        hasMoreProjects: nextProjectIndex < selectedProjects.length,
      });

      if (nextProjectIndex < selectedProjects.length) {
        // Open modal for next project
        const nextProject = selectedProjects[nextProjectIndex];
        const nextProjectInfo = PROJECT_INFO[nextProject];

        logger.info(
          `Opening modal for next project: ${nextProject} (${nextProjectIndex + 1}/${selectedProjects.length})`,
        );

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
              selectedProjects,
              currentProjectIndex: nextProjectIndex,
              createdDate,
              userEmail: finalUserEmail,
              userName: finalUserName,
              workingPlace,
              taskCodes: taskCodes, // Pass task codes to next modal
            }),
            blocks: [
              {
                type: "section",
                text: {
                  type: "mrkdwn",
                  text: `*프로젝트:* ${nextProjectInfo.displayName || nextProjectInfo.name}\n*날짜:* ${createdDate}\n*근무 장소:* ${workingPlaceLabel}`,
                },
              },
              {
                type: "divider",
              },
              {
                type: "input",
                block_id: `task_code_block_${nextProjectIndex}`,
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
                  options: (() => {
                    const nextProjectTaskCodes =
                      taskCodes[nextProjectInfo.taskCodeColumn] || [];
                    const options = nextProjectTaskCodes.map((code) => ({
                      text: { type: "plain_text", text: code },
                      value: code,
                    }));
                    return options.length > 0
                      ? options
                      : [
                          {
                            text: {
                              type: "plain_text",
                              text: "No task codes available",
                            },
                            value: "none",
                          },
                        ];
                  })(),
                },
              },
              {
                type: "input",
                block_id: `time_start_block_${nextProjectIndex}`,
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
                block_id: `time_end_block_${nextProjectIndex}`,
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
                block_id: `reason_block_${nextProjectIndex}`,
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

        logger.info(`Opened modal for next project: ${nextProject}`);
      } else {
        // All projects processed - show confirmation modal
        logger.info("All projects processed. Showing confirmation modal.");

        // Show confirmation modal
        await ack({
          response_action: "update",
          view: {
            type: "modal",
            callback_id: "worktime_completion_modal",
            title: {
              type: "plain_text",
              text: "✅ 제출 완료",
            },
            close: {
              type: "plain_text",
              text: "닫기",
            },
            blocks: [
              {
                type: "section",
                text: {
                  type: "mrkdwn",
                  text: `*✅ 모든 프로젝트의 파트타임 근무 기록이 성공적으로 제출되었습니다!*\n\n*제출된 프로젝트:*\n${selectedProjects.map((p, i) => `${i + 1}. ${PROJECT_INFO[p]?.name || p}`).join("\n")}\n\n*제출 시간:* ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}`,
                },
              },
            ],
          },
        });

        logger.info("Confirmation modal displayed to user");

        // Also send a DM for permanent record
        try {
          await client.chat.postMessage({
            channel: userId,
            text: "✅ 파트타임 근무 기록 완료",
            blocks: [
              {
                type: "section",
                text: {
                  type: "mrkdwn",
                  text: `*✅ 모든 프로젝트의 파트타임 근무 기록이 성공적으로 제출되었습니다!*\n\n*제출된 프로젝트:*\n${selectedProjects.map((p, i) => `${i + 1}. ${PROJECT_INFO[p]?.name || p}`).join("\n")}\n\n*제출 시간:* ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}`,
                },
              },
            ],
          });
          logger.info("Success DM sent to user");
        } catch (dmError) {
          logger.error("Failed to send success DM:", dmError);
        }
      }
    } catch (sheetsError) {
      logger.error("Failed to save to Google Sheets:", sheetsError);

      // Show error in modal
      await ack({
        response_action: "update",
        view: {
          type: "modal",
          title: {
            type: "plain_text",
            text: "❌ 오류",
          },
          blocks: [
            {
              type: "section",
              text: {
                type: "mrkdwn",
                text: "*파트타임 근무 기록 중 오류가 발생했습니다.*\n\n다시 시도하거나 관리자에게 문의하세요.",
              },
            },
          ],
        },
      });
    }
  } catch (error) {
    logger.error("Error handling worktime entry submission:", error);
    // Fallback acknowledgment in case of error
    await ack();
  }
};

export { worktimeEntrySubmissionCallback };
