// 스토리기획팀 상황판과 접근 차단 장치. 작성: 시스템 구축 담당
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { View } from '../types'
import { COLUMNS, findRoot, label, loadOffice, readJson, readText, type Member, type Office } from './data'
import { isPrivate, judge, LOG_DIR, normalize, NOW_TOOL, rel, type Who } from './gate'
import { BATCH, batches, parseRows } from './syslog'
import { applyEdits, checkNote, HEADINGS, kstLong, kstNow, mergeLog, NOTE_DIR, noteFile, splitHistory, splitLog, stampNote, type FileEdit } from './memo'
import { ROLE } from './role'
import { lookOf, officePixelSvg, relColor, STATE_COLOR } from './pixel'

const COLUMN_COLOR: Record<string, string> = { '할 일': '#8a8f98', '진행 중': '#3d7fd6', 검토: '#e08a2a', 완료: '#2a9d8f' }

const PANE = 'office'
const TITLE = '스토리기획팀 상황판'

const view = atom({ plugin: 'office', key: 'view' } as const, 'office' as View)
const selected = atom({ plugin: 'office', key: 'selected' } as const, null as string | null)
const tick = atom({ plugin: 'office', key: 'tick' } as const, 0)


const WRITES = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash'])

let root: string | null = null
const agentTypes = new Map<string, string>()

async function getRoot($: EngineInterface): Promise<string> {
  root ??= await findRoot($)
  return root
}

async function whoOf($: EngineInterface, agentId: string | undefined): Promise<Who> {
  if (agentId === undefined) return { kind: 'lead' }
  let type = agentTypes.get(agentId)
  if (type === undefined) {
    const list = await $.agent.list()
    type = list.find(a => a.id === agentId)?.type
    if (type !== undefined) agentTypes.set(agentId, type)
  }
  if (type === undefined) return { kind: 'other', type: 'unknown' }
  if (!type.startsWith('office:')) return { kind: 'other', type }
  const r = await getRoot($)
  const roster = await readJson<{ members: Member[] }>($, `${r}/company/roster.json`, { members: [] })
  const m = roster.members.find(x => x.agent === type)
  // 명단에 없는 직원 에이전트는 아무것도 할 수 없게 한다
  return m ? { kind: 'staff', name: m.name, rank: m.rank, id: m.id } : { kind: 'staff', name: '\u0000', rank: '\u0000', id: '\u0000' }
}

// ── 부장 허가(역할 분리 차단에만) ──
const PERMIT = '이번 한 번 허가'
const PERMIT_LOG = 'system/허가기록.md'

function kst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')
}

// 허가 창과 기록에 보일 대상 한 줄
function targetLine(tool: string, input: Record<string, unknown>): string {
  const pick = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined)
  const files = Array.isArray(input.files) ? (input.files as { as?: unknown }[]).map(f => String(f?.as ?? '')).join(', ') : undefined
  const ops = Array.isArray(input.ops) ? (input.ops as { path?: unknown }[]).map(o => String(o?.path ?? '')).join(', ') : undefined
  const t =
    pick(input.file_path) ?? pick(input.notebook_path) ?? pick(input.command) ?? pick(input.subagent_type) ??
    files ?? ops ?? pick(input.collection) ?? pick(input.path) ?? pick(input.slug) ?? '(대상 없음)'
  const one = t.replace(/\s+/g, ' ').trim()
  return one.length > 160 ? `${one.slice(0, 160)}…` : one
}

async function logPermit($: EngineInterface, r: string, line: string) {
  const path = `${r}/${PERMIT_LOG}`
  try {
    const head = '# 허가 기록\n작성: 차단 장치(자동 기록)\n\n역할 분리로 막히는 호출에 부장 허가 창을 띄운 결과다(부장 지시, 2026-12-06). 장치가 자동으로 남기며 손으로 고치지 않는다.\n\n| 시각(KST) | 세션 | 누가 | 도구 | 대상 | 사유 | 결과 |\n|---|---|---|---|---|---|---|\n'
    const prev = (await readText($, path)) ?? head
    await $.fs.write(path, `${prev.endsWith('\n') ? prev : `${prev}\n`}${line}\n`)
  } catch {
    $.ui.log('허가 기록을 남기지 못했습니다.')
  }
}

// 부장에게 허가 창을 띄운다. [이번 한 번 허가]를 누를 때만 참이다. 닫거나 답이 없으면 거짓
async function permit($: EngineInterface, r: string, who: Who, tool: string, input: Record<string, unknown>, reason: string): Promise<boolean> {
  const session = ROLE === 'system' ? '시스템 세션(시스템팀 시스템 구축 담당)' : '과장 세션(스토리기획팀 과장 한도윤)'
  const by = who.kind === 'lead' ? '메인' : who.kind === 'other' ? `에이전트 ${who.type}` : '직원'
  const target = targetLine(tool, input)
  const question = `[허가 요청] ${session} · ${by}\n${reason}\n도구: ${tool}\n대상: ${target}\n채팅에서 보고드린 수정이 맞으면 허가해 주십시오. 허가하시겠습니까?`
  let answer = ''
  try {
    answer = await $.ui.ask(question, { options: [PERMIT, '거부'], header: '허가 요청' })
  } catch {
    answer = ''
  }
  const ok = answer === PERMIT
  const cell = (x: string) => x.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const result = ok ? '허가' : answer === '' ? '응답 없음(거부)' : '거부'
  await logPermit($, r, `| ${kst()} | ${ROLE === 'system' ? '시스템 세션' : '과장 세션'} | ${cell(by)} | ${cell(tool)} | ${cell(target)} | ${cell(reason)} | ${result} |`)
  return ok
}

