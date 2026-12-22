# AGENTS.md

Guidance for AI coding agents working in `global-slack-app`.

## What this is

Slack app for Global TeamMint VN, built with **@slack/bolt** v3. It runs on Vercel serverless in prod (Socket Mode only for a separate local dev app). Staff record part-time worktime (`/part-time`) and request overtime (`/request-overtime`, with approver DMs and a reminder cron) into Google Sheets. The project list and task codes come from a Google Sheet, not code (see Projects). The repo root is also a Next.js landing page served at `/`.

## Layout

| Path | Role |
|---|---|
| `api/slack/events.js` | Prod entry on Vercel: Bolt + `ExpressReceiver` with `processBeforeResponse: true`, so the HTTP reply goes out only after the whole handler ends (slow work after `ack()` still counts toward Slack's 3s) |
| `api/cron/` | Vercel cron routes (overtime reminders), `Authorization: Bearer ${CRON_SECRET}` |
| `app.js` / `app-oauth.js` | Local Socket Mode app / OAuth (HTTP) variant |
| `listeners/index.js` | Calls each feature's `register(app)`, plus `events/` (App Home) and the Bolt template `sample-*` listeners left in `commands/`, `views/`, `actions/`, `shortcuts/`, `messages/` |
| `features/<feature>/index.js` | Registers every handler of that feature (command, shortcut, views, actions); a new handler must be added there. Slack callback/action IDs are string literals there |
| `features/overtime/` | `/request-overtime`: `command.js` (+ `my-hour.js`), `shortcut.js`, `confirmation-submission.js`, `approval.js` (approve / reject, approver DMs, decision notices), `reminders.js` (cron), `config.js` (approvers, test-mode flag, `STATUS`; re-exports the sheet ID and tab from `utils/sheets/constants.js`), `sheet.js` (row reads/writes), `messages.js` (DM blocks), `format.js` (hours, table cell, quote; date/time parsing is in `utils/sheetFormat.js`) |
| `features/part-time/` | `/part-time`, `/my-hour`: `command.js` routes subcommands to `entry.js`, `edit.js`, `duplicate.js`, `my-hour.js`; `shortcut.js`, `confirmation-submission.js`, `edit-*`, `duplicate-*`, `remove-all-duplicates.js`, `duplicates.js` |
| `features/shared/` | Entry modals both modes use (`mode: 'overtime'` in `private_metadata`): `project-selection.js`, `task-code-selection.js`, `entry-submission.js`, `view-utils.js`, plus `overlap.js`, `deadline.js` |
| `utils/googleSheetsClient.js` | Singleton Sheets client (`readSheetData`, `appendTimeRecord(s)` (one row is a one-item batch), `updateRange`, `batchUpdateRanges`, ...). Worktime-row methods (`utils/sheets/worktime.js`) and `getProjects` / `getTaskCodes` (`utils/sheets/projects.js`) are written as classes there and copied onto the same singleton, so callers and test mocks keep using `sheetsClient.<method>` |
| `utils/sheets/constants.js` | Sheet IDs and tab names in one place: `WORKTIME_TAB` (`Worktime ver2`), `worktimeSpreadsheetId()` (env `GOOGLE_SPREADSHEET_ID_WORKTIME`), overtime sheet ID / tab (re-exported by `features/overtime/config.js`), project and task-code sheet defaults |
| `utils/debugLogger.js` | `debugLog()` to console + `/tmp/slack_debug.log` |
| `utils/vnTime.js`, `utils/admin.js`, `utils/sheetFormat.js` | Shared helpers: sheet cell values `toHHMM` / `toMinutes` / `toIsoDate` (every display format: `3:00`, `18:00:00`, `오전 7:40:00`, `2026. 12. 9`) and `vnTimestamp` (the `'YYYY.MM.DD  HH:MM:SS` sheet stamp, VN time); Vietnam time (UTC+7) `vnToday`, `vnMonth`; `isAdmin(email)` reads env `ADMIN_EMAILS` (`/part-time duplicate` still uses its own hardcoded list) |
| `app/`, `public/`, `next.config.ts` | Next.js landing page |
| `scripts/` | Grouped by what they touch; `menu.sh` (`pnpm scripts`, or `menu.sh <group>`) picks a group, then a script; `menu.sh --list` prints all. Agent flags (`--json`, `--dry-run`, `--yes`) and rules: see Scripts for agents. `vercel/env.sh list|set|remove|pull` (Vercel env vars; value from a hidden prompt or stdin, never argv; production asks y/N), `vercel/flag.sh on|off|status [flag]` (Vercel feature flag, default `overtime-test-mode`), `repo/visibility.sh public|private|status` (deploy window, see `gl-slack:deploy-and-env`), `slack/post-message.sh` (post a channel notice as the bot, see `gl-slack:post-notice`), `lib/ui.sh` (shared step UI per the `ui:terminal` skill: spinner, ✓/✗ lines, result line, confirm prompt; `UI_VERBOSE=1` streams output). A new script goes in its group folder, sources `../lib/ui.sh`, and gets a menu row |
| `tests/` | node:test specs, `tests/overtime/` and `tests/shared/` mirror `features/`; Sheets and the Slack client are mocked in each spec. `tests/scripts/*.bats` cover `scripts/` with bats and a fake `vercel` on PATH (`tests/scripts/helpers/bin/vercel`). `tests/registrations.spec.js` pins every Slack ID to its handler name: update its `EXPECTED` list when adding or removing a handler |
| `.claude/` | `settings.json` (project hooks, see Hooks), `hooks/`, the `gl-slack` skill and its commands |
| `manifest.json` | Slack app manifest. Changes don't reach Slack on deploy; paste it into the app config |

## Projects

- `sheetsClient.getProjects()` reads the `PJ CODE` tab (A=Project Code, B=Project Name, C=비고, D=Project) of spreadsheet `1lLSQjmIe4yjzB6JRWZ2v_0_BQFuB0ZZqTn8h3BK8Ahc` (env `GOOGLE_PROJECTS_SPREADSHEET_ID` / `GOOGLE_PROJECTS_TAB_NAME`). Returns `{ [Project]: { code, name, displayName } }`
- Key is the column D name (e.g. `Craver`, `하나은행_브랜딩`); it is the Slack option value and `pair.project`. Duplicate names: the lower row wins (old codes stay above)
- 5-minute in-memory cache per instance; on fetch failure the last good list is used. Sheet edits show up within 5 minutes, or on restart
- `getTaskCodes(projectNames)` reads the task-code tab (`GOOGLE_TASK_CODES_*` env) and maps each code by its `<Project>_` prefix, longest name first (`Craver_JP_` beats `Craver_`); codes without a matching prefix are dropped. A tab whose first row has `업무 코드` and `Slack Bot 노출` headers (e.g. `업무 List + SlackBotTaskList`) uses only the `업무 코드` cell of rows where `Slack Bot 노출` is TRUE, so unticking the checkbox hides a code in Slack without a deploy. Any other tab: every cell, column order does not matter (`taskCodeCells` in `utils/sheets/projects.js`). The tab name is quoted in the range, so spaces and `+` are fine
- Projects with no task codes (e.g. GlobalTeam) skip the task-code step automatically. A name mismatch between `PJ CODE` column D and the task-code prefix looks the same, with no error (see `gl-slack:incidents`)
- Adding a project = add a row in `PJ CODE` + task codes named `<Project>_...`; no code change

## Duplicate submissions

Both submit paths guard against the same entry being saved twice, because a slow submit shows the user an error after 3s while the rows are already saved, and the user clicks again.

- Part-time (`features/part-time/confirmation-submission.js`): in-memory retry key for 30s, plus a post-write cleanup that deletes newly appended duplicates
- Overtime (`features/overtime/confirmation-submission.js`): reads the last 500 rows of the overtime tab before saving and skips entries already there as 대기/승인 (same date, email, project, task code, start, end), plus a whole request whose request ID (made when the confirmation modal opens) is already there; all-skipped shows success and sends no approval DM. Two submits at the same moment: after saving, the later copy is marked 중복 with a note (never deleted, since approval buttons carry row numbers) and gets no approval DM. The slow part is also gone: rows are saved in one call and approver DMs go out after the reply (`waitUntil`). Details in `gl-slack:overtime`

## Commands

Package manager is pnpm (`pnpm-lock.yaml`; build scripts allowed in `pnpm-workspace.yaml`). Don't use npm: it would recreate `package-lock.json` and fight pnpm's `node_modules`.

```bash
node --test --test-timeout=10000 'tests/**/*.spec.js'   # all tests (no test script in package.json; run pnpm install first). Keep the timeout: a test awaiting a promise that never settles hangs the run silently
pnpm dev                        # local Slack app via nodemon (needs a separate Socket Mode app, see gl-slack:deploy-and-env)
pnpm next:dev                   # landing page
pnpm test:scripts               # bats tests for scripts/ (fake vercel CLI, no network)
pnpm check                      # lint + format check (Biome with the ultracite preset, biome.json); pnpm fix applies safe fixes
./scripts/vercel/env.sh set NAME --env preview   # set a Vercel env var (hidden prompt; pipe a file for multi-line values)
./scripts/slack/post-message.sh <file.md>   # preview a channel notice, then a menu (see gl-slack:post-notice)
```

## Conventions

- Code comments in Korean; user-facing Slack text in Korean
- Terminal output of `scripts/` (step lines, prompts, warnings, `--help`) in English
- Keep files around 200-300 lines; split before going past 300
- `pnpm check` (Biome + Ultracite) passes before each commit; rules turned off on purpose and why: `gl-slack:structure`
- Conventional commits: `feat(scope): lowercase subject` plus bullet points; no AI co-authored-by lines
- After finishing a change, update the docs it affects before committing: the matching `gl-slack` topic and this file. Put them in the same commit
- Commit as soon as a feature is finished and tests pass, on the current branch (main is fine)
- Never push: pushing main deploys to prod on Vercel. The user pushes
- Ask before running a local script that reads the prod sheets (staff data)
- Never post to Slack yourself: any `slack/post-message.sh` run with `--send`, `--title-only` / `--no-thread`, `--reply` or `--test` posts. Give the user the command

## Hooks

`.claude/settings.json` wires one hook for agents working here:

- `.claude/hooks/run-tests.sh`: after an Edit/Write to app or test JS, runs the full suite and feeds failures back

## Scripts for agents

Every script in `scripts/` runs without a terminal. `./scripts/menu.sh --list` prints them all; each has `--help`.

- Reads, run any time: `vercel/env.sh list [--env E] --json` (`[{name,type,environments}]`, never values), `vercel/flag.sh status [flag] --json` (`{flag,environments:{production:"On"|"Off",...}}`), `repo/visibility.sh status --json` (`{repo,visibility,vercel}`, vercel = deploy state of origin/main). With `--json` stdout holds only the JSON; errors go to stderr with a non-zero exit
- Dry runs, run any time: `--dry-run` on `env.sh set|remove|pull`, `flag.sh on|off`, `visibility.sh public|private` checks login and current state, prints `Dry run: would ...`, writes nothing. `env.sh set --dry-run` needs no value
- Changes, only when the user asked for that exact change in the current turn: `env.sh set NAME --env E --yes < value-file` (value on stdin only; an argv value is refused), `env.sh remove NAME --env E --yes`, `env.sh pull [FILE] --env E --yes`, `flag.sh on|off --yes`, `visibility.sh public|private --yes`. Run the `--dry-run` first and show its line. Without `--yes` and no terminal they refuse (exit 1) and change nothing
- Never pass a secret value through argv or echo it into a pipe in a logged command; write it to a scratch file and redirect it in, then delete the file. Never print `env.sh pull` output files
- Env var changes take effect on the next deployment; say so, and leave the push or redeploy to the user (never push, see Conventions)
- `slack/post-message.sh` stays user-only for anything that posts (see Conventions); its plain preview (`<file.md>` with no action flag) is a read

## Skills

Task-specific procedures live in one skill, `.claude/skills/gl-slack/`, with a folder per topic (`<topic>/index.md`). `/gl-slack:<topic>` (from `.claude/commands/gl-slack/`) loads one directly. Load the matching topic before starting:

| Situation | Skill |
|---|---|
| Finding where code lives, adding a handler / command / Sheets method, moving or splitting files | `gl-slack:structure` |
| `/part-time` entry, edit, duplicate cleanup, my-hour, the Worktime sheet | `gl-slack:part-time` |
| `/request-overtime`, approver DMs, approval statuses, overtime sheet tab, reminder/archive cron | `gl-slack:overtime` |
| Vercel deploy and deploy window, env vars, cron auth, Slack manifest, local testing with Slack | `gl-slack:deploy-and-env` |
| Next.js landing page at `/` | `gl-slack:landing-page` |
| Post a notice (maintenance window, reminder) to a channel as the bot | `gl-slack:post-notice` |
| A user reports a problem (check past incidents), or documenting a resolved one | `gl-slack:incidents` |
