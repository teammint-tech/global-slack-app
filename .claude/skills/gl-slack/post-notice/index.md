# Post a notice to a Slack channel as the bot

`scripts/slack/post-message.sh` posts a message file to a channel as the prod bot (`global_teammint_vn`), with a preview first. Use it for one-off channel notices (maintenance windows, how-to reminders). The app code itself has no channel posts; this is a local tool.

## Rules

- Never run `--send`, `--title-only`, `--reply` or `--test` yourself. Posting is outward-facing: write the file, run the bare preview, and give the user the command. Run a test DM only when the user asks for it
- Keep drafts outside the repo (the user keeps them in `~/personal-projects/obsidian_notes/tobe-sent.md`). Never commit a message file
- Notice text is Korean and formal (`[공지] ... 안내`, `안녕하세요.`, `~주시기 바랍니다`). No closing line such as `감사합니다` or `업무에 참고 부탁드립니다` (the user removed it, 2026-12-10). Load the `msg` skill and lint the draft
- Scope the text to what is actually affected (e.g. an overtime-only window names only `/request-overtime` and says `/part-time` still works); don't mention approve/reject buttons unless asked

## Message file

```markdown
---
channel: C0A6ACLM3T9
---
# [공지] 초과근무 신청 기능 점검 안내
---thread---
<!subteam^S0123456> <@U0A5YRDCTUP> <@U0A5E0F00QK>

안녕하세요. ...
```

- `channel:` is the channel ID (`C...`, bottom of the channel's About tab). `--channel` overrides it
- A first line starting with `# ` is posted as `*# title*`: bold, normal size, the `#` kept. Not a header block (the user wants the `#` visible)
- Below `---thread---` is posted as a reply in the parent's thread. Mentions go where the user puts them; a title-only parent is fine
- Mentions: `<@U...>` for people, `<!subteam^S...>` for a user group. Look up user IDs with the Slack MCP `slack_search_users` (by Korean display name). Group IDs can't be looked up (no `usergroups:read`): the user copies it in Slack (group, "⋮", "Copy group ID")
- Any `XXXX` placeholder left in the part being posted blocks `--send`

## Commands

```bash
./scripts/slack/post-message.sh <file.md>                       # preview, then a menu of what fits (gum, or a numbered list)
./scripts/slack/post-message.sh <file.md> --test U09CZ63BBPD    # DM to one person, mentions as plain @name (no one notified)
./scripts/slack/post-message.sh <file.md> --send                # parent + thread reply
./scripts/slack/post-message.sh <file.md> --title-only          # parent only (alias --no-thread)
./scripts/slack/post-message.sh <file.md> --reply               # thread reply under the parent last posted from this file
./scripts/slack/post-message.sh <file.md> --reply <ts|link>     # ... under a given message (ts, or a Slack message link)
```

- The usual two-step notice: `--title-only`, then later `--reply`. No ts to copy: posting a parent saves "channel ts link" to `~/.local/state/post-message/<hash of the file path>`, and `--reply` reads it. A Slack link works too (`.../archives/C.../p1796861958713679` gives channel + ts)
- The menu shows only what fits: "Post thread reply under the posted title" first once a parent was posted, then "Post title + thread reply" / "Post title only (reply later)" (or "Post to channel" with no thread), "Send test DM", "Cancel". Picking an item is the confirmation
- Flags ask y/N before posting (`--yes` skips it). Posting the parent again from the same file, or a second thread reply under it, always asks, even with `--yes` (the state file keeps the reply ts as a 4th field)
- The part not being posted is left out of the preview, the mention step and the `XXXX` check (`--title-only` drops the thread, `--reply` drops the parent)
- `POST_TEST_USER=U...` skips the test DM prompt. `--help` prints usage

## Before posting, check with the Slack MCP

- Who is in the channel: `slack_list_channel_members` (`include_bots: true` also shows whether the bot is in). A tagged person outside the channel is not notified; ask the user whether to invite them or drop the tag (2026-12-10: 민아 (팀) was dropped)
- A posted parent's ts: `slack_search_public` with `in:<#C...> <title words>`, `include_bots: true` gives `Message_ts` and the permalink
- A group ID: no direct lookup. Searching messages that tag the group (`slack_search_public`, the group's name) shows `<@S...>` next to its members; say it is inferred and let the user confirm it ("⋮", "Copy group ID"). `@global_vn` was inferred as `S07R8ST9664` this way

## How it works

- Bash 3.2 (macOS) + `curl` + `jq`; `gum` only for the menu. The step UI lives in `scripts/lib/ui.sh` (`title`, `step`, `note`, `die`, `finish`, `done_line`, `ask_yes "q" [force]`; the caller's `assume_yes` skips non-forced confirms), shared by every script in `scripts/` and following the `ui:terminal` skill: spinner showing the step's latest output line, then `✓` / `✗` with elapsed time (and exit code), output kept in a log and only its last 15 lines shown on failure. Not a terminal (CI, pipe) or `UI_VERBOSE=1`: output streams and only the ✓/✗ lines are added. Functions run by `step` are in a `||` context where `set -e` is off, so they must `|| return` on each command. Terminal output is English, Slack text Korean (repo rule in `AGENTS.md`)
- Token: `SLACK_BOT_TOKEN` from `.env` (`--env` for another file), passed to curl through `--config <(...)` so it never shows in `ps`. The `.env.vercel` token returned `invalid_auth` (checked 2026-12-10)
- Steps: read token, `auth.test` (also gives the workspace URL the message links are built from, no `chat.getPermalink` call), resolve mention names (`users.info`, in parallel; skipped when the posted part has no `<@U...>`) for the preview box, then `chat.postMessage` (`unfurl_links: false`, `thread_ts` for the reply)
- The bot has `chat:write` but not `chat:write.public` or `channels:read`: it can't read channel names (preview shows the ID) and must be invited (`/invite @TeamMint Global Team (VN)`). A `not_in_channel` error prints that hint

## Pitfalls

- Bash 3.2 reads a Korean letter right after `$var` as part of the name (`"$n명"` is an unbound variable under `set -u`): write `${n}명`
- Never use a bare `wait` inside a `step` function: the spinner is a background job of the same shell, so `wait` blocks until it ends (step 3 hung forever in a terminal; outside a terminal there is no spinner, so it passed). Wait on the pids you started
- A function run through `step` has its output redirected to the log, so an error inside it only shows on `✗`; under `set -u` an unbound variable kills the script silently (the log is deleted on exit). Debug with a copy that drops the `>"$LOG"` redirect, `bash -x`
