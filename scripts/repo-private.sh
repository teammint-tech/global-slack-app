#!/usr/bin/env bash
# 배포 후: 저장소를 다시 private으로 전환
# 출력: lib/ui.sh 단계 줄 (UI_VERBOSE=1 이면 gh 출력을 그대로 흘림). 명령, 순서, 종료 코드는 그대로
set -euo pipefail
. "$(dirname "$0")/lib/ui.sh"

read_visibility() {
  repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner) || return
  current=$(gh api "repos/$repo" --jq .visibility) || return
  step_note="$repo is $current"
}
# Vercel이 GitHub에 남기는 배포 상태 확인 (빌드 중 private 전환 시 배포 실패 가능)
read_deploy_state() {
  sha=$(git rev-parse origin/main) || return
  state=$(gh api "repos/$repo/commits/$sha/status" --jq '[.statuses[] | select(.context | test("vercel"; "i")) | .state] | first // "unknown"') || return
  step_note="origin/main ${sha:0:7}: $state"
}
make_private() {
  gh repo edit "$repo" --visibility private --accept-visibility-change-consequences || return
  now=$(gh api "repos/$repo" --jq .visibility) || return
  step_note="now $now"
}

title "Making the repo private again after the deploy."
rc=0; step "read visibility" read_visibility || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: could not read the repo (gh auth status?)."

if [ "$current" = "private" ]; then
  finish 0 "$repo is already private."
fi

rc=0; step "check vercel deployment" read_deploy_state || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: could not read the deployment status, $repo is still public."
if [ "$state" != "success" ]; then
  note "$C_WARN" "! the deployment is not marked success: going private mid-build can fail it"
  printf '\n'
  read -r -p "${C_BOLD}Make $repo private anyway?${C_RESET} [y/N] " answer
  [ "$answer" = "y" ] || finish 1 "Cancelled: $repo is still public. Re-run once the deployment is Ready."
  printf '\n'
fi

rc=0; step "switch to private" make_private || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Not changed: gh repo edit failed, $repo is still public."
finish 0 "$repo is now $now."
