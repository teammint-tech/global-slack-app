#!/usr/bin/env bats
# scripts/menu.sh 와 그룹 폴더로 옮긴 스크립트: 메뉴의 경로가 실제 파일을 가리키는지, 공용 ui.sh 를 찾는지

bats_require_minimum_version 1.5.0

setup() {
  ROOT="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  export NO_COLOR=1
}

@test "menu outside a terminal lists every group and exits 2" {
  run "$ROOT/scripts/menu.sh" </dev/null
  [ "$status" -eq 2 ]
  [[ "$output" == *"Vercel"* ]]
  [[ "$output" == *"Repo"* ]]
  [[ "$output" == *"Slack"* ]]
  [[ "$output" == *"Tests"* ]]
}

@test "menu --list prints every group to stdout and exits 0" {
  run --separate-stderr "$ROOT/scripts/menu.sh" --list </dev/null
  [ "$status" -eq 0 ]
  [[ "$output" == *"./scripts/vercel/env.sh list"* ]]
  [[ "$output" == *"./scripts/repo/visibility.sh status"* ]]
}

@test "every script the menu runs exists and is executable" {
  run "$ROOT/scripts/menu.sh" --list
  paths=$(printf '%s\n' "$output" | grep -oE '\./scripts/[a-z/-]+\.sh' | sort -u)
  [ -n "$paths" ]
  for p in $paths; do
    [ -x "$ROOT/$p" ] || { echo "missing or not executable: $p"; return 1; }
  done
}

@test "each grouped script finds lib/ui.sh and prints --help" {
  for s in vercel/env.sh vercel/flag.sh repo/visibility.sh slack/post-message.sh; do
    run "$ROOT/scripts/$s" --help
    [ "$status" -eq 0 ] || { echo "$s --help exited $status: $output"; return 1; }
    [[ "$output" == *"./scripts/$s"* ]] || { echo "$s --help does not name its own path"; return 1; }
  done
}
