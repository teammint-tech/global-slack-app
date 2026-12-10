# /request-overtime

## Flow
Reuses the part-time modals with `mode: 'overtime'` in `private_metadata`.
1. `listeners/commands/time-entry.js` - `buildOvertimeProjectSelectionView()` opens `project_selection_worktime_modal`. Shortcut: `listeners/shortcuts/overtime-request-shortcut.js`
2. `project-selection-worktime.js` -> `task-code-selection.js` -> `worktime-entry-submission.js`. Several task codes = one time-entry modal per code in the same request (step counter and button label: see `gl-slack:part-time`, `view-utils.js`). Overtime-only rules gated on mode: 3-day limit (`utils/overtimeDeadline.js`: VN UTC+7, calendar days, inclusive, future allowed), 사유 required, no part-time overlap check. Overlap is only checked against earlier entries in the same request (`bufferedEntries`); already-submitted overtime rows are not checked. A same-request overlap shows "이번 신청의 앞 항목과 시간이 겹칩니다", not "이미 ... 기록이 있습니다" (`utils/worktimeOverlap.js`)
3. `listeners/views/overtime-confirmation-submission.js` (`overtime_confirmation_modal`) - all rows of a request in one `appendTimeRecords` call (row numbers = first row of `updates.updatedRange` + index; all saved or all failed), then `markOvertimePending(rows, requestId)` writes N:P `["", 대기, ""]` + R request ID (8 hex chars) in one `batchUpdateRanges` call, then the result view. Approver DMs (`_sendToApprovers`, shared with the reminder cron) go out after the reply via `waitUntil` from `@vercel/functions` (no-op locally); the handler returns `{ background }` only so tests can await it. If the DM run dies, rows are already 대기 and the 24h reminder cron sends the buttons. A failed status write is logged; the DMs still go out. Resubmit guard: before saving it reads the last 500 rows (`A:A` for the row count, then `A{n-499}:O{n}`) and skips entries whose date + email + project + task code + start + end already exist as 대기/승인; a match with an empty status (saved, but the run died before 대기 + DMs) is not saved again but gets the approval DM with its existing row (반려/보관 rows can be resubmitted, legacy English statuses go through `_status`; dates and times are normalized from sheet display formats like `2026. 12. 9` / `오후 6:00:00` with `_date` / `_hhmm`, shared from `overtime-approval.js`). If every entry is already there it shows the normal 제출 완료 view and sends no approval DM; if the read fails it saves anyway. Why: save + approver DMs run before the HTTP reply (`processBeforeResponse`), a 2+ row request passes Slack's 3s, the user sees an error and clicks again (duplicate requests seen 2026-12-09). Not covered: a second click within ~1-2s while the first is still writing (`ponytail:` note). Test: `tests/views/overtime-confirmation-submission.spec.js`
4. `listeners/actions/overtime-approval.js` - approve/reject. Reject opens `overtime_reject_modal` (reason required). Status re-checked on click and on modal submit; the second approver sees `{name}님이 이미 처리한 요청입니다. (승인)`. Concurrent clicks (both read 대기): after writing, `_decide` re-reads; only the approver whose decision is still in the sheet (last writer) sends notices, the other's DM shows `이미 처리한 요청`. Narrows the race, does not close it (no lock store, by choice 2026-12-10). `_writeApproval` (decisions, archive, pending) writes every row's N:P in one `batchUpdateRanges` call
5. `/request-overtime my-hour [month]` - `listeners/commands/overtime-my-hour.js`: `month` is `YYYY-MM` / `YYYY.MM` / `YYYY/MM` or bare `M` (the most recent such month, VN: `12` in January is last December), parsed by `parseMonth` in `time-entry.js`; a bad month, extra args or a non-email `@` token get an ephemeral usage error; default is this month (VN). An arg with `@` is still read as a target email (`ADMIN_EMAILS` only), kept out of `usage_hint` and README on purpose. Shows that month's own rows from A2:P as an ephemeral `markdown` table (날짜/프로젝트/작업 코드/시간/상태), date ascending, split into one markdown block per 8 rows (a single table past 8 rows renders broken in Slack). Above it: `*name* (email)` + bullets for total hours and per-project hours (승인 only) and status counts
6. `listeners/actions/overtime-reminders.js` + `api/cron/overtime-reminders.js` - reminder/archive cron (below)

