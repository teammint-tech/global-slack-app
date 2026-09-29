# AGENTS.md - Global TeamMint VN Slack App

Slack app for Global TeamMint VN built with **@slack/bolt** v3 (Socket Mode locally, Vercel serverless in prod). Records part-time worktime and overtime in Google Sheets. Projects: Craver, LG, Encar, GlobalTeam.

## Skills (load the one that matches the task)

- `part-time` - `/part-time` entry, edit, duplicate cleanup, my-hour
- `overtime` - `/request-overtime`, approval DMs, reminder/archive cron, overtime sheet layout
- `deploy-and-env` - Vercel deploy, env vars, local testing with Slack, cron auth
- `landing-page` - Next.js landing page at `/`

## Layout

- `app.js` (Socket Mode, local), `app-oauth.js` (OAuth/HTTP), `api/slack/events.js` (Vercel prod, Bolt + ExpressReceiver), `api/cron/` (Vercel cron routes)
- `listeners/index.js` registers `commands/`, `views/`, `actions/`, `shortcuts/`, `events/`, `messages/`; each folder has an `index.js` that registers its handlers. New handlers must be added there
- `utils/googleSheetsClient.js` - singleton Sheets client (`readSheetData`, `appendTimeRecord`, `updateRange`, ...)
- `utils/debugLogger.js` - `debugLog()` to console + `/tmp/slack_debug.log`
- `tests/` - node:test specs, Sheets and Slack client mocked in each spec

## Commands

```bash
node --test 'tests/**/*.spec.js'   # all tests (no test script in package.json)
npm run dev                        # local Slack app via nodemon (needs a Socket Mode app, see deploy-and-env)
```

## Conventions

- Code comments in Korean; user-facing Slack text in Korean
- Keep files around 200-300 lines; split before going past 300
- Conventional commits: `feat(scope): lowercase subject` plus bullet points; no AI co-authored-by lines
- Commit as soon as a feature is finished and tests pass, on the current branch (main is fine)
- Never push: pushing main deploys to prod on Vercel. The user pushes
