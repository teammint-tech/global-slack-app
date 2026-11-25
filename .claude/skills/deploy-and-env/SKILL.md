---
name: deploy-and-env
description: Vercel deployment, environment variables, cron auth, and how to test the Slack app locally. Use when deploying, adding or changing env vars, debugging prod requests or cron runs, or running the app against Slack locally.
---

# Deploy and environment

## Vercel
- Project `global-teammint-vn-slack-app` (linked in `.vercel/`). Pushing main deploys to prod; the user pushes
- Routes: `/` Next.js landing page, `/api/slack/events` Bolt handler, `/api/cron/*` cron routes
- `api/slack/events.js` uses `processBeforeResponse: true`: the HTTP response goes out only after the whole handler finishes, so slow work after `ack()` still counts toward Slack's 3s
- Cron schedules in `vercel.json` are UTC. Hobby plan: each cron at most once a day, fires up to 59 min late; more frequent expressions fail the deploy
- Env vars apply only to new deployments; redeploy after `vercel env add`
- Logs: `vercel logs --since 30m --json` (filter by `requestPath`)

## Deploy window (repo is private)
- Hobby cannot deploy a private repo owned by a GitHub org, and `teammint-tech/global-slack-app` stays private (git history holds staff worktime data, deleted CSV in `3fd5b0a`)
- Deploy = `scripts/repo-public.sh` (asks y/N), `git push origin main`, wait for the Vercel deployment to be Ready, `scripts/repo-private.sh`. The user runs all of these; never run them or push yourself
- `repo-private.sh` reads the `Vercel` commit status of `origin/main` and asks before going private if it is not `success`

## Slack manifest
- `manifest.json` changes (`usage_hint`, command descriptions, scopes) do not reach Slack on deploy: paste the manifest into the Slack app config (App Manifest page) after the change ships

## Env vars
- Slack: `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_APP_TOKEN` (Socket Mode), `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` (OAuth)
- Google: `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SPREADSHEET_ID_WORKTIME`, `GOOGLE_SPREADSHEET_ID_OVERTIME`, `GOOGLE_WORKTIME_SPREADSHEET_ID` (my-hour), `GOOGLE_WORKTIME_TAB_NAME` (default "Worktime")
- `ADMIN_EMAILS` (comma-separated, admin-only queries), `TIME_ENTRY_NOTIFICATION_RECIPIENTS` (user/channel IDs)
- `CRON_SECRET` (Production only): Vercel sends it as `Authorization: Bearer ...`; cron routes reject all calls when it is unset

## Local testing
- The prod Slack app (`manifest.json`) has Socket Mode off and points at the Vercel request_url, so `npm run dev` connects but gets no events (`[WARN] Socket Mode is not turned on.`). Never turn Socket Mode on in the prod app: every user's commands would go to the laptop
- Use a separate dev Slack app (Socket Mode on, own `SLACK_BOT_TOKEN` / `SLACK_APP_TOKEN` in local `.env`, renamed commands)
- Local scripts can load env with `process.loadEnvFile('.env')` (dotenv is not importable from outside the repo)
- Cron routes create `App` with `tokenVerificationEnabled: false`, otherwise a bad token crashes on the startup `auth.test`
