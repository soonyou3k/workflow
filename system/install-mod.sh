#!/usr/bin/env bash
# 상황판 장치(system/office)를 현재 세션에 설치한다. 작성: 시스템 구축 담당(과장 한도윤)
# 새 세션을 시작할 때마다 과장이 한 번 실행한다. 원본은 항상 system/office 이다.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
sid="${CLAUDE_CODE_SESSION_ID:?세션 ID를 찾을 수 없습니다}"
dest="$HOME/.claude/dev-mods/$sid/office"
mkdir -p "$dest"
# 엔진이 만든 타입 폴더(.claude-plugin/types)는 남기고 나머지를 원본으로 바꾼다
find "$dest" -mindepth 1 -maxdepth 1 ! -name .claude-plugin -exec rm -rf {} +
find "$dest/.claude-plugin" -mindepth 1 -maxdepth 1 ! -name types -exec rm -rf {} + 2>/dev/null || true
cp -R "$here/office/." "$dest/"
echo "설치 위치: $dest"