// ── 시스템 기록(부장 지시, 2026-12-06): 모두의 행동을 도구 호출마다 한 줄씩 남긴다 ──
// system/시스템기록/YYYY-MM/DD-<세션>.md. 장치만 쓰고, 부장과 시스템 구축 담당만 본다. 우체통과 메모장 행동은 남기지 않는다.
const ACT: Record<string, string> = {
  Read: '읽기', Write: '파일 쓰기', Edit: '파일 고치기', MultiEdit: '파일 고치기', NotebookEdit: '노트북 고치기', NotebookRead: '노트북 읽기',
  Glob: '파일 찾기', Grep: '내용 찾기', Bash: '명령줄', Monitor: '명령줄 지켜보기', WebSearch: '웹 검색', WebFetch: '웹 페이지 읽기',
  Agent: '에이전트 부르기', Task: '에이전트 부르기', SendMessage: '메시지 보내기', SubagentHandback: '과장에게 보고',
  TodoWrite: '할 일 목록', ToolSearch: '도구 불러오기', Skill: '업무 매뉴얼 불러오기', AskUserQuestion: '부장님께 질문',
  [NOW_TOOL]: '시각 확인',
}
const ART_ACT: Record<string, string> = {
  db_write: '상황판 저장 공간 쓰기', db_str_replace: '상황판 저장 공간 고치기', db_get: '상황판 저장 공간 읽기', db_list: '상황판 저장 공간 읽기',
  db_query: '상황판 저장 공간 읽기', publish_files: '상황판 게시', publish_version: '상황판 게시', edit_version: '상황판 게시',
  declare_capabilities: '상황판 기능 선언', watch: '상황판 댓글 연결', unwatch: '상황판 댓글 끊기', read_comments: '상황판 댓글 읽기',
  reply_comment: '상황판 댓글 답글', resolve_comment: '상황판 댓글 마무리', read_artifact: '상황판 읽기', get_artifact: '상황판 읽기',
}
function actName(tool: string): string {
  const art = /^mcp__claude-artifacts__(.+)$/.exec(tool)
  if (art) return ART_ACT[art[1]!] ?? `상황판 도구(${art[1]})`
  return ACT[tool] ?? tool
}
function actTarget(tool: string, input: Record<string, unknown>): string {
  const pick = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined)
  let t: string | undefined
  if (tool === 'Grep' || tool === 'Glob') t = `${pick(input.pattern) ?? ''}${pick(input.path) ? ` · ${input.path}` : ''}`
  else if (tool === 'WebSearch') t = pick(input.query)
  else if (tool === 'WebFetch') t = pick(input.url)
  else if (tool === 'SendMessage') t = pick(input.to)
  else if (tool === 'Agent' || tool === 'Task') t = `${pick(input.subagent_type) ?? ''}${pick(input.name) ? ` · ${input.name}` : ''}${pick(input.description) ? ` · ${input.description}` : ''}`
  else if (tool === 'SubagentHandback' || tool === NOW_TOOL || tool === 'TodoWrite') t = ''
  return t === undefined ? targetLine(tool, input) : t.replace(/\s+/g, ' ').trim().slice(0, 160)
}
const whoLabel = (who: Who) =>
  who.kind === 'lead' ? (ROLE === 'system' ? '시스템 구축 담당' : '과장 한도윤') : who.kind === 'staff' ? `${who.rank} ${who.name}` : `에이전트 ${who.type}`

let logChain: Promise<void> = Promise.resolve()
let unsent = 0
const SESSION_KEY = ROLE === 'system' ? 'system' : 'lead'
const SESSION_FILE = ROLE === 'system' ? '시스템세션' : '과장세션'
const logFile = (r: string, day: string) => `${r}/${LOG_DIR}/${day.slice(0, 7)}/${day.slice(8)}-${SESSION_FILE}.md`

