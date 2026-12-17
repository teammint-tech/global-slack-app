# /part-time

Entry point: `features/part-time/command.js` (routes the subcommand from `body.text` to `entry.js` (new entry), `edit.js`, `duplicate.js`; `my-hour` stays inline). Shortcut: `features/part-time/shortcut.js` (same flow).

## Entry flow (`/part-time`)
1. `features/part-time/entry.js` opens `project_selection_worktime_modal`
2. `features/shared/project-selection.js` - project/date/place. Projects and task codes come from Sheets (`getProjects()`, `getTaskCodes()`, see AGENTS.md Projects); `WORKING_PLACE_LABELS` lives in `view-utils.js`
3. `features/shared/task-code-selection.js` - task code per project (projects without codes skip this step). The multi-select `hint` (set in `project-selection.js`) tells users each selected code gets its own time entry; users missed this before
4. `features/shared/entry-submission.js` - times per project/task, upload to Sheets. Overlap check and its two messages (saved sheet row vs earlier entry in this request) live in `features/shared/overlap.js`
5. `features/part-time/confirmation-submission.js` - confirmation + automatic duplicate cleanup; `_submitted` map guards against Slack retries
6. `features/shared/view-utils.js` - `createWorktimeEntryView()`, one modal per project/task pair. Detail lines are prefixed ◆ 프로젝트 / # 작업 코드 / ◷ 날짜 / ⌂ 근무 장소 (not emoji). With 2+ pairs: a `*작업 코드 n/total*` line on top, a `다음에 입력할 작업 코드` list, and submit reads `다음 (n/total)` until the last pair (`제출`); a single pair shows none of these. From the second pair on it also lists the entries already entered in this request

These modals are shared with `/request-overtime` (`mode: 'overtime'` in `private_metadata`). Keep overtime-only rules gated on mode; see `gl-slack:overtime`.

## Edit flow (`/part-time edit`)
1. Opens `worktime_edit_date_modal`
2. `features/part-time/edit-date-selection.js` - pick a date from recent entries. When duplicates exist, `buildDateSelectionView()` shows a preview plus one button (only then):
   - `remove_all_duplicate_entries` -> `features/part-time/remove-all-duplicates.js` (bulk delete, then refresh the list in place with a loading state)
3. `features/part-time/edit-selection.js` - pick entry to edit/delete
4. `features/part-time/edit-submission.js` - update the row

## Duplicate flow (`/part-time duplicate [email|all]`)
Admin only in every mode, own rows included: the caller must be in `DUPLICATE_CHECK_ADMIN_EMAILS` (hardcoded in `features/part-time/duplicate.js`; `ADMIN_EMAILS` is not read here). No argument checks the caller's own rows, an email checks that user, `all` checks everyone.
1. `openDuplicateCheckModal()`
2. `features/part-time/duplicate-selection.js` - groups, delete markers, pagination
3. `features/part-time/duplicate-submission.js` - batch delete marked rows
Logic: `features/part-time/duplicates.js` (`findDuplicateGroups`, `markRowsToDelete`, `keptRowIndex`).

## Hours (`/part-time my-hour [email]`)
`features/part-time/my-hour.js` - total hours for self, or another user (admin only). Reads `GOOGLE_SPREADSHEET_ID_WORKTIME`, tab `Worktime ver2` (`WORKTIME_TAB` in `utils/sheets/constants.js`, not an env var).

## Gotchas
- Sheets returns times per cell format: `3:00`, `18:00:00`, or Korean `오전 7:40:00`. Normalize (optional 오전/오후, zero-pad) before comparing; use `toHHMM` / `toMinutes` / `toIsoDate` from `utils/sheetFormat.js`
- Known gap: the 7-day cutoff for `/part-time edit` (`getRecentWorktimeEntries` in `utils/sheets/worktime.js`) is a UTC date, so between 00:00 and 07:00 VN it covers one extra day. Left as is on purpose; a fix should use `vnToday` from `utils/vnTime.js`. Delete this line once fixed
