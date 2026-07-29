import { sampleActionCallback } from './sample-action.js';
import { refreshDateListCallback } from './worktime-refresh-date-list.js';
import { removeAllDuplicateEntriesCallback } from './worktime-remove-all-duplicate-entries.js';

export const register = (app) => {
  app.action('sample_action_id', sampleActionCallback);
  app.action('refresh_date_list', refreshDateListCallback);
  app.action('remove_all_duplicate_entries', removeAllDuplicateEntriesCallback);
};
