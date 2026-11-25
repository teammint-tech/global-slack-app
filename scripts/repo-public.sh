#!/usr/bin/env bash
# 배포 전: 저장소를 public으로 전환 (Vercel Hobby는 조직 소유 private 저장소를 배포하지 못함)
# 배포가 끝나면 scripts/repo-private.sh 로 다시 private 전환
set -euo pipefail

repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
current=$(gh api "repos/$repo" --jq .visibility)

if [ "$current" = "public" ]; then
  echo "$repo is already public."
  exit 0
fi

echo "WARNING: git history includes staff worktime data (deleted CSV in 3fd5b0a)."
echo "It is readable by anyone while $repo is public. Keep the window short."
read -r -p "Make $repo public? [y/N] " answer
[ "$answer" = "y" ] || { echo "Cancelled."; exit 1; }

gh repo edit "$repo" --visibility public --accept-visibility-change-consequences
echo "$repo is now $(gh api "repos/$repo" --jq .visibility)."
echo "Next: git push origin main, wait for the Vercel deployment to be Ready, then run scripts/repo-private.sh"
