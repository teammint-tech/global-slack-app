# AGENTS.md - Global TeamMint VN Slack App

Slack app for Global TeamMint VN built with **@slack/bolt** v3 (Socket Mode locally, Vercel serverless in prod). Records part-time worktime and overtime in Google Sheets. The project list comes from a Google Sheet, not code (see Projects).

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

## Projects

- `sheetsClient.getProjects()` reads `PJ CODE` tab (A=Project Code, B=Project Name, C=비고, D=Project) of spreadsheet `1lLSQjmIe4yjzB6JRWZ2v_0_BQFuB0ZZqTn8h3BK8Ahc` (env `GOOGLE_PROJECTS_SPREADSHEET_ID` / `GOOGLE_PROJECTS_TAB_NAME`). Returns `{ [Project]: { code, name, displayName } }`
- Key is the column D name (e.g. `Craver`, `하나은행_브랜딩`); it is the Slack option value and `pair.project`. Duplicate names: the lower row wins (old codes stay above)
- 5-minute in-memory cache per instance; on fetch failure the last good list is used. Sheet edits show up within 5 minutes, or on restart
- `getTaskCodes(projectNames)` reads every cell of the task-code tab (`GOOGLE_TASK_CODES_*` env) and maps each code by its `<Project>_` prefix, longest name first (`Craver_JP_` beats `Craver_`). Column order does not matter; codes without a matching prefix are dropped
- Projects with no task codes (e.g. GlobalTeam) skip the task-code step automatically
- Adding a project = add a row in `PJ CODE` + task codes named `<Project>_...`; no code change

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
