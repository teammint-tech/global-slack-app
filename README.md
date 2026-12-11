# Global TeamMint VN Slack App

Slack app that records part-time worktime and overtime in Google Sheets. Built on `@slack/bolt` v3. Runs in Socket Mode locally and as a Vercel serverless function in production.

## Commands

| Command | Description |
|---|---|
| `/part-time` | Log worktime per project and task code (Craver, LG, Encar, GlobalTeam) |
| `/part-time edit` | Edit or delete an existing entry; offers duplicate cleanup when duplicates exist |
| `/part-time duplicate [email\|all]` | Find and remove duplicate entries. `email` and `all` are admin only |
| `/part-time my-hour [email]` | This month's worktime. `email` is admin only |
| `/request-overtime` | Submit an overtime request; approvers get a DM to approve or reject |
| `/request-overtime my-hour [month]` | Your overtime rows with approval status for `month` (`YYYY-MM`, or `M` for the most recent such month), default this month |

Pending overtime requests get a reminder after 24h and are archived after 48h by a Vercel cron (`vercel.json`).

## Layout

```text
api/slack/events.js   Production Bolt handler (ExpressReceiver)
api/cron/             Vercel cron routes
app.js                Local entry point (Socket Mode)
app-oauth.js          OAuth/HTTP entry point
app/                  Next.js landing page
features/             one folder per command (overtime, part-time) plus shared modals; each index.js registers its handlers
listeners/            index.js calls each feature's register, plus App Home and the Bolt sample listeners
utils/                Google Sheets client, debug logger, helpers
tests/                node:test specs
manifest.json         Slack app manifest
```

## Development

Requires Node.js 18+ and a Google service account with edit access to the sheets.

```bash
pnpm install
cp .env.sample .env
pnpm dev                          # Slack app, Socket Mode
pnpm next:dev                     # landing page
node --test 'tests/**/*.spec.js'     # tests
```

The production Slack app has Socket Mode off, so `pnpm dev` receives no events with its tokens. Use a separate dev Slack app with Socket Mode on.

## Environment

| Variable | Purpose |
|---|---|
| `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET` | Required everywhere |
| `SLACK_APP_TOKEN` | Socket Mode (local) |
| `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` | OAuth mode |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` | Sheets API credentials |
| `GOOGLE_SPREADSHEET_ID_WORKTIME` | Part-time worktime sheet |
| `GOOGLE_TASK_CODES_SPREADSHEET_ID`, `GOOGLE_TASK_CODES_TAB_NAME` | Task code source |
| `ADMIN_EMAILS` | Comma-separated emails allowed to query other users |
| `TIME_ENTRY_NOTIFICATION_RECIPIENTS` | Slack user or channel IDs notified on submission |
| `CRON_SECRET` | Bearer token for cron routes; all cron calls are rejected when unset |

Sheet IDs and tab names (overtime sheet, worktime tab, project and task-code defaults) are in `utils/sheets/constants.js`; overtime approvers are in `features/overtime/config.js`.

## Feature flags

Managed in Vercel Flags and evaluated per request, so changes apply without a redeploy.

| Flag | Effect when on |
|---|---|
| `overtime-test-mode` | Approval DMs, reminders, archive notices and decision notices go to hoan only instead of the real receivers |

```bash
vercel flags enable overtime-test-mode --environment production
vercel flags disable overtime-test-mode --environment production
```

## Deployment

Pushing `main` deploys to production on Vercel. Env var changes take effect on the next deployment. See `VERCEL_DEPLOYMENT.md` and `GOOGLE_SHEETS_SETUP.md` for first-time setup.
