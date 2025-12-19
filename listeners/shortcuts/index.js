import { sampleShortcutCallback } from './sample-shortcut.js';
import { overtimeRequestShortcutCallback } from './overtime-request-shortcut.js';
import { partTimeEntryShortcutCallback } from './part-time-entry-shortcut.js';

export const register = (app) => {
  app.shortcut('sample_shortcut_id', sampleShortcutCallback);
  app.shortcut('overtime_request_shortcut', overtimeRequestShortcutCallback);
  app.shortcut('part_time_entry_shortcut', partTimeEntryShortcutCallback);
};