function act($: EngineInterface, r: string, who: Who, tool: string, input: Record<string, unknown>, result: string) {
  if (isPrivate(tool, input)) return
  const ms = Date.now()
  const day = kstNow(ms).slice(0, 10)
  const time = new Date(ms + 9 * 3600 * 1000).toISOString().slice(11, 19)
  const path = logFile(r, day)
  const cell = (x: string) => x.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim()
  const line = `| ${time} | ${cell(whoLabel(who))} | ${cell(actName(tool))} | ${cell(actTarget(tool, input))} | ${cell(result.slice(0, 160))} |`
  logChain = logChain
    .then(async () => {
      let text = await readText($, path)
      if (text === null) {
        text = `# 시스템 기록: ${day} ${ROLE === 'system' ? '시스템 세션' : '과장 세션'}\n작성: 차단 장치(자동 기록)\n\n모두의 행동(도구 호출)을 장치가 한 줄씩 남긴다(부장 지시, 2026-12-06). 부장과 시스템 구축 담당만 보고, 누구도 고치거나 지울 수 없다. 우체통과 메모장 행동은 남기지 않는다. 시각은 한국 시각이다. 이 파일은 저장소에 올리지 않고, 장치가 상황판 저장 공간(syslog/)에 묶어 올린다.\n\n| 시각 | 누가 | 한 일 | 대상 | 결과 |\n|---|---|---|---|---|\n`
      }
      await $.fs.write(path, `${text.endsWith('\n') ? text : `${text}\n`}${line}\n`)
      unsent++
    })
    .catch(() => $.ui.log('시스템 기록을 남기지 못했습니다.'))
  if (unsent + 1 >= BATCH) flushLog($, r)
}

// 이 세션의 기록 파일에서 아직 올리지 않은 줄을 상황판 저장 공간 syslog/ 에 올린다. 실패하면 다음에 다시 올린다
function flushLog($: EngineInterface, r: string, all = false) {
  logChain = logChain
    .then(async () => {
      const dash = await readJson<{ slug?: string }>($, `${r}/company/dashboard.json`, {})
      if (!dash.slug) return
      const today = kstNow().slice(0, 10)
      const files: string[] = [logFile(r, today)]
      if (all) {
        // 세션을 시작할 때는 지난 날짜의 못 올린 기록도 찾는다
        for (const month of [today.slice(0, 7), kstNow(Date.now() - 32 * 86400 * 1000).slice(0, 7)]) {
          try {
            for (const f of await $.fs.list(`${r}/${LOG_DIR}/${month}`)) {
              const name = typeof f === 'string' ? f : String((f as { name?: unknown }).name ?? '')
              const base = name.split('/').pop() ?? ''
              const full = `${r}/${LOG_DIR}/${month}/${base}`
              if (base.endsWith(`-${SESSION_FILE}.md`) && !files.includes(full)) files.push(full)
            }
          } catch {
            // 폴더가 없으면 건너뛴다
          }
        }
      }
      for (const path of files) {
        const text = await readText($, path)
        if (text === null) continue
        const m = /(\d{4}-\d{2})\/(\d{2})-[^/]+\.md$/.exec(path)
        if (!m) continue
        const day = `${m[1]}-${m[2]}`
        const mark = path.replace(/\.md$/, '.보냄')
        const sent = Number((await readText($, mark))?.trim() ?? 0) || 0
        for (const b of batches(parseRows(text), sent, day, SESSION_KEY)) {
          const getIn = { slug: dash.slug, path: b.path }
          deviceCalls.add(callKey('mcp__claude-artifacts__db_get', getIn))
          const got = String(((await $.tool.call({ tool: 'mcp__claude-artifacts__db_get', ...getIn } as never)) as { text?: unknown }).text ?? '')
          const version = /"exists"\s*:\s*true/.test(got) ? Number(/"version"\s*:\s*(\d+)/.exec(got)?.[1] ?? 0) : 0
          const op: Record<string, unknown> = { op: 'set', path: b.path, data: b.data }
          if (version > 0) op.ifVersion = version
          const writeIn = { slug: dash.slug, ops: [op] }
          deviceCalls.add(callKey('mcp__claude-artifacts__db_write', writeIn))
          const ran = (await $.tool.call({ tool: 'mcp__claude-artifacts__db_write', ...writeIn } as never)) as { deny?: string; isError?: boolean }
          if (ran.deny || ran.isError) throw new Error('올리지 못함')
          await $.fs.write(mark, `${b.end}\n`)
        }
      }
      unsent = 0
    })
    .catch(() => $.ui.log('시스템 기록을 상황판에 올리지 못했습니다. 다음에 다시 올립니다.'))
}

async function bump($: EngineInterface) {
  await update($, tick, n => n + 1)
}

// ── 기억 노트(부장 지시, 2026-12-06) ──
// 직원과 과장은 일을 시작하면 자기 노트를 먼저 읽고, 일한 뒤 보고하기 전에 노트를 고친다.
// 장치가 노트 형식을 확인하고 '마지막으로 고친 시각'을 채우며, 상황판 저장 공간(notes/<아이디>)에 사본을 둔다.
type Mind = { read: boolean; workAt: number; noteAt: number }
const minds = new Map<string, Mind>()
let seq = 0
const mindOf = (key: string): Mind => {
  let m = minds.get(key)
  if (!m) minds.set(key, (m = { read: false, workAt: 0, noteAt: 0 }))
  return m
}
// 장치가 직접 하는 저장 공간 호출(노트 사본). 이 호출만 차단 검사를 건너뛴다
const deviceCalls = new Set<string>()
const callKey = (tool: string, input: Record<string, unknown>) => `${tool}\u0000${JSON.stringify(input.ops ?? input.path ?? null)}`

