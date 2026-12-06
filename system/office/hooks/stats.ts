// 수치: 열정, 행복도, 목표 달성도, 친밀도. 작성: 시스템구축팀 과장
// 부장 지시(2026-12-06): 수치는 부장님만 보신다. 과장과 직원은 자기 것도 남의 것도 숫자를 모른다.
// 친밀도는 평가가 아니라 함께 지내며 자연스럽게 쌓이는 것이다.
// - 원본은 상황판 저장 공간 stats/all(장치만 쓴다). 저장소에 두지 않는다(공개 저장소이고, 과장이 커밋하며 숫자를 보게 되므로)
// - 변동 기록은 저장 공간 statlog/<YYYYMMDDHHMMSSmmm>-<번호 3자리>
// - 과장은 '있었던 일 알리기' 도구로 사건만 알리고, 장치가 아래 기준표대로 바꾼다. 도구의 답에 숫자는 없다
// 기준표의 설명은 system/수치기준.md(부장님과 시스템구축팀 과장만 본다)

export type GoalStep = { 사건: string; 달성도: number }
export type Goal = { 내용: string; 기준: string; 달성도: number; 단계?: GoalStep[]; 평가?: string } // 평가: 등급으로 정하는 목표에서 받은 등급(첫 평가만 셀 때 씀)
export type Stat = { 열정: number; 행복도: number; 목표: Goal }
export type Stats = {
  updated: string
  people: Record<string, Stat>
  pairs: Record<string, number>
  clashes?: Record<string, number> // '<업무>|<쌍 열쇠>' → 그 업무에서 두 사람이 의견 충돌한 횟수
}
export type LogRow = { day: string; who: string; field: '열정' | '행복도' | '목표 달성도' | '친밀도'; change: string; why: string; ground: string }

export const STATS_DOC = 'stats/all'
export const STATLOG = 'statlog'
export const START = { 열정: 70, 행복도: 70, 친밀도: 50 }

// 한 사람에게 일어난 일: 바뀌는 수치와 목표 단계
type One = { 열정?: number; 행복도?: number; 단계?: string; rate?: true; grade?: true }
export const PERSON_EVENTS: Record<string, One> = {
  '3안 후보': { 열정: 3, 단계: '3안' },
  '2안': { 열정: 5, 단계: '2안' },
  '최종 채택': { 열정: 10, 행복도: 5, 단계: '최종' },
  탈락: { 열정: -2 },
  '부장님 칭찬': { 열정: 5 },
  '부장님 지적': { 행복도: -3 },
  포상: { 행복도: 10 },
  승진: { 행복도: 10, 열정: 5, 단계: '승진' },
  '연봉 인상': { rate: true },
  '연봉협상 결렬': { 행복도: -5 },
  감봉: { 행복도: -15 },
  징계: { 행복도: -10, 열정: -5 },
  '업무 쏠림': { 행복도: -3 },
  '정규직 전환': { 단계: '전환' },
  '보고 통과': { 단계: '보고' },
  업무평가: { grade: true },
}
// 두 사람 사이에 일어난 일: 친밀도
export const PAIR_EVENTS: Record<string, number> = { '의견 지지': 3, '의견 충돌': -2, '함께 디벨롭': 5 }
export const CLASH_EXTRA = -5 // 같은 업무에서 세 번째 충돌부터 더한다
export const GOAL_EVENT = '목표 정하기'
export const EVENT_KINDS = [...Object.keys(PERSON_EVENTS), ...Object.keys(PAIR_EVENTS), GOAL_EVENT]

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
// 업무평가 등급에 따른 목표 달성도(부장 승인, 2026-12-06: S·A 100, B 50, C 이하 0. 임시)
export const GRADE_RATE: Record<string, number> = { S: 100, A: 100, B: 50, C: 0, D: 0 }
const GRADE_STEP = '평가'
// 업무평가 등급(부장 지시, 2026-12-06): S 90점 이상, A 80점 이상, B 70점 이상, C 50점 이상, D 50점 미만
export const GRADE_CUT: [string, number][] = [['S', 90], ['A', 80], ['B', 70], ['C', 50], ['D', 0]]
export function gradeOf(g: string | undefined): string | null {
  const t = String(g ?? '').trim().replace(/점$/, '')
  if (/^\d+(\.\d+)?$/.test(t)) {
    const n = Number(t)
    if (n > 100) return null
    return GRADE_CUT.find(([, cut]) => n >= cut)![0]
  }
  const k = t.toUpperCase()
  return k.length === 1 && k in GRADE_RATE ? k : null
}
// 연봉 인상: 인상률(%)에 비례해 행복도 +5~+10
export const raiseDelta = (rate: number) => Math.max(5, Math.min(10, Math.round(rate)))

