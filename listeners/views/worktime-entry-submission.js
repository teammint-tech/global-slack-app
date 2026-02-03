import sheetsClient from "../../utils/googleSheetsClient.js";
import debugLog from "../../utils/debugLogger.js";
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
  console.log("=== WORKTIME SUBMISSION HANDLER TRIGGERED ===");
  try {
    // Parse metadata first to get current pair index
    const metadata = view.private_metadata
      ? JSON.parse(view.private_metadata)
      : {};
    const {
      projectTaskCodePairs = [],
      currentPairIndex: rawPairIndex = 0,
      createdDate,
      userEmail,
      userName,
      workingPlace,
    } = metadata;

    const currentPairIndex = parseInt(rawPairIndex, 10);
    debugLog("Parsed index", { currentPairIndex, rawPairIndex });

    // Extract form values using consistent block IDs
    const formValues = view.state.values;
    const timeStartBlockId = "time_start_block";
    const timeEndBlockId = "time_end_block";
    const reasonBlockId = "reason_block";

    const timeStart = formValues[timeStartBlockId]?.time_start?.selected_time;
    const timeEnd = formValues[timeEndBlockId]?.time_end?.selected_time;
    const reason = formValues[reasonBlockId]?.reason?.value;

    debugLog("Extracted values", { timeStart, timeEnd, reason });

    logger.info("Parsed metadata:", {
      projectTaskCodePairs,
      currentPairIndex,
      totalPairs: projectTaskCodePairs.length,
      workingPlace,
      createdDate,
    });

    // Get current project-task code pair
    const currentPair = projectTaskCodePairs[currentPairIndex];

    if (!currentPair) {
      throw new Error(
        `Invalid pair index ${currentPairIndex} for pairs length ${projectTaskCodePairs.length}`,
      );
    }

    const projectInfo = PROJECT_INFO[currentPair.project];
    const taskCode = currentPair.taskCode;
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
      project: projectInfo?.name || currentPair.project, // Simple name (Craver, LG전자, Encar)
      projectCode: projectInfo?.code || currentPair.project,
      projectName:
        projectInfo?.displayName || projectInfo?.name || currentPair.project,
      taskCode: taskCode,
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
      debugLog("Sheet appended");
      logger.info(
        `Worktime record saved to Google Sheets successfully for ${currentPair.project} - ${taskCode}`,
      );

      // Send notifications to configured recipients
      // Use Promise.all to send efficiently and prevent timeout
      const recipients =
        process.env.TIME_ENTRY_NOTIFICATION_RECIPIENTS?.split(",") || [];

      await Promise.all(
        recipients.map(async (recipientId) => {
          try {
            await client.chat.postMessage({
              channel: recipientId.trim(),
              text: `새로운 파트타임 근무 기록이 접수되었습니다`,
              blocks: [
                {
                  type: "section",
                  text: {
                    type: "mrkdwn",
                    text: `*⏰ 새로운 파트타임 근무 기록*\n\n*신청자:* ${finalUserName}\n*이메일:* ${finalUserEmail}\n*프로젝트:* ${projectInfo?.displayName || projectInfo?.name || currentPair.project}\n*Task Code:* ${taskCode || "N/A"}\n*날짜:* ${createdDate}\n*근무 장소:* ${workingPlaceLabel}\n*시작 시간:* ${timeStart}\n*종료 시간:* ${timeEnd}\n*진행 업무:*\n${reason}`,
                  },
                },
              ],
            });
            logger.info(`Worktime notification sent to ${recipientId}`);
          } catch (dmError) {
            logger.error(`Failed to send DM to ${recipientId}:`, dmError);
            // Don't fail the submission if notification fails
          }
        }),
      );

      // Check if there are more projects to process
      const nextPairIndex = currentPairIndex + 1;
      debugLog("Next step check", {
        nextPairIndex,
        total: projectTaskCodePairs.length,
      });

      logger.info("Checking for more project-task pairs:", {
        currentPairIndex,
        nextPairIndex,
        totalPairs: projectTaskCodePairs.length,
        hasMorePairs: nextPairIndex < projectTaskCodePairs.length,
      });

      if (nextPairIndex < projectTaskCodePairs.length) {
        // Open modal for next project-task code pair
        const nextPair = projectTaskCodePairs[nextPairIndex];
        const nextProjectInfo = PROJECT_INFO[nextPair.project];

        logger.info(
          `Opening modal for next pair: ${nextPair.project} - ${nextPair.taskCode} (${nextPairIndex + 1}/${projectTaskCodePairs.length})`,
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
              projectTaskCodePairs,
              currentPairIndex: nextPairIndex,
              createdDate,
              userEmail: finalUserEmail,
              userName: finalUserName,
              workingPlace,
            }),
            blocks: [
              {
                type: "section",
                text: {
                  type: "mrkdwn",
                  text: `*프로젝트:* ${nextProjectInfo.displayName || nextProjectInfo.name}
*Task Code:* ${nextPair.taskCode}
*날짜:* ${createdDate}
*근무 장소:* ${workingPlaceLabel}`,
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
          `Opened modal for next pair: ${nextPair.project} - ${nextPair.taskCode}`,
        );
      } else {
        // All projects processed - show confirmation modal
        logger.info("All projects processed. Showing confirmation modal.");

        debugLog("All done, showing completion");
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
                  text: `*✅ 모든 프로젝트의 파트타임 근무 기록이 성공적으로 제출되었습니다!*\n\n*제출된 항목:*\n${projectTaskCodePairs.map((pair, i) => `${i + 1}. ${PROJECT_INFO[pair.project]?.name || pair.project} - ${pair.taskCode}`).join("\n")}\n\n*제출 시간:* ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}`,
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
                  text: `*✅ 모든 프로젝트의 파트타임 근무 기록이 성공적으로 제출되었습니다!*\n\n*제출된 항목:*\n${projectTaskCodePairs.map((pair, i) => `${i + 1}. ${PROJECT_INFO[pair.project]?.name || pair.project} - ${pair.taskCode}`).join("\n")}\n\n*제출 시간:* ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}`,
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
    console.error("=== WORKTIME SUBMISSION ERROR ===", error);
    debugLog("CAUGHT ERROR", { message: error.message, stack: error.stack });
    logger.error("Error handling worktime entry submission:", error);
    // Fallback acknowledgment in case of error
    await ack();
  }
};

export { worktimeEntrySubmissionCallback };
