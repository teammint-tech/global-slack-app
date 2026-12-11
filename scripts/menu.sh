#!/usr/bin/env bash
# scripts/ 실행 메뉴: 그룹 → 항목을 고르면 그 명령을 실행 (pnpm scripts)
#   ./scripts/menu.sh            그룹부터 선택
#   ./scripts/menu.sh vercel     해당 그룹의 항목만 (vercel, repo, slack, tests)
#   ./scripts/menu.sh --list     전체 그룹과 명령을 stdout 에 출력하고 종료 (에이전트용)
# 터미널 전용. gum 이 있으면 gum choose, 없으면 번호 입력
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib/ui.sh

# 메뉴 항목: "그룹|보이는 이름|실행할 명령"
# 명령 안의 <NAME>, <ENV>, <FILE> 은 실행 전에 물어서 채움 (값은 %q 로 감쌈)
ITEMS=(
  "vercel|env: list all variables|./scripts/vercel/env.sh list"
  "vercel|env: set a variable (add or update)|./scripts/vercel/env.sh set <NAME> --env <ENV>"
  "vercel|env: remove a variable|./scripts/vercel/env.sh remove <NAME> --env <ENV>"
  "vercel|env: pull development vars into .env.local|./scripts/vercel/env.sh pull"
  "vercel|overtime test mode: status|./scripts/vercel/flag.sh status"
  "vercel|overtime test mode: on (approver DMs go to Hoan only)|./scripts/vercel/flag.sh on"
  "vercel|overtime test mode: off|./scripts/vercel/flag.sh off"
  "repo|visibility: status|./scripts/repo/visibility.sh status"
  "repo|visibility: make public (before a deploy)|./scripts/repo/visibility.sh public"
  "repo|visibility: make private (after a deploy)|./scripts/repo/visibility.sh private"
  "slack|post a notice (preview first)|./scripts/slack/post-message.sh <FILE>"
  "tests|run app tests|node --test --test-timeout=10000 'tests/**/*.spec.js'"
  "tests|run script tests (bats)|pnpm exec bats tests/scripts"
)
GROUPS_ORDER='vercel repo slack tests'
group_label() {
  case $1 in
    vercel) echo "Vercel (env vars, feature flags)" ;;
    repo) echo "Repo (deploy window)" ;;
    slack) echo "Slack (post a notice)" ;;
    tests) echo "Tests" ;;
  esac
}
field() { printf '%s' "$1" | cut -d'|' -f"$2"; }

list_all() {
  for g in $GROUPS_ORDER; do
    printf '\n%s\n' "$(group_label "$g")"
    for item in "${ITEMS[@]}"; do
      [ "$(field "$item" 1)" = "$g" ] || continue
      printf '  %-54s %s\n' "$(field "$item" 2)" "$(field "$item" 3)"
    done
  done
}
if [ "${1:-}" = --list ]; then list_all; exit 0; fi
if ! is_tty; then
  printf 'Pick a script in a terminal (or ./scripts/menu.sh --list). Available:\n' >&2
  list_all >&2
  exit 2
fi

pick() { # pick "질문" 항목… → 고른 항목 출력
  local header=$1; shift
  if has_gum; then
    # ui:terminal 메뉴 스타일 (mono: 커서 ›, 선택 255, 항목 250, 헤더 245)
    gum choose --header "$header" --cursor "› " \
      --cursor.foreground 255 --selected.foreground 255 --item.foreground 250 --header.foreground 245 "$@"
  else
    printf '\n%s%s%s\n' "$C_BOLD" "$header" "$C_RESET" >&2
    local i=1 n; for l in "$@"; do printf '  %d) %s\n' "$i" "$l" >&2; i=$((i + 1)); done
    read -r -p "Number [1-$#] " n || return 1
    case $n in ''|*[!0-9]*|0) return 1 ;; esac
    [ "$n" -le $# ] || return 1
    local all=("$@"); printf '%s\n' "${all[$((n - 1))]}"
  fi
}
ask() { # ask "질문" [기본값] → 입력값 출력
  if has_gum; then gum input --header "$1" --value "${2:-}"
  else local a; read -r -p "$1${2:+ [$2]} " a; printf '%s\n' "${a:-${2:-}}"; fi
}

group=${1:-}
if [ -z "$group" ]; then
  labels=(); for g in $GROUPS_ORDER; do labels+=("$(group_label "$g")"); done
  label=$(pick "Which group?" "${labels[@]}") || cancelled
  for g in $GROUPS_ORDER; do [ "$(group_label "$g")" = "$label" ] && group=$g; done
fi
case " $GROUPS_ORDER " in *" $group "*) ;; *) die "✗ Unknown group: $group (vercel, repo, slack, tests)" ;; esac

labels=()
for item in "${ITEMS[@]}"; do [ "$(field "$item" 1)" = "$group" ] && labels+=("$(field "$item" 2)"); done
label=$(pick "Run which script? ($(group_label "$group"))" "${labels[@]}") || cancelled
cmd=''
for item in "${ITEMS[@]}"; do
  [ "$(field "$item" 1)" = "$group" ] && [ "$(field "$item" 2)" = "$label" ] && cmd=$(field "$item" 3)
done
[ -n "$cmd" ] || cancelled

# 자리표시자 채우기
case $cmd in *'<NAME>'*)
  name=$(ask "Variable name (e.g. GOOGLE_TASK_CODES_TAB_NAME)") || cancelled
  [ -n "$name" ] || cancelled
  cmd=${cmd//<NAME>/$(printf '%q' "$name")} ;;
esac
case $cmd in *'<ENV>'*)
  env=$(pick "Which environment?" production preview development) || cancelled
  cmd=${cmd//<ENV>/$env} ;;
esac
case $cmd in *'<FILE>'*)
  file=$(ask "Message file" "$HOME/personal-projects/obsidian_notes/tobe-sent.md") || cancelled
  file=${file/#\~/$HOME}
  cmd=${cmd//<FILE>/$(printf '%q' "$file")} ;;
esac

printf '%s→ %s%s\n' "$C_DIM" "$cmd" "$C_RESET"
rc=0; eval "$cmd" || rc=$?
exit "$rc"
