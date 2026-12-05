// 접근 차단 규칙. 작성: 시스템 구축 담당(과장 한도윤)
//
// 직원 에이전트(office:<id>)는 자기 영역만 읽고 쓴다.
// 메인 세션(과장)과 그 밖의 에이전트는 우체통을 읽을 수 없고,
// 각자 기획 단계에서는 직원 작업 폴더를 읽을 수 없다.
// 우체통은 HTML 상황판(아티팩트)의 저장 공간 mailbox/ 에 있다. 직원은 자기 글을 새로 쓰기만 하고,
// 과장과 그 밖의 에이전트는 mailbox/ 를 읽거나 쓸 수 없다. 우체통 파일(company/mailbox/)은 쓰지 않는다.
// 과장과 그 밖의 에이전트는 직원 에이전트의 대화 기록(저장소 밖)도 읽을 수 없다.

export type Who =
  | { kind: 'lead' }
  | { kind: 'staff'; name: string; rank: string; id: string }
  | { kind: 'other'; type: string }

export type Verdict = { allow: true } | { allow: false; reason: string }

export type Ctx = {
  root: string // 저장소 절대 경로, 끝에 / 없음
  cwd: string
  stage: string // company/current.json 의 stage
  exists: (abs: string) => Promise<boolean>
  slug?: string // HTML 상황판 아티팩트 slug(company/dashboard.json)
}

const DB_WRITE = 'mcp__claude-artifacts__db_write'
const DB_TOOLS = /^mcp__claude-artifacts__db_/
// 저장 공간 경로가 우체통에 닿는가(우체통 자체, 그 아래, 또는 그 위를 훑는 경우)
const touchesMailbox = (p: unknown) => {
  if (typeof p !== 'string') return false
  const t = p.replace(/^\/+|\/+$/g, '')
  return t === '' || t === 'mailbox' || t.startsWith('mailbox/')
}
// 부장 개인 메모장(상황판 저장 공간 memos/). 과장, 직원, 그 밖의 에이전트 모두 읽거나 쓸 수 없다(부장 결정, 2026-12-06)
const touchesMemos = (p: unknown) => {
  if (typeof p !== 'string') return false
  const t = p.replace(/^\/+|\/+$/g, '')
  return t === 'memos' || t.startsWith('memos/')
}
function dbPaths(input: Record<string, unknown>): unknown[] {
  const out: unknown[] = []
  if ('path' in input) out.push(input.path)
  if ('collection' in input) out.push(input.collection)
  if (Array.isArray(input.ops)) for (const o of input.ops) out.push((o as { path?: unknown })?.path)
  return out
}

const OK: Verdict = { allow: true }
const no = (reason: string): Verdict => ({ allow: false, reason })

// 경로 정규화: 절대 경로로 만들고 . 과 .. 을 푼다
export function normalize(p: string, cwd: string): string {
  const abs = p.startsWith('/') ? p : `${cwd.replace(/\/$/, '')}/${p}`
  const out: string[] = []
  for (const seg of abs.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') out.pop()
    else out.push(seg)
  }
  return '/' + out.join('/')
}

// 저장소 기준 상대 경로. 저장소 밖이면 null
export function rel(abs: string, root: string): string | null {
  if (abs === root) return ''
  return abs.startsWith(root + '/') ? abs.slice(root.length + 1) : null
}

const MAILBOX = 'company/mailbox'
const isUnder = (r: string, dir: string) => r === dir || r.startsWith(dir + '/')
// r 이 dir 의 조상(또는 같은 곳)인가: 그 아래를 검색하면 dir 도 훑게 된다
const covers = (r: string, dir: string) => r === '' || isUnder(dir, r)

const WORK = /^projects\/[^/]+\/work\/([^/]+)(\/|$)/

// 에이전트 대화 기록: Claude Code가 저장소 밖에 남기는 직원 에이전트의 대화 기록과 백그라운드 작업 출력.
// 직원이 우체통에 쓴 글과 각자 기획 단계의 작업 내용이 그대로 남으므로 과장과 그 밖의 에이전트는 늘 읽지 못한다.
const TRANSCRIPT = /\/\.claude\/projects(\/|$)|\/subagents(\/|$)|^\/tmp\/claude-[^/]+\/[^/]+\/[^/]+\/tasks(\/|$)/
// 검색 범위가 대화 기록 위치를 품는가(그 위 폴더에서 훑는 경우)
const coversTranscript = (abs: string) =>
  abs === '/' ||
  /^\/(root|home|tmp)$/.test(abs) ||
  /^\/home\/[^/]+$/.test(abs) ||
  /\/\.claude$/.test(abs) ||
  /^\/tmp\/claude-[^/]+(\/[^/]+){0,2}$/.test(abs)
