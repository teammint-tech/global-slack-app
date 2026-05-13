# CLAUDE.md - Global TeamMint VN Slack App

## Project Overview

Slack app for Global TeamMint VN built with **@slack/bolt** (v3.17.1) using Socket Mode. Integrates with Google Sheets for time tracking (worktime + overtime). Supports projects: Craver, LG, Encar, GlobalTeam.

## Quick Reference: Commands & File Map

### `/part-time` (Worktime Entry - Multi-step Modal Flow)

**Entry point:** `listeners/commands/worktime-entry.js`

**Full flow (in order):**

1. `listeners/commands/worktime-entry.js` - Opens `project_selection_worktime_modal`
2. `listeners/views/project-selection-worktime.js` - Project/date/place selection. Exports: `PROJECT_INFO`, `TASK_CODES`, `WORKING_PLACE_LABELS`
3. `listeners/views/task-code-selection.js` - Task code selection per project
4. `listeners/views/worktime-entry-submission.js` - Time entry per project-task pair, uploads to Google Sheets
5. `listeners/views/view-utils.js` - `createWorktimeEntryView()` modal builder

**Shortcut:** `listeners/shortcuts/part-time-entry-shortcut.js` (same flow)

**Config data lives in:** `listeners/views/project-selection-worktime.js` (PROJECT_INFO, TASK_CODES, WORKING_PLACE_LABELS)

---

### `/request-overtime` (Overtime Entry)

**Entry point:** `listeners/commands/time-entry.js`

**Full flow (in order):**

1. `listeners/commands/time-entry.js` - Opens `time_entry_modal`
2. `listeners/views/project-selection-overtime.js` - Project selection (has its own PROJECT_INFO)
3. `listeners/views/time-entry-submission.js` - Date/time/reason form, uploads to Google Sheets

**Shortcut:** `listeners/shortcuts/overtime-request-shortcut.js` (same flow)

---

### Registered Commands Summary

| Command | Handler file | Notes |
|---------|-------------|-------|
| `/part-time` | `listeners/commands/worktime-entry.js` | Opens project selection modal |
| `/part-time edit` | `listeners/commands/worktime-entry.js` | Subcommand via `body.text === "edit"` |
| `/part-time my-hour` | `listeners/commands/worktime-entry.js` | Subcommand via `body.text === "my-hour"`, delegates to `my-hour.js` |
| `/request-overtime` | `listeners/commands/time-entry.js` | |
| `/sample-command` | `listeners/commands/sample-command.js` | Template only |

---

### `/sample-command` (Template)

**Files:** `listeners/commands/sample-command.js`

---

## Shared Utilities

| File | Purpose |
|------|---------|
| `utils/googleSheetsClient.js` | Singleton Google Sheets client. Methods: `appendTimeRecord()`, `readSheetData()`, `getWorktimeRecords()`, `getTaskCodes()` |
| `utils/debugLogger.js` | Debug logging to console + `/tmp/slack_debug.log` |

## Listener Registration

| File | Registers |
|------|-----------|
| `listeners/index.js` | Hub - imports all sub-registries |
| `listeners/commands/index.js` | All slash commands |
| `listeners/views/index.js` | All modal view submissions |
| `listeners/actions/index.js` | Interactive component actions |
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

### Notifications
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
- Always work on feature branches, not main
