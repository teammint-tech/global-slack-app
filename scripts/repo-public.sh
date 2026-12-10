#!/usr/bin/env bash
# 배포 전: 저장소를 public으로 전환 (Vercel Hobby는 조직 소유 private 저장소를 배포하지 못함)
# 배포가 끝나면 scripts/repo-private.sh 로 다시 private 전환
# 출력: lib/ui.sh 단계 줄 (UI_VERBOSE=1 이면 gh 출력을 그대로 흘림). 명령, 순서, 종료 코드는 그대로
set -euo pipefail
. "$(dirname "$0")/lib/ui.sh"

read_visibility() {
  repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner) || return
  current=$(gh api "repos/$repo" --jq .visibility) || return
  step_note="$repo is $current"
}
make_public() {
  gh repo edit "$repo" --visibility public --accept-visibility-change-consequences || return
  now=$(gh api "repos/$repo" --jq .visibility) || return
  step_note="now $now"
}

title "Making the repo public for the deploy window." "Vercel Hobby can't deploy a private org repo"
rc=0; step "read visibility" read_visibility || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: could not read the repo (gh auth status?)."

if [ "$current" = "public" ]; then
  finish 0 "$repo is already public."
fi

note "$C_WARN" "! git history includes staff worktime data (deleted CSV in 3fd5b0a)"
note "$C_WARN" "! anyone can read it while $repo is public: keep the window short"
printf '\n'
read -r -p "${C_BOLD}Make $repo public?${C_RESET} [y/N] " answer
[ "$answer" = "y" ] || finish 1 "Cancelled: $repo stays $current."
printf '\n'

rc=0; step "switch to public" make_public || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Not changed: gh repo edit failed, $repo is still $current."
note "$C_DIM" "→ next: git push origin main, wait for the Vercel deployment to be Ready, then scripts/repo-private.sh"
finish 0 "$repo is now $now."