// 명령줄과 검색 패턴에서 대화 기록을 가리키는 조각
const TRANSCRIPT_TEXT = /\.claude\/projects|\.claude\b.*\bprojects\b|subagents|\.jsonl\b|\.output\b|\/tasks\//

type Op = 'read' | 'search' | 'write' | 'edit'

function opOf(tool: string): Op | null {
  switch (tool) {
    case 'Read':
    case 'NotebookRead':
      return 'read'
    case 'Grep':
    case 'Glob':
      return 'search'
    case 'Write':
      return 'write'
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return 'edit'
    default:
      return null
  }
}

function targetOf(tool: string, input: Record<string, unknown>): string | undefined {
  const v = input.file_path ?? input.notebook_path ?? input.path
  return typeof v === 'string' && v !== '' ? v : undefined
}

// Glob 패턴이 경로를 벗어나려 하는가
function patternEscapes(input: Record<string, unknown>): boolean {
  const pattern = input.pattern
  if (typeof pattern !== 'string') return false
  return pattern.startsWith('/') || pattern.split('/').includes('..') || pattern.startsWith('~')
}

const STAFF_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite', 'SubagentHandback', 'ToolSearch', DB_WRITE])

export async function judge(
  who: Who,
  tool: string,
  input: Record<string, unknown>,
  ctx: Ctx,
): Promise<Verdict> {
  if (who.kind === 'staff') return judgeStaff(who, tool, input, ctx)
  return judgeOthers(who, tool, input, ctx)
}

async function judgeStaff(
  who: { name: string; rank: string; id: string },
  tool: string,
  input: Record<string, unknown>,
  ctx: Ctx,
): Promise<Verdict> {
  if (!STAFF_TOOLS.has(tool)) return no(`직원은 ${tool} 도구를 쓸 수 없습니다.`)
  if (tool === DB_WRITE) return judgeStaffMailbox(who, input, ctx)
  const op = opOf(tool)
  if (op === null) return OK // 웹 검색 등 파일을 건드리지 않는 도구

  const raw = targetOf(tool, input)
  if (raw === undefined) return no('검색과 읽기는 경로를 지정해야 합니다(자기 작업 폴더 등).')
  if (op === 'search' && patternEscapes(input)) return no('검색 패턴에 다른 경로를 넣을 수 없습니다.')

  const r = rel(normalize(raw, ctx.cwd), ctx.root)
  if (r === null) return no('저장소 밖 파일은 다룰 수 없습니다.')
  const me = who.name

  const work = WORK.exec(r)
  if (work) {
    return work[1] === me ? OK : no('다른 직원의 작업 폴더는 볼 수 없습니다.')
  }

  if (op === 'read' || op === 'search') {
    if (r === 'CLAUDE.md') return OK
    if (/^projects\/[^/]+\/brief\.md$/.test(r)) return OK
    if (/^projects\/[^/]+\/(shared|minutes|summaries)(\/|$)/.test(r)) return OK
    if (r === `company/status/${me}.json`) return OK
    if (r === `company/staff/${me}.md` || r === `company/staff/${me}-log.md`) return OK
    if (isUnder(r, MAILBOX)) return no('우체통은 읽을 수 없습니다.')
    return no('허용된 영역 밖입니다(자기 작업 폴더, shared, 회의록, 정리, 자기 인사 파일만 읽을 수 있습니다).')
  }

  // 쓰기, 고치기
  if (r === `company/status/${me}.json`) return OK
  if (r === `company/staff/${me}-log.md`) return OK
  const abs = `${ctx.root}/${r}`

  // 회의록: 자기 이름이 붙은 발언 파일을 새로 만드는 것만
  const minute = /^projects\/[^/]+\/minutes\/[^/]+\/([^/]+)\.md$/.exec(r)
  if (minute) {
    if (op !== 'write') return no('회의록은 고칠 수 없습니다. 새 발언은 새 파일로 씁니다.')
    if (!(minute[1] ?? '').endsWith(`-${who.rank}-${me}`)) return no(`회의록 파일 이름은 <번호>-${who.rank}-${me}.md 여야 합니다.`)
    if (await ctx.exists(abs)) return no('이미 있는 회의록 파일은 덮어쓸 수 없습니다.')
    return OK
  }

  // 우체통은 파일로 쓰지 않는다(HTML 상황판 저장 공간에만 쓴다)
  if (isUnder(r, MAILBOX)) return no('우체통은 파일로 쓰지 않습니다. HTML 상황판 저장 공간에 새 글로 씁니다.')

  return no('허용된 영역 밖에는 쓸 수 없습니다.')
}

