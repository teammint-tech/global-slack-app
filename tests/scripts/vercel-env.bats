#!/usr/bin/env bats
# scripts/vercel/env.sh: 가짜 vercel CLI(helpers/bin/vercel)로 인자, stdin, 확인 절차를 검사

bats_require_minimum_version 1.5.0

setup() {
  ROOT="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  SCRIPT="$ROOT/scripts/vercel/env.sh"
  export PATH="$BATS_TEST_DIRNAME/helpers/bin:$PATH"
  export STUB_LOG="$BATS_TEST_TMPDIR/vercel.log"
  export NO_COLOR=1
  unset STUB_EXISTING STUB_FAIL STUB_WHOAMI_RC ENV_YES
}

calls() { cat "$STUB_LOG" 2>/dev/null || true; }
# whoami / list 외에 상태를 바꾸는 호출이 있었는지
changed() { calls | grep -E '^env (add|update|remove|rm|pull) ' || return 1; }
stdin_of() { # stdin_of "<호출 앞부분>" → 그 호출이 받은 stdin
  local n; n=$(grep -n -m1 "^$1" "$STUB_LOG" | cut -d: -f1)
  cat "$STUB_LOG.stdin.$n"
}

# ---------- 인자

@test "--help prints usage and exits 0" {
  run "$SCRIPT" --help
  [ "$status" -eq 0 ]
  [[ "$output" == *"env.sh set"* ]]
  [[ "$output" == *"env.sh remove"* ]]
}

@test "no action exits 2" {
  run "$SCRIPT"
  [ "$status" -eq 2 ]
}

@test "unknown --env exits 2 without calling vercel" {
  run "$SCRIPT" set FOO --env staging --yes <<<"x"
  [ "$status" -eq 2 ]
  [ -z "$(calls)" ]
}

@test "set without a name exits 2" {
  run "$SCRIPT" set --yes <<<"x"
  [ "$status" -eq 2 ]
  [ -z "$(calls)" ]
}

@test "set refuses a value given on the command line" {
  run "$SCRIPT" set FOO secret-value --yes
  [ "$status" -eq 2 ]
  [[ "$output" == *"stdin"* ]]
  [ -z "$(calls)" ]
}

# ---------- list

@test "list with no env lists every environment" {
  run "$SCRIPT" list
  [ "$status" -eq 0 ]
  calls | grep -q "^env list"
  ! calls | grep -E "^env list" | grep -qE "production|preview|development"
}

@test "list --env preview passes the environment" {
  run "$SCRIPT" list --env preview
  [ "$status" -eq 0 ]
  calls | grep -q "^env list preview"
}

@test "list --json prints only the variables of that environment" {
  export STUB_EXISTING="FOO:production,preview BAR:preview"
  run --separate-stderr "$SCRIPT" list --env production --json
  [ "$status" -eq 0 ]
  [ "$(printf '%s' "$output" | jq -r 'map(.name) | join(",")')" = "FOO" ]
  [ "$(printf '%s' "$output" | jq -r '.[0].environments | join(",")')" = "production,preview" ]
}

@test "list --json without --env includes every variable" {
  export STUB_EXISTING="FOO:production BAR:preview"
  run --separate-stderr "$SCRIPT" list --json
  [ "$status" -eq 0 ]
  [ "$(printf '%s' "$output" | jq length)" -eq 2 ]
}

@test "--json with set exits 2" {
  run "$SCRIPT" set FOO --json --yes <<<"v"
  [ "$status" -eq 2 ]
  [ -z "$(calls)" ]
}

@test "set --dry-run needs no value and changes nothing" {
  export STUB_EXISTING="FOO:production"
  run "$SCRIPT" set FOO --dry-run </dev/null
  [ "$status" -eq 0 ]
  [[ "$output" == *"would update FOO in production"* ]]
  ! changed
}

@test "remove --dry-run changes nothing" {
  export STUB_EXISTING="FOO:production"
  run "$SCRIPT" remove FOO --dry-run
  [ "$status" -eq 0 ]
  [[ "$output" == *"would remove FOO"* ]]
  ! changed
}

@test "pull --dry-run writes nothing" {
  run "$SCRIPT" pull --dry-run
  [ "$status" -eq 0 ]
  [[ "$output" == *"would write"* ]]
  ! changed
}

# ---------- set

