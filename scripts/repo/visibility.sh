#!/usr/bin/env bash
# 배포 창: 저장소 public/private 전환 (Vercel Hobby는 조직 소유 private 저장소를 배포하지 못함)
#   ./scripts/repo/visibility.sh public    배포 전: public 전환 (y/N 확인)
#   ./scripts/repo/visibility.sh private   배포 후: private 전환 (Vercel 배포가 success 가 아니면 y/N 확인)
#   ./scripts/repo/visibility.sh status    현재 공개 상태만 확인
# 출력: lib/ui.sh 단계 줄 (UI_VERBOSE=1 이면 gh 출력을 그대로 흘림)
set -euo pipefail
. "$(dirname "$0")/../lib/ui.sh"

usage() {
  cat <<'EOF'
Switch the repo between public and private for the Vercel deploy window
(Vercel Hobby can't deploy a private org repo).

  ./scripts/repo/visibility.sh public    before the deploy (asks y/N)
  ./scripts/repo/visibility.sh private   after the deploy (asks only if the Vercel deployment isn't success)
  ./scripts/repo/visibility.sh status    show the current visibility

Option: UI_VERBOSE=1 (stream gh's output instead of a spinner)
EOF
}

target=${1:-}
case $target in
  public|private|status) ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac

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
switch_to() {
  gh repo edit "$repo" --visibility "$1" --accept-visibility-change-consequences || return
  now=$(gh api "repos/$repo" --jq .visibility) || return
  step_note="now $now"
}

case $target in
  public) title "Making the repo public for the deploy window." "Vercel Hobby can't deploy a private org repo" ;;
  private) title "Making the repo private again after the deploy." ;;
  status) title "Repo visibility." ;;
esac
rc=0; step "read visibility" read_visibility || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: could not read the repo (gh auth status?)."

[ "$target" != status ] || finish 0 "$repo is $current."
[ "$current" != "$target" ] || finish 0 "$repo is already $target."

if [ "$target" = public ]; then
  note "$C_WARN" "! git history includes staff worktime data (deleted CSV in 3fd5b0a)"
  note "$C_WARN" "! anyone can read it while $repo is public: keep the window short"
  printf '\n'
  read -r -p "${C_BOLD}Make $repo public?${C_RESET} [y/N] " answer
  [ "$answer" = "y" ] || finish 1 "Cancelled: $repo stays $current."
  printf '\n'
else
  rc=0; step "check vercel deployment" read_deploy_state || rc=$?
  [ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: could not read the deployment status, $repo is still $current."
  if [ "$state" != "success" ]; then
    note "$C_WARN" "! the deployment is not marked success: going private mid-build can fail it"
    printf '\n'
    read -r -p "${C_BOLD}Make $repo private anyway?${C_RESET} [y/N] " answer
    [ "$answer" = "y" ] || finish 1 "Cancelled: $repo is still $current. Re-run once the deployment is Ready."
    printf '\n'
  fi
fi

rc=0; step "switch to $target" switch_to "$target" || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Not changed: gh repo edit failed, $repo is still $current."
[ "$target" = private ] || note "$C_DIM" "→ next: git push origin main, wait for the Vercel deployment to be Ready, then ./scripts/repo/visibility.sh private"
finish 0 "$repo is now $now."
