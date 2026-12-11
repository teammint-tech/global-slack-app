#!/usr/bin/env bats
# scripts/vercel/flag.sh: 가짜 vercel CLI 로 켜기/끄기, 확인 절차, --dry-run, --json 검사

bats_require_minimum_version 1.5.0

setup() {
  ROOT="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  SCRIPT="$ROOT/scripts/vercel/flag.sh"
  export PATH="$BATS_TEST_DIRNAME/helpers/bin:$PATH"
  export STUB_LOG="$BATS_TEST_TMPDIR/vercel.log"
  export NO_COLOR=1
  unset STUB_FLAG_ENVS STUB_FAIL STUB_WHOAMI_RC FLAG_YES
}

calls() { cat "$STUB_LOG" 2>/dev/null || true; }
changed() { calls | grep -E '^flags (enable|disable) ' || return 1; }

@test "on in production without --yes and no terminal changes nothing" {
  run "$SCRIPT" on
  [ "$status" -ne 0 ]
  [[ "$output" == *"--yes"* ]]
  ! changed
}

@test "on --yes enables the default flag in production" {
  run "$SCRIPT" on --yes
  [ "$status" -eq 0 ]
  calls | grep -q "^flags enable overtime-test-mode --environment production"
}

@test "off in preview needs no confirmation" {
  run "$SCRIPT" off --env preview
  [ "$status" -eq 0 ]
  calls | grep -q "^flags disable overtime-test-mode --environment preview"
}

@test "on --dry-run changes nothing" {
  run "$SCRIPT" on --dry-run
  [ "$status" -eq 0 ]
  [[ "$output" == *"would turn overtime-test-mode on in production"* ]]
  ! changed
}

@test "status --json reports each environment" {
  export STUB_FLAG_ENVS="production:On preview:Off development:Off"
  run --separate-stderr "$SCRIPT" status --json
  [ "$status" -eq 0 ]
  [ "$(printf '%s' "$output" | jq -r .flag)" = "overtime-test-mode" ]
  [ "$(printf '%s' "$output" | jq -r .environments.production)" = "On" ]
  [ "$(printf '%s' "$output" | jq -r .environments.preview)" = "Off" ]
}

@test "status --json fails when the flag cannot be read" {
  export STUB_FAIL="inspect"
  run --separate-stderr "$SCRIPT" status --json
  [ "$status" -ne 0 ]
  [ -z "$output" ]
}

@test "--json with on exits 2 and changes nothing" {
  run "$SCRIPT" on --json --yes
  [ "$status" -eq 2 ]
  ! changed
}
