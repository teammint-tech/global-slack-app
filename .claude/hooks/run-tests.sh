#!/usr/bin/env bash
# PostToolUse(Edit|Write|MultiEdit): 앱 JS 파일을 고치면 전체 테스트 실행 (약 1초)
# 실패하면 실패 내용을 Claude에게 돌려줌 (exit 2). 통과하면 조용히 종료
file=$(jq -r '.tool_input.file_path // empty')
root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
case "$file" in
  "$root"/features/*.js|"$root"/utils/*.js|"$root"/listeners/*.js|"$root"/api/*.js|"$root"/tests/*.js|"$root"/app.js) ;;
  *) exit 0 ;;
esac

cd "$root" || exit 0
out=$(node --test --test-timeout=10000 --test-reporter=dot 'tests/**/*.spec.js' 2>&1)
if [ $? -ne 0 ]; then
  echo "Tests failed after editing ${file#"$root"/}:" >&2
  printf '%s\n' "$out" | tail -60 >&2
  exit 2
fi
exit 0
