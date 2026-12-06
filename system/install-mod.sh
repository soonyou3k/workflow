#!/usr/bin/env bash
# 상황판 장치(system/office)를 현재 세션에 설치한다. 작성: 시스템구축팀 과장 오세진
# 새 세션을 시작할 때마다 한 번 실행한다. 원본은 항상 system/office 이다.
#   기획팀 세션:       bash system/install-mod.sh
#   시스템구축팀 세션: bash system/install-mod.sh system
# 한 세션의 역할은 바꿀 수 없다(부장 지시, 2026-12-06: 시스템 구축 담당과 과장을 기능으로 분리). 다른 역할은 새 세션에서 설치한다.
set -euo pipefail
role="${1:-lead}"
case "$role" in
  lead|system) ;;
  *) echo "역할은 비워 두거나(기획팀 세션) system(시스템구축팀 세션)이어야 합니다." >&2; exit 1 ;;
esac
here="$(cd "$(dirname "$0")" && pwd)"
sid="${CLAUDE_CODE_SESSION_ID:?세션 ID를 찾을 수 없습니다}"
dest="$HOME/.claude/dev-mods/$sid/office"
if [ -f "$dest/hooks/role.ts" ]; then
  prev="$(sed -n "s/^export const ROLE: Role = '\(lead\|system\)'.*/\1/p" "$dest/hooks/role.ts")"
  if [ -n "$prev" ] && [ "$prev" != "$role" ]; then
    echo "이 세션은 이미 ${prev} 역할로 설치되어 있어 ${role} 역할로 바꿀 수 없습니다. 새 세션에서 설치하십시오." >&2
    exit 1
  fi
fi
mkdir -p "$dest"
# 엔진이 만든 타입 폴더(.claude-plugin/types)는 남기고 나머지를 원본으로 바꾼다
find "$dest" -mindepth 1 -maxdepth 1 ! -name .claude-plugin -exec rm -rf {} +
find "$dest/.claude-plugin" -mindepth 1 -maxdepth 1 ! -name types -exec rm -rf {} + 2>/dev/null || true
cp -R "$here/office/." "$dest/"
sed -i "s/^export const ROLE: Role = 'lead'/export const ROLE: Role = '$role'/" "$dest/hooks/role.ts"
grep -q "^export const ROLE: Role = '$role'" "$dest/hooks/role.ts" || { echo "역할 기록에 실패했습니다." >&2; exit 1; }
echo "설치 위치: $dest"
if [ "$role" = system ]; then echo "역할: 시스템구축팀 세션(시스템구축팀 과장 오세진)"; else echo "역할: 기획팀 세션(스토리기획팀 과장 한도윤)"; fi
