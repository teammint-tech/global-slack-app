import { sampleActionCallback } from './sample-action.js';
import { removeDuplicateEntriesCallback } from './worktime-remove-duplicate-entries.js';

export const register = (app) => {
  app.action('sample_action_id', sampleActionCallback);
  app.action('remove_duplicate_entries', removeDuplicateEntriesCallback);
};
