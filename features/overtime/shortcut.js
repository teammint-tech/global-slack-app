import sheetsClient from '../../utils/googleSheetsClient.js';
import { buildOvertimeProjectSelectionView } from './command.js';

const overtimeRequestShortcutCallback = async ({ shortcut, ack, client, logger }) => {
  try {
    await ack();

    // Open the same modal as the /request-overtime command
    await client.views.open({
      trigger_id: shortcut.trigger_id,
      view: buildOvertimeProjectSelectionView(await sheetsClient.getProjects()),
    });

    logger.info(`Overtime request shortcut opened by user ${shortcut.user.id}`);
  } catch (error) {
    logger.error('Error opening overtime request shortcut modal:', error);
  }
};

export { overtimeRequestShortcutCallback };
