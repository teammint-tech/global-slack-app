#!/usr/bin/env bash
# 배포 창: 저장소 public/private 전환 (Vercel Hobby는 조직 소유 private 저장소를 배포하지 못함)
#   ./scripts/repo/visibility.sh public    배포 전: public 전환 (y/N 확인)
#   ./scripts/repo/visibility.sh private   배포 후: private 전환 (Vercel 배포가 success 가 아니면 y/N 확인)
#   ./scripts/repo/visibility.sh status    현재 공개 상태만 확인 (--json: {"repo","visibility","vercel"})
# --yes (또는 VIS_YES=1): 확인 생략, 터미널이 아니면 필수. --dry-run: 읽기만 하고 무엇을 바꿀지 출력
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

Options: --yes      skip the prompt (or VIS_YES=1); required when there is no terminal
         --dry-run  read the current state, print what would change, change nothing
         --json     status only: print {"repo","visibility","vercel"} and nothing else
         UI_VERBOSE=1 streams gh's output instead of a spinner
EOF
}

target='' assume_yes="${VIS_YES:-}" dry_run='' json=''
while [ $# -gt 0 ]; do
  case $1 in
    public|private|status) target=$1 ;;
    --yes|-y) assume_yes=1 ;;
    --dry-run|-n) dry_run=1 ;;
    --json) json=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done
[ -n "$target" ] || { usage >&2; exit 2; }
[ -z "$json" ] || [ "$target" = status ] || { printf '%s✗ --json works with status only%s\n' "$C_ERR" "$C_RESET" >&2; exit 2; }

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

if [ -n "$json" ]; then # 기계용: JSON 한 줄만 stdout 으로 (vercel: origin/main 의 배포 상태)
  { read_visibility && read_deploy_state; } >/dev/null 2>&1 || { printf 'Could not read the repo (gh auth status?)\n' >&2; exit 1; }
  jq -nc --arg repo "$repo" --arg visibility "$current" --arg vercel "$state" '{repo: $repo, visibility: $visibility, vercel: $vercel}'
  exit 0
fi

case $target in
  public) title "Making the repo public for the deploy window." "Vercel Hobby can't deploy a private org repo" ;;
  private) title "Making the repo private again after the deploy." ;;
  status) title "Repo visibility." ;;
esac
rc=0; step "read visibility" read_visibility || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: could not read the repo (gh auth status?)."

[ "$target" != status ] || finish 0 "$repo is $current."
[ "$current" != "$target" ] || finish 0 "$repo is already $target."
[ -z "$dry_run" ] || finish 0 "Dry run: would make $repo $target (now $current). Nothing changed."

if [ "$target" = public ]; then
  note "$C_WARN" "! git history includes staff worktime data (deleted CSV in 3fd5b0a)"
  note "$C_WARN" "! anyone can read it while $repo is public: keep the window short"
  printf '\n'
  confirm "Make $repo public?" || finish 1 "Cancelled: $repo stays $current."
else
  rc=0; step "check vercel deployment" read_deploy_state || rc=$?
  [ "$rc" -eq 0 ] || finish "$rc" "Nothing changed: could not read the deployment status, $repo is still $current."
  if [ "$state" != "success" ]; then
    note "$C_WARN" "! the deployment is not marked success: going private mid-build can fail it"
    printf '\n'
    confirm "Make $repo private anyway?" || finish 1 "Cancelled: $repo is still $current. Re-run once the deployment is Ready."
  fi
fi

rc=0; step "switch to $target" switch_to "$target" || rc=$?
[ "$rc" -eq 0 ] || finish "$rc" "Not changed: gh repo edit failed, $repo is still $current."
[ "$target" = private ] || note "$C_DIM" "→ next: git push origin main, wait for the Vercel deployment to be Ready, then ./scripts/repo/visibility.sh private"
finish 0 "$repo is now $now."