@test "set updates an existing variable, value only on stdin" {
  export STUB_EXISTING="FOO:production,preview"
  run "$SCRIPT" set FOO --yes <<<"s3cret"
  [ "$status" -eq 0 ]
  calls | grep -q "^env update FOO production "
  [ "$(stdin_of "env update FOO")" = "s3cret" ]
  ! calls | grep -q "s3cret"
}

@test "set adds a variable that is missing in that environment" {
  export STUB_EXISTING="FOO:preview"
  run "$SCRIPT" set FOO --env production --yes <<<"v1"
  [ "$status" -eq 0 ]
  calls | grep -q "^env add FOO production "
  [ "$(stdin_of "env add FOO")" = "v1" ]
}

@test "set keeps a multi-line value as is, without a trailing newline" {
  run "$SCRIPT" set GOOGLE_PRIVATE_KEY --env preview <<<$'line1\nline2'
  [ "$status" -eq 0 ]
  printf 'line1\nline2' >"$BATS_TEST_TMPDIR/want"
  stdin_of "env add GOOGLE_PRIVATE_KEY" >"$BATS_TEST_TMPDIR/got"
  cmp "$BATS_TEST_TMPDIR/want" "$BATS_TEST_TMPDIR/got"
}

@test "set with an empty value changes nothing" {
  run "$SCRIPT" set FOO --env preview </dev/null
  [ "$status" -ne 0 ]
  ! changed
}

@test "set in production without --yes and no terminal changes nothing" {
  run "$SCRIPT" set FOO <<<"v"
  [ "$status" -ne 0 ]
  [[ "$output" == *"--yes"* ]]
  ! changed
}

@test "ENV_YES=1 counts as --yes" {
  ENV_YES=1 run "$SCRIPT" set FOO <<<"v"
  [ "$status" -eq 0 ]
  calls | grep -q "^env add FOO production "
}

@test "set in preview needs no confirmation" {
  run "$SCRIPT" set FOO --env preview <<<"v"
  [ "$status" -eq 0 ]
  calls | grep -q "^env add FOO preview "
}

@test "set reminds that a redeploy is needed" {
  run "$SCRIPT" set FOO --env preview <<<"v"
  [[ "$output" == *"redeploy"* ]]
}

@test "set reports a failed vercel update" {
  export STUB_EXISTING="FOO:production" STUB_FAIL="update"
  run "$SCRIPT" set FOO --yes <<<"v"
  [ "$status" -ne 0 ]
  [[ "$output" == *"FOO"* ]]
}

@test "not logged in: set changes nothing" {
  export STUB_WHOAMI_RC=1
  run "$SCRIPT" set FOO --yes <<<"v"
  [ "$status" -ne 0 ]
  [[ "$output" == *"vercel login"* ]]
  ! changed
}

@test "set stops when the variable list cannot be read" {
  export STUB_FAIL="list"
  run "$SCRIPT" set FOO --yes <<<"v"
  [ "$status" -ne 0 ]
  ! changed
}

# ---------- remove

@test "remove deletes the variable from one environment" {
  export STUB_EXISTING="FOO:production"
  run "$SCRIPT" remove FOO --yes
  [ "$status" -eq 0 ]
  calls | grep -q "^env remove FOO production .*--yes"
}

@test "remove without --yes and no terminal changes nothing" {
  export STUB_EXISTING="FOO:preview"
  run "$SCRIPT" remove FOO --env preview
  [ "$status" -ne 0 ]
  ! changed
}

@test "remove of a variable that is not there changes nothing and exits 0" {
  export STUB_EXISTING="BAR:production"
  run "$SCRIPT" remove FOO --yes
  [ "$status" -eq 0 ]
  [[ "$output" == *"not set"* ]]
  ! changed
}

# ---------- pull

@test "pull writes development vars to .env.local by default" {
  run "$SCRIPT" pull
  [ "$status" -eq 0 ]
  calls | grep -q "^env pull .env.local --environment development"
}

@test "pull --env production without --yes changes nothing" {
  run "$SCRIPT" pull --env production
  [ "$status" -ne 0 ]
  ! changed
}

@test "pull refuses a file git would commit" {
  run "$SCRIPT" pull notes.txt
  [ "$status" -ne 0 ]
  [[ "$output" == *"gitignore"* ]]
  ! changed
}
