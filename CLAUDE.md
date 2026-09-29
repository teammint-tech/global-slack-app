# CLAUDE.md - Global TeamMint VN Slack App

## Project Overview

Slack app for Global TeamMint VN built with **@slack/bolt** (v3.17.1) using Socket Mode / Vercel Serverless. Integrates with Google Sheets for time tracking (worktime + overtime) and duplicate entry management. Supports projects: Craver, LG, Encar, GlobalTeam.

## Quick Reference: Commands & File Map

### `/part-time` (Worktime Entry - Multi-step Modal Flow & Subcommands)

**Entry point:** `listeners/commands/worktime-entry.js`

#### 1. Standard Entry Flow
1. `listeners/commands/worktime-entry.js` - Opens `project_selection_worktime_modal`
2. `listeners/views/project-selection-worktime.js` - Project/date/place selection. Exports: `PROJECT_INFO`, `TASK_CODES`, `WORKING_PLACE_LABELS`
3. `listeners/views/task-code-selection.js` - Task code selection per project
4. `listeners/views/worktime-entry-submission.js` - Time entry per project-task pair, uploads to Google Sheets
5. `listeners/views/worktime-confirmation-submission.js` - Handles post-submission worktime confirmation and automatic duplicate cleanup
6. `listeners/views/view-utils.js` - `createWorktimeEntryView()` modal builder

**Shortcut:** `listeners/shortcuts/part-time-entry-shortcut.js` (same flow)
**Config data lives in:** `listeners/views/project-selection-worktime.js` (PROJECT_INFO, TASK_CODES, WORKING_PLACE_LABELS)

#### 2. Edit Flow (`/part-time edit`)
1. `listeners/commands/worktime-entry.js` (with `arg === "edit"`) - Opens date selection modal (`worktime_edit_date_modal`)
2. `listeners/views/worktime-edit-date-selection.js` - User selects date from recent entries. When duplicates exist, shows a duplicate preview section and **two action buttons** (Refresh, Remove All Duplicates) rendered conditionally
3. `listeners/views/worktime-edit-selection.js` - Opens entry list for selected date; supports selecting entry to edit/delete
4. `listeners/views/worktime-edit-submission.js` - Updates worktime record in Google Sheets

#### 3. Duplicate Management Flow (`/part-time duplicate [email|all]`)
1. `listeners/commands/worktime-entry.js` (with `arg === "duplicate"`) - Checks permissions (self, or specific user / `all` for admins) and calls `openDuplicateCheckModal()`
2. `listeners/views/worktime-duplicate-selection.js` - Displays duplicate worktime groups, deletion markers, and pagination controls
3. `listeners/views/worktime-duplicate-submission.js` - Executes batch deletion of marked duplicate rows in Google Sheets

#### 4. Worktime Hours Summary (`/part-time my-hour [email]`)
Delegates to `listeners/commands/my-hour.js` to calculate total recorded hours for self or target user (admin only).

---

### `/request-overtime` (Overtime Entry)

**Entry point:** `listeners/commands/time-entry.js`

**Flow:** reuses the `/part-time` modals with `mode: 'overtime'` in `private_metadata`.
1. `listeners/commands/time-entry.js` - `buildOvertimeProjectSelectionView()` opens `project_selection_worktime_modal` (mode overtime)
2. `project-selection-worktime.js` → `task-code-selection.js` → `worktime-entry-submission.js` (same as part-time). Overtime-only rules gated on mode: 3-day date limit (`utils/overtimeDeadline.js`), 사유 required, no part-time sheet overlap check
3. `listeners/views/overtime-confirmation-submission.js` (`overtime_confirmation_modal`) - one row per project/task in the overtime tab (A:L, E = Project Name, F = Project Code), then approval DM
4. `listeners/actions/overtime-approval.js` - approve/reject buttons carry all row numbers; writes N = Approver (name from APPROVERS map), O = Approval Status (대기/승인/반려/보관; old English rows still read), P = Rejection Reason. Reject opens `overtime_reject_modal` (reason required). Status re-checked on click and on modal submit; already-handled shows the approver name. DMs are a `card` (summary, body max 200 chars) plus a `markdown` table of entries; after a click the message is rebuilt from sheet rows A:P, since markdown blocks don't keep block_id

**Shortcut:** `listeners/shortcuts/overtime-request-shortcut.js` (same flow)
**Cron:** `vercel.json` runs `api/cron/overtime-reminders.js` 4 times a day at 08:00/11:30/13:00/18:00 VN (4 separate daily crons, since Hobby allows once a day per cron; schedules are UTC). Logic in `listeners/actions/overtime-reminders.js`: pending requests older than 24h get one new approver DM with buttons, and Q = Reminded At is written so later checks skip it; older than 48h get O = 보관 and an archived DM to the requester plus a separate approver version to each approver (both sent even if the submitter is an approver). Rows are grouped into requests by consecutive rows + same email + Created At within 60s. Needs `CRON_SECRET` env (Vercel sends it as Bearer token; unset = all calls rejected)

---

### Registered Commands Summary

