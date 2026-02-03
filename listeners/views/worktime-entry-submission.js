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
    // 1. Parse Metadata & Extract Values
    const metadata = view.private_metadata
      ? JSON.parse(view.private_metadata)
      : {};
    let {
      projectTaskCodePairs = [],
      currentPairIndex: rawPairIndex = 0,
      createdDate,
      userEmail,
      userName,
      workingPlace,
    } = metadata;

    const currentPairIndex = parseInt(rawPairIndex, 10);
    const formValues = view.state.values;

    // Consistent block IDs
    const timeStartBlockId = "time_start_block";
    const timeEndBlockId = "time_end_block";
    const reasonBlockId = "reason_block";

    const timeStart = formValues[timeStartBlockId]?.time_start?.selected_time;
    const timeEnd = formValues[timeEndBlockId]?.time_end?.selected_time;
    const reason = formValues[reasonBlockId]?.reason?.value;

    debugLog("Workflow State", {
      currentPairIndex,
      nextPairIndex: currentPairIndex + 1,
      totalPairs: projectTaskCodePairs.length,
    });

    // 2. Prepare Data for Saving (but don't save yet)
    const currentPair = projectTaskCodePairs[currentPairIndex];
    if (!currentPair) {
      throw new Error(`Invalid pair index ${currentPairIndex}`);
    }

    const projectInfo = PROJECT_INFO[currentPair.project];
    const taskCode = currentPair.taskCode;
    const workingPlaceLabel = workingPlace
      ? WORKING_PLACE_LABELS[workingPlace] || workingPlace
      : "N/A";

    // Ensure we have user info
    const userId = body.user.id;
    let finalUserEmail = userEmail;
    let finalUserName = userName;

    // Note: We might need to fetch user info if missing, but that's async.
    // To be safe for timeout, we should ideally rely on metadata.
    // If we MUST fetch, we better hope it's fast or do it in the background task.
    // For now, let's assume metadata works (it should from previous steps).

    const worktimeDataPayload = {
      date: createdDate,
      email: finalUserEmail, // Might be undefined if not in metadata yet, handled in background
      name: finalUserName,
      project: projectInfo?.name || currentPair.project,
      projectCode: projectInfo?.code || currentPair.project,
      projectName:
        projectInfo?.displayName || projectInfo?.name || currentPair.project,
      taskCode: taskCode,
      startTime: timeStart,
      endTime: timeEnd,
      workingFormat: workingPlaceLabel,
      reason: reason,
      userId: userId, // Pass ID for fallback fetching
    };

    // 3. OPTIMISTIC ACKNOWLEDGMENT
    // Calculate Next View
    const nextPairIndex = currentPairIndex + 1;

    if (nextPairIndex < projectTaskCodePairs.length) {
      // Show Next Modal
      const nextPair = projectTaskCodePairs[nextPairIndex];
      const nextProjectInfo = PROJECT_INFO[nextPair.project];

      console.log(`Acknowledging with UPDATE to Next Pair: ${nextPairIndex}`);

      await ack({
        response_action: "update",
        view: {
          type: "modal",
          callback_id: "worktime_entry_modal",
          title: { type: "plain_text", text: "파트타임 근무 기록" },
          submit: { type: "plain_text", text: "제출" },
          close: { type: "plain_text", text: "취소" },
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
                text: `*프로젝트:* ${nextProjectInfo.displayName || nextProjectInfo.name}\n*Task Code:* ${nextPair.taskCode}\n*날짜:* ${createdDate}\n*근무 장소:* ${workingPlaceLabel}`,
              },
            },
            { type: "divider" },
            {
              type: "input",
              block_id: "time_start_block",
              label: { type: "plain_text", text: "시작 시간" },
              element: {
                type: "timepicker",
                action_id: "time_start",
                placeholder: { type: "plain_text", text: "시간 선택" },
              },
            },
            {
              type: "input",
              block_id: "time_end_block",
              label: { type: "plain_text", text: "종료 시간" },
              element: {
                type: "timepicker",
                action_id: "time_end",
                placeholder: { type: "plain_text", text: "시간 선택" },
              },
            },
            {
              type: "input",
              block_id: "reason_block",
              optional: true,
              label: { type: "plain_text", text: "진행 업무" },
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
    } else {
      // Show Completion Modal
      console.log("Acknowledging with UPDATE to Completion Modal");

      await ack({
        response_action: "update",
        view: {
          type: "modal",
          callback_id: "worktime_completion_modal",
          title: { type: "plain_text", text: "✅ 제출 완료" },
          close: { type: "plain_text", text: "닫기" },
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
    }

    // 4. BACKGROUND PROCESSING
    // Now that we've responded to Slack, we can do the slow work.
    // If this fails, we must DM the user because they already saw "Next" or "Success".

    (async () => {
      try {
        console.log("Starting Background Save...");

        // Check for user info if missing
        if (!worktimeDataPayload.email || !worktimeDataPayload.name) {
          const userInfo = await client.users.info({
            user: worktimeDataPayload.userId,
          });
          worktimeDataPayload.email = userInfo.user.profile.email || "N/A";
          worktimeDataPayload.name =
            userInfo.user.profile.real_name || userInfo.user.name || "N/A";
        }

        // Clean up payload (remove intermediate fields if necessary)
        const finalData = {
          date: worktimeDataPayload.date,
          email: worktimeDataPayload.email,
          name: worktimeDataPayload.name,
          project: worktimeDataPayload.project,
          projectCode: worktimeDataPayload.projectCode,
          projectName: worktimeDataPayload.projectName,
          taskCode: worktimeDataPayload.taskCode,
          startTime: worktimeDataPayload.startTime,
          endTime: worktimeDataPayload.endTime,
          workingFormat: worktimeDataPayload.workingFormat,
          reason: worktimeDataPayload.reason,
        };

        const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;
        const tabName = "Worktime ver2";

        if (!spreadsheetId) throw new Error("Missing Spreadsheet ID");

        await sheetsClient.appendTimeRecord(finalData, spreadsheetId, tabName);
        console.log("Background Save Complete");
        debugLog("Sheet appended (Background)");

        // Send Notifications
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
                      text: `*⏰ 새로운 파트타임 근무 기록*\n\n*신청자:* ${finalData.name}\n*이메일:* ${finalData.email}\n*프로젝트:* ${finalData.projectName}\n*Task Code:* ${finalData.taskCode}\n*날짜:* ${finalData.date}\n*근무 장소:* ${finalData.workingFormat}\n*시작 시간:* ${finalData.startTime}\n*종료 시간:* ${finalData.endTime}\n*진행 업무:*\n${finalData.reason}`,
                    },
                  },
                ],
              });
            } catch (e) {
              console.error("Notification Error", e);
            }
          }),
        );

        // If completed, send DM to user
        if (nextPairIndex >= projectTaskCodePairs.length) {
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
        }
      } catch (bgError) {
        console.error("BACKGROUND PROCESSING ERROR", bgError);
        debugLog("BACKGROUND ERROR", bgError.message);

        // DM User about failure
        await client.chat.postMessage({
          channel: userId,
          text: "❌ 저장 실패",
          blocks: [
            {
              type: "section",
              text: {
                type: "mrkdwn",
                text: `*⚠️ 파트타임 기록 저장 중 오류가 발생했습니다.*\n\n*프로젝트:* ${currentPair.project}\n*Task:* ${currentPair.taskCode}\n\n잠시 후 다시 시도하거나 관리자에게 문의해주세요.`,
              },
            },
          ],
        });
      }
    })(); // Execute IIFE immediately
  } catch (error) {
    console.error("=== WORKTIME SUBMISSION HANDLER CRITICAL ERROR ===", error);
    debugLog("HANDLER ERROR", error.message);
    // Generic Ack fallback
    await ack();
  }
};

export { worktimeEntrySubmissionCallback };