## Config (in `overtime-approval.js`)
- `OVERTIME_SPREADSHEET_ID`, `OVERTIME_TAB` hardcoded. `'Overtime_260929'` (gid 224783620) is the live tab, not a test tab; summary tab `정리` must count only 승인
- `APPROVER_NAMES` email -> name. Button DMs go to `getApprovers()`: jyj6070 (윤지윤), sykwon (권세영). After approve/reject, `_notifyReceivers()` sends a decision notice (headline `[초과근무 · 처리 확인] {approver}님이 {name}님의 신청을 승인했습니다`, card, table, no buttons) to every `OT_REQUEST_RECEIVERS` member: both approvers incl. the one who clicked, plus ghjoe (Gyuheon). Vercel Flags boolean `overtime-test-mode` on -> both lists become hoan (호안) only. Evaluated per call via `@vercel/flags-core` (OIDC on Vercel), no redeploy needed; evaluation failure falls back to default. Skipped under `node --test` (`NODE_TEST_CONTEXT`). Toggle: `vercel flags enable|disable overtime-test-mode --environment production`

## Sheet layout (overtime tab, header is user-defined)
A Date, B Email, C Name, D Project, E Project Name, F Project Code, G Task Code, H Start, I End, J Working Place, K OT Reason, L Created At (`'YYYY.MM.DD  HH:MM:SS` VN, text), M Working Duration (ARRAYFORMULA, never write), N Approver (name), O Approval Status, P Rejection Reason, Q Reminded At, R Request ID (same value on every row of one request; rows before 2026-12-10 have none).
- O values: 대기 / 승인 / 반려 / 보관. Old English rows (PENDING/APPROVED/REJECTED) are mapped by `LEGACY_STATUS`
- Approve/reject buttons and reminder DMs carry sheet row numbers: never delete, sort or insert rows above existing ones in the live tab, or a pending button approves the wrong row. Rows are only appended at the bottom

## DMs
- Every DM: first block is a `section` status line `*[초과근무] ...*` (phone previews show the first text block, not `text`), then a `card` (summary), a `divider`, and a `markdown` table
- Approver card: title `{name} ({email})`, subtitle date, buttons 반려 / 승인. Requester card: title `초과근무 신청 · {date}`, subtitle `승인자/반려자: {name}`
- Card body = total, a line, hours per project; capped at 200 chars
- After a click the message is rebuilt from sheet rows A:P, not from `body.message.blocks`
- Result line after a click is a `section` (context blocks don't render `>` quotes): `내가 승인했습니다.` / `내가 반려했습니다.` + `*반려 사유*` quote

## Reminder / archive cron
- `vercel.json`: 4 daily crons at 08:00 / 11:30 / 13:00 / 18:00 VN (UTC `0 1`, `30 4`, `0 6`, `0 11`; Hobby = once a day per cron, up to 59 min late). Each is `/api/cron/overtime-reminders?at=...`
- Each run reads A2:R, groups 대기 rows into requests by R (Request ID). Rows without an ID fall back to consecutive rows + same email + Created At within 60s, and are never merged with ID rows
- Age >= 24h and Q empty: one reminder DM to each approver with buttons, then write Q. Age >= 48h: O = 보관, DM to the requester (`{name}님의 신청이 48시간 내 처리되지 않아 보관되었습니다`) and a separate DM to each approver (`{name}님의 승인 요청이 ...`), both even if the requester is an approver
- Clicking an archived request shows `48시간 내 처리되지 않아 보관된 요청입니다. (보관)` and writes nothing
- Route requires `Authorization: Bearer ${CRON_SECRET}`; unset = every call 401

## Slack limits that bit us
- Card: body 200 chars, title/subtitle 150, max 3 buttons; over the limit Slack rejects the whole message
- Markdown block: 12,000 chars per payload, `block_id` not kept
- mrkdwn `*bold*` fails when the closing `*` is followed by Korean (`*호안*님`); bold the whole line instead. CommonMark `** text **` with inner spaces is not bold

## Tests
`tests/actions/overtime-approval.spec.js`, `tests/actions/overtime-reminders.spec.js`, `tests/views/overtime-deadline.spec.js`, `tests/views/overtime-confirmation-submission.spec.js` (resubmit guard: the sheet is an in-memory A:P array). Tests use an approver that is active in `APPROVERS`; update them when the map changes.
