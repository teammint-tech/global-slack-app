import { sampleActionCallback } from './sample-action.js';
import { removeDuplicateEntriesCallback } from './worktime-remove-duplicate-entries.js';
import { refreshEntryListCallback } from './worktime-refresh-entry-list.js';
import { refreshDateListCallback } from './worktime-refresh-date-list.js';
import { removeAllDuplicateEntriesCallback } from './worktime-remove-all-duplicate-entries.js';

export const register = (app) => {
  app.action('sample_action_id', sampleActionCallback);
  app.action('remove_duplicate_entries', removeDuplicateEntriesCallback);
  app.action('refresh_entry_list', refreshEntryListCallback);
  app.action('refresh_date_list', refreshDateListCallback);
  app.action('remove_all_duplicate_entries', removeAllDuplicateEntriesCallback);
};
