import { sampleActionCallback } from './sample-action.js';
import { removeAllDuplicateEntriesCallback } from './worktime-remove-all-duplicate-entries.js';
import { overtimeApprovalCallback } from './overtime-approval.js';

export const register = (app) => {
  app.action('sample_action_id', sampleActionCallback);
  app.action('remove_all_duplicate_entries', removeAllDuplicateEntriesCallback);
  app.action(/^overtime_(approve|reject)$/, overtimeApprovalCallback);
};
