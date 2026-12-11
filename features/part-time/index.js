import { worktimeEntryCommandCallback } from './command.js';
import { myHourCommandCallback } from './my-hour.js';
import { partTimeEntryShortcutCallback } from './shortcut.js';
import { removeAllDuplicateEntriesCallback } from './remove-all-duplicates.js';
import { worktimeConfirmationSubmissionCallback } from './confirmation-submission.js';
import { worktimeEditDateSelectionCallback } from './edit-date-selection.js';
import { worktimeEditSelectionCallback } from './edit-selection.js';
import { worktimeEditSubmissionCallback } from './edit-submission.js';
import { worktimeDuplicateSubmissionCallback } from './duplicate-submission.js';

// /part-time, /my-hour: 명령, 단축키, 확인/수정/중복 정리 모달
export const register = (app) => {
  app.command('/part-time', worktimeEntryCommandCallback);
  app.command('/my-hour', myHourCommandCallback);
  app.shortcut('part_time_entry_shortcut', partTimeEntryShortcutCallback);
  app.action('remove_all_duplicate_entries', removeAllDuplicateEntriesCallback);
  app.view('worktime_confirmation_modal', worktimeConfirmationSubmissionCallback);
  app.view('worktime_edit_date_modal', worktimeEditDateSelectionCallback);
  app.view('worktime_edit_selection_modal', worktimeEditSelectionCallback);
  app.view('worktime_edit_submission_modal', worktimeEditSubmissionCallback);
  app.view('worktime_duplicate_selection_modal', worktimeDuplicateSubmissionCallback);
};
