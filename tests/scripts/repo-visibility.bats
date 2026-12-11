#!/usr/bin/env bats
# scripts/repo/visibility.sh: 가짜 gh 로 공개 전환, 확인 절차, --dry-run, --json 검사

bats_require_minimum_version 1.5.0

setup() {
  ROOT="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  SCRIPT="$ROOT/scripts/repo/visibility.sh"
  export PATH="$BATS_TEST_DIRNAME/helpers/bin:$PATH"
  export STUB_LOG="$BATS_TEST_TMPDIR/gh.log"
  export NO_COLOR=1
  unset STUB_VIS STUB_DEPLOY STUB_GH_FAIL VIS_YES
}

calls() { cat "$STUB_LOG" 2>/dev/null || true; }
changed() { calls | grep -E '^gh repo edit ' || return 1; }

@test "status --json prints repo, visibility and deploy state" {
  export STUB_VIS=private STUB_DEPLOY=pending
  run --separate-stderr "$SCRIPT" status --json
  [ "$status" -eq 0 ]
  [ "$output" = '{"repo":"org/app","visibility":"private","vercel":"pending"}' ]
}

@test "status --json fails cleanly when gh is not logged in" {
  export STUB_GH_FAIL=1
  run --separate-stderr "$SCRIPT" status --json
  [ "$status" -ne 0 ]
  [ -z "$output" ]
}

@test "public without --yes and no terminal changes nothing" {
  run "$SCRIPT" public
  [ "$status" -ne 0 ]
  [[ "$output" == *"--yes"* ]]
  ! changed
}

@test "public --yes makes the repo public" {
  run "$SCRIPT" public --yes
  [ "$status" -eq 0 ]
  calls | grep -q "^gh repo edit org/app --visibility public"
  [[ "$output" == *"now public"* ]]
}

@test "VIS_YES=1 counts as --yes" {
  VIS_YES=1 run "$SCRIPT" public
  [ "$status" -eq 0 ]
  changed
}

@test "public --dry-run changes nothing" {
  run "$SCRIPT" public --dry-run
  [ "$status" -eq 0 ]
  [[ "$output" == *"would make org/app public"* ]]
  ! changed
}

@test "private after a successful deploy needs no confirmation" {
  export STUB_VIS=public STUB_DEPLOY=success
  run "$SCRIPT" private
  [ "$status" -eq 0 ]
  calls | grep -q "^gh repo edit org/app --visibility private"
}

@test "private while the deploy is pending and no --yes changes nothing" {
  export STUB_VIS=public STUB_DEPLOY=pending
  run "$SCRIPT" private
  [ "$status" -ne 0 ]
  ! changed
}

@test "already in the target state changes nothing" {
  export STUB_VIS=public
  run "$SCRIPT" public --yes
  [ "$status" -eq 0 ]
  [[ "$output" == *"already public"* ]]
  ! changed
}

@test "--json with public exits 2 and changes nothing" {
  run "$SCRIPT" public --json --yes
  [ "$status" -eq 2 ]
  ! changed
}
