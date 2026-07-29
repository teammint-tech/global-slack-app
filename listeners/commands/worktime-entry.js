import { PROJECT_INFO } from "../views/project-selection-worktime.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import debugLog from "../../utils/debugLogger.js";
import { respondWithMyHour } from "./my-hour.js";
import { openDuplicateCheckModal } from "../views/worktime-duplicate-selection.js";
import { findDuplicateGroups } from "../../utils/worktimeDuplicates.js";

const DUPLICATE_CHECK_ADMIN_EMAILS = [
  "hoan@team-mint.io",
  "sykwon@team-mint.io",
  "ghjoe@team-mint.io",
];

const _openEditModal = async ({ body, client, logger }) => {
  const userId = body.user_id;
  const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;

  if (!spreadsheetId) {
    logger.error("Missing GOOGLE_SPREADSHEET_ID_WORKTIME");
    return;
  }

  const userInfo = await client.users.info({ user: userId });
  const userEmail = userInfo.user.profile.email || "";
  const userName = userInfo.user.profile.real_name || userInfo.user.name || "";
  const entries = await sheetsClient.getRecentWorktimeEntries(
    userEmail,
    spreadsheetId,
    { withRowIndex: true },
  );

  if (entries.length === 0) {
    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: "modal",
        callback_id: "worktime_edit_empty_modal",
        title: { type: "plain_text", text: "기록 수정" },
        close: { type: "plain_text", text: "닫기" },
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: "최근 7일 내 파트타임 기록이 없습니다.",
            },
          },
        ],
      },
    });
    return;
  }

  const dates = [...new Set(entries.map((e) => e.date))].sort().reverse();
  const options = dates.map((date) => ({
    text: { type: "plain_text", text: date },
    value: date,
  }));

  await client.views.open({
    trigger_id: body.trigger_id,
    view: {
      type: "modal",
      callback_id: "worktime_edit_date_modal",
      title: { type: "plain_text", text: "기록 수정" },
      submit: { type: "plain_text", text: "다음" },
      close: { type: "plain_text", text: "취소" },
      private_metadata: JSON.stringify({
        entries,
        userEmail,
        userName,
        spreadsheetId,
      }),
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: "수정할 날짜를 선택해주세요 (최근 7일).",
          },
        },
        {
          type: "input",
          block_id: "date_selection_block",
          label: { type: "plain_text", text: "날짜 선택" },
          element: {
            type: "static_select",
            action_id: "selected_date",
            placeholder: { type: "plain_text", text: "날짜 선택" },
            options,
          },
        },
      ],
    },
  });

  debugLog("worktime-edit date modal opened", {
    userEmail,
    dateCount: dates.length,
  });
};

