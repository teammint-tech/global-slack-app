#!/usr/bin/env bash
# scripts/ 실행 메뉴: 하나 고르면 그 명령을 실행 (pnpm scripts / npm run scripts)
# 터미널 전용. gum 이 있으면 gum choose, 없으면 번호 입력
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib/ui.sh

# 메뉴 항목: "보이는 이름|실행할 명령" (post 는 메시지 파일을 물어본 뒤 실행)
ITEMS=(
  "repo visibility: status|./scripts/repo-visibility.sh status"
  "repo visibility: make public (before a deploy)|./scripts/repo-visibility.sh public"
  "repo visibility: make private (after a deploy)|./scripts/repo-visibility.sh private"
  "overtime test mode: status|./scripts/vercel-flag.sh status"
  "overtime test mode: on (approver DMs go to Hoan only)|./scripts/vercel-flag.sh on"
  "overtime test mode: off|./scripts/vercel-flag.sh off"
  "post a notice to Slack (preview first)|post"
  "run tests|node --test --test-timeout=10000 'tests/**/*.spec.js'"
)
labels=()
for item in "${ITEMS[@]}"; do labels+=("${item%%|*}"); done

if ! is_tty; then
  printf 'Pick a script in a terminal. Available:\n' >&2
  for item in "${ITEMS[@]}"; do printf '  %-52s %s\n' "${item%%|*}" "${item#*|}" >&2; done
  exit 2
fi

if has_gum; then
  # ui:terminal 메뉴 스타일 (mono: 커서 ›, 선택 255, 항목 250, 헤더 245)
  label=$(gum choose --header "Run which script?" --cursor "› " \
    --cursor.foreground 255 --selected.foreground 255 --item.foreground 250 --header.foreground 245 \
    "${labels[@]}") || cancelled
else
  printf '\n%sRun which script?%s\n' "$C_BOLD" "$C_RESET"
  i=1; for l in "${labels[@]}"; do printf '  %d) %s\n' "$i" "$l"; i=$((i + 1)); done
  read -r -p "Number [1-${#labels[@]}] " n || cancelled
  case $n in ''|*[!0-9]*|0) cancelled ;; esac
  label=${labels[$((n - 1))]:-}
  [ -n "$label" ] || cancelled
fi

cmd=''
for item in "${ITEMS[@]}"; do [ "${item%%|*}" = "$label" ] && cmd=${item#*|}; done
if [ "$cmd" = post ]; then
  default="$HOME/personal-projects/obsidian_notes/tobe-sent.md"
  if has_gum; then file=$(gum input --header "Message file" --value "$default") || cancelled
  else read -r -p "Message file [$default] " file || cancelled; file=${file:-$default}; fi
  file=${file/#\~/$HOME}
  cmd="./scripts/post-message.sh $(printf '%q' "$file")"
fi

printf '%s→ %s%s\n' "$C_DIM" "$cmd" "$C_RESET"
rc=0; eval "$cmd" || rc=$?
exit "$rc"
