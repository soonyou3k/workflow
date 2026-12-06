#!/usr/bin/env python3
"""HTML 상황판(dashboard/)이 읽는 자료를 한 파일로 모은다.

작성: 시스템구축팀 과장

    python3 system/snapshot.py        # dashboard/data.json 과 dashboard/minutes/<번호>.json 생성

data.json 에는 지금 상태와 진행 중인 회의의 회의록만 둔다. 지난 회의록은 회의마다
dashboard/minutes/<번호>.json 으로 나누고, 상황판은 부장이 그 회의를 누를 때 불러온다(부장 지시, 2026-12-06:
쌓이는 자료 대책). 바뀐 회의록 파일은 마지막에 '올릴 파일'로 알려 준다.

우체통은 읽지 않는다. 우체통은 HTML 상황판 저장 공간(mailbox/)에 있고 부장 화면에만 그려진다.
"""
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KST = timezone(timedelta(hours=9))


def path(*p):
    return os.path.join(ROOT, *p)


def read_json(rel, fallback):
    try:
        with open(path(rel), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return fallback


def read_text(rel):
    try:
        with open(path(rel), encoding="utf-8") as f:
            return f.read()
    except OSError:
        return None


def minutes_of(project, meeting):
    """회의 폴더의 발언 파일을 번호순으로. 파일 이름: NN-직급-이름.md"""
    out = []
    d = path("projects", project, "minutes", meeting)
    if not os.path.isdir(d):
        return out
    for name in sorted(os.listdir(d)):
        if not name.endswith(".md"):
            continue
        m = re.match(r"^(\d+)-([^-]+)-(.+)\.md$", name)
        text = read_text(os.path.join("projects", project, "minutes", meeting, name)) or ""
        body = "\n".join(l for l in text.splitlines() if not l.startswith("# ")).strip()
        out.append({
            "no": m.group(1) if m else "",
            "rank": m.group(2) if m else "",
            "name": m.group(3) if m else name[:-3],
            "text": body,
        })
    return out


def meetings_of(project):
    d = path("projects", project, "minutes")
    if not os.path.isdir(d):
        return []
    return sorted(n for n in os.listdir(d) if os.path.isdir(os.path.join(d, n)))


def archive_of(current):
    """보관된 모든 회의록. company/meetings.json의 목록을 따르고, 목록에 없는 회의 폴더도 폴더 이름으로 넣는다. 최신순."""
    reg = read_json("company/meetings.json", {}).get("meetings", [])
    seen, out = set(), []
    projects = sorted(n for n in os.listdir(path("projects")) if os.path.isdir(path("projects", n))) if os.path.isdir(path("projects")) else []
    found = [(p, m) for p in projects for m in meetings_of(p)]
    for r in reg + [{"project": p, "meeting": m} for p, m in found]:
        key = (r.get("project"), r.get("meeting"))
        if key in seen or key not in found:
            continue
        seen.add(key)
        live = current.get("meeting") == key[1] and (current.get("meeting_project") or current.get("project")) == key[0]
        title = (current.get("meeting_title") if live else None) or r.get("title") or re.sub(r"^\d+-", "", key[1]).replace("-", " ")
        lines = minutes_of(*key)
        out.append({
            "project": key[0], "meeting": key[1], "title": title,
            "request": r.get("request"), "opened": r.get("opened"), "closed": r.get("closed"),
            "live": live, "count": len(lines), "file": minutes_file(*key), "lines": lines,
        })
    out.sort(key=lambda x: (x["opened"] or "", x["meeting"]), reverse=True)
    return out


def minutes_file(project, meeting):
    """회의 하나의 회의록 파일 이름. 한글 경로를 피하려고 업무와 회의 이름에서 번호를 만든다."""
    return "minutes/" + hashlib.sha1(f"{project}/{meeting}".encode("utf-8")).hexdigest()[:12] + ".json"


def write_minutes(archive):
    """회의마다 회의록 파일을 쓰고, archive 에서는 원문을 뺀다. 내용이 바뀐 파일 목록을 돌려준다."""
    changed = []
    for a in archive:
        lines = a.pop("lines")
        body = json.dumps({"project": a["project"], "meeting": a["meeting"], "title": a["title"], "lines": lines},
                          ensure_ascii=False, indent=1) + "\n"
        out = path("dashboard", a["file"])
        os.makedirs(os.path.dirname(out), exist_ok=True)
        old = None
        if os.path.exists(out):
            with open(out, encoding="utf-8") as f:
                old = f.read()
        if old != body:
            with open(out, "w", encoding="utf-8") as f:
                f.write(body)
            changed.append(a["file"])
    return changed


def stat_log(limit=30):
    """stat-log.md의 표 줄(머리줄 제외)을 최근 순으로."""
    text = read_text("company/stat-log.md") or ""
    rows = []
    for line in text.splitlines():
        if not line.startswith("|") or set(line.replace("|", "").strip()) <= {"-", " "}:
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if cells and cells[0] in ("일시", "시각", "날짜"):
            continue
        rows.append(cells)
    return rows[-limit:][::-1]


def main():
    roster = read_json("company/roster.json", {"members": []})
    stats = read_json("company/stats.json", {"people": {}}).get("people", {})
    pairs = read_json("company/relations.json", {"pairs": {}}).get("pairs", {})
    current = read_json("company/current.json", {"project": None, "stage": "대기", "meeting": None})

    members = []
    for m in roster["members"]:
        st = read_json(f"company/status/{m['name']}.json", {}) or {}
        members.append({
            "id": m["id"],
            "name": m["name"],
            "gender": m.get("gender", ""),
            "age": m.get("age"),
            "rank": m.get("rank", ""),
            "role": m.get("role", ""),
            "year": m.get("year"),
            "employment": m.get("employment", ""),
            "salary": m.get("salary"),
            "joined": m.get("joined", ""),
            "contractEnd": m.get("contractEnd"),
            "planning": m.get("planning", False),
            "seat": m.get("seat", ""),
            "stat": stats.get(m["name"], {}),
            "state": st.get("state", "대기"),
            "task": st.get("task", ""),
            "updated": st.get("updated", ""),
            "history": (st.get("history") or [])[-40:],
            # 에이전트가 바뀌어 이어받은 기록(장치가 씀, takeover.ts). 상황판 정보 창에 '이어받음'으로 보인다
            "takeovers": (st.get("takeovers") or [])[-20:],
        })

    project = current.get("project")
    # 업무가 아닌 회의(예: 팀 운영 회의)는 project 없이 meeting_project에 회의록 폴더가 있는 업무 폴더 이름만 둔다
    mproj = current.get("meeting_project") or project
    cards, meetings, minutes = [], [], []
    if project:
        cards = read_json(f"projects/{project}/board.json", {}).get("cards", [])
    if mproj:
        meetings = meetings_of(mproj)
        if current.get("meeting"):
            minutes = minutes_of(mproj, current["meeting"])

    data = {
        "generated": datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
        "project": project,
        "stage": current.get("stage", "대기"),
        "meeting": current.get("meeting"),
        "meetingTitle": current.get("meeting_title"),
        "members": members,
        "pairs": pairs,
        "cards": cards,
        "meetings": meetings,
        "minutes": minutes,
        "archive": archive_of(current),
        "statLog": stat_log(),
    }
    # 회의 중인데 '회의 중'이 아닌 직원이 있으면 게시 전에 알린다(2026-12-06 회의 참석자 누락 표시 오류 재발 방지)
    if current.get("meeting"):
        missing = [f"{m['rank']} {m['name']}({m['state']})" for m in members
                   if m["role"] != "과장" and m["state"] != "회의 중"]
        if missing:
            print("경고: 회의 중인데 상태가 '회의 중'이 아닌 직원:", ", ".join(missing), file=sys.stderr)
            print("      참석자라면 상태 파일과 저장 공간 status/를 함께 고친 뒤 다시 만드십시오. 그대로 쓰려면 --force", file=sys.stderr)
            if "--force" not in sys.argv:
                return 2
    os.makedirs(path("dashboard"), exist_ok=True)
    changed = write_minutes(data["archive"])
    out = path("dashboard", "data.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(out, os.path.getsize(out), "bytes")
    print("올릴 파일: data.json" + "".join(f", {c}" for c in changed))


if __name__ == "__main__":
    sys.exit(main())
