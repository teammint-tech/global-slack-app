const partTimeEntryShortcutCallback = async ({
  shortcut,
  ack,
  client,
  logger,
}) => {
  try {
    const { trigger_id } = shortcut;

    await ack();

    // Open the project selection modal (first step)
    await client.views.open({
      trigger_id,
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
                text: "프로젝트를 선택하세요 (최대 3개)",
              },
              max_selected_items: 3,
              options: [
                {
                  text: {
                    type: "plain_text",
                    text: "MTM*크레이버코퍼레이션_SKIN1004_2503",
                  },
                  value: "MTM2503360",
                },
                {
                  text: {
                    type: "plain_text",
                    text: "SOM*엘지전자*LG전자YT_2501",
                  },
                  value: "MTN2501651",
                },
                {
                  text: {
                    type: "plain_text",
                    text: "MTM*엔카닷컴_엔카_2501",
                  },
                  value: "MTM2501940",
                },
              ],
            },
          },
        ],
      },
    });

    logger.info(`Part-time entry shortcut opened by user ${shortcut.user.id}`);
  } catch (error) {
    logger.error("Error opening part-time entry shortcut modal:", error);
  }
};

export { partTimeEntryShortcutCallback };