const NOTE_TEMPLATE = (rank: string, name: string) =>
  `# 기억 노트: ${rank} ${name}\n마지막으로 고친 시각: (저장할 때 장치가 채움)\n\n${HEADINGS.map(h => `## ${h}${h === '바뀐 것' ? ' (이전 → 지금, 이유)' : ''}\n`).join('\n')}`

type NoteWho = { key: string; name: string; rank: string; id: string; staff: boolean }

async function noteWho($: EngineInterface, r: string, who: Who, agentId: string | undefined): Promise<NoteWho | null> {
  if (who.kind === 'staff') return who.id === '\u0000' ? null : { key: agentId ?? who.id, name: who.name, rank: who.rank, id: who.id, staff: true }
  if (who.kind === 'lead' && ROLE === 'lead') {
    const roster = await readJson<{ members: Member[] }>($, `${r}/company/roster.json`, { members: [] })
    const m = roster.members.find(x => x.name === '한도윤')
    return { key: 'lead', name: '한도윤', rank: m?.rank ?? '과장', id: m?.id ?? 'han-doyun', staff: false }
  }
  return null
}

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])

// 저장소 기준 경로(파일 도구). 아니면 null
function relOf(r: string, cwd: string, input: Record<string, unknown>): string | null {
  const raw = input.file_path ?? input.notebook_path
  return typeof raw === 'string' && raw !== '' ? rel(normalize(raw, cwd), r) : null
}

// 일로 치는 쓰기: 직원은 자기 작업 폴더, 회의록, 개인 업무 기록. 과장은 업무 폴더(projects/)
function isWork(n: NoteWho, p: string | null): boolean {
  if (p === null) return false
  if (!n.staff) return p.startsWith('projects/')
  return /^projects\/[^/]+\/(work|minutes)\//.test(p) || p === `company/staff/${n.name}-log.md`
}

