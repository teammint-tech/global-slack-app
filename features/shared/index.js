import { projectSelectionWorktimeCallback } from './project-selection.js';
import { taskCodeSelectionCallback } from './task-code-selection.js';
import { worktimeEntrySubmissionCallback } from './entry-submission.js';

// 파트타임과 초과근무가 함께 쓰는 입력 모달 (private_metadata.mode로 분기)
export const register = (app) => {
  app.view('project_selection_worktime_modal', projectSelectionWorktimeCallback);
  app.view('task_code_selection_modal', taskCodeSelectionCallback);
  app.view('worktime_entry_modal', worktimeEntrySubmissionCallback);
};