// 직원의 우체통 쓰기: 자기 아이디가 붙은 새 글 하나만
function judgeStaffMailbox(who: { id: string }, input: Record<string, unknown>, ctx: Ctx): Verdict {
  if (ctx.slug && input.slug !== ctx.slug) return no('HTML 상황판의 저장 공간에만 쓸 수 있습니다.')
  const ops = input.ops
  if (!Array.isArray(ops) || ops.length !== 1) return no('우체통 글은 한 번에 하나만 씁니다.')
  const op = ops[0] as { op?: unknown; path?: unknown; ifVersion?: unknown }
  if (op.op !== 'set' || op.ifVersion !== undefined) return no('우체통에는 새 글을 쓰는 것만 할 수 있습니다(고치기, 지우기 불가).')
  const path = typeof op.path === 'string' ? op.path : ''
  if (!/^mailbox\/\d{8}-\d{4}-[a-z0-9-]+$/.test(path) || !path.endsWith(`-${who.id}`)) {
    return no(`우체통 글의 경로는 mailbox/<YYYYMMDD-HHMM>-${who.id} 여야 합니다.`)
  }
  if (input.asLevel !== undefined) return no('asLevel은 쓸 수 없습니다.')
  return OK
}

async function judgeOthers(
  who: Who,
  tool: string,
  input: Record<string, unknown>,
  ctx: Ctx,
): Promise<Verdict> {
  const individual = ctx.stage === '각자 기획'

  if (DB_TOOLS.test(tool) && dbPaths(input).some(touchesMailbox)) {
    return no('우체통은 부장 전용입니다(상황판 저장 공간의 mailbox/ 차단).')
  }
  if (DB_TOOLS.test(tool) && dbPaths(input).some(touchesMemos)) {
    return no('메모장은 부장 개인용입니다(상황판 저장 공간의 memos/ 차단).')
  }

  if (tool === 'Bash' || tool === 'Monitor') {
    const cmd = String(input.command ?? '')
    if (/(^|[\s'"=:/])mailbox(\/|[\s'"]|$)/.test(cmd)) return no('우체통은 부장 전용입니다(명령줄 접근 차단).')
    if (TRANSCRIPT_TEXT.test(cmd)) return no('에이전트 대화 기록은 볼 수 없습니다(명령줄 접근 차단).')
    if (individual && /\/work\//.test(cmd)) return no('각자 기획 단계에는 직원 작업 폴더를 볼 수 없습니다(명령줄 접근 차단).')
    return OK
  }

  const op = opOf(tool)
  if (op === null) return OK
  const raw = targetOf(tool, input)
  const abs = normalize(raw ?? ctx.cwd, ctx.cwd)
  if (TRANSCRIPT.test(abs)) return no('에이전트 대화 기록은 볼 수 없습니다.')
  if (op === 'search') {
    if (coversTranscript(abs)) return no('에이전트 대화 기록이 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.')
    const pats = [tool === 'Glob' ? input.pattern : undefined, input.glob].filter((x): x is string => typeof x === 'string')
    if (pats.some(x => TRANSCRIPT_TEXT.test(x) || x.startsWith('/') || x.startsWith('~'))) {
      return no('검색 패턴으로 다른 경로를 가리킬 수 없습니다.')
    }
  }
  const r = rel(abs, ctx.root)
  if (r === null) {
    // 저장소 밖에서 저장소 전체를 훑는 검색도 막는다
    const base = raw === undefined ? '' : normalize(raw, ctx.cwd)
    if (op === 'search' && base !== '' && (base === '/' || ctx.root.startsWith(base + '/'))) {
      return no('우체통이 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.')
    }
    return OK
  }

  if (op === 'search') {
    if (covers(r, MAILBOX)) return no('우체통이 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.')
    if (individual && (r === '' || r === 'projects' || /^projects\/[^/]+(\/work)?$/.test(r))) {
      return no('각자 기획 단계에는 직원 작업 폴더가 포함되는 범위를 검색할 수 없습니다.')
    }
  }

  if (isUnder(r, MAILBOX)) return no('우체통은 부장 전용입니다.')

  const work = WORK.exec(r)
  if (work && individual && who.kind === 'lead' && work[1] !== '한도윤') {
    if (op === 'read' || op === 'search') return no('각자 기획 단계에는 직원 작업 폴더를 볼 수 없습니다.')
  }
  if (work && individual && who.kind === 'other') {
    return no('각자 기획 단계에는 직원 작업 폴더를 볼 수 없습니다.')
  }
  return OK
}
