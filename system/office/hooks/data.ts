// 상황판이 읽는 자료. 작성: 시스템구축팀 과장
import type { EngineInterface } from 'claude-code'

export type Member = {
  id: string
  name: string
  gender: string
  age: number
  rank: string
  role: string
  year: number
  employment: string
  salary: number
  joined: string
  contractEnd?: string
  planning: boolean
  agent: string | null
  seat: string
}

export type Stat = {
  열정: number
  행복도: number
  목표: { 내용: string; 기준: string; 달성도: number }
}

export type HistoryItem = { time: string; text: string; file?: string }

export type Status = {
  name: string
  state: string
  task: string
  updated: string
  history?: HistoryItem[]
  takeovers?: { time: string; project: string; why?: string }[] // 에이전트가 바뀌어 이어받은 기록(장치가 씀, takeover.ts)
}

export type Card = {
  id: string
  title: string
  assignee: string
  column: string
  stage?: string
  updated?: string
}

export const COLUMNS = ['할 일', '진행 중', '검토', '완료'] as const

export type Current = {
  project: string | null
  stage: string
  meeting: string | null
  updated?: string
}

export type Minute = { file: string; text: string }

export type Office = {
  root: string
  members: Member[]
  stats: Record<string, Stat>
  pairs: Record<string, number>
  status: Record<string, Status>
  current: Current
  minutes: Minute[]
  cards: Card[]
}

export const STAGES = ['각자 기획', '아이디어 회의', '3안 디벨롭', '2안 압축', '최종안 결정', '보고'] as const

async function readText($: EngineInterface, path: string): Promise<string | null> {
  try {
    const v = await $.fs.read(path)
    return typeof v === 'string' ? v : null
  } catch {
    return null
  }
}

export async function readJson<T>($: EngineInterface, path: string, fallback: T): Promise<T> {
  const t = await readText($, path)
  if (t === null) return fallback
  try {
    return JSON.parse(t) as T
  } catch {
    return fallback
  }
}

export { readText }

// 저장소 위치 찾기: 이 장치가 <저장소>/.claude/skills/office 에 있으면 그 위,
// 아니면 작업 폴더나 그 아래 workflow 폴더
export async function findRoot($: EngineInterface): Promise<string> {
  const candidates: string[] = []
  const pr = $.plugin.root.replace(/\/$/, '')
  const m = /^(.*)\/\.claude\/skills\/[^/]+$/.exec(pr)
  if (m?.[1]) candidates.push(m[1])
  try {
    const cwd = (await $.session.cwd()).replace(/\/$/, '')
    candidates.push(cwd, `${cwd}/workflow`)
  } catch {
    // 작업 폴더를 못 읽으면 기본 위치만 본다
  }
  candidates.push('/home/user/workflow')
  for (const c of candidates) {
    try {
      if (await $.fs.exists(`${c}/company/roster.json`)) return c
    } catch {
      // 다음 후보
    }
  }
  return candidates[0] ?? '/home/user/workflow'
}

export async function loadOffice($: EngineInterface, root: string): Promise<Office> {
  const roster = await readJson<{ members: Member[] }>($, `${root}/company/roster.json`, { members: [] })
  const stats = await readJson<{ people: Record<string, Stat> }>($, `${root}/company/stats.json`, { people: {} })
  const rel = await readJson<{ pairs: Record<string, number> }>($, `${root}/company/relations.json`, { pairs: {} })
  const current = await readJson<Current>($, `${root}/company/current.json`, {
    project: null,
    stage: '대기',
    meeting: null,
  })

  const status: Record<string, Status> = {}
  for (const m of roster.members) {
    const s = await readJson<Status | null>($, `${root}/company/status/${m.name}.json`, null)
    if (s) status[m.name] = s
  }

  const minutes: Minute[] = []
  if (current.project && current.meeting) {
    const dir = `${root}/projects/${current.project}/minutes/${current.meeting}`
    try {
      const files = (await $.fs.list(dir))
        .filter(f => f.kind === 'file' && f.name.endsWith('.md'))
        .map(f => f.name)
        .sort()
      for (const f of files) {
        const t = await readText($, `${dir}/${f}`)
        if (t !== null) minutes.push({ file: f, text: t })
      }
    } catch {
      // 회의록 폴더가 아직 없음
    }
  }

  let cards: Card[] = []
  if (current.project) {
    const board = await readJson<{ cards?: Card[] }>($, `${root}/projects/${current.project}/board.json`, {})
    cards = Array.isArray(board.cards) ? board.cards : []
  }

  return {
    root,
    members: roster.members,
    stats: stats.people,
    pairs: rel.pairs,
    status,
    current,
    minutes,
    cards,
  }
}

export function pairValue(o: Office, a: string, b: string): number | undefined {
  return o.pairs[`${a}|${b}`] ?? o.pairs[`${b}|${a}`]
}

export function label(m: Member): string {
  return `${m.rank} ${m.name}`
}

// 한국 시각 문자열
export function kst(ms: number): { stamp: string; text: string } {
  const d = new Date(ms + 9 * 3600 * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  const y = d.getUTCFullYear()
  const mo = p(d.getUTCMonth() + 1)
  const da = p(d.getUTCDate())
  const h = p(d.getUTCHours())
  const mi = p(d.getUTCMinutes())
  const s = p(d.getUTCSeconds())
  return { stamp: `${y}${mo}${da}-${h}${mi}${s}`, text: `${y}-${mo}-${da} ${h}:${mi}` }
}
