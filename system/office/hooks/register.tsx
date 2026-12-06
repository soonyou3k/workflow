// 스토리기획팀 상황판과 접근 차단 장치. 작성: 시스템구축팀 과장
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { View } from '../types'
import { COLUMNS, findRoot, label, loadOffice, readJson, readText, type Member, type Office } from './data'
import { EVENT_TOOL, FEEL_TOOL, GO_TOOL, isPrivate, judge, LOG_DIR, normalize, NOW_TOOL, rel, TALK_TOOL, type Who } from './gate'
import { applyEvent, EVENT_KINDS, ensurePeople, logId, normStats, pairKeyOf, parseOldLog, START, STATLOG, STATS_DOC, type Event, type LogRow, type Stats } from './stats'
import {
  convKey, deliveryText, FEELS, feelDelta, GAP_MS, hearers,
  label as plabel, longNotice, longText, parseTalk, roomOf, TALK_DIR, talkBatches,
  addressedTo, BOSS, BOSS_TALK, bossHearers, goStatus, isBoss,
  type BossSay, type Feel, type Person, type StatusFile, type TalkLine,
} from './talk'
import { BATCH, batches, parseRows } from './syslog'
import { runWatched, watchOf, type WatchEnv } from './watch'
import { CONTACT_DIR, contactBatches, parseContact, receiver, SEND_TOOL, SENDER, SESSION_TOOL, sendInput, titleOf, type ContactLine } from './contact'
import { applyEdits, checkNote, HEADINGS, kstLong, kstNow, mergeLog, NOTE_DIR, noteFile, splitHistory, splitLog, stampNote, type FileEdit } from './memo'
import { SYS_LEAD, SYS_NOTE_DIR, SYS_STAFF, sysStaffOf } from './systeam'
import { CHAT, CHAT_MAX, CHAT_POLL_MS, CHAT_READ, CHAT_READ_TOOL, CHAT_TEAM, CHAT_TOOL, chatDelivery, dmPair, everyone, findPerson, groupsOf, historyLine, isDm, label as chatLabel, listLine, makeMsg, receives, resolveTo, roomMembers, roomName, TEAMS, type ChatMember, type ChatMsg, type Rosters, type Team, withGwa, CHAT_ROOM, roomDocId, summarizeRoom } from './chat'
import { ROLE } from './role'
import { cutoffDay, nextCursorOf, runArchive, usageOf, type Doc } from './archive'
import { lookOf, officePixelSvg, relColor, STATE_COLOR } from './pixel'
import { addTakeover, blockText, busyText, Inflight, inflightKey, isMyMinute, latestSpawn, projectOf, takeoverText, TAKEOVER_WHY, type SpawnRec } from './takeover'

const COLUMN_COLOR: Record<string, string> = { '할 일': '#8a8f98', '진행 중': '#3d7fd6', 검토: '#e08a2a', 완료: '#2a9d8f' }

const PANE = 'office'
const TITLE = '스토리기획팀 상황판'

const view = atom({ plugin: 'office', key: 'view' } as const, 'office' as View)
const selected = atom({ plugin: 'office', key: 'selected' } as const, null as string | null)
const tick = atom({ plugin: 'office', key: 'tick' } as const, 0)
// 이 세션에서 업무 에이전트로 띄운 직원 에이전트와 업무(이어받기, takeover.ts). 세션 동안 남고 장치를 다시 읽어도 남는다
const spawns = atom({ plugin: 'office', key: 'spawns' } as const, [] as SpawnRec[])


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
  const sys = sysStaffOf(type)
  if (sys) return { kind: 'sys', name: sys.name, rank: sys.rank, id: sys.id }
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
  const session = ROLE === 'system' ? '시스템구축팀 세션(시스템구축팀 과장)' : '기획팀 세션(스토리기획팀 과장 한도윤)'
  const by = who.kind === 'lead' ? '메인' : who.kind === 'other' ? `에이전트 ${who.type}` : who.kind === 'sys' ? `시스템구축팀 ${who.rank} ${who.name}` : '직원'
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
  await logPermit($, r, `| ${kst()} | ${ROLE === 'system' ? '시스템구축팀 세션' : '기획팀 세션'} | ${cell(by)} | ${cell(tool)} | ${cell(target)} | ${cell(reason)} | ${result} |`)
  return ok
}

// ── 시스템 기록(부장 지시, 2026-12-06): 모두의 행동을 도구 호출마다 한 줄씩 남긴다 ──
// system/시스템기록/YYYY-MM/DD-<세션>.md. 장치만 쓰고, 부장과 시스템구축팀 과장만 본다. 우체통과 메모장 행동은 남기지 않는다.
const ACT: Record<string, string> = {
  Read: '읽기', Write: '파일 쓰기', Edit: '파일 고치기', MultiEdit: '파일 고치기', NotebookEdit: '노트북 고치기', NotebookRead: '노트북 읽기',
  Glob: '파일 찾기', Grep: '내용 찾기', Bash: '명령줄', Monitor: '명령줄 지켜보기', WebSearch: '웹 검색', WebFetch: '웹 페이지 읽기',
  Agent: '에이전트 부르기', Task: '에이전트 부르기', SendMessage: '메시지 보내기', SubagentHandback: '과장에게 보고',
  TodoWrite: '할 일 목록', ToolSearch: '도구 불러오기', Skill: '업무 매뉴얼 불러오기', AskUserQuestion: '부장님께 질문',
  [NOW_TOOL]: '시각 확인', [TALK_TOOL]: '말하기', [FEEL_TOOL]: '느낌 남기기', [EVENT_TOOL]: '있었던 일 알리기', [GO_TOOL]: '부장실 오가기', [CHAT_TOOL]: '채팅 보내기', [CHAT_READ_TOOL]: '채팅 보기',
  [SEND_TOOL]: '다른 세션에 글 보내기', [SESSION_TOOL]: '다른 세션 정보 보기',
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
  // 말의 내용은 시스템 기록에 남기지 않는다(대화 기록에만 있다)
  else if (tool === TALK_TOOL) t = Array.isArray(input.to) && input.to.length ? `귓속말 → ${input.to.join(', ')}` : '같은 방 전체'
  else if (tool === FEEL_TOOL) t = pick(input.about)
  // 채팅 내용은 시스템 기록에 남기지 않는다(채팅 기록에만 있다)
  else if (tool === CHAT_TOOL) t = pick(input.to) ?? ''
  else if (tool === CHAT_READ_TOOL) t = `${pick(input.room) ?? '채팅 목록'}${pick(input.of) ? ` · ${input.of}의 핸드폰` : ''}`
  // 다른 세션에 보낸 글의 내용은 시스템 기록에 남기지 않는다(팀 연락 기록에만 있다)
  else if (tool === SEND_TOOL || tool === SESSION_TOOL) t = sendInput(input)?.sessionId ?? ''
  return t === undefined ? targetLine(tool, input) : t.replace(/\s+/g, ' ').trim().slice(0, 160)
}
const DEVICE = '장치(대화 전달)'
const whoLabel = (who: Who) =>
  who.kind === 'lead'
    ? ROLE === 'system' ? '시스템구축팀 과장' : '과장 한도윤'
    : who.kind === 'staff' ? `${who.rank} ${who.name}`
    : who.kind === 'sys' ? `시스템구축팀 ${who.rank} ${who.name}`
    : who.type === DEVICE ? DEVICE : `에이전트 ${who.type}`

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
        text = `# 시스템 기록: ${day} ${ROLE === 'system' ? '시스템구축팀 세션' : '기획팀 세션'}\n작성: 차단 장치(자동 기록)\n\n모두의 행동(도구 호출)을 장치가 한 줄씩 남긴다(부장 지시, 2026-12-06). 부장과 시스템구축팀 과장만 보고, 누구도 고치거나 지울 수 없다. 우체통과 메모장 행동은 남기지 않는다. 시각은 한국 시각이다. 이 파일은 저장소에 올리지 않고, 장치가 상황판 저장 공간(syslog/)에 묶어 올린다.\n\n| 시각 | 누가 | 한 일 | 대상 | 결과 |\n|---|---|---|---|---|\n`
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
          devicePass(callKey('mcp__claude-artifacts__db_get', getIn))
          const got = String(((await $.tool.call({ tool: 'mcp__claude-artifacts__db_get', ...getIn } as never)) as { text?: unknown }).text ?? '')
          const version = /"exists"\s*:\s*true/.test(got) ? Number(/"version"\s*:\s*(\d+)/.exec(got)?.[1] ?? 0) : 0
          const op: Record<string, unknown> = { op: 'set', path: b.path, data: b.data }
          if (version > 0) op.ifVersion = version
          const writeIn = { slug: dash.slug, ops: [op] }
          devicePass(callKey('mcp__claude-artifacts__db_write', writeIn))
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
// 장치가 직접 하는 저장 공간 호출. 이 호출만 차단 검사를 건너뛴다
// 장치는 부르기 직전에 이 목록에 적고, 차단 장치는 목록에 있는 호출을 한 번 지우고 통과시킨다.
// 목록에는 도구 이름과 읽거나 쓸 곳(경로, 모음, 조건 등)을 함께 적고, 같은 호출이 겹치면 그 수만큼 센다.
// 예전에는 도구 이름과 경로만 적어, 경로가 없는 찾기(채팅 살피기와 부장님 말씀 살피기)가 동시에 돌면 한쪽이 막혔다(2026-12-06)
const deviceCalls = new Map<string, number>()
const KEY_FIELDS = ['slug', 'path', 'ops', 'collection', 'where', 'orderBy', 'limit', 'cursor', 'sessionId', 'session_id'] as const
export const callKey = (tool: string, input: Record<string, unknown>) =>
  `${tool}\u0000${JSON.stringify(KEY_FIELDS.map(k => input[k] ?? null))}`
const devicePass = (key: string) => void deviceCalls.set(key, (deviceCalls.get(key) ?? 0) + 1)
const deviceTake = (key: string): boolean => {
  const n = deviceCalls.get(key) ?? 0
  if (n <= 0) return false
  if (n === 1) deviceCalls.delete(key)
  else deviceCalls.set(key, n - 1)
  return true
}

const NOTE_TEMPLATE = (rank: string, name: string) =>
  `# 기억 노트: ${rank} ${name}\n마지막으로 고친 시각: (저장할 때 장치가 채움)\n\n${HEADINGS.map(h => `## ${h}${h === '바뀐 것' ? ' (이전 → 지금, 이유)' : ''}\n`).join('\n')}`

// dir: 기억 노트 폴더(기획팀 company/staff/기억, 시스템구축팀 system/staff/기억). sys: 시스템구축팀 사원
type NoteWho = { key: string; name: string; rank: string; id: string; staff: boolean; dir: string; sys?: true }
const notePathOf = (n: NoteWho) => `${n.dir}/${n.name}/노트.md`

