# scripts/ 공용 터미널 출력: 단계마다 스피너 → ✓/✗ 한 줄 (refit-crawler/scripts/deploy.sh 와 같은 모양)
# 사용: . "$(dirname "$0")/lib/ui.sh" 후 step "title" 함수 args…, note, die, finish, done_line, ask_yes
# 호출하는 스크립트가 정하는 값: assume_yes (비어 있지 않으면 ask_yes 가 묻지 않음, force 인자는 예외)
# 터미널: 단계 출력은 임시 로그로, 스피너 옆에 마지막 줄 표시, 실패 시 마지막 15줄만 출력
# 터미널이 아니거나(CI, 파이프) UI_VERBOSE=1: 로그 없이 출력을 그대로 흘리고 ✓/✗ 줄만 추가
# step 안의 함수는 || 문맥이라 set -e 가 꺼짐: 함수 안에서 실패는 || return 으로 직접 넘길 것
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
    C_RESET=$'\e[0m' C_BOLD=$'\e[1m' C_DIM=$'\e[2m'
    C_OK=$'\e[32m' C_ERR=$'\e[31m' C_WARN=$'\e[33m' C_SPIN=$'\e[36m'
else
    C_RESET='' C_BOLD='' C_DIM='' C_OK='' C_ERR='' C_WARN='' C_SPIN=''
fi
LOG=''
if [ -t 1 ] && [ -z "${UI_VERBOSE:-}" ]; then LOG=$(mktemp -t "$(basename "$0" .sh).XXXXXX"); fi
spin_pid=''
step_n=0
step_t0=0
step_title=''
step_note=''
trap 'if [ -n "$spin_pid" ]; then kill "$spin_pid" 2>/dev/null; fi; if [ -n "$LOG" ]; then rm -f "$LOG"; fi' EXIT

