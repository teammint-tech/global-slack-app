import { sampleViewCallback } from "./sample-view.js";
import { worktimeEntrySubmissionCallback } from "./worktime-entry-submission.js";
import { worktimeConfirmationSubmissionCallback } from "./worktime-confirmation-submission.js";
import { overtimeConfirmationSubmissionCallback } from "./overtime-confirmation-submission.js";
import { overtimeRejectSubmissionCallback } from "../actions/overtime-approval.js";
import { worktimeEditDateSelectionCallback } from "./worktime-edit-date-selection.js";
import { worktimeEditSelectionCallback } from "./worktime-edit-selection.js";
import { worktimeEditSubmissionCallback } from "./worktime-edit-submission.js";
import { worktimeDuplicateSubmissionCallback } from "./worktime-duplicate-submission.js";
import { projectSelectionWorktimeCallback } from "./project-selection-worktime.js";
import { taskCodeSelectionCallback } from "./task-code-selection.js";

export const register = (app) => {
  app.view("sample_view_id", sampleViewCallback);
  app.view("project_selection_worktime_modal", projectSelectionWorktimeCallback);
  app.view("task_code_selection_modal", taskCodeSelectionCallback);
  app.view("worktime_entry_modal", worktimeEntrySubmissionCallback);
  app.view("worktime_confirmation_modal", worktimeConfirmationSubmissionCallback);
  app.view("overtime_confirmation_modal", overtimeConfirmationSubmissionCallback);
  app.view("overtime_reject_modal", overtimeRejectSubmissionCallback);
  app.view("worktime_edit_date_modal", worktimeEditDateSelectionCallback);
  app.view("worktime_edit_selection_modal", worktimeEditSelectionCallback);
  app.view("worktime_edit_submission_modal", worktimeEditSubmissionCallback);
  app.view("worktime_duplicate_selection_modal", worktimeDuplicateSubmissionCallback);
};
