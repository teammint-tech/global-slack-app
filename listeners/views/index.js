import { sampleViewCallback } from './sample-view.js';
import { timeEntrySubmissionCallback } from './time-entry-submission.js';
import { worktimeEntrySubmissionCallback } from './worktime-entry-submission.js';

export const register = (app) => {
  app.view('sample_view_id', sampleViewCallback);
  app.view('time_entry_modal', timeEntrySubmissionCallback);
  app.view('worktime_entry_modal', worktimeEntrySubmissionCallback);
};
