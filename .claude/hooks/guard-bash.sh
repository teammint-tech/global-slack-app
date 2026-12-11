#!/usr/bin/env bash
# PreToolUse(Bash): AGENTS.md의 "하지 말 것" 규칙을 명령 실행 전에 차단
# - git push: main 푸시는 Vercel 운영 배포, 푸시는 사용자 몫
# - npm: pnpm 프로젝트, npm은 package-lock.json을 다시 만들고 node_modules와 충돌
# - post-message.sh 전송 옵션: 봇으로 Slack에 실제 게시, 명령만 사용자에게 전달
cmd=$(jq -r '.tool_input.command // empty')
[ -z "$cmd" ] && exit 0

# 명령 시작 위치 (줄 처음, ; & | ( 뒤), rtk 접두사 허용
start='(^|[;&|(]|\$\()[[:space:]]*(rtk[[:space:]]+)?'

block() { echo "Blocked by .claude/hooks/guard-bash.sh: $1" >&2; exit 2; }

if printf '%s' "$cmd" | grep -Eq "${start}git([[:space:]]+-[Cc][[:space:]]+[^[:space:]]+|[[:space:]]+-[^[:space:]]+)*[[:space:]]+push\b"; then
  block "git push deploys main to prod on Vercel. Give the user the push command instead."
fi
if printf '%s' "$cmd" | grep -Eq "${start}npm[[:space:]]"; then
  block "this repo uses pnpm (pnpm-lock.yaml). Use pnpm; npm would recreate package-lock.json."
fi
if printf '%s' "$cmd" | grep -Eq 'post-message\.sh' \
  && printf '%s' "$cmd" | grep -Eq -- '--(send|title-only|no-thread|reply|test)\b'; then
  block "post-message.sh with --send/--title-only/--no-thread/--reply/--test posts to Slack. Give the user the command (see gl-slack:post-notice)."
fi
exit 0
