#!/usr/bin/env bash
# 봇 계정으로 채널에 공지 게시: 미리보기 → 테스트 DM / 제목만 / 스레드 답글 / 전체 게시
#   ./scripts/slack/post-message.sh <메시지.md>                 미리보기 후 메뉴에서 선택 (터미널)
#   ./scripts/slack/post-message.sh <메시지.md> --test U123     U123 DM으로 테스트 (멘션은 알림 없는 @이름)
#   ./scripts/slack/post-message.sh <메시지.md> --send          본문 + 스레드 답글 게시 (확인 후)
#   ./scripts/slack/post-message.sh <메시지.md> --title-only    본문(제목)만 게시, 게시 위치는 상태 파일에 저장
#   ./scripts/slack/post-message.sh <메시지.md> --reply [ts|링크] 스레드 답글만. 인자가 없으면 이 파일로 마지막에 게시한 본문에 답글
# 옵션: --channel C123 (머리말 대신), --env <파일> (봇 토큰을 읽을 파일, 기본 .env), --yes (확인 생략)
#       POST_TEST_USER=U123 이면 테스트 DM 대상을 묻지 않음
# 메시지 파일: 머리말에 channel, 그 아래 Slack mrkdwn 본문, ---thread--- 아래는 스레드 답글
# 상태 파일: ~/.local/state/post-message/<파일 경로 해시> 에 "채널 ts 링크" (마지막 본문 게시 위치)
# 출력 모양은 refit-crawler/scripts/deploy.sh 와 같음: 단계마다 스피너 → ✓/✗ 한 줄 (UI_VERBOSE=1 이면 출력을 그대로 흘림)
set -u

# ---------- 출력 (스피너, ✓/✗ 단계 줄, 확인 프롬프트)
. "$(dirname "$0")/../lib/ui.sh"

usage() {
    cat <<'EOF'
Post a notice to a Slack channel as the bot: preview, then test DM or post.

  ./scripts/slack/post-message.sh <message.md>                 preview, then pick from a menu
  ./scripts/slack/post-message.sh <message.md> --test U123     send to U123's DM (mentions as plain @name)
  ./scripts/slack/post-message.sh <message.md> --send          post the parent and its thread reply
  ./scripts/slack/post-message.sh <message.md> --title-only    post only the parent (reply later with --reply; alias --no-thread)
  ./scripts/slack/post-message.sh <message.md> --reply         post only the thread reply under the parent
                                                         last posted from this file
  ./scripts/slack/post-message.sh <message.md> --reply <ts|link>   ... under a given message (alias --reply-to)

Options: --channel C123 (instead of the header), --env <file> (bot token file, default .env),
         --yes (skip the confirm prompt), POST_TEST_USER=U123 (skip the test DM prompt),
         UI_VERBOSE=1 (stream every step's output instead of a spinner)

Message file:
  ---
  channel: C0123456789
  ---
  # [공지] Title            a first line starting with "# " is posted bold, # kept
  ---thread---              optional: below this line is posted as a thread reply
  <!subteam^S0123456> <@U0123456> 안녕하세요. ...
EOF
}

# ---------- 인자
file='' channel='' action='' test_user="${POST_TEST_USER:-}" env_file='.env' reply_to='' assume_yes=''
while [ $# -gt 0 ]; do
    case $1 in
        --send) action=send ;;
        --title-only|--no-thread) action=title ;;
        --reply|--reply-to)
            action=reply
            case ${2:-} in ''|-*|*.md) ;; *) reply_to=$2; shift ;; esac ;;
        --test) action=test; case ${2:-} in ''|-*|*.md) ;; *) test_user=$2; shift ;; esac ;;
        --channel) channel=${2:-}; shift ;;
        --env) env_file=${2:-}; shift ;;
        --yes|-y) assume_yes=1 ;;
        -h|--help) usage; exit 0 ;;
        *) file=$1 ;;
    esac
    shift
done
[ -n "$file" ] || die "✗ Message file required: ./scripts/slack/post-message.sh <message.md>  (--help)"
[ -f "$file" ] || die "✗ File not found: $file"

# 머리말(--- … ---)과 본문 분리, 본문 / 스레드 답글 분리 (---thread--- 줄 기준), 앞뒤 빈 줄 제거
if [ "$(head -n 1 "$file")" = "---" ]; then
    header=$(awk 'NR > 1 && /^---$/ { exit } NR > 1' "$file")
    body=$(awk 'f; NR > 1 && /^---$/ && !f { f = 1 }' "$file")
else
    header='' body=$(cat "$file")
fi
[ -n "$channel" ] || channel=$(printf '%s\n' "$header" | sed -n 's/^channel:[[:space:]]*//p' | tr -d '[:space:]')
trim() { sed '/./,$!d' | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}'; }
thread=$(printf '%s\n' "$body" | awk 'f; /^---thread---$/ { f = 1 }' | trim)
body=$(printf '%s\n' "$body" | awk '/^---thread---$/ { exit } 1' | trim)