elapsed() { if [ "$1" -ge 60 ]; then printf '%dm %02ds' $(($1 / 60)) $(($1 % 60)); else printf '%ds' "$1"; fi; }
spin() { # 한 줄을 다시 그림: 프레임 + 제목 + (로그 마지막 줄, 터미널 너비에 맞춰 자름)
    set +eu +o pipefail # 백그라운드: tput/stty 실패가 스피너를 멈추지 않게
    local frames='⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏' i=0 cur cols avail title=$1
    while :; do
        # 백그라운드에서 tput 은 80 을 돌려주므로 /dev/tty 에서 너비를 읽음
        cols=$(stty size </dev/tty 2>/dev/null | awk '$2 > 0 { print $2 }')
        [ -n "$cols" ] || cols=$(tput cols 2>/dev/null)
        [ -n "$cols" ] || cols=100
        cur=$(tail -n 1 "$LOG" 2>/dev/null | tr '\r' '\n' | awk 'NF { l = $0 } END { print l }' | sed -E 's/\x1b\[[0-9;]*m//g; s/^[[:space:]-]*//; s/\.+$//')
        avail=$((cols - 1 - 2 - ${#title} - 3))
        if [ "$avail" -lt 12 ]; then cur=''; fi
        if [ "${#cur}" -gt "$avail" ]; then cur="${cur:0:avail-1}…"; fi
        printf '\r\033[K%s%s%s %s%s' "$C_SPIN" "${frames:i%10:1}" "$C_RESET" "$title" "${cur:+ $C_DIM($cur)$C_RESET}"
        i=$((i + 1)); sleep 0.1
    done
}
step() { # step "title" 함수 args… → 함수의 종료 코드 (함수가 정한 전역 변수, step_note 는 그대로 남음)
    step_n=$((step_n + 1)); step_t0=$SECONDS; step_title="$step_n. $1"; shift
    local rc=0
    if [ -n "$LOG" ]; then
        spin "$step_title" &
        spin_pid=$!
        "$@" >"$LOG" 2>&1 || rc=$?
        kill "$spin_pid" 2>/dev/null; wait "$spin_pid" 2>/dev/null; spin_pid=''
        printf '\r\033[K'
    else
        "$@" || rc=$?
    fi
    if [ $rc -eq 0 ]; then
        printf '%s✓%s %s%s %s(%s)%s\n' "$C_OK" "$C_RESET" "$step_title" "${step_note:+  $C_DIM$step_note$C_RESET}" "$C_DIM" "$(elapsed $((SECONDS - step_t0)))" "$C_RESET"
    else
        printf '%s✗%s %s%s %s(exit %s, %s)%s\n' "$C_ERR" "$C_RESET" "$step_title" "${step_note:+  $C_DIM$step_note$C_RESET}" "$C_DIM" "$rc" "$(elapsed $((SECONDS - step_t0)))" "$C_RESET"
        log_tail
    fi
    step_note=''
    return $rc
}
log_tail() { # 실패한 단계의 로그 마지막 15줄 (터미널에서만, 들여쓰기 4칸)
    if [ -z "$LOG" ] || [ ! -s "$LOG" ]; then return 0; fi
    local n; n=$(wc -l <"$LOG" | tr -d ' ')
    if [ "$n" -gt 15 ]; then
        printf '    %s… %d earlier lines omitted (UI_VERBOSE=1 to stream everything)%s\n' "$C_DIM" "$((n - 15))" "$C_RESET"
    fi
    tail -n 15 "$LOG" | tr '\r' '\n' | sed '/^[[:space:]]*$/d; s/^/    /'
}
title() { printf '\n%s%s%s\n' "$C_BOLD" "$1" "$C_RESET"; [ -z "${2:-}" ] || printf '%s└ %s%s\n' "$C_DIM" "$2" "$C_RESET"; printf '\n'; } # title "제목" ["적용 대상"]
note() { printf '  %s%s%s\n' "$1" "$2" "$C_RESET"; } # note <color> "message"
die() { printf '\n%s%s%s%s\n\n' "$C_BOLD" "$C_ERR" "$1" "$C_RESET" >&2; exit 1; }
finish() { # finish <종료 코드> ["결과"]: 굵은 결과 줄 + 경과 시간, 그 코드로 종료
    if [ "$1" -eq 0 ]; then
        printf '\n%s%s%s%s %s(%s)%s\n\n' "$C_BOLD" "$C_OK" "${2:-Done.}" "$C_RESET" "$C_DIM" "$(elapsed "$SECONDS")" "$C_RESET"
    else
        printf '\n%s%s%s%s %s(exit %s, %s)%s\n\n' "$C_BOLD" "$C_ERR" "${2:-Failed.}" "$C_RESET" "$C_DIM" "$1" "$(elapsed "$SECONDS")" "$C_RESET" >&2
    fi
    exit "$1"
}
done_line() { printf '\n%s%s%s (%s)%s\n%s└ %s%s\n\n' "$C_BOLD" "$C_OK" "$1" "$(date '+%H:%M, %m/%d')" "$C_RESET" "$C_DIM" "$2" "$C_RESET"; }
cancelled() { printf '\n%sCancelled.%s\n\n' "$C_DIM" "$C_RESET"; exit 0; }
is_tty() { [ -t 0 ] && [ -t 1 ]; }
has_gum() { is_tty && command -v gum >/dev/null 2>&1; }
# confirm "질문" → 0: 예. assume_yes 면 묻지 않음, 터미널이면 /dev/tty 에서 y/N (stdin 이 파이프여도), 아니면 --yes 안내 후 거절
confirm() {
    [ -z "${assume_yes:-}" ] || return 0
    if [ -t 1 ] && { : </dev/tty; } 2>/dev/null; then
        local a; printf '\n'
        read -r -p "${C_BOLD}$1${C_RESET} [y/N] " a </dev/tty || a=''
        printf '\n'
        [ "$a" = y ] || [ "$a" = Y ]
    else
        printf '%s✗ No terminal to confirm in: pass --yes%s\n' "$C_ERR" "$C_RESET" >&2
        return 1
    fi
}
ask_yes() { # ask_yes "질문" [force] → 0: 예. 호출 쪽 assume_yes 가 있으면 묻지 않음, force 면 그래도 물음
    [ -n "${2:-}" ] || [ -z "${assume_yes:-}" ] || return 0
    if has_gum; then gum confirm "$1"; else local a; read -r -p "$1 (y/N) " a; [ "$a" = y ] || [ "$a" = Y ]; fi
}
