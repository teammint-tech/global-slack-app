#!/usr/bin/env bash
# Vercel 환경 변수 보기/설정/삭제/내려받기 (vercel env 래퍼)
#   ./scripts/vercel/env.sh list   [--env E] [--json]      이름만 표시 (값은 안 보임), E 없으면 전체. --json: [{name,type,environments}]
#   ./scripts/vercel/env.sh set    NAME [--env E] [--yes]  값은 숨김 입력 또는 stdin (명령줄 인자로 받지 않음), 있으면 update, 없으면 add
#   ./scripts/vercel/env.sh remove NAME [--env E] [--yes]  한 환경에서 삭제 (없으면 아무것도 안 함)
#   ./scripts/vercel/env.sh pull   [FILE] [--env E] [--yes] 기본 .env.local, development. git 무시 대상 파일만 허용
# set/remove 기본 환경은 production, pull 은 development
# production 변경과 production pull 은 확인 (--yes 또는 ENV_YES=1 이면 생략, 터미널이 아니면 --yes 필수)
# --dry-run: 읽기만 하고 무엇을 바꿀지 출력 (set 은 값을 묻지 않음)
# 변경은 다음 배포부터 반영됨 (재배포는 하지 않음)
set -euo pipefail
. "$(dirname "$0")/../lib/ui.sh"

usage() {
  cat <<'EOF'
List, set, remove or pull Vercel environment variables.

  ./scripts/vercel/env.sh list   [--env E] [--json]      names only, every environment unless --env
  ./scripts/vercel/env.sh set    NAME [--env E] [--yes]  add, or update if it exists (default env: production)
  ./scripts/vercel/env.sh remove NAME [--env E] [--yes]  remove from one environment (default: production)
  ./scripts/vercel/env.sh pull   [FILE] [--env E] [--yes] write vars to FILE (default .env.local, env development)

The value for set comes from a hidden prompt, or from stdin when piped, never from the command line:
  ./scripts/vercel/env.sh set SLACK_BOT_TOKEN
  ./scripts/vercel/env.sh set GOOGLE_PRIVATE_KEY --env preview < key.txt

Options: --env production|preview|development
         --yes      skip the prompt (or ENV_YES=1); required in production when there is no terminal
         --dry-run  read only, print what set/remove/pull would do (set asks for no value)
         --json     list only: print [{"name","type","environments"}] and nothing else
         UI_VERBOSE=1 streams vercel's output instead of a spinner

Changes reach the app on the next deployment: push to main, or redeploy in Vercel.
EOF
}

# ---------- 인자
action='' name='' file='' env='' assume_yes="${ENV_YES:-}" extra='' dry_run='' json=''
while [ $# -gt 0 ]; do
  case $1 in
    --env|-e) env=${2:-}; shift ;;
    --yes|-y) assume_yes=1 ;;
    --dry-run|-n) dry_run=1 ;;
    --json) json=1 ;;
    -h|--help) usage; exit 0 ;;
    -*) usage >&2; exit 2 ;;
    *)
      if [ -z "$action" ]; then action=$1
      elif [ "$action" = pull ] && [ -z "$file" ]; then file=$1
      elif [ -z "$name" ] && [ "$action" != pull ] && [ "$action" != list ]; then name=$1
      else extra=$1; fi ;;
  esac
  shift
done
case $action in list|set|remove|pull) ;; *) usage >&2; exit 2 ;; esac
bad() { printf '%s✗ %s%s\n' "$C_ERR" "$1" "$C_RESET" >&2; exit 2; }
if [ -n "$extra" ]; then
  [ "$action" = set ] && bad "Pass the value on stdin or at the prompt, not as an argument (it would land in shell history)."
  bad "Unexpected argument: $extra"
fi
case $action in set|remove) [ -n "$name" ] || bad "$action needs a variable name: ./scripts/vercel/env.sh $action NAME" ;; esac
[ -n "$env" ] || case $action in set|remove) env=production ;; pull) env=development ;; esac
case $env in ''|production|preview|development) ;; *) bad "--env must be production, preview or development (got: $env)" ;; esac
[ -z "$json" ] || [ "$action" = list ] || bad "--json works with list only"
command -v vercel >/dev/null 2>&1 || bad "vercel CLI not found → npm i -g vercel"
command -v jq >/dev/null 2>&1 || bad "jq not found → brew install jq"
cd "$(dirname "$0")/../.." # .vercel/project.json 이 있는 저장소 루트에서 실행

