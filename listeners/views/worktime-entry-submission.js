import sheetsClient from "../../utils/googleSheetsClient.js";
import debugLog from "../../utils/debugLogger.js";
import {
  PROJECT_INFO,
  WORKING_PLACE_LABELS,
} from "./project-selection-worktime.js";
import { createWorktimeEntryView } from "./view-utils.js";

// 메모리 내 임시 저장소 - 사용자별 제출 항목 누적
// Slack private_metadata 3000자 제한을 우회하기 위한 방법
const pendingEntriesStore = new Map();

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

    const timeStart =
      formValues.time_start_block?.time_start?.selected_time;
    const timeEnd =
      formValues.time_end_block?.time_end?.selected_time;
    const reason = formValues.reason_block?.reason?.value;

    const userId = body.user.id;

    debugLog("Workflow State", {
      currentPairIndex,
      nextPairIndex: currentPairIndex + 1,
      totalPairs: projectTaskCodePairs.length,
    });

    // 2. Build entry data for current pair
    const currentPair = projectTaskCodePairs[currentPairIndex];
    if (!currentPair) {
      throw new Error(`Invalid pair index ${currentPairIndex}`);
    }

    const projectInfo = PROJECT_INFO[currentPair.project];
    const workingPlaceLabel = workingPlace
      ? WORKING_PLACE_LABELS[workingPlace] || workingPlace
      : "N/A";

    const entryData = {
      date: createdDate,
      email: userEmail,
      name: userName,
      project: projectInfo?.name || currentPair.project,
      projectCode: projectInfo?.code || currentPair.project,
      projectName:
        projectInfo?.displayName || projectInfo?.name || currentPair.project,
      taskCode: currentPair.taskCode,
      startTime: timeStart,
      endTime: timeEnd,
      workingFormat: workingPlaceLabel,
      reason: reason,
    };

    // 메모리에 항목 누적 (첫 번째 페어면 초기화)
    if (currentPairIndex === 0) {
      pendingEntriesStore.set(userId, []);
    }
    const completedEntries = pendingEntriesStore.get(userId) || [];
    completedEntries.push(entryData);
    pendingEntriesStore.set(userId, completedEntries);

    // 3. ACKNOWLEDGMENT - show next modal or completion
    const nextPairIndex = currentPairIndex + 1;
    const isLastPair = nextPairIndex >= projectTaskCodePairs.length;

    if (!isLastPair) {
      console.log(`Acknowledging with UPDATE to Next Pair: ${nextPairIndex}`);

      await ack({
        response_action: "update",
        view: createWorktimeEntryView({
          projectTaskCodePairs,
          currentPairIndex: nextPairIndex,
          createdDate,
          userEmail,
          userName,
          workingPlace,
        }),
      });
      return;
    }

    // 4. LAST PAIR - Show completion modal, then batch upload in background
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

    // 5. BATCH BACKGROUND PROCESSING - upload all entries sequentially
    const allEntries = [...completedEntries];
    pendingEntriesStore.delete(userId);

    (async () => {
      try {
        console.log(`Starting Batch Upload of ${allEntries.length} entries...`);

        // Fetch user info once if missing
        let finalEmail = userEmail;
        let finalName = userName;
        if (!finalEmail || !finalName) {
          const userInfo = await client.users.info({ user: userId });
          finalEmail = userInfo.user.profile.email || "N/A";
          finalName =
            userInfo.user.profile.real_name || userInfo.user.name || "N/A";
        }

        const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;
        const tabName = "Worktime ver2";
        if (!spreadsheetId) throw new Error("Missing Spreadsheet ID");

        const failedEntries = [];

        // 순차적으로 업로드하여 API 경합 방지
        for (const entry of allEntries) {
          const finalData = {
            ...entry,
            email: entry.email || finalEmail,
            name: entry.name || finalName,
          };

          try {
            await sheetsClient.appendTimeRecord(finalData, spreadsheetId, tabName);
            console.log(`Uploaded: ${finalData.projectName} - ${finalData.taskCode}`);
          } catch (uploadError) {
            console.error(`Failed to upload entry: ${finalData.taskCode}`, uploadError);
            failedEntries.push(finalData);
          }
        }

        debugLog("Batch Upload Complete", {
          total: allEntries.length,
          failed: failedEntries.length,
        });

        // 알림 전송 (모든 성공 항목을 하나의 메시지로)
        const recipients =
          process.env.TIME_ENTRY_NOTIFICATION_RECIPIENTS?.split(",") || [];
        const successCount = allEntries.length - failedEntries.length;

        if (successCount > 0) {
          const notificationText = allEntries
            .filter(
              (e) =>
                !failedEntries.some(
                  (f) =>
                    f.taskCode === e.taskCode &&
                    f.projectCode === e.projectCode,
                ),
            )
            .map(
              (e) =>
                `- *${e.projectName}* / ${e.taskCode} (${e.startTime}~${e.endTime})`,
            )
            .join("\n");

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
                        text: `*⏰ 새로운 파트타임 근무 기록 (${successCount}건)*\n\n*신청자:* ${finalName}\n*이메일:* ${finalEmail}\n*날짜:* ${createdDate}\n\n${notificationText}`,
                      },
                    },
                  ],
                });
              } catch (e) {
                console.error("Notification Error", e);
              }
            }),
          );
        }

        // 사용자에게 DM 전송
        if (failedEntries.length === 0) {
          await client.chat.postMessage({
            channel: userId,
            text: "✅ 파트타임 근무 기록 완료",
            blocks: [
              {
                type: "section",
                text: {
                  type: "mrkdwn",
                  text: `*✅ 모든 파트타임 근무 기록이 성공적으로 저장되었습니다!*\n\n*제출된 항목:*\n${projectTaskCodePairs.map((pair, i) => `${i + 1}. ${PROJECT_INFO[pair.project]?.name || pair.project} - ${pair.taskCode}`).join("\n")}\n\n*제출 시간:* ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}`,
                },
              },
            ],
          });
        } else {
          const failedList = failedEntries
            .map((f) => `- ${f.projectName} / ${f.taskCode}`)
            .join("\n");
          await client.chat.postMessage({
            channel: userId,
            text: "⚠️ 일부 기록 저장 실패",
            blocks: [
              {
                type: "section",
                text: {
                  type: "mrkdwn",
                  text: `*⚠️ 일부 파트타임 기록 저장에 실패했습니다.*\n\n*실패 항목:*\n${failedList}\n\n잠시 후 다시 시도하거나 관리자에게 문의해주세요.`,
                },
              },
            ],
          });
        }
      } catch (bgError) {
        console.error("BATCH UPLOAD ERROR", bgError);
        debugLog("BATCH UPLOAD ERROR", bgError.message);

        await client.chat.postMessage({
          channel: userId,
          text: "❌ 저장 실패",
          blocks: [
            {
              type: "section",
              text: {
                type: "mrkdwn",
                text: `*⚠️ 파트타임 기록 저장 중 오류가 발생했습니다.*\n\n잠시 후 다시 시도하거나 관리자에게 문의해주세요.`,
              },
            },
          ],
        });
      }
    })();
  } catch (error) {
    console.error("=== WORKTIME SUBMISSION HANDLER CRITICAL ERROR ===", error);
    debugLog("HANDLER ERROR", error.message);
    await ack();
  }
};

export { worktimeEntrySubmissionCallback };