| Command | Handler file | Notes |
|---------|-------------|-------|
| `/part-time` | `listeners/commands/worktime-entry.js` | Opens project selection modal |
| `/part-time edit` | `listeners/commands/worktime-entry.js` | Subcommand via `body.text === "edit"`, multi-step edit modal flow |
| `/part-time duplicate` | `listeners/commands/worktime-entry.js` | Subcommand via `body.text === "duplicate [email\|all]"`, duplicate detection & management modal |
| `/part-time my-hour` | `listeners/commands/worktime-entry.js` | Subcommand via `body.text === "my-hour [email]"`, delegates to `my-hour.js` |
| `/request-overtime` | `listeners/commands/time-entry.js` | Opens project selection modal in overtime mode |
| `/sample-command` | `listeners/commands/sample-command.js` | Template only |

---

### `/sample-command` (Template)

**Files:** `listeners/commands/sample-command.js`

---

## Shared Utilities

| File | Purpose |
|------|---------|
| `utils/googleSheetsClient.js` | Singleton Google Sheets client. Methods: `appendTimeRecord()`, `readSheetData()`, `getWorktimeRecords()`, `updateTimeRecord()`, `findWorktimeRowIndex()`, `getRecentWorktimeEntries()`, `getWorktimeEntriesForDate()`, `getAllWorktimeEntries()`, `deleteWorktimeRows()`, `getTaskCodes()`, `setupHeaders()` |
| `utils/worktimeDuplicates.js` | Duplicate entry detection logic (`findDuplicateGroups()`, `markRowsToDelete()`, `keptRowIndex()`) |
| `utils/debugLogger.js` | Debug logging to console + `/tmp/slack_debug.log` |

## Action Handlers

| File | `action_id` | Purpose |
|------|-------------|----------|
| `listeners/actions/worktime-refresh-date-list.js` | `refresh_date_list` | Re-fetches recent worktime entries and updates the date selection modal in-place (shows loading spinner state) |
| `listeners/actions/worktime-remove-all-duplicate-entries.js` | `remove_all_duplicate_entries` | Bulk-deletes all duplicate rows for the user, then refreshes the date selection modal (shows loading spinner state) |

> **Note:** Both buttons are rendered **only when duplicates are detected** in `buildDateSelectionView()` inside `worktime-edit-date-selection.js`. The older `worktime-refresh-entry-list` and `worktime-remove-duplicate-entries` action files have been removed.

## Listener Registration

| File | Registers |
|------|-----------|
| `listeners/index.js` | Hub - imports all sub-registries |
| `listeners/commands/index.js` | All slash commands |
| `listeners/views/index.js` | All modal view submissions (`worktime-edit-date-selection`, `worktime-edit-selection`, `worktime-edit-submission`, `worktime-duplicate-selection`, `worktime-duplicate-submission`, `worktime-confirmation-submission`, etc.) |
| `listeners/actions/index.js` | Interactive component actions (`refresh_date_list`, `remove_all_duplicate_entries`) |
| `listeners/shortcuts/index.js` | Global shortcuts |
| `listeners/events/index.js` | Slack events (app_home_opened) |
| `listeners/messages/index.js` | Message patterns |

## App Entry Points

| File | Mode | Use |
|------|------|-----|
| `app.js` | Socket Mode | Local Slack dev |
| `app-oauth.js` | OAuth/HTTP | Development |
| `api/slack/events.js` | HTTP/Serverless | Vercel production (Bolt + ExpressReceiver) |

## Environment Variables

### Slack
- `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` (Socket Mode)
- `SLACK_SIGNING_SECRET`, `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` (OAuth)

### Google Sheets
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`
- `GOOGLE_SPREADSHEET_ID_WORKTIME` (worktime records)
- `GOOGLE_SPREADSHEET_ID_OVERTIME` (overtime records)
- `GOOGLE_WORKTIME_SPREADSHEET_ID` (for /my-hour queries)
- `GOOGLE_WORKTIME_TAB_NAME` (default: "Worktime")

### Permissions & Notifications
- `ADMIN_EMAILS` (comma-separated admin user emails for `/my-hour [email]` queries)
- `CRON_SECRET` (Vercel Cron auth for `/api/cron/overtime-reminders`)
- `TIME_ENTRY_NOTIFICATION_RECIPIENTS` (comma-separated user/channel IDs)

## Development

```bash
npm run dev          # Start Slack app locally (Socket Mode via nodemon)
npm run next:dev     # Start Next.js landing page locally
npm run next:build   # Build Next.js for production
```

## Landing Page (Next.js)

Root of the repo doubles as a Next.js app deployed to Vercel.

| Path | Purpose |
|------|---------|
| `app/` | Next.js App Router pages |
| `app/page.tsx` | Landing page (`/`) |
| `app/layout.tsx` | Root layout, Plus Jakarta Sans font |
| `app/globals.css` | Design tokens, animations |
| `app/components/` | Client components |
| `public/` | Static assets |
| `next.config.ts` | Next.js config |
| `tsconfig.json` | TypeScript config |
| `postcss.config.mjs` | Tailwind CSS v4 |

Vercel routes: `/` serves the Next.js landing page; `/api/slack/events` serves the Bolt serverless handler.

## Git Conventions

- Conventional commits: `feat(scope):`, `fix(scope):`, `chore(scope):` etc.
- No AI co-authored-by lines
- Commit automatically as soon as a feature is finished and tests pass, without waiting to be asked
- Commit on the current branch (committing directly on main is fine); never push, pushing main deploys to prod on Vercel

