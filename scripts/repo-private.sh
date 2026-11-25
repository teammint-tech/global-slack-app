#!/usr/bin/env bash
# 배포 후: 저장소를 다시 private으로 전환
set -euo pipefail

repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
current=$(gh api "repos/$repo" --jq .visibility)

if [ "$current" = "private" ]; then
  echo "$repo is already private."
  exit 0
fi

# Vercel이 GitHub에 남기는 배포 상태 확인 (빌드 중 private 전환 시 배포 실패 가능)
sha=$(git rev-parse origin/main)
state=$(gh api "repos/$repo/commits/$sha/status" --jq '[.statuses[] | select(.context | test("vercel"; "i")) | .state] | first // "unknown"')
echo "Vercel status for origin/main (${sha:0:7}): $state"
if [ "$state" != "success" ]; then
  read -r -p "Deployment is not marked success. Make private anyway? [y/N] " answer
  [ "$answer" = "y" ] || { echo "Cancelled. Re-run once the deployment is Ready."; exit 1; }
fi

gh repo edit "$repo" --visibility private --accept-visibility-change-consequences
echo "$repo is now $(gh api "repos/$repo" --jq .visibility)."