# ---------- 단계 함수 (step 안에서는 set -e 가 꺼지므로 || return)
check_login() { who=$(vercel whoami 2>&1 | tail -n 1 | sed 's/^> //') || return; step_note=$who; }
# 해당 환경에 이미 있는 변수 이름 (CLI가 JSON 앞뒤에 잡음 줄을 찍으므로 { … } 부분만)
read_names() {
  local out
  out=$(vercel env list "$env" --format json --non-interactive) || return
  names=$(printf '%s\n' "$out" | sed -n '/^{/,/^}/p' | jq -r --arg env "$env" '.envs[] | select(.target | index($env)) | .key') || return
  if printf '%s\n' "$names" | grep -qx "$name"; then exists=1; step_note="$name exists"; else exists=''; step_note="$name not set"; fi
}
write_value() { printf '%s' "$value" | vercel env "$1" "$name" "$env" --yes --non-interactive; }
remove_var() { vercel env remove "$name" "$env" --yes --non-interactive; }
pull_vars() { vercel env pull "$file" --environment "$env" --yes --non-interactive; }

login_or_stop() {
  local rc=0; step "check vercel login" check_login || rc=$?
  [ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: not logged in to Vercel. Run: vercel login"
}
names_or_stop() {
  local rc=0; step "read $env variables" read_names || rc=$?
  [ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: could not read the $env variables."
}
redeploy_note() { note "$C_DIM" "→ takes effect on the next deployment: push to main, or redeploy in Vercel"; }

case $action in
  list)
    if [ -n "$json" ]; then # 기계용: JSON 한 줄만 stdout 으로
      out=$(vercel env list ${env:+"$env"} --format json --non-interactive 2>/dev/null) || { printf 'Could not list the variables (vercel login?)\n' >&2; exit 1; }
      printf '%s\n' "$out" | sed -n '/^{/,/^}/p' |
        jq -c --arg env "$env" '[.envs[] | select($env == "" or (.target | index($env))) | {name: .key, type, environments: .target}]'
      exit 0
    fi
    title "Vercel env variables${env:+ ($env)}" "names only, values stay hidden"
    login_or_stop
    printf '\n'
    if [ -n "$env" ]; then vercel env list "$env" --non-interactive || finish $? "Could not list the variables."
    else vercel env list --non-interactive || finish $? "Could not list the variables."; fi
    finish 0 "Done."
    ;;

  set)
    title "Setting $name in $env."
    if [ -n "$dry_run" ]; then
      login_or_stop; names_or_stop
      finish 0 "Dry run: would $([ -n "$exists" ] && echo update || echo add) $name in $env. Nothing changed."
    fi
    # 값 먼저: 터미널이면 숨김 입력, 아니면 stdin 전체 (끝 줄바꿈은 제거)
    if [ -t 0 ]; then
      read -r -s -p "Value for $name (hidden): " value || value=''
      printf '\n\n'
    else
      value=$(cat)
    fi
    [ -n "$value" ] || finish 1 "Nothing changed: the value is empty."
    login_or_stop
    names_or_stop
    verb=$([ -n "$exists" ] && echo update || echo add)
    if [ "$env" = production ]; then
      note "$C_WARN" "! production: the live app reads this on its next deployment"
      confirm "$([ "$verb" = update ] && echo Overwrite || echo Add) $name in production?" || finish 1 "Cancelled: $name was not changed."
    fi
    rc=0; step "$verb $name ($env)" write_value "$verb" || rc=$?
    [ "$rc" -eq 0 ] || finish "$rc" "Not changed: vercel env $verb $name failed."
    redeploy_note
    finish 0 "$name is $([ "$verb" = update ] && echo updated || echo added) in $env."
    ;;

  remove)
    title "Removing $name from $env."
    login_or_stop
    names_or_stop
    [ -n "$exists" ] || finish 0 "$name is not set in $env, nothing to remove."
    [ -z "$dry_run" ] || finish 0 "Dry run: would remove $name from $env. Nothing changed."
    [ "$env" != production ] || note "$C_WARN" "! production: code that reads $name gets undefined after the next deployment"
    confirm "Remove $name from $env?" || finish 1 "Cancelled: $name was not removed."
    rc=0; step "remove $name ($env)" remove_var || rc=$?
    [ "$rc" -eq 0 ] || finish "$rc" "Not removed: vercel env remove $name failed."
    redeploy_note
    finish 0 "$name is removed from $env."
    ;;

  pull)
    file=${file:-.env.local}
    title "Pulling $env variables into $file."
    # 값이 평문으로 저장되므로 git 이 무시하는 파일만
    git check-ignore -q "$file" || finish 1 "Nothing written: $file is not in .gitignore, it could get committed. Use a .env* name."
    [ -z "$dry_run" ] || { login_or_stop; finish 0 "Dry run: would write the $env variables to $file. Nothing written."; }
    if [ "$env" = production ]; then
      note "$C_WARN" "! writes production secrets to $file in plain text"
      confirm "Pull production variables into $file?" || finish 1 "Cancelled: $file was not written."
    fi
    login_or_stop
    rc=0; step "pull $env → $file" pull_vars || rc=$?
    [ "$rc" -eq 0 ] || finish "$rc" "Not written: vercel env pull failed."
    finish 0 "$file now holds the $env variables."
    ;;
esac