export function pairKeyOf(pairs: Record<string, number>, a: string, b: string): string {
  return `${b}|${a}` in pairs ? `${b}|${a}` : `${a}|${b}`
}

export function emptyStat(): Stat {
  return { 열정: START.열정, 행복도: START.행복도, 목표: { 내용: '', 기준: '', 달성도: 0 } }
}

// 달성 기준(예: '3안 30%, 2안 60%, 최종 100%', '승진 시 100%', '진입 시 100%')을 사건 단계로 바꾼다.
// 사건과 맞출 수 없는 기준(예: '평가 등급에 따라')은 null
const STEP_WORDS: [RegExp, string][] = [
  [/3안/, '3안'],
  [/2안/, '2안'],
  [/최종/, '최종'],
  [/승진/, '승진'],
  [/전환/, '전환'],
  [/보고/, '보고'],
]
const stepOf = (text: string) => STEP_WORDS.find(([re]) => re.test(text))?.[1]
export function parseSteps(기준: string, 내용: string): GoalStep[] | null {
  // '평가 등급에 따라': 업무평가 등급으로 정한다(GRADE_RATE)
  if (/평가\s*등급/.test(기준)) return [{ 사건: GRADE_STEP, 달성도: 0 }]
  const pieces = 기준.split(/[,，]/).map(x => x.trim()).filter(Boolean)
  if (!pieces.length) return null
  const out: GoalStep[] = []
  for (const p of pieces) {
    const m = /(\d+)\s*%/.exec(p)
    if (!m) return null
    const 사건 = stepOf(p.replace(m[0], '')) ?? (pieces.length === 1 ? stepOf(내용) : undefined)
    if (!사건) return null
    out.push({ 사건, 달성도: clamp(Number(m[1])) })
  }
  return out
}

// 명단에 있는데 수치가 없는 사람을 기본값으로 넣는다. 바뀌었으면 true
export function ensurePeople(s: Stats, names: string[]): boolean {
  let changed = false
  for (const n of names) {
    if (!s.people[n]) {
      s.people[n] = emptyStat()
      changed = true
    }
    const g = s.people[n]!.목표
    if (g.단계 === undefined && g.기준) {
      const st = parseSteps(g.기준, g.내용)
      if (st) {
        g.단계 = st
        changed = true
      }
    }
  }
  return changed
}

export type Event = { kind: string; who: string; other?: string; project?: string; rate?: number; grade?: string; goal?: string; criteria?: string; why?: string }

