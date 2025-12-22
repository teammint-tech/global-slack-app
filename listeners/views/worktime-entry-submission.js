import sheetsClient from '../../utils/googleSheetsClient.js';

const worktimeEntrySubmissionCallback = async ({ ack, view, body, client, logger }) => {
  try {
    // Extract form values
    const formValues = view.state.values;
    const createdDate = formValues.created_date_block.created_date.selected_date;
    const timeStart = formValues.time_start_block.time_start.selected_time;
    const timeEnd = formValues.time_end_block.time_end.selected_time;
    const reason = formValues.reason_block.reason.value;

    // Get user information
    const userId = body.user.id;
    const userInfo = await client.users.info({ user: userId });
    const userEmail = userInfo.user.profile.email || 'N/A';
    const userName = userInfo.user.profile.real_name || userInfo.user.name || 'N/A';

    // Log the data
    logger.info('Worktime Entry Submission:', {
      user_id: userId,
      user_name: userName,
      user_email: userEmail,
      created_date: createdDate,
      time_start: timeStart,
      time_end: timeEnd,
      reason: reason,
    });

    // Prepare worktime data for Google Sheets
    const worktimeData = {
      email: userEmail,
      name: userName,
      startTime: timeStart,
      endTime: timeEnd,
      date: createdDate,
      reason: reason,
    };

    // Write to Google Sheets
    try {
      const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID_WORKTIME;
      const tabName = 'Worktime';

      await sheetsClient.appendTimeRecord(worktimeData, spreadsheetId, tabName);
      logger.info('Worktime record saved to Google Sheets successfully');

      // Send notifications to configured recipients
      const recipients = process.env.TIME_ENTRY_NOTIFICATION_RECIPIENTS?.split(',') || [];

      for (const recipientId of recipients) {
        try {
          await client.chat.postMessage({
            channel: recipientId.trim(),
            text: `새로운 파트타임 근무 기록이 접수되었습니다`,
            blocks: [
              {
                type: 'section',
                text: {
                  type: 'mrkdwn',
                  text: `*⏰ 새로운 파트타임 근무 기록*\n\n*신청자:* ${userName}\n*이메일:* ${userEmail}\n*날짜:* ${createdDate}\n*시작 시간:* ${timeStart}\n*종료 시간:* ${timeEnd}\n*진행 업무:*\n${reason}`,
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

      // Close modal with success message
      await ack({
        response_action: 'update',
        view: {
          type: 'modal',
          title: {
            type: 'plain_text',
            text: '✅ 성공',
          },
          blocks: [
            {
              type: 'section',
              text: {
                type: 'mrkdwn',
                text: `*파트타임 근무 기록이 성공적으로 제출되었습니다!*\n\n*이름:* ${userName}\n*날짜:* ${createdDate}\n*시작 시간:* ${timeStart}\n*종료 시간:* ${timeEnd}\n*사유:* ${reason}`,
              },
            },
          ],
        },
      });
    } catch (sheetsError) {
      logger.error('Failed to save to Google Sheets:', sheetsError);

      // Show error in modal
      await ack({
        response_action: 'update',
        view: {
          type: 'modal',
          title: {
            type: 'plain_text',
            text: '❌ 오류',
          },
          blocks: [
            {
              type: 'section',
              text: {
                type: 'mrkdwn',
                text: '*파트타임 근무 기록 중 오류가 발생했습니다.*\n\n다시 시도하거나 관리자에게 문의하세요.',
              },
            },
          ],
        },
      });
    }
  } catch (error) {
    logger.error('Error handling worktime entry submission:', error);
    // Fallback acknowledgment in case of error
    await ack();
  }
};

export { worktimeEntrySubmissionCallback };
