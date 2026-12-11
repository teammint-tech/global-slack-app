# Deploy and environment

## Vercel
- Project `global-teammint-vn-slack-app` (linked in `.vercel/`). Pushing main deploys to prod; the user pushes
- Routes: `/` Next.js landing page, `/api/slack/events` Bolt handler, `/api/cron/*` cron routes
- `api/slack/events.js` uses `processBeforeResponse: true`: the HTTP response goes out only after the whole handler finishes, so slow work after `ack()` still counts toward Slack's 3s
- Cron schedules in `vercel.json` are UTC. Hobby plan: each cron at most once a day, fires up to 59 min late; more frequent expressions fail the deploy
- Env vars apply only to new deployments; redeploy after a change
- Change env vars with `scripts/vercel/env.sh` (`list`, `set NAME`, `remove NAME`, `pull`; `--env` defaults to production, `pull` to development into a gitignored `.env.local`). `set` takes the value from a hidden prompt or stdin (`< key.txt` for `GOOGLE_PRIVATE_KEY`), never argv, and updates when the name exists in that environment, else adds. Production changes ask y/N, or need `--yes` without a terminal. `list --json` and `--dry-run` are reads; `set`/`remove`/`pull` with `--yes` only when the user asked for that change in the current turn, value redirected from a scratch file (rules: AGENTS.md "Scripts for agents")
- Logs: `vercel logs --since 30m --json` (filter by `requestPath`)

## Deploy window (repo is private)
- Hobby cannot deploy a private repo owned by a GitHub org, and `teammint-tech/global-slack-app` stays private (git history holds staff worktime data, deleted CSV in `3fd5b0a`)
- Deploy = `scripts/repo/visibility.sh public` (asks y/N), `git push origin main`, wait for the Vercel deployment to be Ready, `scripts/repo/visibility.sh private`. `status` only reads. Agents never push. `status --json` and `--dry-run` are reads; `public`/`private --yes` only when the user asked for that switch in the current turn (rules: AGENTS.md "Scripts for agents")
- `repo/visibility.sh private` reads the `Vercel` commit status of `origin/main` and asks before going private if it is not `success`

## Slack manifest
- `manifest.json` changes (`usage_hint`, command descriptions, scopes) do not reach Slack on deploy: paste the manifest into the Slack app config (App Manifest page) after the change ships

## Env vars
- Slack: `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_APP_TOKEN` (Socket Mode), `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` (OAuth)
- Google: `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SPREADSHEET_ID_WORKTIME` (also used by my-hour; the `Worktime ver2` tab name and the overtime sheet ID are fixed in `utils/sheets/constants.js`, so `GOOGLE_SPREADSHEET_ID_OVERTIME` is not read)
- `ADMIN_EMAILS` (comma-separated, admin-only queries), `TIME_ENTRY_NOTIFICATION_RECIPIENTS` (user/channel IDs)
- `CRON_SECRET` (Production only): Vercel sends it as `Authorization: Bearer ...`; cron routes reject all calls when it is unset

## Local testing
- The prod Slack app (`manifest.json`) has Socket Mode off and points at the Vercel request_url, so `pnpm dev` connects but gets no events (`[WARN] Socket Mode is not turned on.`). Never turn Socket Mode on in the prod app: every user's commands would go to the laptop
- Use a separate dev Slack app (Socket Mode on, own `SLACK_BOT_TOKEN` / `SLACK_APP_TOKEN` in local `.env`, renamed commands)
- Local scripts can load env with `process.loadEnvFile('.env')` (dotenv is not importable from outside the repo)
- Cron routes create `App` with `tokenVerificationEnabled: false`, otherwise a bad token crashes on the startup `auth.test`
