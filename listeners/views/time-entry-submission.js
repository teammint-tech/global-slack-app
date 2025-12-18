const timeEntrySubmissionCallback = async ({ ack, view, body, logger }) => {
  try {
    // Extract form values
    const formValues = view.state.values;
    const createdDate = formValues.created_date_block.created_date.selected_date;
    const timeStart = formValues.time_start_block.time_start.selected_time;
    const timeEnd = formValues.time_end_block.time_end.selected_time;
    const reason = formValues.reason_block.reason.value;

    // Log the data for testing (Step 1)
    logger.info('Time Entry Submission:', {
      user_id: body.user.id,
      user_name: body.user.name,
      created_date: createdDate,
      time_start: timeStart,
      time_end: timeEnd,
      reason: reason,
    });

    // Close modal with success message
    await ack({
      response_action: 'update',
      view: {
        type: 'modal',
        title: {
          type: 'plain_text',
          text: '✅ Success',
        },
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*Time entry submitted successfully!*\n\n*Date:* ${createdDate}\n*Start Time:* ${timeStart}\n*End Time:* ${timeEnd}\n*Reason:* ${reason}`,
            },
          },
        ],
      },
    });

    // TODO: Step 2 - Write to Google Sheets
    // This will be implemented after user approval

  } catch (error) {
    logger.error('Error handling time entry submission:', error);
    // Fallback acknowledgment in case of error
    await ack();
  }
};

export { timeEntrySubmissionCallback };
