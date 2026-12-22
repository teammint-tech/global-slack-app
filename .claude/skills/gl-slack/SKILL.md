---
name: gl-slack
description: Use for global-slack-app work - /part-time worktime entry, edit, duplicate cleanup and my-hour; /request-overtime requests, approver DMs, approval statuses, overtime sheet and reminder/archive cron; Vercel deploy, env vars, cron auth, Slack manifest and local testing; code layout, adding handlers and restructuring; the Next.js landing page; posting a channel notice (maintenance window, reminder) as the bot with scripts/slack/post-message.sh; past incidents and documenting a new one. Topics are also commands - /gl-slack:<topic>.
---

# gl-slack

Procedures for the Global TeamMint VN Slack app, one folder per topic. `AGENTS.md` holds the repo map and conventions; read it first.

1. Invoked as `/gl-slack:<topic>` (or `/gl-slack <topic>`): read `<topic>/index.md` in this folder and follow it.
2. Otherwise pick the row below that matches the task and read only that topic's `index.md`. Load a second topic only when the first one points to it.

| Topic | Use when |
|---|---|
| `structure` | Lint and format (`pnpm check`, `biome.json` rules), where code lives (`features/overtime`, `features/part-time`, `features/shared`), adding a handler, command or Sheets method, moving or splitting files without behavior change, shared constants and helpers (`utils/sheets/constants.js`, `utils/vnTime.js`, `utils/admin.js`, `utils/sheetFormat.js`), the project hooks |
| `part-time` | `/part-time` worktime entry, edit, duplicate cleanup, my-hour, the Worktime sheet |
| `overtime` | `/request-overtime` requests, approver DMs, approval statuses, the overtime sheet tab, the reminder/archive cron |
| `deploy-and-env` | Vercel deploy, env vars, cron auth, the Slack manifest, running the app against Slack locally |
| `landing-page` | The Next.js landing page at `/` (UI, styles, Next.js config) |
| `post-notice` | Post a notice (maintenance window, reminder) to a Slack channel as the bot with `scripts/slack/post-message.sh`: message file, mentions, title + thread reply, preview, test DM |
| `incidents` | A user reports a problem (check for a past match), or documenting a resolved incident |

Adding a topic: create `<topic>/index.md` here (no frontmatter), add a row above, and add `.claude/commands/gl-slack/<topic>.md` so `/gl-slack:<topic>` exists. Update the Skills table in `AGENTS.md`.