# ---------- 상태 파일: 이 메시지 파일로 마지막에 게시한 본문 위치 (채널 ts 링크)
abs_file=$(cd "$(dirname "$file")" && pwd)/$(basename "$file")
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/post-message"
STATE_FILE="$STATE_DIR/$(printf '%s' "$abs_file" | shasum | cut -c1-16)"
last_ch='' last_ts='' last_link='' last_reply=''
[ -f "$STATE_FILE" ] && read -r last_ch last_ts last_link last_reply <"$STATE_FILE"
save_state() { mkdir -p "$STATE_DIR" && printf '%s %s %s %s\n' "$1" "$2" "$3" "${4:-}" >"$STATE_FILE"; } # 채널 ts 링크 [답글 ts]

# --reply 의 대상: 링크(…/archives/C…/p1796861958713679) → 채널 + ts, ts 그대로, 없으면 상태 파일
parse_reply_target() {
    case $reply_to in
        '') [ -n "$last_ts" ] || return 1; reply_ch=$last_ch reply_ts=$last_ts reply_link=$last_link ;;
        http*)
            reply_ch=$(printf '%s' "$reply_to" | sed -nE 's#.*/archives/([A-Z0-9]+)/p.*#\1#p')
            # 스레드 답글의 링크는 ?thread_ts=<부모 ts> 를 가짐: 부모에 답글을 달아야 하므로 그것을 우선
            reply_ts=$(printf '%s' "$reply_to" | sed -nE 's#.*[?&]thread_ts=([0-9]+\.[0-9]+).*#\1#p')
            [ -n "$reply_ts" ] || reply_ts=$(printf '%s' "$reply_to" | sed -nE 's#.*/p([0-9]{10})([0-9]{6}).*#\1.\2#p')
            reply_link=$reply_to
            [ -n "$reply_ch" ] && [ -n "$reply_ts" ] || return 1 ;;
        *) reply_ch=$channel reply_ts=$reply_to reply_link='' ;;
    esac
}

# ---------- Slack API 호출
check_ok() { # 응답 JSON 이 ok:false 이면 error 코드를 출력하고 1
    if [ "$(printf '%s' "$1" | jq -r .ok)" != true ]; then printf '%s\n' "$(printf '%s' "$1" | jq -r '.error // "no response"')" >&2; return 1; fi
    printf '%s' "$1"
}
auth_header() { printf 'header = "Authorization: Bearer %s"\n' "$TOKEN"; } # 토큰이 ps 에 보이지 않게 curl 설정으로 전달
api() { # api <method> <json>
    local res
    res=$(curl -sS -X POST "https://slack.com/api/$1" --config <(auth_header) \
        -H 'Content-Type: application/json; charset=utf-8' --data "$2") || return 1
    check_ok "$res"
}
api_get() { # api_get <method> key=value… (users.info 처럼 폼 인자만 받는 메서드)
    local m=$1 res args=() kv; shift
    for kv in "$@"; do args+=(--data-urlencode "$kv"); done
    res=$(curl -sS -G "https://slack.com/api/$m" --config <(auth_header) "${args[@]}") || return 1
    check_ok "$res"
}