// 사건 하나를 수치에 반영한다. 고친 수치와 변동 기록 줄을 돌려준다(숫자는 장치와 부장님만 본다).
// 사건이 맞지 않으면 { error } (숫자 없는 말)
export function applyEvent(s: Stats, e: Event, day: string): { rows: LogRow[]; note?: string } | { error: string } {
  const ground = e.why?.trim() || '-'
  const p = s.people[e.who]
  if (!p) return { error: `'${e.who}'라는 사람이 명단에 없습니다. 이름으로 적으십시오.` }
  const rows: LogRow[] = []
  const bump = (name: string, st: Stat, field: '열정' | '행복도', d: number, why: string) => {
    const before = st[field]
    const after = clamp(before + d)
    if (after === before) return
    st[field] = after
    rows.push({ day, who: name, field, change: `${before} → ${after}`, why, ground })
  }

  if (e.kind === GOAL_EVENT) {
    const 내용 = (e.goal ?? '').trim()
    const 기준 = (e.criteria ?? '').trim()
    if (!내용 || !기준) return { error: '목표(goal)와 달성 기준(criteria)을 적으십시오. 기준은 "3안 30%, 2안 60%, 최종 100%"처럼 사건과 비율로 적습니다.' }
    const 단계 = parseSteps(기준, 내용)
    if (!단계) return { error: '달성 기준을 사건과 맞출 수 없습니다. "3안 30%, 2안 60%, 최종 100%", "승진 시 100%"처럼 사건(3안, 2안, 최종, 승진, 전환, 보고)과 비율로 적으십시오.' }
    const before = p.목표.달성도
    p.목표 = { 내용, 기준, 달성도: 0, 단계 }
    rows.push({ day, who: e.who, field: '목표 달성도', change: `${before} → 0`, why: `목표를 새로 정함: ${내용} (기준: ${기준})`, ground })
    return { rows }
  }

  const pairD = PAIR_EVENTS[e.kind]
  if (pairD !== undefined) {
    const o = e.other?.trim() ?? ''
    if (!o || !s.people[o]) return { error: `함께한 사람(other)을 이름으로 적으십시오.` }
    if (o === e.who) return { error: '같은 사람끼리는 적을 수 없습니다.' }
    const k = pairKeyOf(s.pairs, e.who, o)
    let d = pairD
    let why = `${e.kind}(${e.who} → ${o})`
    if (e.kind === '의견 충돌') {
      const ck = `${e.project ?? '-'}|${k}`
      const n = ((s.clashes ??= {})[ck] ?? 0) + 1
      s.clashes[ck] = n
      if (n >= 3) {
        d += CLASH_EXTRA
        why += `, 같은 업무에서 ${n}번째 충돌`
      }
    }
    const before = s.pairs[k] ?? START.친밀도
    const after = clamp(before + d)
    if (after !== before) {
      s.pairs[k] = after
      rows.push({ day, who: k.replace('|', '·'), field: '친밀도', change: `${before} → ${after}`, why, ground })
    }
    return { rows }
  }

  const ev = PERSON_EVENTS[e.kind]
  if (!ev) return { error: `있었던 일(kind)은 ${EVENT_KINDS.join(', ')} 가운데 하나입니다.` }
  let note: string | undefined
  if (ev.rate) {
    const rate = Number(e.rate)
    if (!Number.isFinite(rate) || rate <= 0) return { error: '연봉 인상은 인상률(rate, %)을 적으십시오.' }
    bump(e.who, p, '행복도', raiseDelta(rate), `연봉 인상(${rate}%)`)
  }
  if (ev.열정) bump(e.who, p, '열정', ev.열정, e.kind)
  if (ev.행복도) bump(e.who, p, '행복도', ev.행복도, e.kind)
  const steps = p.목표.단계
  if (ev.단계 && steps) {
    const hit = steps.filter(x => x.사건 === ev.단계).map(x => x.달성도)
    const to = hit.length ? Math.max(...hit) : undefined
    if (to !== undefined && to > p.목표.달성도) {
      rows.push({ day, who: e.who, field: '목표 달성도', change: `${p.목표.달성도} → ${to}`, why: `${e.kind}(목표: ${p.목표.내용})`, ground })
      p.목표.달성도 = to
    }
  }
  if (ev.grade && steps?.some(x => x.사건 === GRADE_STEP)) {
    const g = gradeOf(e.grade)
    if (!g) return { error: '업무평가 등급(grade)은 S, A, B, C, D 가운데 하나나 점수(0~100)로 적으십시오.' }
    // '첫 업무평가' 같은 목표는 처음 받은 평가만 센다. 그 밖에는 더 높은 등급이 오면 오른다(내려가지 않는다)
    const first = /첫/.test(p.목표.내용)
    if (!(first && p.목표.평가)) {
      p.목표.평가 ??= g
      const to = GRADE_RATE[g]!
      if (to > p.목표.달성도) {
        rows.push({ day, who: e.who, field: '목표 달성도', change: `${p.목표.달성도} → ${to}`, why: `${e.kind}(${g}등급${/\d/.test(e.grade ?? '') ? `, ${String(e.grade).trim()}` : ''}, 목표: ${p.목표.내용})`, ground })
        p.목표.달성도 = to
      }
    }
  } else if (ev.grade && p.목표.기준 && !steps) {
    // 사건과 맞출 수 없는 목표 기준(예: 평가 등급에 따라)은 부장님이 정하신다. 기록만 남긴다
    rows.push({ day, who: e.who, field: '목표 달성도', change: '부장님 판단', why: `${e.kind}${e.grade ? `(${e.grade})` : ''}. 기준 '${p.목표.기준}'은 사건과 맞출 수 없어 부장님이 정하십니다`, ground })
    note = 'boss'
  }
  return { rows, note }
}

// 예전 stat-log.md 표 줄을 변동 기록으로 옮긴다(머리줄과 구분줄은 뺀다)
export function parseOldLog(text: string): LogRow[] {
  const out: LogRow[] = []
  for (const l of text.split('\n')) {
    if (!l.startsWith('|')) continue
    const c = l.split('|').slice(1, -1).map(x => x.trim())
    if (c.length < 5 || /^-+$/.test(c[0]!.replace(/[:\s]/g, '')) || c[0] === '날짜') continue
    out.push({ day: c[0]!, who: c[1]!, field: (c[2] as LogRow['field']) || '열정', change: c[3]!, why: c[4]!, ground: c[5] ?? '-' })
  }
  return out
}

// 변동 기록 문서 이름: 한국 시각 + 같은 시각 안의 번호
export function logId(at: number, n: number): string {
  const d = new Date(at + 9 * 3600e3)
  const p = (x: number, w = 2) => String(x).padStart(w, '0')
  return `${STATLOG}/${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}${p(d.getUTCMilliseconds(), 3)}-${p(n, 3)}`
}

export function normStats(x: unknown): Stats | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Partial<Stats>
  if (!o.people || typeof o.people !== 'object' || !o.pairs || typeof o.pairs !== 'object') return null
  return { updated: String(o.updated ?? ''), people: o.people, pairs: o.pairs, ...(o.clashes ? { clashes: o.clashes } : {}) }
}