async function noteWho($: EngineInterface, r: string, who: Who, agentId: string | undefined): Promise<NoteWho | null> {
  if (who.kind === 'staff') return who.id === '\u0000' ? null : { key: agentId ?? who.id, name: who.name, rank: who.rank, id: who.id, staff: true, dir: NOTE_DIR }
  if (who.kind === 'sys') return { key: agentId ?? who.id, name: who.name, rank: who.rank, id: who.id, staff: true, dir: SYS_NOTE_DIR, sys: true }
  if (who.kind === 'lead' && ROLE === 'lead') {
    const roster = await readJson<{ members: Member[] }>($, `${r}/company/roster.json`, { members: [] })
    const m = roster.members.find(x => x.name === '한도윤')
    return { key: 'lead', name: '한도윤', rank: m?.rank ?? '과장', id: m?.id ?? 'han-doyun', staff: false, dir: NOTE_DIR }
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
  // 시스템구축팀 사원: 시스템 파일과 상황판 코드 고치기(자기 노트 폴더 제외)
  if (n.sys) return (p.startsWith('system/') || p.startsWith('dashboard/')) && !p.startsWith(`${n.dir}/`)
  if (!n.staff) return p.startsWith('projects/')
  return /^projects\/[^/]+\/(work|minutes)\//.test(p) || p === `company/staff/${n.name}-log.md`
}

const isReportWrite = (n: NoteWho, tool: string, p: string | null, input: Record<string, unknown>) =>
  n.sys
    ? tool === 'SubagentHandback'
    : n.staff
    ? tool === 'SubagentHandback' || p === `company/status/${n.name}.json`
    : tool === 'mcp__claude-artifacts__db_write' &&
      Array.isArray(input.ops) &&
      (input.ops as { path?: unknown }[]).some(o => typeof o?.path === 'string' && /^\/*reports\//.test(o.path))

// 노트 저장 전 검사. 막을 때는 사유, 통과면 null
async function noteGate($: EngineInterface, r: string, n: NoteWho, tool: string, input: Record<string, unknown>, cwd: string): Promise<string | null> {
  const p = relOf(r, cwd, input)
  const mine = `${n.dir}/${n.name}`
  const notePath = notePathOf(n)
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
  const path = `${r}/${notePathOf(n)}`
  const text = await readText($, path)
  if (text === null) return []
  const now = kstNow()
  const stamped = stampNote(text, now)
  if (stamped !== text) await $.fs.write(path, stamped)
  await copyNote($, r, n, stamped, now)
  return ['장치가 노트의 "마지막으로 고친 시각" 줄을 채웠습니다. 노트를 다시 고칠 때는 먼저 다시 읽으십시오.']
}

async function copyNote($: EngineInterface, r: string, n: NoteWho, text: string, now: string) {
  if (n.sys) return // 시스템구축팀 노트는 상황판에 올리지 않는다(시스템구축팀 과장이 파일로 확인)
  const dash = await readJson<{ slug?: string }>($, `${r}/company/dashboard.json`, {})
  if (!dash.slug) return
  const path = `notes/${n.id}`
  try {
    const getIn = { slug: dash.slug, path }
    devicePass(callKey('mcp__claude-artifacts__db_get', getIn))
    const got = await $.tool.call({ tool: 'mcp__claude-artifacts__db_get', ...getIn } as never)
    const body = String((got as { text?: unknown }).text ?? '')
    const exists = /"exists"\s*:\s*true/.test(body)
    const version = Number(/"version"\s*:\s*(\d+)/.exec(body)?.[1] ?? 0)
    const op: Record<string, unknown> = { op: 'set', path, data: { name: n.name, rank: n.rank, updated: now, text } }
    if (exists && version > 0) op.ifVersion = version
    const writeIn = { slug: dash.slug, ops: [op] }
    devicePass(callKey('mcp__claude-artifacts__db_write', writeIn))
    await $.tool.call({ tool: 'mcp__claude-artifacts__db_write', ...writeIn } as never)
  } catch {
    $.ui.log(`기억 노트 사본을 상황판에 올리지 못했습니다(${n.name}). 노트 파일은 저장했습니다.`)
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

// ── 직원 대화(부장 지시, 2026-12-06) ──
// 말은 장치가 바로 전한다(과장이 중간에서 전하지 않는다). 규칙은 talk.ts 에 있다.
// - 쉬고 있는 직원 에이전트에게는 장치가 말을 보내 답하게 한다. 그 차례의 마지막 답은 장치가 거두어 과장에게 가지 않는다.
// - 일하는 중인 직원에게는 작업 단위(보고)를 마친 뒤 모아서 전한다. 급한 말(urgent)은 바로 전한다.
// - 과장(메인)에게는 메인 대화에 붙인다. 일하는 중이면 그 차례가 끝날 때, 급한 말은 바로 붙인다.
//   과장이 일하는 중이면 장치가 말을 건 직원에게 과장 대신 '잠시만요.'라고 답한다(차례마다 한 사람에 한 번, 부장 지시 2026-12-06).
// - 모든 말은 system/대화기록/<달>/<날>.jsonl 에 남기고 저장 공간 talk/ 에 올린다(부장과 시스템구축팀 과장만 봄).
type Held = { lines: TalkLine[]; notes: string[] }
const chatRuns = new Set<string>() // 장치가 대화로 부른 에이전트(그 차례의 답은 거둔다)
const held = new Map<string, Held>() // 일하는 중이라 미뤄 둔 말(사람 아이디별)
const convs = new Map<string, { count: number; last: number }>()
const talked = new Map<string, Set<string>>() // 이름 → 느낌을 남길 수 있는 상대(함께 대화한 뒤 아직 느낌을 안 남김)
let mainBusy = false
// 일하는 사람이 이번 차례에 이미 '잠시만요.'라고 답한 상대(듣는 사람 아이디 → 말을 건 사람 아이디들).
// 과장은 메인 차례가 끝나면, 직원은 보고(작업 단위)를 마치면 비운다
const waitSaid = new Map<string, Set<string>>()
// 일하는 중에 말을 걸어 와 하던 일을 정리해야 하는 사람(노트 열쇠 → 그때의 노트 장치 순번). 정리하기 전에는 대답을 막는다
const pendingSave = new Map<string, number>()
const SAVE_HOW =
  "하던 일을 여기서 멈추고 작업 폴더의 하던 파일과 기억 노트 '진행 중인 일'에 지금까지 한 것, 정한 것, 다음에 할 일을 시각과 함께 정리한 뒤 talk 도구로 대답하십시오. 정리하기 전에는 장치가 대답을 막습니다. 대답한 뒤 하던 일을 이어 갑니다."
const SAVE_NOTE = `[장치 알림] 일하는 중에 나에게 말을 걸어 와 장치가 나 대신 "잠시만요."라고 답했습니다. ${SAVE_HOW}`
let talkChain: Promise<void> = Promise.resolve()
const talkFile = (r: string, day: string) => `${r}/${TALK_DIR}/${day.slice(0, 7)}/${day.slice(8)}.jsonl`

async function loadPeople($: EngineInterface, r: string): Promise<Person[]> {
  const roster = await readJson<{ members: Member[] }>($, `${r}/company/roster.json`, { members: [] })
  const cur = await readJson<{ meeting?: string | null }>($, `${r}/company/current.json`, {})
  const out: Person[] = []
  for (const m of roster.members) {
    const st = await readJson<{ state?: string }>($, `${r}/company/status/${m.name}.json`, {})
    const lead = !m.agent
    out.push({ id: m.id, name: m.name, rank: m.rank, agent: m.agent ?? undefined, lead, room: roomOf(st.state, lead, !!cur.meeting) })
  }
  out.push(BOSS) // 부장님은 늘 부장실에 계신다(상황판에서 말씀하신다. 장치가 전할 곳은 없고 대화 기록과 상황판으로 들으신다)
  return out
}

// 그 직원의 가장 최근 에이전트(과장이 띄운 것이든 장치가 띄운 것이든)
async function agentOf($: EngineInterface, type: string): Promise<{ id: string; busy: boolean } | null> {
  const list = (await $.agent.list()).filter(a => a.type === type)
  if (!list.length) return null
  const a = list.reduce((x, y) => (y.startTime > x.startTime ? y : x))
  return { id: a.id, busy: a.status === 'running' || a.status === 'pending' || a.status === 'waiting' }
}

function heldOf(id: string): Held {
  let h = held.get(id)
  if (!h) held.set(id, (h = { lines: [], notes: [] }))
  return h
}

// 한 사람에게 말을 전한다
async function deliver($: EngineInterface, r: string, to: Person, lines: TalkLine[], notes: string[], urgent: boolean) {
  const people = await loadPeople($, r)
  const me = people.find(p => p.id === to.id) ?? to
  const roomPeople = people.filter(p => p.room === me.room)
  if (isBoss(me)) return
  // 부장실에 있는 사람에게는 일하는 중이어도 바로 전한다(부장님을 뵙는 중이다)
  if (me.room === '부장실') urgent = true
  if (me.lead) {
    if (mainBusy && !urgent) {
      const h = heldOf(me.id)
      h.lines.push(...lines)
      h.notes.push(...notes)
      return
    }
    // 대화에 넣는다(일하는 중이면 지금 차례에, 쉬고 있으면 새 차례로. 채팅과 같은 길)
    await $.prompt.submit({ text: deliveryText(lines, me, roomPeople, notes), wait: false } as never)
    return
  }
  if (!me.agent) return
  const a = await agentOf($, me.agent)
  if (a && a.busy && !urgent) {
    const h = heldOf(me.id)
    h.lines.push(...lines)
    h.notes.push(...notes)
    return
  }
  const text = deliveryText(lines, me, roomPeople, notes)
  if (!a) {
    const ran = await $.agent.spawn({ prompt: text, subagentType: me.agent, description: `대화 · ${me.name}` })
    if ('agentId' in ran && ran.agentId) chatRuns.add(ran.agentId)
    return
  }
  if (!a.busy) chatRuns.add(a.id)
  await $.session.send({ to: { agentId: a.id }, text })
}

// 미뤄 둔 말을 전한다(작업 단위를 마쳤을 때, 메인 차례가 끝났을 때)
async function deliverHeld($: EngineInterface, r: string, id: string) {
  const h = held.get(id)
  if (!h || !h.lines.length) return
  held.delete(id)
  const people = await loadPeople($, r)
  const p = people.find(x => x.id === id)
  if (p) await deliver($, r, p, h.lines, h.notes, true)
}

// 대화 한 줄을 남기고 올린다
function recordTalk($: EngineInterface, r: string, line: TalkLine) {
  const day = kstNow().slice(0, 10)
  const path = talkFile(r, day)
  talkChain = talkChain
    .then(async () => {
      const text = (await readText($, path)) ?? ''
      await $.fs.write(path, `${text}${JSON.stringify(line)}\n`)
    })
    .catch(() => $.ui.log('대화 기록을 남기지 못했습니다.'))
  flushTalk($, r)
}

function flushTalk($: EngineInterface, r: string, all = false) {
  talkChain = talkChain
    .then(async () => {
      const dash = await readJson<{ slug?: string }>($, `${r}/company/dashboard.json`, {})
      if (!dash.slug) return
      const today = kstNow().slice(0, 10)
      const files = [talkFile(r, today)]
      if (all) {
        for (const month of [today.slice(0, 7), kstNow(Date.now() - 32 * 86400 * 1000).slice(0, 7)]) {
          try {
            for (const f of await $.fs.list(`${r}/${TALK_DIR}/${month}`)) {
              const base = (typeof f === 'string' ? f : String((f as { name?: unknown }).name ?? '')).split('/').pop() ?? ''
              const full = `${r}/${TALK_DIR}/${month}/${base}`
              if (base.endsWith('.jsonl') && !files.includes(full)) files.push(full)
            }
          } catch {
            // 폴더가 없으면 건너뛴다
          }
        }
      }
      for (const path of files) {
        const text = await readText($, path)
        if (text === null) continue
        const m = /(\d{4}-\d{2})\/(\d{2})\.jsonl$/.exec(path)
        if (!m) continue
        const mark = path.replace(/\.jsonl$/, '.보냄')
        const rows = parseTalk(text)
        const sent = Number((await readText($, mark))?.trim() ?? 0) || 0
        if (sent >= rows.length) continue
        for (const b of talkBatches(rows, sent, `${m[1]}-${m[2]}`)) {
          await dbSet($, dash.slug, b.path, b.data)
          await $.fs.write(mark, `${b.end}\n`)
        }
      }
    })
    .catch(() => $.ui.log('대화 기록을 상황판에 올리지 못했습니다. 다음에 다시 올립니다.'))
}

// 장치가 저장 공간에 문서 하나를 통째로 쓴다(차단 검사를 건너뛰는 장치 호출)
async function dbSet($: EngineInterface, slug: string, path: string, data: Record<string, unknown>) {
  const getIn = { slug, path }
  devicePass(callKey('mcp__claude-artifacts__db_get', getIn))
  const got = String(((await $.tool.call({ tool: 'mcp__claude-artifacts__db_get', ...getIn } as never)) as { text?: unknown }).text ?? '')
  const version = /"exists"\s*:\s*true/.test(got) ? Number(/"version"\s*:\s*(\d+)/.exec(got)?.[1] ?? 0) : 0
  const op: Record<string, unknown> = { op: 'set', path, data }
  if (version > 0) op.ifVersion = version
  const writeIn = { slug, ops: [op] }
  devicePass(callKey('mcp__claude-artifacts__db_write', writeIn))
  const ran = (await $.tool.call({ tool: 'mcp__claude-artifacts__db_write', ...writeIn } as never)) as { deny?: string; isError?: boolean }
  if (ran.deny || ran.isError) throw new Error('올리지 못함')
}

// 장치가 저장 공간 문서 하나를 읽는다(차단 검사를 건너뛰는 장치 호출). 없거나 읽지 못하면 null
async function dbData($: EngineInterface, slug: string, path: string): Promise<Record<string, unknown> | null> {
  const getIn = { slug, path }
  devicePass(callKey('mcp__claude-artifacts__db_get', getIn))
  const got = String(((await $.tool.call({ tool: 'mcp__claude-artifacts__db_get', ...getIn } as never)) as { text?: unknown }).text ?? '')
  if (!/"exists"\s*:\s*true/.test(got)) return null
  const m = /<untrusted-document-([0-9a-f]+)>\s*\n([^\n]*)\n/.exec(got)
  try {
    const o = m ? (JSON.parse(m[2]!) as unknown) : null
    return o && typeof o === 'object' ? (o as Record<string, unknown>) : null
  } catch {
    return null
  }
}

// ── 팀 연락 기록(부장 지시, 2026-12-06) ──
// 다른 세션에 글을 보내는 도구가 성공하면 장치가 보낸 글을 원문 그대로 한 줄 남기고 저장 공간 contact/ 에 올린다. 규칙은 contact.ts 에 있다.
// 실패하거나 막힌 호출은 남기지 않는다. 받는 쪽은 따로 남기지 않는다(그쪽 세션이 보낼 때 남긴다).
let contactChain: Promise<void> = Promise.resolve()
const sessionTitles = new Map<string, string>() // 세션 번호 → 세션 제목(알아낸 것만)
const contactFile = (r: string, day: string) => `${r}/${CONTACT_DIR}/${day.slice(0, 7)}/${day.slice(8)}.jsonl`

// 받는 세션 제목을 세션 정보 도구로 알아낸다(차단 검사를 건너뛰는 장치 호출). 못 알아내면 빈 값
async function sessionTitle($: EngineInterface, key: string, id: string): Promise<string> {
  const known = sessionTitles.get(id)
  if (known) return known
  const getIn = { [key === 'sessionId' ? 'sessionId' : 'session_id']: id }
  const dk = callKey(SESSION_TOOL, getIn)
  devicePass(dk)
  try {
    const got = (await $.tool.call({ tool: SESSION_TOOL, ...getIn } as never)) as { deny?: string; isError?: boolean; text?: unknown }
    if (got.deny || got.isError) return ''
    const title = titleOf(String(got.text ?? ''))
    if (title) sessionTitles.set(id, title)
    return title
  } catch {
    return ''
  } finally {
    deviceTake(dk)
  }
}

function recordContact($: EngineInterface, r: string, who: Who, input: Record<string, unknown>, ms: number) {
  const s = sendInput(input)
  if (!s) return
  const t = kstNow(ms)
  const from = SENDER[SESSION_KEY] + (who.kind === 'lead' ? '' : ` (${whoLabel(who)})`)
  contactChain = contactChain
    .then(async () => {
      const title = await sessionTitle($, s.key, s.sessionId)
      const line: ContactLine = { t, from, session_id: s.sessionId, title, to: receiver(title, s.sessionId), text: s.text }
      const path = contactFile(r, t.slice(0, 10))
      const text = (await readText($, path)) ?? ''
      await $.fs.write(path, `${text}${JSON.stringify(line)}\n`)
    })
    .catch(() => $.ui.log('팀 연락 기록을 남기지 못했습니다.'))
  flushContact($, r)
}

// 기록 파일에서 아직 올리지 않은 줄을 상황판 저장 공간 contact/ 에 올린다. 실패하면 다음에 다시 올린다
function flushContact($: EngineInterface, r: string, all = false) {
  contactChain = contactChain
    .then(async () => {
      const dash = await readJson<{ slug?: string }>($, `${r}/company/dashboard.json`, {})
      if (!dash.slug) return
      const today = kstNow().slice(0, 10)
      const files = [contactFile(r, today)]
      if (all) {
        for (const month of [today.slice(0, 7), kstNow(Date.now() - 32 * 86400 * 1000).slice(0, 7)]) {
          try {
            for (const f of await $.fs.list(`${r}/${CONTACT_DIR}/${month}`)) {
              const base = (typeof f === 'string' ? f : String((f as { name?: unknown }).name ?? '')).split('/').pop() ?? ''
              const full = `${r}/${CONTACT_DIR}/${month}/${base}`
              if (base.endsWith('.jsonl') && !files.includes(full)) files.push(full)
            }
          } catch {
            // 폴더가 없으면 건너뛴다
          }
        }
      }
      for (const path of files) {
        const text = await readText($, path)
        if (text === null) continue
        const m = /(\d{4}-\d{2})\/(\d{2})\.jsonl$/.exec(path)
        if (!m) continue
        const mark = path.replace(/\.jsonl$/, '.보냄')
        const rows = parseContact(text)
        const sent = Number((await readText($, mark))?.trim() ?? 0) || 0
        if (sent >= rows.length) continue
        for (const b of contactBatches(rows, sent, `${m[1]}-${m[2]}`, SESSION_KEY)) {
          await dbSet($, dash.slug, b.path, b.data)
          await $.fs.write(mark, `${b.end}\n`)
        }
      }
    })
    .catch(() => $.ui.log('팀 연락 기록을 상황판에 올리지 못했습니다. 다음에 다시 올립니다.'))
}

const nowTime = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(11, 19)
const toList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String).filter(Boolean) : typeof v === 'string' && v.trim() ? v.split(/[,，]/).map(x => x.trim()).filter(Boolean) : []

async function speakerOf($: EngineInterface, r: string, agentId: string | undefined): Promise<{ me: Person; people: Person[] } | string> {
  if (ROLE !== 'lead') return '시스템구축팀 과장은 팀 대화에 끼지 않습니다.'
  const who = await whoOf($, agentId)
  const people = await loadPeople($, r)
  const me = who.kind === 'lead' ? people.find(p => p.lead) : who.kind === 'staff' ? people.find(p => p.id === who.id) : undefined
  return me ? { me, people } : '팀 대화는 과장과 직원만 합니다.'
}

async function busyKey($: EngineInterface, p: Person): Promise<string | null> {
  if (p.lead) return mainBusy ? 'lead' : null
  if (!p.agent) return null
  const a = await agentOf($, p.agent)
  return a && a.busy ? a.id : null
}

async function talkRun($: EngineInterface, agentId: string | undefined, input: Record<string, unknown>): Promise<string> {
  const r = await getRoot($)
  const sp = await speakerOf($, r, agentId)
  if (typeof sp === 'string') return sp
  const { me, people } = sp
  const say = String(input.say ?? '').trim()
  if (!say) return '할 말(say)을 적으십시오.'
  // 일하는 중에 말을 걸어 왔으면 하던 일을 작업 폴더와 기억 노트에 정리한 뒤에야 대답한다(부장 지시, 2026-12-06)
  const nw = await noteWho($, r, await whoOf($, agentId), agentId)
  const mark = nw ? pendingSave.get(nw.key) : undefined
  if (nw && mark !== undefined) {
    const mind = mindOf(nw.key)
    const missing = [...(mind.noteAt <= mark ? ['기억 노트'] : []), ...((await nowProject($, r)) && mind.workAt <= mark ? ['작업 폴더'] : [])]
    if (missing.length) return `아직 ${missing.join('와 ')}에 하던 일을 정리하지 않았습니다. ${SAVE_HOW}`
    pendingSave.delete(nw.key)
  }
  const to = toList(input.to)
  const whisper = to.length > 0
  const urgent = input.urgent === true || input.urgent === 'true'
  const h = hearers(me, people, to)
  if ('error' in h) return h.error
  const line: TalkLine = { t: nowTime(), kind: '말', room: me.room, from: plabel(me), to: h.list.map(plabel), whisper, urgent, text: say }
  recordTalk($, r, line)
  // 함께 대화한 사이로 적는다(느낌을 남길 수 있다)
  for (const p of h.list) {
    if (isBoss(p)) continue // 부장님과는 친밀도를 두지 않는다
    if (!talked.has(me.name)) talked.set(me.name, new Set())
    if (!talked.has(p.name)) talked.set(p.name, new Set())
    talked.get(me.name)!.add(p.name)
    talked.get(p.name)!.add(me.name)
  }
  // 대화가 길어지면 그 자리에서 직급이 가장 높은 사람에게 알린다
  const key = convKey(me, h.list, whisper)
  const now = Date.now()
  const c = convs.get(key)
  const conv = c && now - c.last < GAP_MS ? { count: c.count + 1, last: now } : { count: 1, last: now }
  convs.set(key, conv)
  const boss = longNotice(conv.count, me, h.list)
  // 일하는 사람에게 말을 걸면(그 사람에게 한 귓속말, 그 사람 혼자 들은 말, 그 사람을 부른 말) 장치가 그 사람 대신 '잠시만요.'라고 답하고,
  // 그 사람에게는 바로 전해 하던 일을 작업 폴더와 기억 노트에 정리한 뒤 대답하게 한다. 과장과 직원 모두 같다(부장 지시, 2026-12-06).
  // 말을 걸지 않은 같은 방 사람에게는 지금처럼 작업 단위를 마친 뒤 전한다(급한 말은 바로). 부장실에서는 늘 바로 전하고 '잠시만요.'도 없다
  const waits: string[] = []
  for (const p of h.list) {
    try {
      let notes = boss && boss.id === p.id ? [longText(conv.count)] : []
      let now2 = urgent
      const busy = isBoss(p) || p.room === '부장실' ? null : await busyKey($, p)
      if (busy && addressedTo(p, h.list, say, whisper)) {
        now2 = true
        notes = [...notes, SAVE_NOTE]
        if (!pendingSave.has(busy)) pendingSave.set(busy, seq)
        const said = waitSaid.get(p.id) ?? new Set<string>()
        if (!said.has(me.id)) {
          said.add(me.id)
          waitSaid.set(p.id, said)
          recordTalk($, r, { t: nowTime(), kind: '말', room: p.room, from: plabel(p), to: [plabel(me)], whisper, urgent: false, text: '잠시만요.', auto: true })
          waits.push(`${plabel(p)}: "잠시만요." (일하는 중이라 하던 일을 작업 폴더와 기억 노트에 정리한 뒤 대답합니다.)`)
        }
      }
      await deliver($, r, p, [line], notes, now2)
    } catch {
      $.ui.log(`${p.name}에게 말을 전하지 못했습니다.`)
    }
  }
  const heard = h.list.length ? h.list.map(plabel).join(', ') : '없음(같은 방에 아무도 없습니다)'
  const out = [`${whisper ? '귓속말을' : '말을'} 전했습니다. 들은 사람: ${heard}`, ...(boss && boss.id === me.id ? [longText(conv.count)] : []), ...waits]
  return out.join('\n')
}

async function feelRun($: EngineInterface, agentId: string | undefined, input: Record<string, unknown>): Promise<string> {
  const r = await getRoot($)
  const sp = await speakerOf($, r, agentId)
  if (typeof sp === 'string') return sp
  const { me, people } = sp
  const name = String(input.about ?? '').trim().split(/\s+/).pop() ?? ''
  const feel = String(input.feel ?? '').trim() as Feel
  const why = String(input.why ?? '').trim()
  const other = people.find(p => p.name === name)
  if (!other) return `'${String(input.about ?? '')}'라는 사람이 없습니다. 이름으로 적으십시오.`
  if (isBoss(other)) return '부장님에 대한 느낌은 남기지 않습니다.'
  if (!FEELS.includes(feel)) return `느낌(feel)은 ${FEELS.join(', ')} 가운데 하나입니다.`
  if (!why) return '이유(why)를 한 줄 적으십시오.'
  if (!talked.get(me.name)?.has(other.name)) return `${withGwa(plabel(other))} 대화한 뒤에만 느낌을 남길 수 있습니다(대화를 한 번 할 때마다 한 번만).`
  talked.get(me.name)!.delete(other.name)
  const delta = feelDelta(feel)
  // 친밀도에 반영하되 숫자는 알리지 않는다(부장 지시, 2026-12-06: 수치는 부장님만 보신다)
  try {
    await statsLocked(async () => {
      const cur = await loadStats($, r)
      const s = JSON.parse(JSON.stringify(cur)) as Stats
      const k = pairKeyOf(s.pairs, me.name, other.name)
      const before = s.pairs[k] ?? START.친밀도
      const after = Math.max(0, Math.min(100, before + delta))
      if (after === before) return
      s.pairs[k] = after
      const row: LogRow = {
        day: kstNow().slice(0, 10),
        who: k.replace('|', '·'),
        field: '친밀도',
        change: `${before} → ${after}`,
        why: `대화 뒤 느낌(${plabel(me)}: ${feel}, ${delta > 0 ? '+' : ''}${delta}, 임시 기준). 이유는 대화 기록에 있음`,
        ground: '대화 기록(부장, 시스템구축팀 과장만 봄)',
      }
      await saveStats($, r, s, [row])
    })
  } catch {
    $.ui.log('느낌을 친밀도에 반영하지 못했습니다.')
  }
  recordTalk($, r, { t: nowTime(), kind: '느낌', room: me.room, from: plabel(me), to: [plabel(other)], whisper: false, urgent: false, text: why, about: plabel(other), feel, delta })
  return '남겼습니다.'
}

// ── 수치(부장 지시, 2026-12-06): 열정, 행복도, 목표 달성도, 친밀도는 부장님만 보신다. 규칙은 stats.ts ──
// 원본은 저장 공간 stats/all, 변동 기록은 statlog/. 기획팀 세션의 장치만 읽고 쓴다. 과장과 직원에게 숫자를 돌려주지 않는다.
// 처음 한 번, 저장소에 있던 company/stats.json, relations.json, stat-log.md를 저장 공간으로 옮기고 지운다
let statsCache: Stats | null = null
let statsChain: Promise<unknown> = Promise.resolve()
let statRows: LogRow[] = [] // 최근 변동 기록(기획팀 세션 옆 창에서 부장님이 보신다)
const OLD_STATS = ['company/stats.json', 'company/relations.json', 'company/stat-log.md']

function statsLocked<T>(fn: () => Promise<T>): Promise<T> {
  const run = statsChain.then(fn, fn)
  statsChain = run.catch(() => undefined)
  return run
}

async function rosterNames($: EngineInterface, r: string): Promise<string[]> {
  const ro = await readJson<{ members?: { name?: string }[] }>($, `${r}/company/roster.json`, {})
  return (ro.members ?? []).map(m => String(m.name ?? '')).filter(Boolean)
}

async function loadStats($: EngineInterface, r: string): Promise<Stats> {
  if (statsCache) return statsCache
  const slug = await slugOf($, r)
  if (!slug) throw new Error('상황판 없음')
  const got = await dbCall($, 'db_get', { slug, path: STATS_DOC })
  let s: Stats
  let moved = false
  if (/"exists"\s*:\s*true/.test(got)) {
    const m = /<untrusted-document-([0-9a-f]+)>\s*\n([^\n]*)\n/.exec(got)
    const n = normStats(m ? (JSON.parse(m[2]!) as unknown) : null)
    if (!n) throw new Error('수치 문서가 깨짐') // 덮어쓰지 않는다
    s = n
  } else {
    const old = await readJson<{ people?: Stats['people'] }>($, `${r}/company/stats.json`, {})
    const rel = await readJson<{ pairs?: Record<string, number> }>($, `${r}/company/relations.json`, {})
    s = { updated: '', people: old.people ?? {}, pairs: rel.pairs ?? {} }
    ensurePeople(s, await rosterNames($, r))
    await saveStats($, r, s, parseOldLog((await readText($, `${r}/company/stat-log.md`)) ?? ''))
    moved = true
  }
  if (!moved && ensurePeople(s, await rosterNames($, r))) await saveStats($, r, s, [])
  statsCache = s
  if (moved) {
    for (const f of OLD_STATS) {
      try {
        if (await $.fs.exists(`${r}/${f}`)) await $.fs.remove(`${r}/${f}`)
      } catch {
        $.ui.log(`${f}를 지우지 못했습니다.`)
      }
    }
    // 예전 상황판 자료에 남은 수치도 뺀다(다음 게시부터 상황판 자료에 수치가 없다)
    try {
      const dpath = `${r}/dashboard/data.json`
      const d = await readJson<Record<string, unknown> | null>($, dpath, null)
      if (d && ('pairs' in d || 'statLog' in d || (Array.isArray(d.members) && d.members.some(m => m && typeof m === 'object' && 'stat' in m)))) {
        delete d.pairs
        delete d.statLog
        for (const m of Array.isArray(d.members) ? d.members : []) if (m && typeof m === 'object') delete (m as Record<string, unknown>).stat
        await $.fs.write(dpath, `${JSON.stringify(d, null, 2)}\n`)
      }
    } catch {
      $.ui.log('상황판 자료에서 예전 수치를 빼지 못했습니다.')
    }
  } else {
    try {
      const docs = docsOf(await dbCall($, 'db_query', { slug, collection: STATLOG, orderBy: { field: 'at', direction: 'desc' }, limit: 100 }))
      statRows = docs.map(d => d.data as unknown as LogRow).reverse()
    } catch {
      // 옆 창의 변동 기록만 비어 보인다
    }
  }
  return s
}

// 수치를 저장 공간에 쓰고 변동 기록을 더한다. 쓰기가 끝나야 장치의 수치도 바꾼다
async function saveStats($: EngineInterface, r: string, s: Stats, rows: LogRow[]) {
  const slug = await slugOf($, r)
  if (!slug) throw new Error('상황판 없음')
  s.updated = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19).replace('T', ' ')
  const at = Date.now()
  for (let i = 0; i < rows.length; i += 50) {
    const ops = rows.slice(i, i + 50).map((row, j) => ({ op: 'set', path: logId(at, i + j), data: { ...row, at: at + i + j } }))
    await dbCall($, 'db_write', { slug, ops })
  }
  await dbSet($, slug, STATS_DOC, s as unknown as Record<string, unknown>)
  statsCache = s
  statRows = [...statRows, ...rows].slice(-200)
}

// 과장이 있었던 일을 알리면 장치가 기준표대로 수치를 바꾼다. 답에 숫자는 없다
async function eventRun($: EngineInterface, agentId: string | undefined, input: Record<string, unknown>): Promise<string> {
  if ((await whoOf($, agentId)).kind !== 'lead' || agentId !== undefined) return '있었던 일은 과장이 알립니다.'
  const r = await getRoot($)
  const nm = (x: unknown) => String(x ?? '').trim().split(/\s+/).pop() ?? ''
  const e: Event = {
    kind: String(input.kind ?? '').trim(),
    who: nm(input.who),
    ...(input.other !== undefined && String(input.other).trim() ? { other: nm(input.other) } : {}),
    ...(input.rate !== undefined ? { rate: Number(input.rate) } : {}),
    ...(input.grade !== undefined ? { grade: String(input.grade) } : {}),
    ...(input.goal !== undefined ? { goal: String(input.goal) } : {}),
    ...(input.criteria !== undefined ? { criteria: String(input.criteria) } : {}),
    why: String(input.why ?? ''),
  }
  const project = await nowProject($, r)
  if (project) e.project = project
  try {
    return await statsLocked(async () => {
      const s = JSON.parse(JSON.stringify(await loadStats($, r))) as Stats
      const res = applyEvent(s, e, kstNow().slice(0, 10))
      if ('error' in res) return res.error
      await saveStats($, r, s, res.rows)
      return '알렸습니다.'
    })
  } catch {
    return '지금은 알리지 못했습니다. 잠시 뒤 다시 알리십시오.'
  }
}

// ── 부장님 말씀과 부장실 호출(부장 지시, 2026-12-06). 규칙은 talk.ts 에 있다 ──
// 상황판 부장실 화면에서 부장님이 하신 말씀은 저장 공간 bosstalk/ 에 state '대기'로 남는다.
// 기획팀 세션의 장치가 채팅과 같은 간격으로 살펴, 그때 부장실에 있는 사람(귓속말은 고른 사람)에게 바로 전하고 대화 기록에 남긴 뒤
// state를 '전함'(들은 사람 heard)이나 '못 전함'(이유 why)으로 고친다. 세션이 꺼져 있던 동안의 말씀은 켜진 뒤에 전한다.
// 저장 공간을 살피는 일(채팅, 부장님 말씀)이 걸려 서 버리지 않게 지킨다(부장 지시, 2026-12-06). 규칙은 watch.ts
// 거듭 실패하면 이 세션의 과장에게 알린다
const chatWatch = watchOf('회사 채팅 살피기')
const bossWatch = watchOf('부장님 말씀 살피기')
const watchEnv = ($: EngineInterface): WatchEnv => ({
  now: () => Date.now(),
  failed: w => $.ui.log(`${w.name}가 실패했습니다(${w.fails}번째). 오류: ${w.last}`),
  tell: w => {
    const text = `[장치 알림] ${w.name}가 ${w.fails}번 거듭 실패했습니다. 그동안 채팅이나 부장님 말씀이 늦게 전해질 수 있습니다. 부장님께 보고하고 시스템구축팀에 알려 주십시오. 마지막 오류: ${w.last}`
    void Promise.resolve($.prompt.submit({ text, wait: false } as never)).catch(() => undefined)
  },
})

async function pollBoss($: EngineInterface) {
  if (ROLE !== 'lead') return
  await runWatched(bossWatch, () => pollBossOnce($), watchEnv($))
}
async function pollBossOnce($: EngineInterface) {
  {
    const r = await getRoot($)
    const slug = await slugOf($, r)
    if (!slug) return
    const got = docsOf(await dbCall($, 'db_query', { slug, collection: BOSS_TALK, where: [{ field: 'state', op: '==', value: '대기' }], limit: 50 }))
    const list = got.filter(d => typeof d.data.at === 'number' && typeof d.data.text === 'string').sort((a, b) => Number(a.data.at) - Number(b.data.at))
    for (const d of list) {
      const say = d.data as unknown as BossSay
      const path = d.id.includes('/') ? d.id : `${BOSS_TALK}/${d.id}`
      const to = Array.isArray(say.to) ? say.to.map(String).filter(Boolean) : []
      const people = await loadPeople($, r)
      const h = bossHearers(people, to)
      const done = kstNow()
      if ('error' in h) {
        await dbCall($, 'db_write', { slug, ops: [{ op: 'set', path, data: { ...d.data, state: '못 전함', why: h.error, done }, ...(d.version ? { ifVersion: d.version } : {}) }] })
        continue
      }
      const whisper = to.length > 0
      const t = typeof say.t === 'string' && /^\d{2}:\d{2}/.test(say.t) ? say.t : new Date(say.at + 9 * 3600e3).toISOString().slice(11, 19)
      const line: TalkLine = { t, kind: '말', room: '부장실', from: plabel(BOSS), to: h.list.map(plabel), whisper, urgent: true, text: String(say.text).slice(0, 2000) }
      // 먼저 '전함'으로 고친다(두 번 전하지 않게). 고치지 못하면 전하지 않고 다음에 다시 살핀다
      await dbCall($, 'db_write', { slug, ops: [{ op: 'set', path, data: { ...d.data, state: '전함', heard: line.to, done }, ...(d.version ? { ifVersion: d.version } : {}) }] })
      recordTalk($, r, line)
      for (const p of h.list) {
        try {
          await deliver($, r, p, [line], [], true)
        } catch {
          $.ui.log(`${p.name}에게 부장님 말씀을 전하지 못했습니다.`)
        }
      }
    }
  }
}

// 부장실로 가기와 돌아가기: 상태 파일과 저장 공간 status/<아이디>를 함께 고친다(화면에서 바로 걸어간다)
// 일하는 중에 불렸으면 바로 오되, 가기 전에 작업 폴더와 기억 노트에 멈춘 자리를 자세히 적게 한다(부장 지시, 2026-12-06: "그정도는 기다리도록 하지").
// 처음 가려 하면 장치가 적을 것을 알리고, 그 뒤 노트(업무 중이면 작업 폴더도)를 고친 다음에야 보낸다.
const goAsked = new Map<string, number>() // 사람(노트 열쇠) → 적으라고 알린 때(노트 장치의 순번)
const GO_NOTE =
  '[부장실 호출] 부장님이 부르셨습니다. 하던 일을 여기서 멈추고, 가기 전에 아래 두 가지만 하십시오(작업 단위를 끝까지 마치지 않습니다).\n' +
  '1. 작업 폴더: 하던 파일에 멈춘 자리를 남긴다. 어디까지 했는지, 남은 일, 다음에 할 일.\n' +
  "2. 기억 노트: '진행 중인 일'에 시각과 함께 자세히 적는다. 하던 일, 어디까지 했는지, 그동안 정한 것과 이유, 다음에 할 일, 부장님 호출로 멈췄다는 것. 다른 에이전트가 이 노트만 읽고도 이어 갈 수 있게 적는다.\n" +
  '마치면 go 도구(where: 부장실)를 다시 부르십시오. 과장에게서 받은 일이었으면 부장실에 간 뒤 마지막 답에 "부장님 호출로 부장실에 갔습니다. ○○까지 했습니다."라고 적습니다.'
async function goRun($: EngineInterface, agentId: string | undefined, input: Record<string, unknown>): Promise<string> {
  const r = await getRoot($)
  const sp = await speakerOf($, r, agentId)
  if (typeof sp === 'string') return sp
  const { me } = sp
  const where = String(input.where ?? '').trim()
  const path = `${r}/company/status/${me.name}.json`
  const cur = await readJson<StatusFile>($, path, { state: '대기' } as StatusFile)
  const now = kstNow()
  const res = goStatus(cur, where, now)
  if ('error' in res) return res.error
  const working = where === '부장실' && !!cur.state && cur.state !== '대기' && cur.state !== '부장실 대기'
  const n = await noteWho($, r, await whoOf($, agentId), agentId)
  if (working && n) {
    const mind = mindOf(n.key)
    const asked = goAsked.get(n.key)
    if (asked === undefined) {
      goAsked.set(n.key, seq)
      return GO_NOTE
    }
    const project = await nowProject($, r)
    const missing = [...(mind.noteAt <= asked ? ['기억 노트'] : []), ...(project && mind.workAt <= asked ? ['작업 폴더'] : [])]
    if (missing.length) return `아직 ${missing.join('와 ')}에 멈춘 자리를 적지 않았습니다.\n${GO_NOTE}`
  }
  if (n) goAsked.delete(n.key)
  await $.fs.write(path, `${JSON.stringify({ name: me.name, ...res.next }, null, 2)}\n`)
  try {
    const slug = await slugOf($, r)
    if (slug) await dbSet($, slug, `status/${me.id}`, { state: res.next.state, task: res.next.task ?? '', updated: now, at: `${now}:${new Date(Date.now() + 9 * 3600e3).toISOString().slice(17, 19)}` })
  } catch {
    $.ui.log(`${me.name}의 자리를 상황판에 바로 옮기지 못했습니다. 다음 게시 때 옮겨집니다.`)
  }
  const people = await loadPeople($, r)
  const here = people.find(p => p.id === me.id)
  const others = here ? people.filter(p => p.room === here.room && p.id !== me.id).map(plabel) : []
  // 직원이 돌아가면 과장에게 알린다. 맡긴 일을 이으려면 과장이 같은 에이전트를 다시 부른다(직원이 혼자 이으면 보고가 과장에게 가지 않는다)
  if (where === '돌아가기' && !me.lead) {
    const back = res.next.state && res.next.state !== '대기' ? `${res.next.state}${res.next.task ? ` · ${res.next.task}` : ''}` : '대기'
    const text = `[장치 알림] ${plabel(me)}이(가) 부장님 호출을 마치고 부장실에서 돌아왔습니다(지금: ${back}). 맡긴 일이 있었으면 같은 직원 에이전트를 다시 불러 이어서 맡기십시오. 멈춘 자리는 그 직원의 작업 폴더와 기억 노트에 있습니다.`
    void Promise.resolve($.prompt.submit({ text, wait: false } as never)).catch(() => $.ui.log(`과장에게 ${me.name}이(가) 돌아왔다고 알리지 못했습니다.`))
  }
  return `${res.text} 지금 ${here?.room ?? '?'}에 있습니다. 같은 방: ${others.length ? others.join(', ') : '없음'}.` +
    (where === '부장실'
      ? ' 부장님 말씀은 장치가 바로 전합니다. 말씀드릴 것은 talk 도구로 합니다. 부장님이 가도 된다고 하시면 go 도구(where: 돌아가기)로 돌아갑니다.'
      : me.lead ? '' : ' 과장에게 돌아왔다고 알렸습니다. 맡은 일은 과장이 다시 부를 때 잇습니다. 지금 차례는 여기서 끝냅니다.')
}

// ── 회사 채팅(부장 지시, 2026-12-06). 규칙과 저장 공간 형식은 chat.ts 에 있다 ──
// 모든 메시지는 상황판 저장 공간 chat/ 에 모인다. 이 세션의 장치는 정한 간격마다 저장 공간을 살펴
// 자기 팀 사람(기획팀 세션은 기획팀, 시스템구축팀 세션은 시스템구축팀)이 받을 새 메시지를 바로 전한다.
// 일하는 사람, 쉬는 사람 모두 같다: 쉬는 직원은 장치가 불러 보여 주고(그 차례의 마지막 답은 장치가 거둔다),
// 일하는 직원은 다음 도구 작업 때 받는다. 과장(메인)에게는 지금 차례에 넣고, 쉬고 있으면 새 차례를 연다.
// 받은 사람의 읽음 기록(chatread/)은 전한 때로 고친다. 부장은 상황판에서 보고 쓴다.
const CHAT_DIR = 'system/채팅기록' // 장치만 쓴다. 저장소에 올리지 않는다(어디까지 받았는지만 적는다)
const MY_TEAM: Team = ROLE === 'system' ? 'system' : 'story'
const rosters: Rosters = {}
let teamSent = '' // 저장 공간에 마지막으로 쓴 우리 팀 명단
// 전한 메시지(받는 사람 아이디|메시지 at|보낸 사람 아이디 → at). 걸렸던 앞 차례와 다시 전하기에서 두 번 전하지 않게
const chatSent = new Map<string, number>()
let chatRetryFrom = Infinity // 전하지 못한 메시지 가운데 가장 이른 at. 다음 차례에 거기서부터 다시 살핀다
let catchUp: { until: number; reads: Map<string, Record<string, number>> } | null = null // 처음 켤 때 따라잡을 메시지(until까지는 읽음 기록으로 가린다)
export const CATCH_UP_MS = 24 * 3600e3
let aliveSent = 0 // 이 팀 세션이 깨어 있다고 저장 공간에 마지막으로 적은 때(상황판이 잠든 세션을 깨울 때 본다)
export const ALIVE_MS = 60 * 1000
let roomsBuilt = false // 이 세션에서 방 요약을 모두 다시 만들었는가
const DB = 'mcp__claude-artifacts__'

// 장치가 저장 공간 도구를 부른다(차단 검사를 건너뛰는 장치 호출)
async function dbCall($: EngineInterface, tool: string, input: Record<string, unknown>): Promise<string> {
  const name = `${DB}${tool}`
  devicePass(callKey(name, input))
  const ran = (await $.tool.call({ tool: name, ...input } as never)) as { text?: unknown; deny?: string; isError?: boolean }
  if (ran.deny || ran.isError) throw new Error(String(ran.deny ?? ran.text ?? '저장 공간 오류'))
  return String(ran.text ?? '')
}

// 저장 공간 도구의 답에서 문서들(한 줄에 하나)을 꺼낸다
function docsOf(text: string): { id: string; data: Record<string, unknown>; version: number }[] {
  const m = /<untrusted-document-([0-9a-f]+)>\s*\n([\s\S]*?)\n<\/untrusted-document-\1>/.exec(text)
  if (!m) return []
  const out: { id: string; data: Record<string, unknown>; version: number }[] = []
  for (const line of m[2]!.split('\n')) {
    try {
      const o = JSON.parse(line) as { id?: unknown; data?: unknown; version?: unknown }
      if (o && typeof o.id === 'string' && o.data && typeof o.data === 'object') out.push({ id: o.id, data: o.data as Record<string, unknown>, version: Number(o.version) || 0 })
    } catch {
      // 깨진 줄은 건너뛴다
    }
  }
  return out
}

async function slugOf($: EngineInterface, r: string): Promise<string | null> {
  return (await readJson<{ slug?: string }>($, `${r}/company/dashboard.json`, {})).slug ?? null
}

// 우리 팀 명단(채팅용). 기획팀은 company/roster.json, 시스템구축팀은 systeam.ts
async function myRoster($: EngineInterface, r: string): Promise<ChatMember[]> {
  if (ROLE === 'system') {
    return [
      { id: SYS_LEAD.id, name: SYS_LEAD.name, rank: SYS_LEAD.rank, lead: true },
      ...SYS_STAFF.map(m => ({ id: m.id, name: m.name, rank: m.rank, lead: false, agent: m.agent })),
    ]
  }
  const roster = await readJson<{ members: (Member & { dept?: string })[] }>($, `${r}/company/roster.json`, { members: [] })
  return roster.members.map(m => ({ id: m.id, name: m.name, rank: m.rank, lead: !m.agent, ...(m.agent ? { agent: m.agent } : {}), ...(m.dept ? { dept: m.dept } : {}) }))
}

// 명단을 새로 맞춘다: 우리 팀은 파일에서 읽어 저장 공간에 쓰고(바뀌었을 때만), 다른 팀은 저장 공간에서 읽는다
async function syncRosters($: EngineInterface, r: string, slug: string) {
  const mine = await myRoster($, r)
  rosters[MY_TEAM] = mine
  const json = JSON.stringify(mine)
  // alive: 이 팀 세션이 깨어 있어 채팅을 살피고 있다는 표시(밀리초). 상황판은 이것이 오래되면 세션이 잠든 것으로 보고 깨운다
  if (json !== teamSent || Date.now() - aliveSent >= ALIVE_MS) {
    const alive = Date.now()
    await dbSet($, slug, `${CHAT_TEAM}/${MY_TEAM}`, { team: MY_TEAM, updated: kstNow(), alive, members: mine })
    teamSent = json
    aliveSent = alive
  }
  for (const d of docsOf(await dbCall($, 'db_list', { slug, collection: CHAT_TEAM }))) {
    const team = d.id.split('/').pop() as Team
    if (team !== MY_TEAM && TEAMS.includes(team) && Array.isArray(d.data.members)) rosters[team] = d.data.members as ChatMember[]
  }
}

// 채팅 도구를 부른 사람
async function chatMe($: EngineInterface, agentId: string | undefined): Promise<ChatMember | string> {
  const who = await whoOf($, agentId)
  const r = await getRoot($)
  const mine = rosters[MY_TEAM] ?? (await myRoster($, r))
  if (who.kind === 'lead') return mine.find(m => m.lead) ?? '명단에 과장이 없습니다.'
  if (who.kind === 'staff' || who.kind === 'sys') return mine.find(m => m.id === who.id) ?? '명단에 없는 사람은 채팅할 수 없습니다.'
  return '채팅은 회사 사람만 합니다.'
}

// 읽음 기록을 고친다(그 사람의 방마다 마지막으로 읽은 때)
async function markRead($: EngineInterface, slug: string, id: string, upto: Record<string, number>) {
  const path = `${CHAT_READ}/${id}`
  const cur = (await dbData($, slug, path)) as { rooms?: Record<string, number> } | null
  const rooms = { ...(cur?.rooms ?? {}) }
  let changed = false
  for (const [room, at] of Object.entries(upto)) {
    if ((rooms[room] ?? 0) < at) {
      rooms[room] = at
      changed = true
    }
  }
  if (changed) await dbSet($, slug, path, { rooms })
}

// 받은 메시지를 한 사람에게 전한다. 돌려주는 약속은 실제로 전해졌을 때 끝난다(그때 읽음으로 바꾼다)
// 과장(메인)은 일하는 중이면 지금 차례의 다음 걸음에, 쉬고 있으면 새 차례로 들어간다. 들어갈 때까지 기다리면 살피는 일이 막히므로
// 과장에게 가는 것은 { later }로 돌려주고, 살피는 쪽이 기다리지 않고 들어간 뒤에 읽음으로 바꾼다
async function chatDeliver($: EngineInterface, to: ChatMember, msgs: ChatMsg[]): Promise<{ later?: Promise<unknown> }> {
  const text = chatDelivery(msgs, to, rosters)
  if (to.lead) return { later: Promise.resolve($.prompt.submit({ text, wait: false } as never)) }
  if (!to.agent) throw new Error('받을 사람이 없음')
  const a = await agentOf($, to.agent)
  if (!a) {
    const ran = await $.agent.spawn({ prompt: text, subagentType: to.agent, description: `채팅 · ${to.name}` })
    if (!('agentId' in ran) || !ran.agentId) throw new Error('부르지 못함')
    chatRuns.add(ran.agentId)
    return {}
  }
  // 쉬고 있으면 장치가 부른 차례라 마지막 답을 거둔다. 일하는 중이면 다음 도구 작업 때 받고, 보고는 그대로 과장에게 간다
  if (!a.busy) chatRuns.add(a.id)
  await $.session.send({ to: { agentId: a.id }, text })
  return {}
}

const lastFile = (r: string) => `${r}/${CHAT_DIR}/${ROLE}.받음`

// 방 요약을 원래 메시지로 다시 계산해 쓴다(rooms를 비우면 저장 공간에 있는 모든 방)
async function refreshRooms($: EngineInterface, slug: string, rooms?: Set<string>) {
  const read = async (where?: unknown[]) => {
    const out: ChatMsg[] = []
    let cursor: string | null = null
    for (let i = 0; i < 100; i++) {
      const text = await dbCall($, 'db_query', { slug, collection: CHAT, ...(where ? { where } : {}), limit: 1000, ...(cursor ? { cursor } : {}) })
      for (const d of docsOf(text)) if (typeof d.data.at === 'number') out.push(d.data as unknown as ChatMsg)
      cursor = nextCursorOf(text)
      if (!cursor) break
    }
    return out
  }
  const byRoom = new Map<string, ChatMsg[]>()
  if (rooms) for (const room of rooms) byRoom.set(room, await read([{ field: 'room', op: '==', value: room }]))
  else for (const m of await read()) byRoom.set(m.room, [...(byRoom.get(m.room) ?? []), m])
  if (!byRoom.size) return
  // 이미 있는 요약 문서는 지금 판 번호(ifVersion)를 함께 보내야 고쳐 쓸 수 있다. 빠뜨리면 저장 공간이 거절한다
  // (2026-12-06: 판 번호 없이 보내 요약이 처음 한 번만 만들어지고, 세션이 켜질 때 다시 만들기가 거절되어 채팅을 전하지 못했다)
  const versions = new Map<string, number>()
  let cursor: string | null = null
  for (let i = 0; i < 100; i++) {
    const text = await dbCall($, 'db_list', { slug, collection: CHAT_ROOM, limit: 1000, ...(cursor ? { cursor } : {}) })
    for (const d of docsOf(text)) versions.set(d.id.includes('/') ? d.id : `${CHAT_ROOM}/${d.id}`, d.version)
    cursor = nextCursorOf(text)
    if (!cursor) break
  }
  const at = kstNow()
  const ops = [...byRoom].map(([room, msgs]) => {
    const path = `${CHAT_ROOM}/${roomDocId(room)}`
    const version = versions.get(path) ?? 0
    return { op: 'set', path, data: summarizeRoom(room, msgs, rosters, at), ...(version > 0 ? { ifVersion: version } : {}) }
  })
  for (let i = 0; i < ops.length; i += 50) await dbCall($, 'db_write', { slug, ops: ops.slice(i, i + 50) })
}

// 저장 공간을 살펴 새 메시지를 전한다(걸리면 STUCK_MS 뒤 버리고 새로 살핀다)
async function pollChat($: EngineInterface) {
  await runWatched(chatWatch, () => pollChatOnce($), watchEnv($))
}
const sentKey = (p: ChatMember, m: ChatMsg) => `${p.id}|${m.at}|${m.from}`
async function pollChatOnce($: EngineInterface) {
  {
    const r = await getRoot($)
    const slug = await slugOf($, r)
    if (!slug) return
    await syncRosters($, r, slug)
    // 세션마다 처음 한 번은 방 요약을 모두 다시 만든다(꺼져 있던 동안 상황판에서 부장님이 보낸 말, 보관으로 지운 말)
    // 요약을 만들지 못해도 채팅 전하기는 멈추지 않는다. 다음 차례에 다시 만든다
    if (!roomsBuilt) {
      await refreshRooms($, slug).then(
        () => void (roomsBuilt = true),
        err => $.ui.log(`채팅 방 요약을 모두 다시 만들지 못했습니다. 다음 차례에 다시 만듭니다. 오류: ${String((err as Error)?.message ?? err).slice(0, 300)}`),
      )
    }
    let saved0 = Number((await readText($, lastFile(r)))?.trim() ?? NaN)
    if (!Number.isFinite(saved0)) {
      // 처음 켤 때(새 컨테이너라 받은 곳 파일이 없을 때): 잠든 동안 온 메시지를 놓치지 않게, 최근 하루 치 가운데
      // 그 사람이 아직 읽지 않은 것만 전한다(읽음 기록으로 가린다. 읽음 기록이 없는 사람에게는 지난 메시지를 전하지 않는다)
      const until = Date.now()
      const reads = new Map<string, Record<string, number>>()
      for (const p of rosters[MY_TEAM] ?? []) {
        const cur = (await dbData($, slug, `${CHAT_READ}/${p.id}`)) as { rooms?: Record<string, number> } | null
        if (cur?.rooms) reads.set(p.id, cur.rooms)
      }
      catchUp = { until, reads }
      saved0 = until - CATCH_UP_MS
      await $.fs.write(lastFile(r), `${saved0}\n`)
    }
    // 전하지 못한 메시지가 있으면 거기서부터 다시 살핀다(이미 전한 것은 chatSent로 거른다)
    const saved = Math.min(saved0, chatRetryFrom - 1)
    chatRetryFrom = Infinity
    const got = docsOf(await dbCall($, 'db_query', { slug, collection: CHAT, where: [{ field: 'at', op: '>', value: saved }], orderBy: 'at', limit: 100 }))
    const msgs = got.map(d => d.data as unknown as ChatMsg).filter(m => typeof m.at === 'number').sort((a, b) => a.at - b.at)
    if (!msgs.length) {
      // 따라잡을 것이 없으면 받은 곳을 켠 때로 옮긴다(하루 치를 거듭 살피지 않게)
      if (catchUp && saved < catchUp.until) await $.fs.write(lastFile(r), `${catchUp.until}\n`)
      return
    }
    // 새 메시지가 들어온 방의 요약을 다시 계산한다(전하기보다 먼저: 상황판 목록과 안 읽은 수)
    await refreshRooms($, slug, new Set(msgs.map(m => m.room))).catch(() => $.ui.log('채팅 방 요약을 고치지 못했습니다.'))
    const mine = rosters[MY_TEAM] ?? []
    // 읽음은 실제로 전해졌을 때만 고친다(부장 지시, 2026-12-06: 전하기를 시도만 하고 읽음으로 바꾸지 않는다)
    const failed = (p: ChatMember, list: ChatMsg[]) => {
      for (const m of list) chatSent.delete(sentKey(p, m))
      chatRetryFrom = Math.min(chatRetryFrom, list[0]!.at)
      $.ui.log(`${p.name}에게 채팅을 전하지 못했습니다. 다음 차례에 다시 전합니다.`)
    }
    for (const p of mine) {
      const rd = catchUp?.reads.get(p.id)
      const list = msgs.filter(m => receives(m, p.id) && !chatSent.has(sentKey(p, m)) && !(catchUp && m.at <= catchUp.until && !(rd && m.at > (rd[m.room] ?? 0))))
      if (!list.length) continue
      for (const m of list) chatSent.set(sentKey(p, m), m.at)
      const upto: Record<string, number> = {}
      for (const m of list) upto[m.room] = Math.max(upto[m.room] ?? 0, m.at)
      try {
        const got = await chatDeliver($, p, list)
        if (got.later) {
          void got.later.then(
            () => markRead($, slug, p.id, upto).catch(() => undefined),
            () => failed(p, list),
          )
        } else await markRead($, slug, p.id, upto).catch(() => undefined)
      } catch {
        failed(p, list)
      }
    }
    await $.fs.write(lastFile(r), `${msgs[msgs.length - 1]!.at}\n`)
    // 오래된 전한 기록은 버린다(하루)
    const old = Date.now() - 24 * 3600e3
    for (const [k, at] of chatSent) if (at < old) chatSent.delete(k)
    if (msgs.length >= 100) chatWatch.again = true
  }
}

// 보내기
async function chatSendRun($: EngineInterface, agentId: string | undefined, input: Record<string, unknown>): Promise<string> {
  const me = await chatMe($, agentId)
  if (typeof me === 'string') return me
  const text = String(input.text ?? '').trim()
  if (!text) return '보낼 말(text)을 적으십시오.'
  if (text.length > CHAT_MAX) return `한 메시지는 ${CHAT_MAX}자까지입니다. 나눠 보내십시오.`
  const r = await getRoot($)
  const slug = await slugOf($, r)
  if (!slug) return '상황판 저장 공간을 찾지 못해 보내지 못했습니다.'
  if (!rosters.story || !rosters.system) await syncRosters($, r, slug)
  const where = resolveTo(String(input.to ?? ''), me, rosters)
  if ('error' in where) return where.error
  const msg = makeMsg(me, where.room, text, Date.now(), rosters)
  await dbCall($, 'db_write', { slug, ops: [{ op: 'set', path: msg.path, data: msg.data }] })
  void markRead($, slug, me.id, { [where.room]: msg.data.at }).catch(() => {})
  void pollChat($)
  const all = everyone(rosters)
  const got = msg.data.members.filter(id => id !== me.id).map(id => all.find(m => m.id === id)).map(m => (m ? chatLabel(m) : '?'))
  return `${roomName(where.room, me.id, rosters)}에 보냈습니다(${msg.data.t.slice(0, 5)}). 받는 사람: ${got.join(', ') || '없음'}`
}

// 채팅 목록과 지난 대화 보기
async function chatReadRun($: EngineInterface, agentId: string | undefined, input: Record<string, unknown>): Promise<string> {
  const me = await chatMe($, agentId)
  if (typeof me === 'string') return me
  const r = await getRoot($)
  const slug = await slugOf($, r)
  if (!slug) return '상황판 저장 공간을 찾지 못했습니다.'
  await syncRosters($, r, slug)
  // 누구 핸드폰인가(남의 핸드폰은 시스템구축팀 과장이 부장 허가를 받았을 때만 차단 장치를 지나 여기까지 온다)
  const ofRaw = typeof input.of === 'string' ? input.of.trim() : ''
  const viewer = ofRaw ? findPerson(ofRaw, rosters) : me
  if (!viewer) return `'${ofRaw}'라는 사람이 없습니다.`
  const own = viewer.id === me.id
  const reads = ((await dbData($, slug, `${CHAT_READ}/${viewer.id}`)) as { rooms?: Record<string, number> } | null)?.rooms ?? {}
  const roomRaw = typeof input.room === 'string' ? input.room.trim() : ''
  if (!roomRaw) {
    const got = docsOf(await dbCall($, 'db_query', { slug, collection: CHAT, where: [{ field: 'members', op: 'array-contains', value: viewer.id }], limit: 1000 }))
    const msgs = got.map(d => d.data as unknown as ChatMsg).filter(m => typeof m.at === 'number')
    const rooms = new Set<string>(groupsOf(viewer.id, rosters))
    for (const m of msgs) rooms.add(m.room)
    const last = (room: string) => msgs.filter(m => m.room === room).sort((a, b) => b.at - a.at)[0]
    const lines = [...rooms]
      .sort((a, b) => (last(b)?.at ?? 0) - (last(a)?.at ?? 0))
      .map(room => listLine(room, last(room), msgs.filter(m => m.room === room && m.from !== viewer.id && m.at > (reads[room] ?? 0)).length, viewer.id, rosters))
    return [`${chatLabel(viewer)}의 채팅 목록`, ...lines, '(지난 대화는 room에 단톡방 이름이나 상대 이름을 적어 봅니다.)'].join('\n')
  }
  let room: string
  if (roomRaw.startsWith('dm:') || roomRaw === 'story' || roomRaw === 'system') room = roomRaw
  else {
    const w = resolveTo(roomRaw, viewer, rosters)
    if ('error' in w) return w.error
    room = w.room
  }
  const pair: string[] = dmPair(room) ?? []
  const member = isDm(room) ? pair.includes(viewer.id) : roomMembers(room, rosters).includes(viewer.id)
  if (!member && !(ROLE === 'system' && me.lead)) return '들어 있지 않은 채팅방은 볼 수 없습니다.'
  const n = Math.max(1, Math.min(100, Number(input.count) || 20))
  const got = docsOf(await dbCall($, 'db_query', { slug, collection: CHAT, where: [{ field: 'room', op: '==', value: room }], limit: 1000 }))
  const msgs = got.map(d => d.data as unknown as ChatMsg).filter(m => typeof m.at === 'number').sort((a, b) => a.at - b.at).slice(-n)
  if (own && msgs.length) void markRead($, slug, me.id, { [room]: msgs[msgs.length - 1]!.at }).catch(() => {})
  return [`${roomName(room, viewer.id, rosters)} · 최근 ${msgs.length}건${own ? '' : ` · ${chatLabel(viewer)}의 핸드폰(보기만)`}`, ...msgs.map(historyLine)].join('\n') || '아직 메시지가 없습니다.'
}

// ── 기록 보관(부장 승인, 2026-12-06). 규칙은 archive.ts 에 있다 ──
// 시스템구축팀 세션의 장치가 하루에 한 번(세션을 시작할 때) 오래된 채팅, 대화 기록, 팀 연락 기록, 시스템 기록을
// 저장소 system/보관/ 으로 옮긴다. 커밋해 시스템구축팀 브랜치에 올리고, 올라간 파일에 있는 것만 저장 공간에서 지운다.
const archiveMark = (r: string) => `${r}/${CHAT_DIR}/보관한날` // 장치만 쓴다. 저장소에 올리지 않는다
let archiveBusy = false

async function git($: EngineInterface, r: string, args: string[], timeoutMs = 60000) {
  return $.process.run(['git', ...args], { cwd: r, timeoutMs } as never)
}

// 한 모음의 문서 전부(여러 쪽으로 나눠 읽는다)
async function listAll($: EngineInterface, slug: string, collection: string): Promise<Doc[]> {
  const out: Doc[] = []
  let cursor: string | null = null
  for (let i = 0; i < 100; i++) {
    const text = await dbCall($, 'db_list', { slug, collection, limit: 1000, ...(cursor ? { cursor } : {}) })
    for (const d of docsOf(text)) out.push({ id: d.id, data: d.data })
    cursor = nextCursorOf(text)
    if (!cursor) break
  }
  return out
}

// 보고함에 올린다(작성자 시스템구축팀 과장)
async function sysReport($: EngineInterface, slug: string, key: string, title: string, body: string) {
  const at = kstNow()
  const id = `sys-${at.replace(/[-: ]/g, '').slice(0, 12)}-${key}`
  await dbSet($, slug, `reports/${id}`, { title, author: '시스템구축팀 과장', at, body, read: false })
}

async function archiveRun($: EngineInterface, force = false): Promise<string> {
  if (ROLE !== 'system') return '기록 보관은 시스템구축팀 세션의 장치만 합니다.'
  if (archiveBusy) return '기록 보관이 이미 돌고 있습니다.'
  archiveBusy = true
  try {
    const r = await getRoot($)
    const slug = await slugOf($, r)
    if (!slug) return '상황판 저장 공간을 찾지 못했습니다.'
    const today = cutoffDay(Date.now(), 0)
    if (!force && (await readText($, archiveMark(r)))?.trim() === today) return '오늘은 이미 보관했습니다.'
    const res = await runArchive(
      {
        usage: async () => usageOf(await dbCall($, 'db_usage', { slug })),
        list: col => listAll($, slug, col),
        readFile: path => readText($, `${r}/${path}`),
        writeFile: (path, text) => $.fs.write(`${r}/${path}`, text),
        git: async args => {
          const o = await git($, r, args, args[0] === 'push' || args[0] === 'fetch' ? 180000 : 60000)
          return { exitCode: o.exitCode, stdout: o.stdout, stderr: o.stderr, truncated: o.isStdoutTruncated }
        },
        remove: async paths => {
          await dbCall($, 'db_write', { slug, ops: paths.map(path => ({ op: 'delete', path })) })
        },
        report: (key, title, body) => sysReport($, slug, key, title, body),
      },
      Date.now(),
    )
    if (res.removed) await refreshRooms($, slug).catch(() => $.ui.log('보관 뒤 채팅 방 요약을 고치지 못했습니다.'))
    if (res.done) await $.fs.write(archiveMark(r), `${today}\n`)
    return res.text
  } catch (err) {
    return `기록 보관이 중간에 멈췄습니다. 올라간 것이 확인되지 않은 기록은 저장 공간에서 지우지 않았습니다: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400)
  } finally {
    archiveBusy = false
  }
}

// ── 직원 에이전트 이어받기(부장 승인, 2026-12-06). 규칙과 안내문은 takeover.ts 에 있다 ──
// 같은 세션에서 같은 직원·같은 업무의 에이전트를 새로 띄우지 못하게 막고(SendMessage로 이어 부르게 한다),
// 새로 띄울 때 그 업무에 일한 흔적이 있으면 이어받기 안내를 붙이고 상태 파일 takeovers 에 남긴다.
const SPAWN_TOOLS = new Set(['Agent', 'Task'])

// 기획팀 직원 에이전트 종류면 명단의 그 직원. 시스템구축팀 사원과 명단에 없는 종류는 null
async function staffOfType($: EngineInterface, r: string, type: string): Promise<Member | null> {
  if (!type.startsWith('office:') || sysStaffOf(type)) return null
  const roster = await readJson<{ members: Member[] }>($, `${r}/company/roster.json`, { members: [] })
  return roster.members.find(m => m.agent === type) ?? null
}

const nowProject = async ($: EngineInterface, r: string) =>
  projectOf(await readJson<{ project?: unknown; meeting_project?: unknown }>($, `${r}/company/current.json`, {}))

// 지금 띄우는 중인 직원·업무(한 메시지에서 Agent 호출을 둘 낸 경우를 막는다). 장치 안에만 둔다
const inflight = new Inflight()

// Agent 호출 검사. 같은 직원·같은 업무 에이전트가 이 세션에 이미 있거나 지금 띄우는 중이면 막는 안내문(deny).
// 통과하면 그 자리에서 '띄우는 중'으로 표시하고 그 열쇠(key)를 돌려준다. 부른 쪽은 호출이 끝나면 반드시 지운다.
// 직원이 아니거나 업무가 없으면 key 는 null(표시하지 않음).
// 이 세션이 더는 모르는 에이전트(목록에 없음)는 이어 부를 수 없으므로 세지 않는다
async function spawnGate($: EngineInterface, r: string, type: string): Promise<{ deny: string } | { key: string | null }> {
  const m = await staffOfType($, r, type)
  if (!m) return { key: null }
  const project = await nowProject($, r)
  if (!project) return { key: null }
  const recs = await read($, spawns)
  if (recs.some(x => x.type === type && x.project === project)) {
    const alive = new Set((await $.agent.list()).map(a => a.id))
    const last = latestSpawn(recs, type, project, alive)
    if (last) return { deny: blockText(m.rank, m.name, project, last.agentId) }
  }
  const now = await $.clock.now()
  // 검사와 표시 사이에 기다림이 없어야 두 호출이 함께 지나가지 못한다
  const key = inflightKey(type, project)
  if (!inflight.hold(key, now)) return { deny: busyText(m.rank, m.name, project) }
  return { key }
}

// 이 업무에 그 직원이 일한 흔적: 작업 폴더의 파일 수, 회의록 가운데 자기 발언 파일(저장소 기준 경로)
async function tracesOf($: EngineInterface, r: string, project: string, name: string): Promise<{ work: number; minutes: string[] }> {
  const ls = async (dir: string) => {
    try {
      return (await $.fs.list(`${r}/${dir}`)).map(f => ({ name: String(f.name).split('/').pop() ?? '', kind: f.kind }))
    } catch {
      return [] // 폴더가 없으면 흔적 없음
    }
  }
  const count = async (dir: string, depth: number): Promise<number> => {
    let n = 0
    for (const f of await ls(dir)) {
      if (f.kind === 'file') n++
      else if (f.kind === 'dir' && depth > 0) n += await count(`${dir}/${f.name}`, depth - 1)
    }
    return n
  }
  const work = await count(`projects/${project}/work/${name}`, 3)
  const mdir = `projects/${project}/minutes`
  const minutes: string[] = []
  for (const f of await ls(mdir)) {
    if (f.kind === 'file' && isMyMinute(f.name, name)) minutes.push(`${mdir}/${f.name}`)
    else if (f.kind === 'dir') {
      for (const g of await ls(`${mdir}/${f.name}`)) if (g.kind === 'file' && isMyMinute(g.name, name)) minutes.push(`${mdir}/${f.name}/${g.name}`)
    }
  }
  return { work, minutes: minutes.sort() }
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
    // 지금 시각을 알려 주는 도구(직원, 과장, 시스템구축팀 과장 모두 쓴다)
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
    // 채팅 도구: 두 세션 모두(과장, 직원, 시스템구축팀 과장과 사원이 쓴다. 부장 지시, 2026-12-06)
    try {
      await $.tool.register({
        name: 'chat',
        description:
          '핸드폰 채팅으로 메시지를 보냅니다. 어느 방에 있든 보낼 수 있습니다. to에 단톡방 이름(\'스토리기획팀\', \'시스템구축팀\')이나 사람 이름(1:1)을 적습니다. ' +
          '단톡방에는 그 팀 사람과 부장님(비서가 있으면 비서)이 있습니다. 장치가 받는 사람에게 바로 전하고 모든 메시지를 원문 그대로 남깁니다(부장님이 보십니다). ' +
          '보낸 메시지는 고치거나 지울 수 없습니다. 누가 묻거나 말을 걸면 반드시 답하고, 무엇을 답할지는 직접 정합니다.',
        inputSchema: {
          type: 'object',
          properties: {
            to: { type: 'string', description: "단톡방 이름('스토리기획팀', '시스템구축팀')이나 사람 이름(1:1)" },
            text: { type: 'string', description: `보낼 말(${CHAT_MAX}자까지, 장치가 원문 그대로 전하고 남깁니다)` },
          },
          required: ['to', 'text'],
        },
        isDeferred: false,
      })
      await $.tool.register({
        name: 'chat_read',
        description:
          '내 핸드폰의 채팅을 봅니다. room을 비우면 채팅 목록(방마다 안 읽은 수, 마지막 메시지), room에 단톡방 이름이나 상대 이름을 적으면 그 방의 지난 대화(count건, 기본 20)를 봅니다. ' +
          '자기가 들어 있는 방만 볼 수 있습니다. 시스템구축팀 과장이 남의 채팅(of에 그 사람 이름, 또는 들어 있지 않은 방)을 볼 때는 볼 때마다 부장님 허가를 받습니다.',
        inputSchema: {
          type: 'object',
          properties: {
            room: { type: 'string', description: '단톡방 이름이나 상대 이름. 비우면 채팅 목록' },
            count: { type: 'number', description: '지난 대화를 몇 건 볼지(1~100, 기본 20)' },
            of: { type: 'string', description: '누구 핸드폰을 볼지(비우면 내 핸드폰. 남의 핸드폰은 시스템구축팀 과장이 부장님 허가를 받을 때만)' },
          },
        },
        isDeferred: false,
      })
    } catch {
      $.ui.log('채팅 도구를 등록하지 못했습니다.')
    }
    // 저장 공간을 살펴 새 채팅을 전한다
    try {
      $.clock.every(CHAT_POLL_MS, () => {
        void pollChat($)
        void pollBoss($)
      })
      void pollChat($)
      void pollBoss($)
    } catch {
      $.ui.log('채팅을 살피는 시계를 켜지 못했습니다.')
    }
    // 수치: 기획팀 세션이 켜질 때 저장 공간에서 읽는다(처음 한 번은 저장소의 예전 수치 파일을 옮기고 지운다)
    if (ROLE === 'lead') {
      void getRoot($)
        .then(r => statsLocked(() => loadStats($, r)))
        .catch(() => $.ui.log('수치를 불러오지 못했습니다. 다음에 다시 불러옵니다.'))
    }
    // 기록 보관: 시스템구축팀 세션에서 하루에 한 번
    if (ROLE === 'system') {
      void archiveRun($).then(
        t => {
          if (!/^(오늘은 이미|옮길 기록이 없습니다)/.test(t)) $.ui.log(t)
        },
        () => $.ui.log('기록 보관을 하지 못했습니다.'),
      )
    }
    // 대화 도구: 기획팀 세션에만(과장과 직원이 쓴다)
    if (ROLE === 'lead') {
      try {
        await $.tool.register({
          name: 'talk',
          description:
            '같은 방(회의실, 사무실, 탕비실, 부장실, 비서실)에 있는 사람들에게 말합니다. to에 이름을 적으면 그 사람들에게만 귓속말합니다(같은 방에 있어야 함). 부장실에서는 부장님도 들으시고, 부장님께만 드릴 말씀은 to에 \'부장님\'을 적습니다. ' +
            '장치가 바로 전하고 모든 말을 기록합니다(기록은 부장과 시스템구축팀 과장만 봅니다). 일하는 중인 사람에게 말을 걸면(귓속말, 그 사람 혼자 듣는 말, 그 사람을 부르는 말) 장치가 그 사람 대신 \'잠시만요.\'라고 답하고 바로 전하며, 그 사람은 하던 일을 작업 폴더와 기억 노트에 정리한 뒤 대답합니다. 말을 걸지 않은 같은 방 사람에게는 작업 단위를 마친 뒤 전해지고, 업무 관련이거나 급한 말이면 urgent를 true로 해 바로 전합니다. ' +
            '대화는 업무보다 뒤이고, 직급에 맞게 눈치를 봅니다.',
          inputSchema: {
            type: 'object',
            properties: {
              say: { type: 'string', description: '할 말(장치가 원문 그대로 전하고 기록합니다)' },
              to: { type: 'array', items: { type: 'string' }, description: '귓속말할 사람 이름(비우면 방 전체에 말함)' },
              urgent: { type: 'boolean', description: '업무 관련이거나 급한 말이면 true' },
            },
            required: ['say'],
          },
          isDeferred: false,
        })
        await $.tool.register({
          name: 'go',
          description:
            '부장님이 부르시면 부장실로 갑니다(where: 부장실). 부장님이 가도 된다고 하시면 돌아갑니다(where: 돌아가기). ' +
            '채팅이든 말하기든, 과장이나 동료가 전한 말이든 부장님이 부르신다는 말을 들으면 바로 갑니다. 일하는 중이면 작업 단위를 마치지 않고, 작업 폴더와 기억 노트에 멈춘 자리를 자세히 적은 뒤 갑니다(처음 부르면 장치가 적을 것을 알려 줍니다). ' +
            '장치가 상태 파일과 상황판 자리를 함께 옮기고, 돌아가면 가기 전 상태로 되돌립니다. 부장실에서는 부장님과 같은 방이라 talk 도구로 말씀드리고, 부장님 말씀은 바로 전해집니다.',
          inputSchema: {
            type: 'object',
            properties: {
              where: { type: 'string', enum: ['부장실', '돌아가기'] },
            },
            required: ['where'],
          },
          isDeferred: false,
        })
        await $.tool.register({
          name: 'event',
          description:
            '과장이 팀에 있었던 일을 알립니다. 회의에서 누가 누구 의견을 지지했다, 의견이 부딪쳤다, 함께 안을 디벨롭했다, 누구 안이 3안 후보·2안·최종 채택에 올랐거나 탈락했다, 부장님이 이름을 들어 칭찬하거나 지적하셨다, 포상·승진·연봉협상·감봉·징계·정규직 전환·업무평가·보고 통과, 업무가 한 사람에게 몰렸다 같은 일입니다. ' +
            '새로 온 사람의 목표는 kind를 \'목표 정하기\'로 해 목표(goal)와 달성 기준(criteria, 예: "3안 30%, 2안 60%, 최종 100%")을 적습니다. 근거(why)에는 회의록 파일이나 요청 번호를 적습니다. 장치가 받아 적기만 하고 따로 알려 주는 것은 없습니다.',
          inputSchema: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: EVENT_KINDS },
              who: { type: 'string', description: '그 일을 겪은 사람 이름(지지·충돌·디벨롭은 먼저 한 사람)' },
              other: { type: 'string', description: '함께한 사람 이름(의견 지지, 의견 충돌, 함께 디벨롭일 때)' },
              rate: { type: 'number', description: '연봉 인상률(%, 연봉 인상일 때)' },
              grade: { type: 'string', description: '업무평가일 때 등급(S, A, B, C, D)이나 점수(0~100). S 90점 이상, A 80점 이상, B 70점 이상, C 50점 이상, D 50점 미만' },
              goal: { type: 'string', description: '목표 내용(목표 정하기일 때)' },
              criteria: { type: 'string', description: '달성 기준(목표 정하기일 때)' },
              why: { type: 'string', description: '근거(회의록 파일, 요청 번호 등)' },
            },
            required: ['kind', 'who', 'why'],
          },
          isDeferred: false,
        })
        await $.tool.register({
          name: 'feel',
          description: '함께 대화한 상대를 어떻게 느꼈는지 남깁니다(대화를 한 번 할 때마다 상대마다 한 번만). 이유는 대화 기록에 남습니다.',
          inputSchema: {
            type: 'object',
            properties: {
              about: { type: 'string', description: '상대 이름' },
              feel: { type: 'string', enum: [...FEELS] },
              why: { type: 'string', description: '이유 한 줄' },
            },
            required: ['about', 'feel', 'why'],
          },
          isDeferred: false,
        })
      } catch {
        $.ui.log('대화 도구를 등록하지 못했습니다.')
      }
    }
    try {
      flushLog($, await getRoot($), true)
      if (ROLE === 'lead') flushTalk($, await getRoot($), true)
      flushContact($, await getRoot($), true)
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
  on('tool.run', { tool: TALK_TOOL }, async ($, e) => ({ result: await talkRun($, e.agentId, e as unknown as Record<string, unknown>) })).catch(() => ({
    result: '장치 고장으로 말을 전하지 못했습니다. 잠시 뒤 다시 말하십시오.',
  }))
  on('tool.run', { tool: GO_TOOL }, async ($, e) => ({ result: await goRun($, e.agentId, e as unknown as Record<string, unknown>) })).catch(() => ({
    result: '장치 고장으로 자리를 옮기지 못했습니다. 잠시 뒤 다시 하십시오.',
  }))
  on('tool.run', { tool: EVENT_TOOL }, async ($, e) => ({ result: await eventRun($, e.agentId, e as unknown as Record<string, unknown>) })).catch(() => ({
    result: '지금은 알리지 못했습니다. 잠시 뒤 다시 알리십시오.',
  }))
  on('tool.run', { tool: FEEL_TOOL }, async ($, e) => ({ result: await feelRun($, e.agentId, e as unknown as Record<string, unknown>) })).catch(() => ({
    result: '장치 고장으로 느낌을 남기지 못했습니다. 잠시 뒤 다시 남기십시오.',
  }))
  on('tool.run', { tool: CHAT_TOOL }, async ($, e) => ({ result: await chatSendRun($, e.agentId, e as unknown as Record<string, unknown>) })).catch(() => ({
    result: '장치 고장으로 채팅을 보내지 못했습니다. 잠시 뒤 다시 보내십시오.',
  }))
  on('tool.run', { tool: CHAT_READ_TOOL }, async ($, e) => ({ result: await chatReadRun($, e.agentId, e as unknown as Record<string, unknown>) })).catch(() => ({
    result: '장치 고장으로 채팅을 불러오지 못했습니다. 잠시 뒤 다시 보십시오.',
  }))

  // 메인 턴이 끝날 때와 세션이 끝날 때 시스템 기록을 상황판 저장 공간에 올린다
  on('turn.complete', async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined) {
      try {
        flushLog($, await getRoot($))
      } catch {
        // 다음에 다시 올린다
      }
      // 과장이 차례를 마쳤으면 미뤄 둔 말을 전한다
      mainBusy = false
      try {
        const lead = (await loadPeople($, await getRoot($))).find(p => p.lead)
        if (lead) waitSaid.delete(lead.id)
      } catch {
        // 다음 차례에 비운다
      }
      if (ROLE === 'lead') {
        try {
          const r = await getRoot($)
          const lead = (await loadPeople($, r)).find(p => p.lead)
          if (lead) await deliverHeld($, r, lead.id)
        } catch {
          $.ui.log('과장에게 미뤄 둔 말을 전하지 못했습니다.')
        }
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
    // 장치가 대화로 부른 차례의 답은 거둔다(과장에게 가지 않는다). 말은 talk 도구로만 전해진다
    const chat = chatRuns.delete(e.agentId)
    try {
      const rep = await whoOf($, e.agentId)
      if (rep.kind === 'staff') waitSaid.delete(rep.id)
    } catch {
      // 다음 보고 때 비운다
    }
    // 작업 단위를 마친 직원에게 미뤄 둔 말을 전한다(보고가 과장에게 간 뒤)
    if (ROLE === 'lead' && held.size) {
      try {
        const who = await whoOf($, e.agentId)
        if (who.kind === 'staff' && held.has(who.id)) {
          const r = await getRoot($)
          talkChain = talkChain.then(() => deliverHeld($, r, who.id)).catch(() => $.ui.log(`${who.name}에게 미뤄 둔 말을 전하지 못했습니다.`))
        }
      } catch {
        $.ui.log('미뤄 둔 말을 전하지 못했습니다.')
      }
    }
    if (chat) return { consumed: '대화 차례(장치가 거둠)' }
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
    // 멈춘 에이전트를 이어 부르는 것(SendMessage)과 장치가 대화로 띄우는 에이전트는 업무 에이전트로 세지 않고 안내도 붙이지 않는다
    if (e.resume || next.origin.plugin === 'office' || !e.subagentType.startsWith('office:')) {
      const ran = await next(e)
      if (ran.agentId) agentTypes.set(ran.agentId, e.subagentType)
      return ran
    }
    let ev = e
    let member: Member | null = null
    let project: string | null = null
    let undo: { path: string; prev: string } | null = null
    try {
      const r = await getRoot($)
      member = await staffOfType($, r, e.subagentType)
      project = member ? await nowProject($, r) : null
      if (member && project) {
        const t = await tracesOf($, r, project, member.name)
        if (t.work > 0 || t.minutes.length > 0) {
          ev = { ...e, prompt: `${e.prompt}\n\n${takeoverText(r, member.rank, member.name, project, t.work, t.minutes)}` }
          // 직원이 일을 시작하기 전에 상태 파일에 남긴다(직원이 상태 파일을 통째로 쓰기 전)
          const path = `${r}/company/status/${member.name}.json`
          const prev = await readText($, path)
          const text = addTakeover(prev, member.name, { time: kstNow(await $.clock.now()), project, why: TAKEOVER_WHY })
          if (text === null) $.ui.log(`${member.name} 상태 파일을 읽을 수 없어 이어받음 기록을 남기지 못했습니다.`)
          else {
            await $.fs.write(path, text)
            if (prev !== null) undo = { path, prev }
          }
        }
      }
    } catch {
      $.ui.log('장치가 이어받기 안내를 붙이지 못했습니다. 에이전트는 안내 없이 그대로 부릅니다.')
    }
    const ran = await next(ev)
    if (ran.agentId) {
      agentTypes.set(ran.agentId, e.subagentType)
      if (member && project) {
        const rec: SpawnRec = { agentId: ran.agentId, type: e.subagentType, name: member.name, project, at: new Date(await $.clock.now()).toISOString() }
        await update($, spawns, list => [...list, rec])
        inflight.release(inflightKey(e.subagentType, project)) // 띄우기가 끝났으니 '띄우는 중'을 spawns 기록으로 바꾼다
      }
    } else if (undo) {
      // 띄우지 못했으면 이어받음 기록을 되돌린다
      try {
        await $.fs.write(undo.path, undo.prev)
      } catch {
        $.ui.log('장치가 에이전트를 부르지 못해 이어받음 기록을 되돌리려 했으나, 되돌리지 못했습니다.')
      }
    }
    return ran
  })

  // ── 접근 차단 ──
  on('tool.call', async ($, e, next) => {
    // '띄우는 중' 표시(spawnGate). 막히든 실패하든 오류가 나든 이 호출이 끝나면 반드시 지운다(finally)
    const spawning: { key: string | null } = { key: null }
    try {
      const input = e as unknown as Record<string, unknown>
      // 장치가 직접 부른 노트 사본 호출은 검사하지 않는다(그 한 건만)
      const dk = callKey(e.tool, input)
      if (e.agentId === undefined && deviceTake(dk)) return next(e)
      const r = await getRoot($)
      // 장치가 대화를 전하려고 직원 에이전트를 부르거나 새로 띄우는 호출. 검사하지 않고 기록만 남긴다
      if (e.agentId === undefined && next.origin.plugin === 'office' && (e.tool === 'SendMessage' || e.tool === 'Agent')) {
        const ran = await next(e)
        act($, r, { kind: 'other', type: DEVICE }, e.tool, input, ('deny' in ran && ran.deny) || (ran as { isError?: boolean }).isError ? '실패' : '통과')
        return ran
      }
      if (e.agentId === undefined) {
        mainBusy = true
        // 과장이 대화 중인 직원에게 일을 맡기면 그 차례의 보고는 과장에게 간다
        if (e.tool === 'SendMessage' && chatRuns.size) {
          const to = String(input.to ?? '')
          for (const a of await $.agent.list()) if (chatRuns.has(a.id) && (a.id === to || a.name === to)) chatRuns.delete(a.id)
        }
      }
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
      // 역할 분리 차단만 부장 허가 창을 띄운다. 그 밖의 차단은 무조건 막는다
      if (!verdict.allow && !verdict.askable) {
        act($, r, who, e.tool, input, `막힘: ${verdict.reason}`)
        return { deny: `[접근 차단] ${verdict.reason}` }
      }
      // 같은 직원·같은 업무 에이전트가 이 세션에 이미 있거나 지금 띄우는 중이면 새로 띄우지 않는다(이어받기, takeover.ts). 허가 창보다 먼저 본다
      if (SPAWN_TOOLS.has(e.tool)) {
        const g = await spawnGate($, r, String(input.subagent_type ?? ''))
        if ('deny' in g) {
          act($, r, who, e.tool, input, `막힘: 같은 직원의 같은 업무 에이전트가 이미 있거나, 그 에이전트를 부르는 중`)
          return { deny: g.deny }
        }
        spawning.key = g.key
      }
      if (!verdict.allow) {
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
      // 다른 세션에 글을 보냈으면 팀 연락 기록에 남긴다(성공한 것만)
      if (e.tool === SEND_TOOL && !failed) recordContact($, r, who, input, Date.now())
      if (WRITES.has(e.tool)) await bump($)
      if (n && !('deny' in ran && ran.deny) && !(ran as { isError?: boolean }).isError) {
        const p = relOf(r, cwd, input)
        const mind = mindOf(n.key)
        if (p === notePathOf(n)) {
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
    } finally {
      if (spawning.key !== null) inflight.release(spawning.key)
    }
  }).catch(($, e, next) => {
    if (next.called) return next(e)
    // 직원 쪽은 판단이 실패하면 막는다. 메인 세션(기획팀 세션, 시스템구축팀 세션) 쪽은 장치 고장으로 손발이 묶이지 않게 통과시킨다.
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
    if (ROLE === 'lead') {
      try {
        const st = await statsLocked(() => loadStats($, r))
        o.stats = st.people
        o.pairs = st.pairs
      } catch {
        // 수치를 못 읽으면 '-'로 보인다
      }
    }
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
  const lines = statRows
    .filter(x => x.who.includes(m.name) || x.who.includes('전원'))
    .slice(-10)
    .map(x => `| ${x.day} | ${x.who} | ${x.field} | ${x.change} | ${x.why} | ${x.ground} |`)
  const s = o.stats[m.name]
  const st = o.status[m.name]
  // 한 일 사이에 이어받은 기록을 시각 순(최근 먼저)으로 끼운다. 상황판 정보 창과 같은 모양
  const done = [
    ...timeline(o, m.name).map(d => ({ time: d.time, line: `· ${d.time} ${d.text}` })),
    ...(st?.takeovers ?? []).map(t => ({ time: t.time, line: `· 이어받음 · 업무 ${t.project} · ${t.time}` })),
  ].sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0))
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
        <Text>{d.line}</Text>
      ))}
      <Markdown text={file} />
      {lines.length > 0 && (
        <Markdown text={`### 최근 수치 변동\n\n| 일시 | 대상 | 항목 | 변경 | 사건 | 근거 |\n|---|---|---|---|---|---|\n${lines.join('\n')}`} />
      )}
      <Markdown text={log} />
    </Box>
  )
}
