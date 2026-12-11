#!/usr/bin/env bash
# Vercel 기능 플래그 켜기/끄기/확인 (기본: overtime-test-mode, production)
#   ./scripts/vercel/flag.sh on   [flag] [--env production|preview|development] [--yes]
#   ./scripts/vercel/flag.sh off  [flag] [--env …] [--yes]
#   ./scripts/vercel/flag.sh status [flag] [--json]   --json: {"flag","environments":{"production":"On|Off",…}}
# --dry-run: on/off 에서 로그인만 확인하고 무엇을 바꿀지 출력
# production 변경은 y/N 확인 (--yes 또는 FLAG_YES=1 이면 생략, 터미널이 아니면 --yes 필수). 재배포 없이 바로 반영됨
# 출력: lib/ui.sh 단계 줄 (UI_VERBOSE=1 이면 vercel 출력을 그대로 흘림)
set -euo pipefail
. "$(dirname "$0")/../lib/ui.sh"

usage() {
  cat <<'EOF'
Turn a Vercel feature flag on or off, or show it. Takes effect without a redeploy.

  ./scripts/vercel/flag.sh on     [flag]   serve true  (default flag: overtime-test-mode)
  ./scripts/vercel/flag.sh off    [flag]   serve false
  ./scripts/vercel/flag.sh status [flag]   show the flag's current settings

Options: --env production|preview|development (default production)
         --yes      skip the prompt (or FLAG_YES=1); required in production when there is no terminal
         --dry-run  on/off: check login, print what would change, change nothing
         --json     status only: print {"flag","environments":{"production":"On",...}} and nothing else
         UI_VERBOSE=1 streams vercel's output instead of a spinner

overtime-test-mode on: every overtime approver DM and decision notice goes to 호안 only.
EOF
}

# ---------- 인자
action='' flag='overtime-test-mode' env='production' assume_yes="${FLAG_YES:-}" dry_run='' json=''
while [ $# -gt 0 ]; do
  case $1 in
    on|off|status) action=$1 ;;
    --env|-e) env=${2:-}; shift ;;
    --yes|-y) assume_yes=1 ;;
    --dry-run|-n) dry_run=1 ;;
    --json) json=1 ;;
    -h|--help) usage; exit 0 ;;
    -*) usage >&2; exit 2 ;;
    *) flag=$1 ;;
  esac
  shift
done
[ -n "$action" ] || { usage >&2; exit 2; }
case $env in production|preview|development) ;; *) printf '%s✗ --env must be production, preview or development (got: %s)%s\n' "$C_ERR" "$env" "$C_RESET" >&2; exit 2 ;; esac
command -v vercel >/dev/null 2>&1 || { printf '%s✗ vercel CLI not found%s\n    → npm i -g vercel\n' "$C_ERR" "$C_RESET" >&2; exit 2; }
cd "$(dirname "$0")/../.." # .vercel/project.json 이 있는 저장소 루트에서 실행

check_login() { who=$(vercel whoami 2>&1 | tail -n 1 | sed 's/^> //') || return; step_note=$who; }
set_flag() { vercel flags "$1" "$flag" --environment "$env" --non-interactive --message "scripts/vercel/flag.sh $action by ${who:-?}"; }

[ -z "$json" ] || [ "$action" = status ] || { printf '%s✗ --json works with status only%s\n' "$C_ERR" "$C_RESET" >&2; exit 2; }

if [ "$action" = status ] && [ -n "$json" ]; then # 기계용: inspect 의 Environments: 구간을 JSON 으로
  # inspect 본문 일부가 stderr 로 나오므로 합쳐서 읽음
  out=$(vercel flags inspect "$flag" --non-interactive 2>&1) || { printf 'Could not read %s (vercel login?)\n' "$flag" >&2; exit 1; }
  printf '%s\n' "$out" | awk '/^ *Environments:/ { on = 1; next } on && /^ *[a-z]+: / { sub(/^ */, ""); split($0, kv, ": "); print kv[1] "\t" kv[2]; next } on && NF == 0 { on = 0 }' |
    jq -Rnc --arg flag "$flag" '{flag: $flag, environments: ([inputs | split("\t") | {(.[0]): .[1]}] | add // {})}'
  exit 0
fi

if [ "$action" = status ]; then
  title "Feature flag $flag"
  rc=0; step "check vercel login" check_login || rc=$?
  [ "$rc" -eq 0 ] || finish "$rc" "Not logged in to Vercel. Run: vercel login"
  printf '\n'
  vercel flags inspect "$flag" --non-interactive || finish $? "Could not read $flag."
  finish 0 "Done."
fi

value=$([ "$action" = on ] && echo true || echo false)
title "Turning $flag $(printf '%s' "$action" | tr '[:lower:]' '[:upper:]') in $env." "serves $value right away, no redeploy"
rc=0; step "check vercel login" check_login || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: not logged in to Vercel. Run: vercel login"

if [ "$flag" = overtime-test-mode ] && [ "$action" = on ] && [ "$env" = production ]; then
  note "$C_WARN" "! while on, real approvers get no overtime requests: every DM goes to 호안"
fi
[ -z "$dry_run" ] || finish 0 "Dry run: would turn $flag $action in $env. Nothing changed."
if [ "$env" = production ]; then
  confirm "Turn $flag $action in production?" || finish 1 "Cancelled: $flag was not changed."
fi

verb=$([ "$action" = on ] && echo enable || echo disable)
rc=0; step "$verb $flag ($env)" set_flag "$verb" || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Not changed: vercel flags $verb failed. Check: ./scripts/vercel/flag.sh status $flag"
finish 0 "$flag is now $(printf '%s' "$action" | tr '[:lower:]' '[:upper:]') in $env."