const isReportWrite = (n: NoteWho, tool: string, p: string | null, input: Record<string, unknown>) =>
  n.staff
    ? tool === 'SubagentHandback' || p === `company/status/${n.name}.json`
    : tool === 'mcp__claude-artifacts__db_write' &&
      Array.isArray(input.ops) &&
      (input.ops as { path?: unknown }[]).some(o => typeof o?.path === 'string' && /^\/*reports\//.test(o.path))

// 노트 저장 전 검사. 막을 때는 사유, 통과면 null
async function noteGate($: EngineInterface, r: string, n: NoteWho, tool: string, input: Record<string, unknown>, cwd: string): Promise<string | null> {
  const p = relOf(r, cwd, input)
  const mine = `${NOTE_DIR}/${n.name}`
  const notePath = noteFile(n.name)
  const mind = mindOf(n.key)
  const exists = await $.fs.exists(`${r}/${notePath}`)

  if (p === notePath && FILE_TOOLS.has(tool)) {
    let next: string | null = null
    if (tool === 'Write') next = typeof input.content === 'string' ? input.content : null
    else {
      const cur = await readText($, `${r}/${notePath}`)
      const edits = tool === 'MultiEdit' && Array.isArray(input.edits) ? (input.edits as FileEdit[]) : [input as FileEdit]
      next = cur === null ? null : applyEdits(cur, edits)
    }
    if (next === null) return null // 고치기가 맞지 않으면 도구가 스스로 실패한다
    const bad = checkNote(next)
    return bad ? `기억 노트 형식이 맞지 않습니다. ${bad}` : null
  }
  if (p !== null && (p === mine || p.startsWith(mine + '/'))) return null // 상세 기록, 목차

  const writes = FILE_TOOLS.has(tool) || tool === 'mcp__claude-artifacts__db_write' || tool === 'SubagentHandback'
  if (!writes) return null
  // 우체통 글은 노트와 상관없이 쓸 수 있다
  if (n.staff && tool === 'mcp__claude-artifacts__db_write') return null

  if (!mind.read) {
    if (!exists) {
      return `기억 노트가 아직 없습니다. 다른 일을 하기 전에 ${notePath} 를 아래 형식으로 먼저 만드십시오. 항목마다 끝에 (YYYY-MM-DD HH:MM) 시각을 붙이고, 지금 시각은 mcp__office__now 도구로 압니다.\n\n${NOTE_TEMPLATE(n.rank, n.name)}`
    }
    return `일을 시작하기 전에 자기 기억 노트(${notePath})를 먼저 읽으십시오. 지난 업무에서 정한 것과 내 입장이 거기 있습니다.`
  }
  if (isReportWrite(n, tool, p, input) && mind.workAt > mind.noteAt) {
    return `보고하기 전에 기억 노트(${notePath})를 먼저 고치십시오. 방금 한 일, 정한 것, 바뀐 입장을 시각과 함께 적습니다.`
  }
  return null
}

// 노트 저장 뒤: 시각 줄 채우기, 상황판 사본
async function afterNote($: EngineInterface, r: string, n: NoteWho): Promise<string[]> {
  const path = `${r}/${noteFile(n.name)}`
  const text = await readText($, path)
  if (text === null) return []
  const now = kstNow()
  const stamped = stampNote(text, now)
  if (stamped !== text) await $.fs.write(path, stamped)
  await copyNote($, r, n, stamped, now)
  return ['장치가 노트의 "마지막으로 고친 시각" 줄을 채웠습니다. 노트를 다시 고칠 때는 먼저 다시 읽으십시오.']
}

async function copyNote($: EngineInterface, r: string, n: NoteWho, text: string, now: string) {
  const dash = await readJson<{ slug?: string }>($, `${r}/company/dashboard.json`, {})
  if (!dash.slug) return
  const path = `notes/${n.id}`
  try {
    const getIn = { slug: dash.slug, path }
    deviceCalls.add(callKey('mcp__claude-artifacts__db_get', getIn))
    const got = await $.tool.call({ tool: 'mcp__claude-artifacts__db_get', ...getIn } as never)
    const body = String((got as { text?: unknown }).text ?? '')
    const exists = /"exists"\s*:\s*true/.test(body)
    const version = Number(/"version"\s*:\s*(\d+)/.exec(body)?.[1] ?? 0)
    const op: Record<string, unknown> = { op: 'set', path, data: { name: n.name, rank: n.rank, updated: now, text } }
    if (exists && version > 0) op.ifVersion = version
    const writeIn = { slug: dash.slug, ops: [op] }
    deviceCalls.add(callKey('mcp__claude-artifacts__db_write', writeIn))
    await $.tool.call({ tool: 'mcp__claude-artifacts__db_write', ...writeIn } as never)
  } catch {
    $.ui.log(`기억 노트 사본을 상황판에 올리지 못했습니다(${n.name}). 노트 파일은 저장되었습니다.`)
  }
}

// ── 달별 나누기: 달이 바뀌면 지난달 '한 일'과 개인 업무 기록 표 줄을 지난 기록 파일로 옮긴다 ──
let splitDone = ''
async function splitMonths($: EngineInterface, r: string) {
  const month = kstNow().slice(0, 7)
  if (splitDone === month) return
  splitDone = month
  const roster = await readJson<{ members: Member[] }>($, `${r}/company/roster.json`, { members: [] })
  for (const m of roster.members) {
    try {
      const sp = `${r}/company/status/${m.name}.json`
      const st = await readJson<{ history?: { time?: unknown }[] } | null>($, sp, null)
      if (st && Array.isArray(st.history)) {
        const { keep, moved } = splitHistory(st.history, month)
        for (const [mon, items] of Object.entries(moved)) {
          const ap = `${r}/company/status/지난기록/${m.name}-${mon}.json`
          const prev = await readJson<{ history: unknown[] }>($, ap, { history: [] })
          await $.fs.write(ap, `${JSON.stringify({ name: m.name, month: mon, history: [...prev.history, ...items] }, null, 2)}\n`)
        }
        if (Object.keys(moved).length) await $.fs.write(sp, `${JSON.stringify({ ...st, history: keep }, null, 2)}\n`)
      }
      const lp = `${r}/company/staff/${m.name}-log.md`
      const log = await readText($, lp)
      if (log !== null) {
        const { keep, moved } = splitLog(log, month)
        for (const [mon, secs] of Object.entries(moved)) {
          const ap = `${r}/company/staff/지난기록/${m.name}-log-${mon}.md`
          await $.fs.write(ap, mergeLog(await readText($, ap), `# 지난 개인 업무 기록: ${m.rank} ${m.name} (${mon})`, secs))
        }
        if (Object.keys(moved).length) await $.fs.write(lp, keep)
      }
    } catch {
      $.ui.log(`지난 기록을 옮기지 못했습니다(${m.name}).`)
    }
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const ran = await next(e)
    for (const [name, description] of [
      ['상황판', '스토리기획팀 상황판을 엽니다'],
      ['office', '스토리기획팀 상황판을 엽니다'],
    ] as const) {
      try {
        await $.command.register({ name, description })
      } catch {
        // 이름 규칙에 맞지 않으면 건너뛴다
      }
    }
    // 보는 화면, 버튼, 우체통은 HTML 상황판으로 옮겼다. 이 패널은 /상황판 으로만 열리는 보기 전용 화면이다.
    // 지금 시각을 알려 주는 도구(직원, 과장, 시스템 구축 담당 모두 쓴다)
    try {
      await $.tool.register({
        name: 'now',
        description: '지금 한국 시각을 알려 줍니다(YYYY-MM-DD HH:MM). 기억 노트 항목, 작업 기록, 회의 발언에 시각을 적을 때 씁니다.',
        inputSchema: { type: 'object', properties: {} },
        isDeferred: false,
      })
    } catch {
      $.ui.log('시각 도구를 등록하지 못했습니다.')
    }
    try {
      flushLog($, await getRoot($), true)
    } catch {
      $.ui.log('지난 시스템 기록을 올리지 못했습니다.')
    }
    if (ROLE === 'lead') {
      try {
        await splitMonths($, await getRoot($))
      } catch {
        $.ui.log('지난 기록 나누기를 하지 못했습니다.')
      }
    }
    return ran
  })

  on('tool.run', { tool: NOW_TOOL }, async () => ({ result: `지금 시각: ${kstLong()}` }))

  // 메인 턴이 끝날 때와 세션이 끝날 때 시스템 기록을 상황판 저장 공간에 올린다
  on('turn.complete', async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined) {
      try {
        flushLog($, await getRoot($))
      } catch {
        // 다음에 다시 올린다
      }
    }
    return ran
  })
  on('session.end', async ($, e, next) => {
    try {
      flushLog($, await getRoot($))
      await logChain // 세션 끝 단계에는 짧은 시간 한도가 있어 못 마치면 다음 세션이 이어 올린다
    } catch {
      // 다음 세션이 시작할 때 다시 올린다
    }
    return next(e)
  })

  // 직원이 보고를 마칠 때 노트를 고치지 않았으면 과장에게 알린다
  on('agent.report', async ($, e, next) => {
    const ran = await next(e)
    try {
      const mind = minds.get(e.agentId)
      if (mind && mind.workAt > mind.noteAt && 'text' in ran && typeof ran.text === 'string') {
        return { ...ran, text: `${ran.text}\n\n[장치 알림] 이 직원은 마지막 작업 뒤 기억 노트를 고치지 않았습니다. 다시 불러 노트를 고치게 하십시오.` }
      }
    } catch {
      // 알림을 못 붙여도 보고는 그대로 보낸다
    }
    return ran
  })

  on('command.run', async ($, e, next) => {
    if (e.command === '상황판' || e.command === 'office') {
      await $.ui.open({ id: PANE, title: TITLE })
      return { text: '상황판을 열었습니다.' }
    }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const ran = await next(e)
    if (ran.agentId) agentTypes.set(ran.agentId, e.subagentType)
    return ran
  })

  // ── 접근 차단 ──
  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    // 장치가 직접 부른 노트 사본 호출은 검사하지 않는다(그 한 건만)
    const dk = callKey(e.tool, input)
    if (e.agentId === undefined && deviceCalls.delete(dk)) return next(e)
    const r = await getRoot($)
    const who = await whoOf($, e.agentId)
    const cur = await readJson<{ stage?: string }>($, `${r}/company/current.json`, {})
    const dash = await readJson<{ slug?: string }>($, `${r}/company/dashboard.json`, {})
    const cwd = await $.session.cwd()
    const verdict = await judge(who, e.tool, input, {
      role: ROLE,
      root: r,
      cwd,
      stage: cur.stage ?? '대기',
      slug: dash.slug,
      exists: p => $.fs.exists(p),
    })
    let permitted = false
    if (!verdict.allow) {
      // 역할 분리 차단만 부장 허가 창을 띄운다. 그 밖의 차단은 무조건 막는다
      if (!verdict.askable) {
        act($, r, who, e.tool, input, `막힘: ${verdict.reason}`)
        return { deny: `[접근 차단] ${verdict.reason}` }
      }
      if (!(await permit($, r, who, e.tool, input, verdict.reason))) {
        act($, r, who, e.tool, input, `막힘(부장 허가 없음): ${verdict.reason}`)
        return { deny: `[접근 차단] ${verdict.reason} 부장님이 허가하지 않았습니다.` }
      }
      permitted = true
    }
    const n = await noteWho($, r, who, e.agentId)
    if (n) {
      const why = await noteGate($, r, n, e.tool, input, cwd)
      if (why) {
        act($, r, who, e.tool, input, `막힘: ${why.split('\n')[0]}`)
        return { deny: `[기억 노트] ${why}` }
      }
    }
    const ran = await next(e)
    const failed = ('deny' in ran && ran.deny) || (ran as { isError?: boolean }).isError
    act($, r, who, e.tool, input, failed ? '실패' : permitted ? '부장 허가 후 통과' : '통과')
    if (WRITES.has(e.tool)) await bump($)
    if (n && !('deny' in ran && ran.deny) && !(ran as { isError?: boolean }).isError) {
      const p = relOf(r, cwd, input)
      const mind = mindOf(n.key)
      if (p === noteFile(n.name)) {
        if (e.tool === 'Read') mind.read = true
        else if (FILE_TOOLS.has(e.tool)) {
          mind.read = true
          mind.noteAt = ++seq
          const extra = await afterNote($, r, n)
          if (extra.length) return { ...ran, context: [...(ran.context ?? []), ...extra] } as typeof ran
        }
      } else if (FILE_TOOLS.has(e.tool) && isWork(n, p)) {
        mind.workAt = ++seq
      }
    }
    return ran
  }).catch(($, e, next) => {
    if (next.called) return next(e)
    // 직원 쪽은 판단이 실패하면 막는다. 메인 세션(과장 세션, 시스템 세션) 쪽은 장치 고장으로 손발이 묶이지 않게 통과시킨다.
    return e.agentId !== undefined ? { deny: '[접근 차단] 접근 판단에 실패해 막았습니다.' } : next(e)
  })

  // ── 상황판 그리기 ──
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const T = $.ui.resolve(e) as any
    const { Box, Text, Button, Markdown } = T
    const Svg = T.Svg as any

    await read($, tick)
    const v = await read($, view)
    const sel = await read($, selected)
    const r = await getRoot($)
    const o = await loadOffice($, r)
    const selMember = o.members.find(m => m.name === sel) ?? null
    const E = { Box, Text, Button, Markdown }

    const back = (
      <Button key="back" onPress={() => update($, view, () => 'office' as View)}>
        ← 사무실로
      </Button>
    )

    if (v === 'staff' && selMember) {
      return <Box flexDirection="column">{await staffView($, o, selMember, E, back)}</Box>
    }

    const header = (
      <Box flexDirection="row" flexWrap="wrap">
        <Text bold>{o.current.project ? `업무: ${o.current.project}` : '진행 중인 업무 없음'}</Text>
        <Text dimColor>{`  ·  단계: ${o.current.stage}${o.current.meeting ? `  ·  회의: ${o.current.meeting}` : ''}`}</Text>
      </Box>
    )

    const office = Svg ? (
      <Svg
        source={officePixelSvg(o, sel)}
        alt="스토리기획팀 사무실: 직원 캐릭터, 지금 하는 일, 상태, 열정과 행복도, 회의실"
        isInteractive
      />
    ) : (
      <Box flexDirection="column">{textOffice(o, sel, Text)}</Box>
    )

    const toggle = (m: Member) => () => update($, selected, cur => (cur === m.name ? null : m.name))
    const nameTags = (
      <Box flexDirection="row" flexWrap="wrap">
        <Text dimColor>직원 고르기 </Text>
        {o.members.map(m => (
          <Button key={`seat-${m.id}`} onPress={toggle(m)} variant={sel === m.name ? 'primary' : 'secondary'}>
            {label(m)}
          </Button>
        ))}
      </Box>
    )

    const profile = selMember
      ? profileCard(
          o,
          selMember,
          E,
          () => update($, view, () => 'staff' as View),
          () => update($, selected, () => null),
        )
      : null

    const notice = (
      <Text dimColor>버튼과 우체통은 HTML 상황판에 있습니다. 이 패널은 보기 전용입니다.</Text>
    )

    return (
      <Box flexDirection="column">
        {header}
        {office}
        {nameTags}
        {profile}
        <Box flexDirection="row" flexWrap="wrap">
          <Box flexDirection="column" flexGrow={3} minWidth={40}>
            {boardView(o, E)}
          </Box>
          <Box flexDirection="column" flexGrow={2} minWidth={30}>
            {timelineView(o, E)}
          </Box>
        </Box>
        {o.current.meeting ? minutesView(o, E) : null}
        {notice}
      </Box>
    )
  })
}

type Entry = { time: string; text: string; m: Member }

function timeline(o: Office, only?: string): Entry[] {
  const out: Entry[] = []
  for (const m of o.members) {
    if (only && m.name !== only) continue
    for (const h of o.status[m.name]?.history ?? []) out.push({ time: h.time, text: h.text, m })
  }
  return out.sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0))
}

function boardView(o: Office, E: any) {
  const { Box, Text } = E
  const byName = new Map(o.members.map(m => [m.name, m]))
  return (
    <Box flexDirection="column">
      <Text bold>작업보드</Text>
      {o.cards.length === 0 && (
        <Text dimColor>{o.current.project ? '등록된 업무 카드가 없습니다.' : '업무가 시작되면 업무 카드가 여기에 쌓입니다.'}</Text>
      )}
      {o.cards.length > 0 && (
        <Box flexDirection="row">
          {COLUMNS.map(col => {
            const cards = o.cards.filter(c => c.column === col)
            return (
              <Box key={`col-${col}`} flexDirection="column" flexGrow={1} width="25%" borderStyle="round" borderColor={COLUMN_COLOR[col]} paddingX={1}>
                <Text bold color={COLUMN_COLOR[col]}>{`${col} ${cards.length}`}</Text>
                {cards.map(c => {
                  const m = byName.get(c.assignee)
                  const color = lookOf(o, c.assignee).shirt
                  return (
                    <Box key={`card-${c.id}`} flexDirection="column" borderStyle="single" borderColor={color} paddingX={1}>
                      <Text>{c.title}</Text>
                      <Text color={color}>{`■ ${m ? label(m) : c.assignee}`}</Text>
                      {c.stage ? <Text dimColor>{c.stage}</Text> : null}
                    </Box>
                  )
                })}
              </Box>
            )
          })}
        </Box>
      )}
    </Box>
  )
}

function timelineView(o: Office, E: any) {
  const { Box, Text } = E
  const items = timeline(o).slice(0, 15)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1}>
      <Text bold>한 일 (최근 순)</Text>
      {items.length === 0 && <Text dimColor>아직 기록된 업무가 없습니다.</Text>}
      {items.map(it => (
        <Text>
          <Text dimColor>{`${it.time.slice(5)} `}</Text>
          <Text color={lookOf(o, it.m.name).shirt} bold>{`${it.m.rank} ${it.m.name} `}</Text>
          {it.text}
        </Text>
      ))}
    </Box>
  )
}

function minutesView(o: Office, E: any) {
  const { Box, Text, Markdown } = E
  const recent = o.minutes.slice(-12)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1}>
      <Text bold>{`회의록 · ${o.current.meeting} (원문, 발언 순)`}</Text>
      {recent.length === 0 && <Text dimColor>아직 기록된 발언이 없습니다.</Text>}
      {recent.map(mi => (
        <Markdown key={`mi-${mi.file}`} text={mi.text} />
      ))}
    </Box>
  )
}

function profileCard(o: Office, m: Member, E: any, open: () => unknown, clear: () => unknown) {
  const { Box, Text, Button } = E
  const st = o.status[m.name]
  const s = o.stats[m.name]
  const color = lookOf(o, m.name).shirt
  const done = timeline(o, m.name).slice(0, 5)
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1}>
      <Text bold color={color}>{`${label(m)}${m.role ? ` (${m.role})` : ''}`}</Text>
      <Text>
        <Text color={STATE_COLOR[st?.state ?? '대기']} bold>{`[${st?.state ?? '대기'}] `}</Text>
        {st?.task ?? ''}
      </Text>
      {s && <Text dimColor>{`열정 ${s.열정} · 행복도 ${s.행복도} · 목표: ${s.목표.내용} (${s.목표.달성도}%)`}</Text>}
      <Text bold>한 일</Text>
      {done.length === 0 && <Text dimColor>기록 없음</Text>}
      {done.map(d => (
        <Text>{`· ${d.time.slice(5)} ${d.text}`}</Text>
      ))}
      <Box flexDirection="row">
        <Button key="open-staff" onPress={open}>
          인사 파일 전체
        </Button>
        <Button key="clear-sel" onPress={clear}>
          선택 해제
        </Button>
      </Box>
    </Box>
  )
}

// 그림을 못 그리는 화면(터미널)용 글자 배치도
function textOffice(o: Office, sel: string | null, Text: any) {
  return o.members.map(m => {
    const st = o.status[m.name]
    const s = o.stats[m.name]
    const rels = sel && sel !== m.name ? ` · 친밀도 ${o.pairs[`${sel}|${m.name}`] ?? o.pairs[`${m.name}|${sel}`] ?? '-'}` : ''
    return (
      <Text color={STATE_COLOR[st?.state ?? '대기']}>
        {`${label(m)}  [${st?.state ?? '대기'}] ${st?.task ?? ''}  열정 ${s?.열정 ?? '-'} 행복도 ${s?.행복도 ?? '-'}${rels}`}
      </Text>
    )
  })
}

async function staffView($: EngineInterface, o: Office, m: Member, E: any, back: unknown) {
  const { Box, Text, Markdown } = E
  const file = (await readText($, `${o.root}/company/staff/${m.name}.md`)) ?? '(인사 파일 없음)'
  const log = (await readText($, `${o.root}/company/staff/${m.name}-log.md`)) ?? ''
  const statLog = (await readText($, `${o.root}/company/stat-log.md`)) ?? ''
  const lines = statLog
    .split('\n')
    .filter(l => l.startsWith('|') && (l.includes(m.name) || l.includes('전원')))
    .slice(-10)
  const s = o.stats[m.name]
  const st = o.status[m.name]
  const done = timeline(o, m.name)
  const rel = o.members
    .filter(x => x.name !== m.name)
    .map(x => ({ x, v: o.pairs[`${m.name}|${x.name}`] ?? o.pairs[`${x.name}|${m.name}`] }))
  return (
    <Box flexDirection="column">
      {back}
      <Text bold size="heading">{label(m)}</Text>
      <Text color={STATE_COLOR[st?.state ?? '대기']}>{`현재: ${st?.state ?? '대기'} · ${st?.task ?? ''}${st?.updated ? ` (${st.updated})` : ''}`}</Text>
      {s && <Text>{`열정 ${s.열정} · 행복도 ${s.행복도} · 목표: ${s.목표.내용} (${s.목표.달성도}%)`}</Text>}
      <Box flexDirection="row" flexWrap="wrap">
        <Text dimColor>친밀도 </Text>
        {rel.map(({ x, v }) => (
          <Text color={v === undefined ? undefined : relColor(v)}>{`${x.name} ${v ?? '-'}  `}</Text>
        ))}
      </Box>
      <Text bold>한 일</Text>
      {done.length === 0 && <Text dimColor>기록 없음</Text>}
      {done.map(d => (
        <Text>{`· ${d.time} ${d.text}`}</Text>
      ))}
      <Markdown text={file} />
      {lines.length > 0 && (
        <Markdown text={`### 최근 수치 변동\n\n| 일시 | 대상 | 항목 | 변경 | 사건 | 근거 |\n|---|---|---|---|---|---|\n${lines.join('\n')}`} />
      )}
      <Markdown text={log} />
    </Box>
  )
}
