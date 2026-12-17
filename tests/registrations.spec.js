import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { registerListeners } from '../listeners/index.js';

// Slack ID → 핸들러 매핑 고정. 파일을 옮기거나 나눌 때 등록이 빠지거나 다른 핸들러로 바뀌면 실패
// 핸들러를 추가/삭제했다면 이 목록도 같이 수정 (manifest.json 반영도 확인)
const EXPECTED = [
  ['action', '/^overtime_(approve|reject)$/', 'overtimeApprovalCallback'],
  ['action', 'remove_all_duplicate_entries', 'removeAllDuplicateEntriesCallback'],
  ['action', 'sample_action_id', 'sampleActionCallback'],
  ['command', '/my-hour', 'myHourCommandCallback'],
  ['command', '/part-time', 'worktimeEntryCommandCallback'],
  ['command', '/request-overtime', 'timeEntryCommandCallback'],
  ['command', '/sample-command', 'sampleCommandCallback'],
  ['event', 'app_home_opened', 'appHomeOpenedCallback'],
  ['message', '/^(hi|hello|hey).*/', 'sampleMessageCallback'],
  ['shortcut', 'overtime_request_shortcut', 'overtimeRequestShortcutCallback'],
  ['shortcut', 'part_time_entry_shortcut', 'partTimeEntryShortcutCallback'],
  ['shortcut', 'sample_shortcut_id', 'sampleShortcutCallback'],
  ['view', 'overtime_confirmation_modal', 'overtimeConfirmationSubmissionCallback'],
  ['view', 'overtime_reject_modal', 'overtimeRejectSubmissionCallback'],
  ['view', 'project_selection_worktime_modal', 'projectSelectionWorktimeCallback'],
  ['view', 'sample_view_id', 'sampleViewCallback'],
  ['view', 'task_code_selection_modal', 'taskCodeSelectionCallback'],
  ['view', 'worktime_confirmation_modal', 'worktimeConfirmationSubmissionCallback'],
  ['view', 'worktime_duplicate_selection_modal', 'worktimeDuplicateSubmissionCallback'],
  ['view', 'worktime_edit_date_modal', 'worktimeEditDateSelectionCallback'],
  ['view', 'worktime_edit_selection_modal', 'worktimeEditSelectionCallback'],
  ['view', 'worktime_edit_submission_modal', 'worktimeEditSubmissionCallback'],
  ['view', 'worktime_entry_modal', 'worktimeEntrySubmissionCallback'],
];

const recordRegistrations = () => {
  const seen = [];
  const record =
    (kind) =>
    (id, ...handlers) =>
      seen.push([kind, id instanceof RegExp ? String(id) : id, handlers.at(-1).name]);
  const app = Object.fromEntries(
    ['command', 'view', 'action', 'shortcut', 'event', 'message'].map((k) => [k, record(k)])
  );
  registerListeners(app);
  return seen.sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
};

describe('registerListeners', () => {
  it('registers every Slack ID with the same handler', () => {
    assert.deepStrictEqual(recordRegistrations(), EXPECTED);
  });

  it('registers each ID once', () => {
    const keys = recordRegistrations().map(([kind, id]) => `${kind} ${id}`);
    assert.deepStrictEqual(keys, [...new Set(keys)]);
  });
});
