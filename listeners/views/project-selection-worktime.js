import { createWorktimeEntryView } from "./view-utils.js";
import sheetsClient from "../../utils/googleSheetsClient.js";
import {
  isWithinOvertimeDeadline,
  OVERTIME_DEADLINE_MESSAGE,
} from "../../utils/overtimeDeadline.js";

// 프로젝트별 고정 작업 코드 목록
const TASK_CODES = {
  craver: [
    "Craver_RD가공_DR",
    "Craver_RD가공_GSA",
    "Craver_최적화액션_GSA",
    "Craver_모니터링_TIKTOK",
    "Craver_리포팅_TIKTOK",
    "Craver_PPT가공_MR",
    "Craver_PPT가공_CR",
    "Craver_경쟁사조사_MR",
    "Craver_SNS조사_MR",
    "Craver_양식업데이트_DR",
    "Craver_경쟁사가공_MR",
    "Craver_RD가공_빅쿼리",
    "Craver_양식업데이트_빅쿼리",
    "Craver_세팅_TIKTOK",
    "Craver_세팅_META",
    "Craver_기타_기타업무",
  ],
  lg: [
    "LG전자_PPT작성_게재보고",
    "LG전자_PPT작성_정산",
    "LG전자_양식업데이트_DR",
    "LG전자_RD가공_DR",
    "LG전자_CHECK_YT Studio",
    "LG전자_RD가공_세그먼트",
    "LG전자_세팅_YT",
    "LG전자_기타_기타업무",
    "LG전자_업데이트_RawData",
  ],
  encar: [
    "Encar_RD가공_MR",
    "Encar_PPT작성_MR",
    "Encar_RD가공_모바일인덱스",
    "Encar_경쟁사조사_앱삭제율",
    "Encar_경쟁사조사_순위",
    "Encar_RD가공_센서타워",
    "Encar_RD가공_리서치애드",
    "Encar_경쟁사조사_DAILY",
    "Encar_RD가공_WR",
    "Encar_WR가공_WR",
    "Encar_RD가공_DR",
    "Encar_기타_기타업무",
  ],
  globalTeam: [],
  outback: [],
  hana: [
    "하나은행_브랜딩_RD가공_DR",
    "하나은행_브랜딩_코멘트 작성_DR",
    "하나은행_브랜딩_세팅_지면 디타겟팅",
  ]
};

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
  outback: {
    code: "MTN2602012",
    name: "Outback",
    displayName: "THM_아웃백스테이크하우스_아웃백_2602",
    taskCodeColumn: "outback",
  },
  hana: {
    code: "MTN2601242",
    name: "하나은행_브랜딩",
    displayName: "THM_하나은행_하나은행_2601",
    taskCodeColumn: "hana",
  },
  gayeon: {
    code: "MTM260701A",
    name: "가연",
    displayName: "MTM_가연결혼정보_가연_2607A",
    taskCodeColumn: "gayeon",
  },
  craverJp: {
    code: "MTM2604070",
    name: "Craver_JP",
    displayName: "MTM_크레이버코퍼레이션_SKIN1004JP_2604",
    taskCodeColumn: "craverJp",
  },
  refit: {
    code: "MTX2603110",
    name: "Refit",
    displayName: "MTX_팀민트_리핏_2603",
    taskCodeColumn: "refit",
  },
  kakao: {
    code: "MTN2605111",
    name: "카카오_단골프로젝트",
    displayName: "THM_함께만드는세상_카카오중소상공인_2605",
    taskCodeColumn: "kakao",
  },
  mix: {
    code: "MTX2501410",
    name: "MIX",
    displayName: "MTX_팀민트_MIX_2501",
    taskCodeColumn: "mix",
  },
  teammintDev: {
    code: "MTX260901A",
    name: "Teammint_Development",
    displayName: "MTX_팀민트_내부개발_2609A",
    taskCodeColumn: "teammintDev",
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

    // Google Sheets에서 작업 코드 가져오기 (실패 시 고정 목록 사용)
    let taskCodes;
    try {
      taskCodes = await sheetsClient.getTaskCodes();
      logger.info("Task codes fetched from Google Sheets");
    } catch (fetchError) {
      logger.warn("Failed to fetch task codes from Google Sheets, using fallback:", fetchError.message);
      taskCodes = TASK_CODES;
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

export { projectSelectionWorktimeCallback, PROJECT_INFO, WORKING_PLACE_LABELS, TASK_CODES };
