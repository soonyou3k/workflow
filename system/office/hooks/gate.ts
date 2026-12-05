// 접근 차단 규칙. 작성: 시스템 구축 담당(과장 한도윤)
//
// 직원 에이전트(office:<id>)는 자기 영역만 읽고 쓴다.
// 메인 세션(팀장)과 그 밖의 에이전트는 우체통을 읽을 수 없고,
// 각자 기획 단계에서는 직원 작업 폴더를 읽을 수 없다.

export type Who =
  | { kind: 'lead' }
  | { kind: 'staff'; name: string; rank: string }
  | { kind: 'other'; type: string }

export type Verdict = { allow: true } | { allow: false; reason: string }

export type Ctx = {
  root: string // 저장소 절대 경로, 끝에 / 없음
  cwd: string
  stage: string // company/current.json 의 stage
  exists: (abs: string) => Promise<boolean>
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

const STAFF_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite', 'SendMessage', 'SubagentHandback'])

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
  who: { name: string; rank: string },
  tool: string,
  input: Record<string, unknown>,
  ctx: Ctx,
): Promise<Verdict> {
  if (!STAFF_TOOLS.has(tool)) return no(`직원은 ${tool} 도구를 쓸 수 없습니다.`)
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

  // 우체통: 자기 이름이 붙은 새 파일만
  if (isUnder(r, MAILBOX)) {
    if (op !== 'write') return no('우체통 파일은 고칠 수 없습니다.')
    if (!/^company\/mailbox\/[^/]+\.md$/.test(r) || !r.endsWith(`-${me}.md`)) {
      return no(`우체통 파일 이름은 <YYYYMMDD-HHMM>-${me}.md 여야 합니다.`)
    }
    if (await ctx.exists(abs)) return no('이미 있는 우체통 파일은 덮어쓸 수 없습니다.')
    return OK
  }

  return no('허용된 영역 밖에는 쓸 수 없습니다.')
}

async function judgeOthers(
  who: Who,
  tool: string,
  input: Record<string, unknown>,
  ctx: Ctx,
): Promise<Verdict> {
  const individual = ctx.stage === '각자 기획'

  if (tool === 'Bash' || tool === 'Monitor') {
    const cmd = String(input.command ?? '')
    if (/(^|[\s'"=:/])mailbox(\/|[\s'"]|$)/.test(cmd)) return no('우체통은 부장 전용입니다(명령줄 접근 차단).')
    if (individual && /\/work\//.test(cmd)) return no('각자 기획 단계에는 직원 작업 폴더를 볼 수 없습니다(명령줄 접근 차단).')
    return OK
  }

  const op = opOf(tool)
  if (op === null) return OK
  const raw = targetOf(tool, input)
  const r = rel(normalize(raw ?? ctx.cwd, ctx.cwd), ctx.root)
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