load_token() {
    [ -f "$env_file" ] || { echo "env file not found: $env_file"; return 1; }
    TOKEN=$(grep -E '^SLACK_BOT_TOKEN=' "$env_file" | tail -n 1 | cut -d= -f2- | sed -E "s/^[\"']//; s/[\"']$//")
    [ -n "$TOKEN" ] || { echo "SLACK_BOT_TOKEN missing in $env_file"; return 1; }
    step_note=$env_file
}
check_bot() {
    local res; res=$(api auth.test '{}') || return 1
    BOT=$(printf '%s' "$res" | jq -r .user)
    TEAM_URL=$(printf '%s' "$res" | jq -r .url)
    step_note="$BOT · $(printf '%s' "$res" | jq -r .team)"
}
NAMES_SED='' # 멘션 → 이름 sed 식 (resolve_mentions 가 채움)
resolve_mentions() { # 본문/스레드의 <@U…> 이름을 병렬로 조회해 NAMES_SED 에 모음
    local id name n=0 miss=0 dir pids='' f p
    # wait 를 인자 없이 쓰면 스피너(백그라운드)까지 기다려 멈추므로 조회한 pid만 기다림
    dir=$(mktemp -d -t post-message-names.XXXXXX)
    for id in $(printf '%s' "$body$thread" | grep -oE '<@U[A-Z0-9]+>' | tr -d '<@>' | sort -u); do
        (api_get users.info "user=$id" | jq -r '[.user.profile.display_name, .user.real_name] | map(select(. != null and . != "")) | first // empty' >"$dir/$id") &
        pids="$pids $!"
    done
    for p in $pids; do wait "$p"; done
    for f in "$dir"/*; do
        [ -e "$f" ] || continue
        id=${f##*/}; name=$(sed 's/[&|\\]/\\&/g' "$f")
        if [ -n "$name" ]; then n=$((n + 1)); else name="(unknown $id)"; miss=$((miss + 1)); fi
        NAMES_SED="${NAMES_SED}s|<@$id>|@$name|g;"
    done
    rm -rf "$dir"
    step_note="${n} users"
    [ $miss -eq 0 ] || { step_note="${step_note}, ${miss} not found"; return 1; }
}
readable() { # readable <글>: 멘션을 @이름 으로 (그룹은 권한이 없어 ID 표시)
    printf '%s\n' "$1" | sed -E "${NAMES_SED}s/<!subteam\^[A-Z0-9]+\|@?([^>]+)>/@\1/g; s/<!subteam\^([A-Z0-9]+)>/@group(\1)/g; s/<!(here|channel|everyone)>/@\1/g"
}
post() { # post <채널> <본문> [스레드 ts] → POSTED_CH, POSTED_TS, LINK
    # 첫 줄이 "# 제목" 이면 "#" 을 그대로 둔 채 굵게(*# 제목*) 게시
    local res payload
    payload=$(jq -n --arg c "$1" --arg t "$2" --arg ts "${3:-}" '
        ($t | split("\n")) as $lines
        | (if ($lines[0] | startswith("# ")) then ([("*" + $lines[0] + "*")] + $lines[1:] | join("\n")) else $t end) as $text
        | {channel: $c, text: $text, unfurl_links: false}
        + (if $ts != "" then {thread_ts: $ts} else {} end)')
    res=$(api chat.postMessage "$payload") || return 1
    POSTED_CH=$(printf '%s' "$res" | jq -r .channel) POSTED_TS=$(printf '%s' "$res" | jq -r .ts)
    LINK="${TEAM_URL}archives/$POSTED_CH/p${POSTED_TS//./}"
}
preview_box() { # preview_box <머리 글> <본문>
    printf '%s┌ %s%s\n' "$C_DIM" "$1" "$C_RESET"
    printf '%s\n' "$2" | while IFS= read -r line; do
        # 제목 줄: Slack 에서처럼 "#" 까지 굵게
        case $line in "# "*) line="$C_BOLD$line$C_RESET" ;; esac
        printf '%s│%s %s\n' "$C_DIM" "$C_RESET" "$line"
    done
    printf '%s└%s\n' "$C_DIM" "$C_RESET"
}
explain_post_error() {
    case $(tail -n 1 "$LOG") in
        not_in_channel) note "$C_WARN" "! The bot is not in the channel. Run /invite @$BOT there, then retry" ;;
        channel_not_found) note "$C_WARN" "! Channel not found: $1" ;;
        thread_not_found|message_not_found) note "$C_WARN" "! The parent message was not found: check --reply <ts|link>" ;;
    esac
}
post_step() { # post_step <단계 이름> <실패 메시지> <채널> <글> [스레드 ts]
    local title=$1 fail=$2; shift 2
    step "$title" post "$@" || { explain_post_error "$1"; die "$fail"; }
}
ready_to_post() { # ready_to_post <채널> <게시할 글…>: 채널과 자리표시자 확인, 문제는 ! 줄로
    local ch=$1 ok=0; shift
    [ -n "$ch" ] || { note "$C_WARN" "! No channel: set channel in the header or pass --channel"; ok=1; }
    if printf '%s' "$ch$*" | grep -q 'XXXX'; then note "$C_WARN" "! Placeholders (XXXX) left in what would be posted"; ok=1; fi
    return $ok
}

# ---------- 미리보기
title "Message preview" "$file"
step "read bot token" load_token || die "Could not read the bot token."
step "check bot" check_bot || die "The bot token is invalid ($env_file)."
# 이번에 게시하지 않을 부분은 미리보기/멘션 확인에서 제외
had_thread=$thread
case $action in title) thread='' ;; reply) body='' ;; esac
# 멘션이 없으면 이름 확인 단계는 건너뜀
if printf '%s' "$body$thread" | grep -q '<@U'; then step "resolve mention names" resolve_mentions; fi
READABLE=$(readable "$body")
READABLE_THREAD=$(readable "$thread")
printf '\n'
[ -z "$body" ] || preview_box "#${channel:-no channel}" "$READABLE"
[ -z "$thread" ] || preview_box "thread reply" "$READABLE_THREAD"
[ -z "$last_ts" ] || note "$C_DIM" "parent already posted from this file: $last_link"
printf '\n'

