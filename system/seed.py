"""초기 자료 생성기. 작성: 시스템 구축 담당(과장 한도윤)

company/roster.json을 기준으로 인사 파일, 계약서, 수치, 친밀도, 상태 파일,
직원 에이전트 정의를 만든다. 이미 있는 파일은 덮어쓰지 않는다(--force 제외).
"""
import json
import sys
from itertools import combinations
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FORCE = "--force" in sys.argv
TODAY = "2026-12-05"
AUTHOR = "시스템 구축 담당(과장 한도윤)"

roster = json.loads((ROOT / "company/roster.json").read_text())["members"]

GOALS = {
    "한도윤": ("이번 업무를 부장 보고에서 큰 수정 없이 통과", "보고 1회 통과 시 100%"),
    "서지민": ("내 기획안 최종 채택", "3안 진입 30%, 2안 진입 60%, 최종 채택 100%"),
    "정태오": ("대리 승진", "승진 시 100%"),
    "박준호": ("내 의견을 2안 단계까지 살려 두기", "3안 진입 50%, 2안 진입 100%"),
    "이하은": ("내 기획안 3안 후보 진입", "진입 시 100%"),
    "최유나": ("첫 업무평가에서 좋은 평가 받기", "평가 등급에 따라 산정"),
    "김서연": ("정규직 전환", "전환 시 100%"),
    "윤재민": ("정규직 전환", "전환 시 100%"),
}

RANK_DUTY = {
    "과장": "팀장 직책 수행. 팀 업무 운영, 회의 진행, 부장 보고, 각자 기획 참여",
    "대리": "스토리 기획. 팀장 보좌, 인턴 전환 평가 참여, 실무 중심 역할",
    "주임": "스토리 기획. 담당 영역 실무와 후배 지원",
    "사원": "스토리 기획. 담당 영역 실무",
    "신입사원": "스토리 기획. 담당 영역 실무와 업무 습득",
    "인턴": "스토리기획팀 업무 보조(자료 조사, 정리, 문서 작업 등 팀장이 정하는 범위). 기획안은 내지 않음",
}


def write(path: Path, text: str) -> None:
    if path.exists() and not FORCE:
        print("skip", path.relative_to(ROOT))
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    print("write", path.relative_to(ROOT))


def money(v: int) -> str:
    return f"{v:,}만 원"


def year_text(m) -> str:
    return "계약 1년" if m["rank"] == "인턴" else f"{m['year']}년차"


def contract_name(m) -> str:
    kind = "인턴계약서" if m["employment"] == "비정규직" else "채용계약서"
    return f"{m['name']}-{kind}.md"


