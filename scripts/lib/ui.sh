# scripts/ 공용 터미널 출력: 단계마다 스피너 → ✓/✗ 한 줄 (refit-crawler/scripts/deploy.sh 와 같은 모양)
# 사용: . "$(dirname "$0")/lib/ui.sh" 후 step "title" 함수 args…, note, die, done_line, ask_yes
# 호출하는 스크립트가 정하는 값: assume_yes (비어 있지 않으면 ask_yes 가 묻지 않음, force 인자는 예외)
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
    C_RESET=$'\e[0m' C_BOLD=$'\e[1m' C_DIM=$'\e[2m'
    C_OK=$'\e[32m' C_ERR=$'\e[31m' C_WARN=$'\e[33m' C_SPIN=$'\e[36m'
else
    C_RESET='' C_BOLD='' C_DIM='' C_OK='' C_ERR='' C_WARN='' C_SPIN=''
fi
LOG=$(mktemp -t "$(basename "$0" .sh).XXXXXX")
spin_pid=''
step_n=0
step_t0=0
step_note=''
trap '[ -n "$spin_pid" ] && kill "$spin_pid" 2>/dev/null; rm -f "$LOG"' EXIT

elapsed() { if [ "$1" -ge 60 ]; then printf '%dm %02ds' $(($1 / 60)) $(($1 % 60)); else printf '%ds' "$1"; fi; }
spin() {
    local frames='⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏' i=0
    while :; do
        printf '\r\033[K%s%s%s %s' "$C_SPIN" "${frames:i % 10:1}" "$C_RESET" "$1"
        i=$((i + 1)); sleep 0.1
    done
}
step() { # step "title" 함수 args… → 함수의 종료 코드 (함수가 정한 전역 변수는 그대로 남음)
    step_n=$((step_n + 1)); step_t0=$SECONDS; step_title="$step_n. $1"; shift
    if [ -t 1 ]; then spin "$step_title" & spin_pid=$!; fi
    "$@" >"$LOG" 2>&1
    local rc=$?
    if [ -n "$spin_pid" ]; then kill "$spin_pid" 2>/dev/null; wait "$spin_pid" 2>/dev/null; spin_pid=''; printf '\r\033[K'; fi
    if [ $rc -eq 0 ]; then
        printf '%s✓%s %s%s %s(%s)%s\n' "$C_OK" "$C_RESET" "$step_title" "${step_note:+  $C_DIM$step_note$C_RESET}" "$C_DIM" "$(elapsed $((SECONDS - step_t0)))" "$C_RESET"
    else
        printf '%s✗%s %s%s %s(exit %s)%s\n' "$C_ERR" "$C_RESET" "$step_title" "${step_note:+  $C_DIM$step_note$C_RESET}" "$C_DIM" "$rc" "$C_RESET"
        [ -s "$LOG" ] && sed 's/^/    /' "$LOG"
    fi
    step_note=''
    return $rc
}
note() { printf '  %s%s%s\n' "$1" "$2" "$C_RESET"; } # note <color> "message"
die() { printf '\n%s%s%s%s\n\n' "$C_BOLD" "$C_ERR" "$1" "$C_RESET"; exit 1; }
done_line() { printf '\n%s%s%s (%s)%s\n%sㄴ%s%s\n\n' "$C_BOLD" "$C_OK" "$1" "$(date '+%H:%M, %m/%d')" "$C_RESET" "$C_DIM" "$2" "$C_RESET"; }
cancelled() { printf '\n%sCancelled.%s\n\n' "$C_DIM" "$C_RESET"; exit 0; }
is_tty() { [ -t 0 ] && [ -t 1 ]; }
has_gum() { is_tty && command -v gum >/dev/null 2>&1; }
ask_yes() { # ask_yes "질문" [force] → 0: 예. 호출 쪽 assume_yes 가 있으면 묻지 않음, force 면 그래도 물음
    [ -n "${2:-}" ] || [ -z "${assume_yes:-}" ] || return 0
    if has_gum; then gum confirm "$1"; else local a; read -r -p "$1 (y/N) " a; [ "$a" = y ] || [ "$a" = Y ]; fi
}

