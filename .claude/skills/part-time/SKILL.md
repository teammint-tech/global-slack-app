---
name: part-time
description: File map and flows for the /part-time command (worktime entry, edit, duplicate cleanup, my-hour). Use when changing or debugging part-time worktime records, their modals, or the Worktime sheet.
---

# /part-time

Entry point: `listeners/commands/worktime-entry.js` (subcommand from `body.text`). Shortcut: `listeners/shortcuts/part-time-entry-shortcut.js` (same flow).

## Entry flow (`/part-time`)
1. `worktime-entry.js` opens `project_selection_worktime_modal`
2. `listeners/views/project-selection-worktime.js` - project/date/place. Projects and task codes come from Sheets (`getProjects()`, `getTaskCodes()`, see AGENTS.md Projects); only `WORKING_PLACE_LABELS` lives here
3. `listeners/views/task-code-selection.js` - task code per project (projects without codes skip this step). The multi-select `hint` (set in `project-selection-worktime.js`) tells users each selected code gets its own time entry; users missed this before
4. `listeners/views/worktime-entry-submission.js` - times per project/task, upload to Sheets. Overlap check and its two messages (saved sheet row vs earlier entry in this request) live in `utils/worktimeOverlap.js`
5. `listeners/views/worktime-confirmation-submission.js` - confirmation + automatic duplicate cleanup; `_submitted` map guards against Slack retries
6. `listeners/views/view-utils.js` - `createWorktimeEntryView()`, one modal per project/task pair. Detail lines are prefixed ◆ 프로젝트 / # 작업 코드 / ◷ 날짜 / ⌂ 근무 장소 (not emoji). With 2+ pairs: a `*작업 코드 n/total*` line on top, a `다음에 입력할 작업 코드` list, and submit reads `다음 (n/total)` until the last pair (`제출`); a single pair shows none of these. From the second pair on it also lists the entries already entered in this request

These modals are shared with `/request-overtime` (`mode: 'overtime'` in `private_metadata`). Keep overtime-only rules gated on mode; see the `overtime` skill.

## Edit flow (`/part-time edit`)
1. Opens `worktime_edit_date_modal`
2. `listeners/views/worktime-edit-date-selection.js` - pick a date from recent entries. When duplicates exist, `buildDateSelectionView()` shows a preview plus two buttons (only then):
   - `refresh_date_list` -> `listeners/actions/worktime-refresh-date-list.js` (re-fetch, update in place with loading state)
   - `remove_all_duplicate_entries` -> `listeners/actions/worktime-remove-all-duplicate-entries.js` (bulk delete, then refresh)
3. `listeners/views/worktime-edit-selection.js` - pick entry to edit/delete
4. `listeners/views/worktime-edit-submission.js` - update the row

## Duplicate flow (`/part-time duplicate [email|all]`)
Self by default; a specific email or `all` needs admin (`ADMIN_EMAILS`).
1. `openDuplicateCheckModal()`
2. `listeners/views/worktime-duplicate-selection.js` - groups, delete markers, pagination
3. `listeners/views/worktime-duplicate-submission.js` - batch delete marked rows
Logic: `utils/worktimeDuplicates.js` (`findDuplicateGroups`, `markRowsToDelete`, `keptRowIndex`).

## Hours (`/part-time my-hour [email]`)
`listeners/commands/my-hour.js` - total hours for self, or another user (admin only). Reads `GOOGLE_WORKTIME_SPREADSHEET_ID` / `GOOGLE_WORKTIME_TAB_NAME` (default "Worktime").

## Gotchas
- Sheets returns times per cell format: `3:00`, `18:00:00`, or Korean `오전 7:40:00`. Normalize (optional 오전/오후, zero-pad) before comparing
