import sheetsClient from "../../utils/googleSheetsClient.js";
import { findDuplicateGroups } from "./duplicates.js";
import { worktimeSpreadsheetId } from "../../utils/sheets/constants.js";

// /part-time: 프로젝트 선택 모달 (입력 첫 단계), 최근 중복 기록이 있으면 경고 표시
const _openEntryModal = async ({ body, client, logger }) => {
  // Duplicate check: warn the user upfront if their recent (last 7 days) entries already
  // contain duplicates, so they know to run /part-time edit before submitting new entries.
  const duplicateWarningBlocks = [];
  const spreadsheetIdForCheck = worktimeSpreadsheetId();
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

  const projects = await sheetsClient.getProjects();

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
            max_selected_items: Object.keys(projects).length,
            options: Object.entries(projects).map(([key, info]) => ({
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
};

export { _openEntryModal };