# ---------- 할 일 선택 (플래그가 없을 때, 터미널에서만). 상황에 맞는 항목만 보여줌
if [ -z "$action" ]; then
    is_tty || exit 0
    opts=()
    [ -z "$thread" ] || [ -z "$last_ts" ] || opts+=("Post thread reply under the posted title")
    if [ -n "$thread" ]; then opts+=("Post title + thread reply" "Post title only (reply later)"); else opts+=("Post to channel"); fi
    opts+=("Send test DM" "Cancel")
    if has_gum; then
        choice=$(gum choose --header "What next?" "${opts[@]}") || choice=Cancel
    else
        i=1; for o in "${opts[@]}"; do printf '  %d) %s\n' "$i" "$o"; i=$((i + 1)); done
        read -r -p "What next? [1-${#opts[@]}] " n
        # 숫자가 아니면 취소 (set -u 에서 $((n - 1)) 이 글자를 변수로 읽어 멈추지 않게)
        case $n in ''|*[!0-9]*|0) choice=Cancel ;; *) choice=${opts[$((n - 1))]:-Cancel} ;; esac
    fi
    case $choice in
        "Post thread reply under the posted title") action=reply ;;
        "Post title + thread reply"|"Post to channel") action=send ;;
        "Post title only (reply later)") action=title; thread='' ;; # 답글은 나중에: 플레이스홀더 검사에서도 제외
        "Send test DM") action=test ;;
        *) cancelled ;;
    esac
    assume_yes=1 # 메뉴에서 고른 것이 곧 확인
fi

case $action in
test)
    if [ -z "$test_user" ]; then
        if has_gum; then test_user=$(gum input --placeholder "Recipient Slack ID (U…)"); else read -r -p "Recipient Slack ID (U…): " test_user; fi
    fi
    [ -n "$test_user" ] || die "✗ A recipient Slack ID is required for the test DM."
    test_body=$READABLE
    case $test_body in "# "*) ;; *) test_body="[테스트 · 게시 예정: #${channel:-미지정}]"$'\n\n'"$test_body" ;; esac
    post_step "test DM → $test_user" "Could not send the test DM." "$test_user" "$test_body"
    [ -z "$thread" ] || post_step "test thread reply" "Could not send the test thread reply." "$POSTED_CH" "$READABLE_THREAD" "$POSTED_TS"
    done_line "Test DM sent" "$LINK"
    ;;
reply)
    [ -n "$thread" ] || die "✗ Nothing below the ---thread--- line to reply with."
    parse_reply_target || die "✗ No parent to reply to: post the title first, or pass --reply <ts|link>."
    ready_to_post "$reply_ch" "$thread" || die "Not posting. Fix the ! items above first."
    # 같은 본문에 이미 답글을 달았다면 --yes 여도 한 번 더 확인 (중복 알림 방지)
    if [ -n "$last_reply" ] && [ "$reply_ts" = "$last_ts" ]; then
        ask_yes "A thread reply was already posted under this parent. Post another?" force || cancelled
    else
        ask_yes "Reply in the thread of ${reply_link:-$reply_ts}? Everyone mentioned gets notified." || cancelled
    fi
    post_step "thread reply" "Could not post the thread reply." "$reply_ch" "$thread" "$reply_ts"
    [ "$reply_ts" != "$last_ts" ] || save_state "$last_ch" "$last_ts" "$last_link" "$POSTED_TS"
    done_line "Posted the thread reply" "$LINK"
    ;;
send|title)
    ready_to_post "$channel" "$body" "$thread" || die "Not posting. Fix the ! items above first."
    # 같은 파일로 이미 본문을 게시했다면 --yes 여도 한 번 더 확인 (중복 게시 방지)
    if [ -n "$last_ts" ]; then
        ask_yes "The parent was already posted ($last_link). Post it again to #$channel?" force || cancelled
    else
        ask_yes "Post to #$channel? Everyone mentioned gets notified." || cancelled
    fi
    post_step "post to #$channel" "Could not post." "$channel" "$body"
    save_state "$POSTED_CH" "$POSTED_TS" "$LINK"
    parent_link=$LINK
    if [ "$action" = send ] && [ -n "$thread" ]; then
        parent_ch=$POSTED_CH parent_ts=$POSTED_TS
        post_step "thread reply" "Posted the parent, but the thread reply failed. Retry: $0 $file --reply" "$parent_ch" "$thread" "$parent_ts"
        save_state "$parent_ch" "$parent_ts" "$parent_link" "$POSTED_TS"
    fi
    if [ "$action" = title ] && [ -n "$had_thread" ]; then
        done_line "Posted the title to #$channel" "$parent_link"
        note "$C_DIM" "reply later: $0 $file --reply"
        printf '\n'
    else
        done_line "Posted to #$channel" "$parent_link"
    fi
    ;;
esac
