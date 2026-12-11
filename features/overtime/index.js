import { timeEntryCommandCallback } from './command.js';
import { overtimeRequestShortcutCallback } from './shortcut.js';
import { overtimeConfirmationSubmissionCallback } from './confirmation-submission.js';
import { overtimeApprovalCallback, overtimeRejectSubmissionCallback } from './approval.js';

// /request-overtime: 명령, 단축키, 확인 모달, 승인/반려
export const register = (app) => {
  app.command('/request-overtime', timeEntryCommandCallback);
  app.shortcut('overtime_request_shortcut', overtimeRequestShortcutCallback);
  app.view('overtime_confirmation_modal', overtimeConfirmationSubmissionCallback);
  app.view('overtime_reject_modal', overtimeRejectSubmissionCallback);
  app.action(/^overtime_(approve|reject)$/, overtimeApprovalCallback);
};