for m in roster:
    n = m["name"]
    goal, measure = GOALS[n]
    period = (
        f"{m['joined']} ~ {m['contractEnd']} (1년)"
        if m.get("contractEnd")
        else f"{m['joined']}부터 기간의 정함 없음"
    )

    write(
        ROOT / "company/contracts" / contract_name(m),
        f"""# {'인턴 계약서' if m['employment'] == '비정규직' else '채용 계약서'}

| 항목 | 내용 |
|---|---|
| 성명 | {n} |
| 고용 형태 | {m['employment']} |
| 직급 | {m['rank']} |
| 직책 | {m['role'] or '-'} |
| 소속 | 스토리기획팀 |
| 계약 기간 | {period} |
| 연봉 | {money(m['salary'])} |
| 담당 업무 | {RANK_DUTY[m['rank']]} |

- 이 계약서는 시스템 구축 시 기존 재직 사실을 정리해 작성했다(작성일 {TODAY}).
- 작성: {AUTHOR}
""",
    )

    write(
        ROOT / "company/staff" / f"{n}.md",
        f"""# 인사 파일: {m['rank']} {n}

## 기본 정보

| 항목 | 내용 |
|---|---|
| 이름 | {n} |
| 성별 | {m['gender']} |
| 나이(만) | {m['age']} |
| 직급 | {m['rank']} |
| 직책 | {m['role'] or '-'} |
| 연차 | {year_text(m)} |
| 입사일 | {m['joined']} |
| 고용 형태 | {m['employment']} |
| 연봉 | {money(m['salary'])} |
| 기획 참여 | {'참여' if m['planning'] else '업무 보조'} |

## 계약서

- [{contract_name(m)}](../contracts/{contract_name(m)})

## 수치와 목표

- 현재 열정, 행복도, 목표 달성도: `company/stats.json`
- 친밀도: `company/relations.json`
- 변동 이유: `company/stat-log.md`
- 목표: {goal} (달성 기준: {measure})

## 업무평가

| 일자 | 업무 | 평가 | 평가자 | 근거 |
|---|---|---|---|---|

## 포상

| 일자 | 내용 | 사유 | 결정 |
|---|---|---|---|

## 징계·감봉

| 일자 | 구분 | 내용 | 사유 | 결정 |
|---|---|---|---|---|

## 승진·연봉 변동

| 일자 | 변경 전 | 변경 후 | 사유 | 결정 |
|---|---|---|---|---|

## 개인 업무 기록

- [{n}-log.md]({n}-log.md)
""",
    )

    write(
        ROOT / "company/staff" / f"{n}-log.md",
        f"""# 개인 업무 기록: {m['rank']} {n}

맡은 업무, 회의 발언, 채택된 안, 받은 피드백을 업무가 끝날 때마다 쌓는다.
새 업무를 시작할 때 이 기록을 받아서 일한다.

## 맡은 업무

| 기간 | 업무 | 맡은 일 | 결과물 위치 |
|---|---|---|---|

## 회의 발언

| 일자 | 회의 | 발언 파일 |
|---|---|---|

## 채택된 안

| 일자 | 업무 | 안 | 채택 단계 |
|---|---|---|---|

## 받은 피드백

| 일자 | 준 사람 | 내용 |
|---|---|---|
""",
    )

    write(
        ROOT / "company/status" / f"{n}.json",
        json.dumps(
            {"name": n, "state": "대기", "task": "업무 배정 대기", "updated": TODAY},
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
    )

stats = {
    "scale": "0~100",
    "updated": TODAY,
    "people": {
        m["name"]: {
            "열정": 70,
            "행복도": 70,
            "목표": {"내용": GOALS[m["name"]][0], "기준": GOALS[m["name"]][1], "달성도": 0},
        }
        for m in roster
    },
}
write(ROOT / "company/stats.json", json.dumps(stats, ensure_ascii=False, indent=2) + "\n")

relations = {
    "scale": "0~100",
    "updated": TODAY,
    "pairs": {f"{a['name']}|{b['name']}": 50 for a, b in combinations(roster, 2)},
}
write(ROOT / "company/relations.json", json.dumps(relations, ensure_ascii=False, indent=2) + "\n")

write(
    ROOT / "company/stat-log.md",
    f"""# 수치 변동 기록

수치는 실제 사건에 따라서만 바뀐다. 바뀔 때마다 한 줄씩 남긴다.
변동 폭 기준은 `system/README.md`의 '수치 변동 기준'을 따른다.

| 일시 | 대상 | 항목 | 변경 전 → 후 | 사건 | 근거 파일 |
|---|---|---|---|---|---|
| {TODAY} | 전원 | 열정, 행복도 | - → 70 | 초기값 설정(부장 승인) | system/README.md |
| {TODAY} | 전원(모든 쌍) | 친밀도 | - → 50 | 초기값 설정(부장 승인) | system/README.md |
""",
)

write(
    ROOT / "company/current.json",
    json.dumps(
        {"project": None, "stage": "대기", "meeting": None, "updated": TODAY},
        ensure_ascii=False,
        indent=2,
    )
    + "\n",
)

# 직원 에이전트 정의
TEMPLATE = (ROOT / "system/agent-template.md").read_text()
DASHBOARD = json.loads((ROOT / "company/dashboard.json").read_text()).get("slug", "") if (ROOT / "company/dashboard.json").exists() else ""
AGENT_DIR = ROOT / "system/office/agents"
for m in roster:
    if not m["agent"]:
        continue
    slug = m["agent"].split(":", 1)[1]
    role = (
        "기획에 직접 참여하지 않는다. 기획안을 내지 않고, 팀장이 정한 범위의 업무 보조만 한다."
        if not m["planning"]
        else "스토리 기획에 참여한다. 각자 기획 단계에서는 자기 안을 혼자 조사하고 기획한다."
    )
    body = (
        TEMPLATE.replace("{{slug}}", slug)
        .replace("{{name}}", m["name"])
        .replace("{{rank}}", m["rank"])
        .replace("{{year}}", year_text(m))
        .replace("{{employment}}", m["employment"])
        .replace("{{duty}}", RANK_DUTY[m["rank"]])
        .replace("{{role}}", role)
        .replace("{{dashboard}}", DASHBOARD)
    )
    path = AGENT_DIR / f"{slug}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body)  # 정의는 템플릿이 바뀌면 항상 다시 만든다
    print("write", path.relative_to(ROOT))