const worktimeEntryCommandCallback = async ({
  ack,
  body,
  respond,
  client,
  logger,
}) => {
  try {
    await ack();

    const arg = body.text?.trim().toLowerCase();

    if (arg === "edit") {
      await _openEditModal({ body, client, logger });
      return;
    }

    if (arg === "duplicate" || arg?.startsWith("duplicate ")) {
      const parts = body.text?.trim().split(/\s+/);
      const targetEmail = parts?.[1] ?? null;

      const userInfo = await client.users.info({ user: body.user_id });
      const callerEmail = userInfo.user?.profile?.email;
      const userName =
        userInfo.user?.profile?.real_name || userInfo.user?.name || "";

      if (!DUPLICATE_CHECK_ADMIN_EMAILS.includes(callerEmail)) {
        await respond({
          text: "중복 기록을 조회할 권한이 없습니다.",
          response_type: "ephemeral",
        });
        return;
      }

      let userEmail = callerEmail;

      if (targetEmail?.toLowerCase() === "all") {
        userEmail = null;
      } else if (targetEmail) {
        userEmail = targetEmail;
      }

      const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;
      if (!spreadsheetId) {
        logger.error("Missing GOOGLE_SPREADSHEET_ID_WORKTIME");
        return;
      }

      await openDuplicateCheckModal({
        triggerId: body.trigger_id,
        userEmail,
        spreadsheetId,
        client,
      });
      debugLog("worktime-duplicate check requested", {
        callerEmail,
        userEmail,
        userName,
      });
      return;
    }

    if (arg === "my-hour" || arg?.startsWith("my-hour ")) {
      const parts = body.text?.trim().split(/\s+/);
      const targetEmail = parts?.[1] ?? null;

      if (targetEmail) {
        const callerInfo = await client.users.info({ user: body.user_id });
        const callerEmail = callerInfo.user?.profile?.email;
        const adminEmails = (process.env.ADMIN_EMAILS ?? "")
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean);

        if (!adminEmails.includes(callerEmail)) {
          await respond({
            text: "다른 사용자의 근무 기록을 조회할 권한이 없습니다.",
            response_type: "ephemeral",
          });
          return;
        }
      }

      await respondWithMyHour({
        userId: body.user_id,
        targetEmail,
        respond,
        client,
        logger,
      });
      return;
    }

    // Duplicate check: warn the user upfront if their recent (last 7 days) entries already
    // contain duplicates, so they know to run /part-time edit before submitting new entries.
    const duplicateWarningBlocks = [];
    const spreadsheetIdForCheck = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;
    if (spreadsheetIdForCheck) {
      const callerInfo = await client.users.info({ user: body.user_id });
      const callerEmail = callerInfo.user?.profile?.email || "";
      if (callerEmail) {
        const recentEntries = await sheetsClient.getRecentWorktimeEntries(
          callerEmail,
          spreadsheetIdForCheck,
          { withRowIndex: true },
        );
        const duplicateGroups = findDuplicateGroups(recentEntries);
        if (duplicateGroups.length > 0) {
          duplicateWarningBlocks.push({
            type: "section",
            text: {
              type: "mrkdwn",
              text: `최근 7일 내 중복된 기록이 있습니다 :noduck:\n\`/part-time edit\`에서 확인 후 삭제해주세요.`,
            },
          });
          duplicateWarningBlocks.push({ type: "divider" });
        }
      }
    }

    // Open the project selection modal (first step)
    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: "modal",
        callback_id: "project_selection_worktime_modal",
        title: {
          type: "plain_text",
          text: "프로젝트 선택",
        },
        submit: {
          type: "plain_text",
          text: "다음",
        },
        close: {
          type: "plain_text",
          text: "취소",
        },
        blocks: [
          ...duplicateWarningBlocks,
          {
            type: "input",
            block_id: "created_date_block",
            label: {
              type: "plain_text",
              text: "날짜",
            },
            element: {
              type: "datepicker",
              action_id: "created_date",
              placeholder: {
                type: "plain_text",
                text: "날짜 선택",
              },
            },
          },
          {
            type: "input",
            block_id: "working_place_block",
            label: {
              type: "plain_text",
              text: "근무 장소",
            },
            element: {
              type: "radio_buttons",
              action_id: "working_place_selection",
              initial_option: {
                text: {
                  type: "plain_text",
                  text: "재택 근무",
                },
                value: "remote",
              },
              options: [
                {
                  text: {
                    type: "plain_text",
                    text: "재택 근무",
                  },
                  value: "remote",
                },
                {
                  text: {
                    type: "plain_text",
                    text: "사무실 근무",
                  },
                  value: "office",
                },
              ],
            },
          },
          {
            type: "input",
            block_id: "project_selection_block",
            label: {
              type: "plain_text",
              text: "진행 프로젝트",
            },
            element: {
              type: "multi_static_select",
              action_id: "selected_projects",
              placeholder: {
                type: "plain_text",
                text: "프로젝트를 선택하세요",
              },
              max_selected_items: Object.keys(PROJECT_INFO).length,
              options: Object.entries(PROJECT_INFO).map(([key, info]) => ({
                text: {
                  type: "plain_text",
                  text: info.name,
                },
                value: key,
              })),
            },
          },
        ],
      },
    });

    logger.info(`Project selection modal opened by user ${body.user_id}`);
  } catch (error) {
    logger.error("Error opening project selection modal:", error);
  }
};

export { worktimeEntryCommandCallback };
