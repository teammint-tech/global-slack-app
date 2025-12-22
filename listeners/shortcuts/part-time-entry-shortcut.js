const partTimeEntryShortcutCallback = async ({
  shortcut,
  ack,
  client,
  logger,
}) => {
  try {
    const { trigger_id } = shortcut;

    await ack();

    // Open the same modal as the /part-time command
    await client.views.open({
      trigger_id,
      view: {
        type: "modal",
        callback_id: "worktime_entry_modal",
        title: {
          type: "plain_text",
          text: "파트타임 근무 기록",
        },
        submit: {
          type: "plain_text",
          text: "Submit",
        },
        close: {
          type: "plain_text",
          text: "Cancel",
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

    logger.info(`Part-time entry shortcut opened by user ${shortcut.user.id}`);
  } catch (error) {
    logger.error("Error opening part-time entry shortcut modal:", error);
  }
};

export { partTimeEntryShortcutCallback };
