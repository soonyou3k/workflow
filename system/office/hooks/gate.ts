// 접근 차단 규칙. 작성: 시스템구축팀 과장
//
// 직원 에이전트(office:<id>)는 자기 영역만 읽고 쓴다.
// 메인 세션(과장)과 그 밖의 에이전트는 우체통을 읽을 수 없고,
// 각자 기획 단계에서는 직원 작업 폴더를 읽을 수 없다.
// 우체통은 HTML 상황판(아티팩트)의 저장 공간 mailbox/ 에 있다. 직원은 자기 글을 새로 쓰기만 하고,
// 과장과 그 밖의 에이전트는 mailbox/ 를 읽거나 쓸 수 없다. 우체통 파일(company/mailbox/)은 쓰지 않는다.
// 과장과 그 밖의 에이전트는 직원 에이전트의 대화 기록(저장소 밖)도 읽을 수 없다.
//
// 세션 역할(부장 지시, 2026-12-06): 기획팀 세션(lead)과 시스템구축팀 세션(system)을 기능으로 나눈다.
// 시스템구축팀 과장은 스토리기획팀 과장 한도윤과 다른 사람이다.
// - 시스템구축팀 세션은 과장 업무를 할 수 없다: 직원 에이전트 띄우기, 회사 기록(company/)과 업무 폴더(projects/) 쓰기,
//   과장 전용 직원 에이전트 목록(company/agents.json) 읽기, 각자 기획 단계의 작업 폴더(한도윤 포함) 읽기,
//   상황판 버튼 요청 받기와 답하기, 저장 공간의 요청·상태·회의록 쓰기, 상황판 자료(data.json) 올리기.
// - 기획팀 세션은 시스템을 고칠 수 없다: system/ 와 상황판 코드·그림(dashboard/, data.json 제외) 쓰기,
//   상황판 페이지 코드 올리기와 기능 선언.
// - 두 세션 모두 설치된 장치(.claude/dev-mods/)를 고치거나 역할을 바꿔 다시 설치할 수 없다.
// 역할 분리 차단은 무조건 막지 않는다. 업무에 필요하면 채팅으로 수정 방안을 보고해 검토받고,
// 실행할 때 뜨는 허가 창에서 부장이 허가하면 그 한 건만 통과한다(부장 지시, 2026-12-06).
// 우체통, 메모장, 대화 기록, 직원 작업 폴더, 직원 쪽 규칙, 설치본 고치기와 역할 바꾸기는 허가로도 열지 않는다.
// 명령줄(Bash)은 문자열 검사 수준이라 완전한 봉쇄가 아니다. 빈틈은 규칙으로 지킨다.
//
// 기억 노트(부장 지시, 2026-12-06): company/staff/기억/<이름>/ 은 그 사람만 읽고 쓴다.
// 과장은 자기(한도윤) 노트만, 시스템구축팀 세션은 확인용으로 읽기만, 그 밖의 에이전트는 아무것도 못 한다.
// 허가로도 열지 않는다. 상황판 저장 공간의 사본(notes/)은 장치만 쓰고, 과장은 자기 사본만 읽는다.
//
// 시스템 기록(부장 지시, 2026-12-06): 모두의 행동을 장치가 system/시스템기록/ 에 한 줄씩 남기고,
// 묶어서 상황판 저장 공간 syslog/ 에 올린다(기록 폴더는 저장소에 올리지 않는다: 커밋 알림과 서로 부르는 문제).
// 부장과 시스템구축팀 과장(시스템구축팀 세션)만 읽는다. 누구도 도구로 쓰거나 고치거나 지울 수 없다. 허가로도 열지 않는다.
// 우체통과 메모장 행동은 기록하지 않는다(isPrivate).
//
// 직원 대화(부장 지시, 2026-12-06): 과장과 직원은 말하기(talk), 느낌 남기기(feel) 도구를 쓴다.
// 장치가 같은 방 사람에게만(귓속말은 고른 사람에게만) 전하고, 모든 말을 system/대화기록/ 에 남겨 저장 공간 talk/ 에 올린다.
// 대화 기록은 부장만 늘 보고, 시스템구축팀 과장은 볼 때마다 부장 허가를 받는다(부장 지시, 2026-12-06).
// 누구도 도구로 쓰거나 고치거나 지울 수 없다. 시스템구축팀 과장은 팀 대화에 끼지 않는다.
//
// 회사 채팅(부장 지시, 2026-12-06): 과장, 직원, 시스템구축팀 과장과 사원은 채팅 도구(chat, chat_read)로 핸드폰 채팅을 한다.
// 저장 공간 chat/, chatteam/, chatread/, chatroom/ 은 장치와 상황판만 쓰고, 누구도 도구로 읽거나 고치지 못한다(채팅은 채팅 도구로 본다).
// 시스템구축팀 과장이 남의 채팅(자기가 들어 있지 않은 방, 남의 핸드폰)과 저장 공간 chat/ 을 볼 때는 볼 때마다 부장 허가를 받는다.
//
// 팀 연락 기록(부장 지시, 2026-12-06): 두 팀 과장이 다른 세션에 글을 보내는 도구로 주고받은 글을
// 장치가 system/연락기록/ 에 남겨 저장 공간 contact/ 에 올린다(contact.ts). 대화 기록과 같이
// 부장과 시스템구축팀 과장만 보고, 누구도 도구로 쓰거나 고치거나 지울 수 없다. 허가로도 열지 않는다.

export type Who =
  | { kind: 'lead' }
  | { kind: 'staff'; name: string; rank: string; id: string }
  | { kind: 'other'; type: string }
  | { kind: 'sys'; name: string; rank: string; id: string } // 시스템구축팀 사원(systeam.ts)

// askable: 부장 허가로 열 수 있는 차단(역할 분리). 그 밖의 차단은 무조건 막는다
export type Verdict = { allow: true } | { allow: false; reason: string; askable?: true }

export type Role = 'lead' | 'system'
export const TALK_TOOL = 'mcp__office__talk'
export const FEEL_TOOL = 'mcp__office__feel'
export const GO_TOOL = 'mcp__office__go' // 부장실로 가기와 돌아가기(부장 지시, 2026-12-06)
export const EVENT_TOOL = 'mcp__office__event' // 과장이 있었던 일을 알린다. 수치는 장치가 바꾼다(부장 지시, 2026-12-06)

export type Ctx = {
  role?: Role // 이 세션의 역할(설치 때 정함). 없으면 기획팀 세션
  root: string // 저장소 절대 경로, 끝에 / 없음
  cwd: string
  stage: string // company/current.json 의 stage
  exists: (abs: string) => Promise<boolean>
  slug?: string // HTML 상황판 아티팩트 slug(company/dashboard.json)
}

import { NOTE_DIR, noteOwner } from './memo'
import { TALK_DIR } from './talk'
import { ARCHIVE_DIR, archiveFileName, BOSS_OK_FILES } from './archive'
import { CONTACT_DIR, SEND_TOOL } from './contact'
import { SYS_DIR, SYS_NOTE_DIR, SYS_LEAD, sysStaffOf } from './systeam'
import { CHAT_TOOL, CHAT_READ_TOOL, needsBossOk } from './chat'

const DB_WRITE = 'mcp__claude-artifacts__db_write'
export const NOW_TOOL = 'mcp__office__now'
const LEAD_NAME = '한도윤'
const LEAD_ID = 'han-doyun'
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
// 상황판 저장 공간의 기억 노트 사본(notes/<아이디>)
const syslogPath = (p: unknown): boolean => {
  if (typeof p !== 'string') return false
  const t = p.replace(/^\/+|\/+$/g, '')
  return t === '' || t === 'syslog' || t.startsWith('syslog/')
}
const talkPath = (p: unknown): boolean => {
  if (typeof p !== 'string') return false
  const t = p.replace(/^\/+|\/+$/g, '')
  return t === '' || t === 'talk' || t.startsWith('talk/')
}
// 회사 채팅(chat/, chatteam/, chatread/, chatroom/)
const chatPath = (p: unknown): boolean => {
  if (typeof p !== 'string') return false
  const t = p.replace(/^\/+|\/+$/g, '')
  return t === '' || /^(chat|chatteam|chatread|chatroom)(\/|$)/.test(t)
}
// 부장님 말씀(bosstalk/): 상황판에서 부장님만 쓰고 장치가 전한다
const bossTalkPath = (p: unknown): boolean => {
  if (typeof p !== 'string') return false
  const t = p.replace(/^\/+|\/+$/g, '')
  return t === '' || t === 'bosstalk' || t.startsWith('bosstalk/')
}
// 팀 연락 기록(contact/)
const contactPath = (p: unknown): boolean => {
  if (typeof p !== 'string') return false
  const t = p.replace(/^\/+|\/+$/g, '')
  return t === '' || t === 'contact' || t.startsWith('contact/')
}
// 수치(stats/, statlog/): 부장님만 보신다. 장치만 쓴다(부장 지시, 2026-12-06)
const statsPath = (p: unknown): boolean => {
  if (typeof p !== 'string') return false
  const t = p.replace(/^\/+|\/+$/g, '')
  return t === '' || /^(stats|statlog)(\/|$)/.test(t)
}
// 예전에 저장소에 두던 수치 파일과 수치 기준표. 장치가 처음 한 번 저장 공간으로 옮기고 지운다
const STAT_FILES = ['company/stats.json', 'company/relations.json', 'company/stat-log.md', 'system/수치기준.md']
const STAT_TEXT = /stats\.json|relations\.json|stat-log|수치기준|(^|[\s'"=:/])statlog(\/|[\s'"]|$)/
const notesPath = (p: unknown): string | null => {
  if (typeof p !== 'string') return null
  const t = p.replace(/^\/+|\/+$/g, '')
  return t === '' || t === 'notes' || t.startsWith('notes/') ? t : null
}
export const LOG_DIR = 'system/시스템기록'
// 저장소 추적만 끊는 git rm --cached 는 파일을 건드리지 않으므로 검사 전에 뺀다.
// 리디렉션과 명령 치환(< > $ ` 괄호)에서 멈춰, 그 뒤에 붙인 읽기·쓰기는 그대로 검사한다.
// 파일에서 경로를 읽는 --pathspec-from-file 은 빼지 않는다
const GIT_UNTRACK = /\bgit\s+rm\b(?=[^;&|\n<>$`()]*--cached)(?![^;&|\n<>$`()]*--pathspec-from-file)[^;&|\n<>$`()]*/g
// 기록 폴더(시스템기록, 대화기록, 연락기록)에 쓰는 명령. 연락기록은 앞에 다른 글자가 붙은 이름(기획팀연락기록.md)을 빼고 본다.
const LOG_WRITE_CMD = /(\btee\b|\bsed\s+(-[a-zA-Z]*\s+)*-[a-zA-Z]*i|\bperl\s+-[a-zA-Z]*i|\brm\b|\bmv\b|\bcp\b|\btruncate\b|\bln\b)[^;&|\n]*(시스템기록|대화기록|(?<![가-힣\w])연락기록)/
// > 와 >> 는 바로 뒤(빈칸과 따옴표만 사이에 둠)에 오는 경로만 본다. 따옴표 안의 비교 표시(awk 'n>40{exit}')를 쓰기로 보지 않기 위해서다
const LOG_REDIRECT = />{1,2}\|?[\s'"]*(?:[^\s'";&|<>]*\/)?(시스템기록|대화기록|연락기록)(\/|[\s'"]|$)/

// ── 명령줄에서 기록 폴더(시스템기록, 대화기록)를 가리키는지 보기 ──
// 폴더 이름이 경로로 쓰인 곳만 접근으로 본다. 이름이 든 검색어와 커밋 메시지는 통과시킨다.
// - 이름에 / 가 붙어 있으면(system/시스템기록, 시스템기록/2026-12) 늘 경로로 본다.
// - 이름이 홀로 선 낱말(ls 시스템기록)도 경로로 본다. 다만 폴더를 훑지 않는 grep 의 검색어 자리와
//   git commit 의 메시지 자리는 뺀다.
// - 앞뒤에 다른 글자가 붙은 이름(시스템기록\|SYSLOG, 시스템기록을)은 경로가 아니다.
// 셸과 똑같이 풀지 않는 어림 검사다. 이름을 쓰지 않고 폴더를 훑는 명령은 여전히 막지 못한다.

// 명령줄을 명령별 낱말로 나눈다. 따옴표와 \ 를 풀고, ; & | 괄호 줄바꿈에서 명령을, 빈칸 < > 에서 낱말을 끊는다.
// 따옴표 안은 한 낱말로 둔다(큰따옴표 안의 $( ) 도 나누지 않는다)
function shellWords(cmd: string): string[][] {
  const out: string[][] = [[]]
  let w = ''
  let has = false
  let q = ''
  const cut = () => {
    if (has) out[out.length - 1]!.push(w)
    w = ''
    has = false
  }
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i]!
    if (q === "'") {
      if (c === "'") q = ''
      else w += c
    } else if (q === '"') {
      if (c === '"') q = ''
      else if (c === '\\' && /["\\$`]/.test(cmd[i + 1] ?? '')) w += cmd[++i]
      else w += c
    } else if (c === "'" || c === '"') {
      q = c
      has = true
    } else if (c === '\\') {
      const d = cmd[++i] ?? ''
      if (d !== '\n') {
        w += d
        has = true
      }
    } else if (/[;&|()\n]/.test(c)) {
      cut()
      out.push([])
    } else if (/[\s<>]/.test(c)) cut()
    else {
      w += c
      has = true
    }
  }
  cut()
  return out.filter(ws => ws.length > 0)
}

// 낱말 안에서 이름이 경계(낱말 끝, 빈칸, 따옴표, / = , 괄호, 와일드카드 등) 사이에 선 곳.
// 한쪽에 / 가 붙으면 path, 아니면 bare
function nameHits(word: string, name: string): { path: boolean; bare: boolean } {
  let path = false
  let bare = false
  for (let i = word.indexOf(name); i >= 0; i = word.indexOf(name, i + 1)) {
    const b = word[i - 1] ?? ''
    const a = word[i + name.length] ?? ''
    if (!(b === '' || /[\s'"`=:,{(;&|<>/*?\]]/.test(b))) continue
    if (!(a === '' || /[\s'"`:,})(;&|<>/*?[]/.test(a))) continue
    if (b === '/' || a === '/') path = true
    else bare = true
  }
  return { path, bare }
}

// grep 의 검색어 자리(낱말 번호). 폴더를 훑는 grep(-r, -R, -d recurse)은 검색어도 경로처럼 보므로 비운다
function grepPatterns(ws: string[], k: number): number[] {
  const pats: number[] = []
  const pos: number[] = []
  let explicit = false // -e, -f 가 있으면 첫 낱말도 파일이다
  for (let i = k + 1; i < ws.length; i++) {
    const x = ws[i]!
    if (x === '--') {
      for (let j = i + 1; j < ws.length; j++) pos.push(j)
      break
    }
    if (/^--((dereference-)?recursive|directories=recurse)$/.test(x)) return []
    if (x === '--regexp' || x === '--file') {
      explicit = true
      if (x === '--regexp') pats.push(i + 1)
      i++
      continue
    }
    if (/^--(regexp|file)=/.test(x)) {
      explicit = true
      if (x.startsWith('--regexp=')) pats.push(i)
      continue
    }
    if (x.startsWith('--')) continue
    if (/^-./.test(x)) {
      // 짧은 선택 묶음(-rn, -A3, -e 검색어, -f 파일)
      for (let j = 1; j < x.length; j++) {
        const f = x[j]!
        if (f === 'r' || f === 'R') return []
        if (!'ABCDdefm'.includes(f)) continue
        const attached = j + 1 < x.length
        const v = attached ? x.slice(j + 1) : (ws[i + 1] ?? '')
        if (f === 'd' && v === 'recurse') return []
        if (f === 'e' || f === 'f') explicit = true
        if (f === 'e') pats.push(attached ? i : i + 1)
        if (!attached) i++
        break
      }
      continue
    }
    pos.push(i)
  }
  if (!explicit && pos.length > 0) pats.push(pos[0]!)
  return pats
}

// git commit 의 메시지 자리(-m, --message)
function commitMessages(ws: string[], k: number): number[] {
  let i = k + 1
  while (i < ws.length && ws[i]!.startsWith('-')) i += /^-[Cc]$/.test(ws[i]!) ? 2 : 1
  if (ws[i] !== 'commit') return []
  const out: number[] = []
  for (i++; i < ws.length; i++) {
    const x = ws[i]!
    if (x === '--message' || /^-[a-zA-Z]*m$/.test(x)) out.push(++i)
    else if (/^(-m|--message=)/.test(x)) out.push(i)
  }
  return out
}

// 명령줄이 이름이 name 인 기록 폴더를 경로로 가리키는가
function namesDir(cmd: string, name: string): boolean {
  if (!cmd.includes(name)) return false
  for (const ws of shellWords(cmd)) {
    let k = 0
    while (k < ws.length && /^[A-Za-z_]\w*=/.test(ws[k]!)) k++ // 앞에 붙은 변수 지정
    const head = (ws[k] ?? '').split('/').pop() ?? ''
    const text = new Set(/^[ef]?grep$/.test(head) ? grepPatterns(ws, k) : head === 'git' ? commitMessages(ws, k) : [])
    for (let i = 0; i < ws.length; i++) {
      const h = nameHits(ws[i]!, name)
      if (h.path || (h.bare && !text.has(i))) return true
    }
  }
  return false
}

// 부장 개인 공간(우체통, 메모장)을 건드리는 호출. 시스템 기록에 남기지 않는다
export function isPrivate(tool: string, input: Record<string, unknown>): boolean {
  if (DB_TOOLS.test(tool) && dbPaths(input).some(p => touchesMailbox(p) || touchesMemos(p))) return true
  if (tool === 'Bash' || tool === 'Monitor') return /mailbox|memos/.test(String(input.command ?? ''))
  const t = input.file_path ?? input.notebook_path ?? input.path
  return typeof t === 'string' && /(^|\/)company\/mailbox(\/|$)/.test(t)
}

function dbPaths(input: Record<string, unknown>): unknown[] {
  const out: unknown[] = []
  if ('path' in input) out.push(input.path)
  if ('collection' in input) out.push(input.collection)
  if (Array.isArray(input.ops)) for (const o of input.ops) out.push((o as { path?: unknown })?.path)
  return out
}

const OK: Verdict = { allow: true }
// 시스템구축팀 과장이 남의 대화를 볼 때 허가 창에 쓰는 사유(부장 지시, 2026-12-06)
const BOSS_OK_TALK = '말하기 대화 기록은 시스템구축팀 과장도 볼 때마다 부장님 허가를 받습니다.'
const BOSS_OK_CHAT = '남의 채팅(자기가 들어 있지 않은 방, 남의 핸드폰)은 시스템구축팀 과장도 볼 때마다 부장님 허가를 받습니다.'
const BOSS_OK_ARCHIVE = '보관한 채팅과 말하기 대화 기록은 시스템구축팀 과장도 볼 때마다 부장님 허가를 받습니다.'
const BOSS_OK_STATS = '열정, 행복도, 목표 달성도, 친밀도는 부장님만 보십니다. 시스템구축팀 과장도 볼 때마다 부장님 허가를 받습니다.'
// 명령줄이 보관 폴더를 경로로 가리키는가(system/보관, 보관/…). 낱말 '보관'만으로는 보지 않는다(커밋 문구 등)
const ARCHIVE_PATH = /(system\/보관(?![가-힣\w])|(^|[\s'"=:])보관\/)/
const no = (reason: string): Verdict => ({ allow: false, reason })
// 역할 분리 차단: 부장이 허가 창에서 [이번 한 번 허가]를 누르면 그 한 건만 통과한다(부장 지시, 2026-12-06)
const ask = (reason: string): Verdict => ({ allow: false, reason, askable: true })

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

const STAFF_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite', 'SubagentHandback', 'ToolSearch', DB_WRITE, NOW_TOOL, TALK_TOOL, FEEL_TOOL, GO_TOOL, CHAT_TOOL, CHAT_READ_TOOL])

export async function judge(
  who: Who,
  tool: string,
  input: Record<string, unknown>,
  ctx: Ctx,
): Promise<Verdict> {
  if (who.kind === 'staff') return judgeStaff(who, tool, input, ctx)
  if (who.kind === 'sys') return judgeSys(who, tool, input, ctx)
  // 무조건 막는 차단을 먼저 본다. 그것에 걸리면 허가 창을 띄우지 않는다
  const base = await judgeOthers(who, tool, input, ctx)
  if (!base.allow) return base
  return judgeRole(tool, input, ctx)
}

// ── 세션 역할에 따른 분리 ──

const FILE_WRITES = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
const SPAWN = new Set(['Agent', 'Task'])
const DB_MUTATE = /^mcp__claude-artifacts__db_(write|str_replace)$/
const ART = 'mcp__claude-artifacts__'
const AGENTS_FILE = 'company/agents.json'
// 기획팀 세션이 저장 공간에 쓰는 과장 업무 자리
const LEAD_DB = /^\/*(requests|status|minutes)(\/|$)/
// 명령줄에서 시스템 파일과 상황판 코드에 쓰는 모양(sed -i, 리디렉션, tee, mv, cp, rm 등). data.json 은 과장 몫이라 뺀다
const SYSTEM_WRITE_CMD = /(\bsed\s+(-[a-zA-Z]*\s+)*-[a-zA-Z]*i|\bperl\s+-[a-zA-Z]*i|\btee\b|\bmv\b|\bcp\b|\brm\b|\btruncate\b|\bln\b)[^;&|\n]*?(?<![\w.-])(\.\/)?(system|dashboard)\/(?!data\.json\b)/
// > 와 >> 는 바로 뒤(빈칸과 따옴표만 사이에 둠)에 오는 경로만 본다(앞에 폴더가 붙은 경로 포함).
// 따옴표 안의 비교 표시(awk '... n>40{exit}' system/README.md)는 쓰기가 아니다(2026-12-06 기획팀 세션 허가 창 오작동)
const SYSTEM_REDIRECT = />{1,2}\|?[\s'"]*(?:[^\s'";&|<>]*\/)?(?<![\w.-])(system|dashboard)\/(?!data\.json\b)/
const writesSystem = (cmd: string) => SYSTEM_WRITE_CMD.test(cmd) || SYSTEM_REDIRECT.test(cmd)

// 기획팀 세션이 올리는 상황판 자료: data.json 과 회의별 회의록 파일(minutes/<번호>.json, system/snapshot.py 가 만든다)
const isData = (as: unknown) => as === 'data.json' || (typeof as === 'string' && /^minutes\/[0-9a-f]{12}\.json$/.test(as))

const roleName = (role: Role) => (role === 'system' ? '시스템구축팀 세션' : '기획팀 세션')

function judgeRole(tool: string, input: Record<string, unknown>, ctx: Ctx): Verdict {
  const role: Role = ctx.role ?? 'lead'

  // 두 세션 공통: 설치본 고치기와 역할 바꾸기 금지
  if (FILE_WRITES.has(tool)) {
    const raw = targetOf(tool, input)
    if (raw !== undefined && /\/\.claude\/dev-mods(\/|$)/.test(normalize(raw, ctx.cwd))) {
      return no('설치된 장치는 고칠 수 없습니다. 원본(system/office)을 고친 뒤 install-mod.sh로 설치합니다.')
    }
  }
  if (tool === 'Bash' || tool === 'Monitor') {
    const cmd = String(input.command ?? '')
    if (/dev-mods/.test(cmd)) return no('설치된 장치는 명령줄로 다룰 수 없습니다(명령줄 접근 차단).')
    if (/install-mod\.sh/.test(cmd)) {
      const asSystem = /install-mod\.sh\s+system\b/.test(cmd)
      if (asSystem !== (role === 'system')) {
        return no(`${roleName(role)}의 역할은 바꿀 수 없습니다. 다른 역할은 새 세션에서 설치합니다.`)
      }
    }
  }

  const slug = typeof input.slug === 'string' ? input.slug : undefined
  const onDashboard = ctx.slug !== undefined && slug === ctx.slug

  // 시스템구축팀 사원은 시스템구축팀 세션만 부른다(기획팀과 별개, 부장 지시 2026-12-06)
  if (SPAWN.has(tool) && sysStaffOf(String(input.subagent_type ?? '')) !== null) {
    return role === 'system' ? OK : no('시스템구축팀 사원은 시스템구축팀 세션에서만 부릅니다.')
  }

  if (role === 'system') {
    if (SPAWN.has(tool) && String(input.subagent_type ?? '').startsWith('office:')) {
      return ask('시스템구축팀 세션은 직원 에이전트를 부를 수 없습니다(과장 업무).')
    }
    if (FILE_WRITES.has(tool)) {
      const raw = targetOf(tool, input)
      const r = raw === undefined ? null : rel(normalize(raw, ctx.cwd), ctx.root)
      if (r !== null && (isUnder(r, 'company') || isUnder(r, 'projects'))) {
        return ask('시스템구축팀 세션은 회사 기록(company/)과 업무 폴더(projects/)에 쓸 수 없습니다(과장 업무).')
      }
    }
    const op = opOf(tool)
    if (op === 'read' || op === 'search') {
      const raw = targetOf(tool, input)
      const r = rel(normalize(raw ?? ctx.cwd, ctx.cwd), ctx.root)
      if (r === AGENTS_FILE) return ask('직원 에이전트 목록은 과장 전용입니다.')
      if (op === 'search' && r !== null && covers(r, AGENTS_FILE)) {
        return ask('과장 전용 직원 에이전트 목록이 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.')
      }
    }
    if ((tool === 'Bash' || tool === 'Monitor') && /agents\.json/.test(String(input.command ?? ''))) {
      return ask('직원 에이전트 목록은 과장 전용입니다(명령줄 접근 차단).')
    }
    if (DB_MUTATE.test(tool) && dbPaths(input).some(p => typeof p === 'string' && LEAD_DB.test(p))) {
      return ask('시스템구축팀 세션은 상황판 저장 공간의 요청, 직원 상태, 회의록을 쓸 수 없습니다(과장 업무).')
    }
    if (onDashboard && [`${ART}watch`, `${ART}reply_comment`, `${ART}resolve_comment`].includes(tool)) {
      return ask('상황판 버튼 요청은 기획팀 세션이 받고 답합니다.')
    }
    if (onDashboard && tool === `${ART}publish_files`) {
      const files = Array.isArray(input.files) ? (input.files as { as?: unknown }[]) : []
      if (files.some(f => isData(f?.as))) return ask('상황판 자료(data.json, 회의록 파일)는 기획팀 세션이 올립니다.')
    }
    if (onDashboard && tool === `${ART}edit_version` && isData(input.path)) {
      return ask('상황판 자료(data.json)는 기획팀 세션이 올립니다.')
    }
    return OK
  }

  // 기획팀 세션
  if (FILE_WRITES.has(tool)) {
    const raw = targetOf(tool, input)
    const r = raw === undefined ? null : rel(normalize(raw, ctx.cwd), ctx.root)
    if (r !== null && (isUnder(r, 'system') || (isUnder(r, 'dashboard') && !isData(r.slice('dashboard/'.length))))) {
      return ask('시스템 파일과 상황판 코드는 시스템구축팀 과장이 고칩니다.')
    }
  }
  if ((tool === 'Bash' || tool === 'Monitor') && writesSystem(String(input.command ?? ''))) {
    return ask('시스템 파일과 상황판 코드는 시스템구축팀 과장이 고칩니다(명령줄 접근 차단).')
  }
  if (onDashboard) {
    if (tool === `${ART}publish_version` || tool === `${ART}declare_capabilities`) {
      return ask('상황판 페이지 코드와 기능 선언은 시스템구축팀 과장이 올립니다.')
    }
    if (tool === `${ART}edit_version` && !isData(input.path)) {
      return ask('상황판 페이지 코드는 시스템구축팀 과장이 올립니다.')
    }
    if (tool === `${ART}publish_files`) {
      const files = Array.isArray(input.files) ? (input.files as { as?: unknown }[]) : []
      const removes = Array.isArray(input.remove) && input.remove.length > 0
      if (removes || input.mode === 'replace' || files.some(f => !isData(f?.as))) {
        return ask('기획팀 세션은 상황판 자료(data.json, 회의록 파일)만 올립니다. 화면 코드는 시스템구축팀 과장이 올립니다.')
      }
    }
  }
  return OK
}

async function judgeStaff(
  who: { name: string; rank: string; id: string },
  tool: string,
  input: Record<string, unknown>,
  ctx: Ctx,
): Promise<Verdict> {
  if (!STAFF_TOOLS.has(tool)) return no(`직원은 ${tool} 도구를 쓸 수 없습니다.`)
  if (tool === DB_WRITE) return judgeStaffMailbox(who, input, ctx)
  if (tool === CHAT_READ_TOOL && typeof input.of === 'string' && input.of.trim() !== '' && input.of.trim().split(/\s+/).pop() !== who.name) {
    return no('남의 핸드폰은 볼 수 없습니다.')
  }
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
  const owner = noteOwner(r)
  if (owner !== null) return owner === me ? OK : no('다른 사람의 기억 노트는 볼 수 없습니다.')

  if (op === 'read' || op === 'search') {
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
  if (!Array.isArray(ops) || ops.length !== 1) return no('우체통에는 호출 한 번에 글 하나만 씁니다.')
  const op = ops[0] as { op?: unknown; path?: unknown; ifVersion?: unknown }
  if (op.op !== 'set' || op.ifVersion !== undefined) return no('우체통에는 새 글만 쓸 수 있습니다. 이미 쓴 글은 고치거나 지울 수 없습니다.')
  const path = typeof op.path === 'string' ? op.path : ''
  if (!/^mailbox\/\d{8}-\d{4}-[a-z0-9-]+$/.test(path) || !path.endsWith(`-${who.id}`)) {
    return no(`우체통 글의 경로는 mailbox/<YYYYMMDD-HHMM>-${who.id} 여야 합니다.`)
  }
  if (input.asLevel !== undefined) return no('asLevel은 쓸 수 없습니다.')
  return OK
}

// ── 시스템구축팀 사원 ──
// 시스템구축팀 세션에서만 일한다. system/ 과 상황판 코드를 읽고 고치고 시험을 돌린다.
// 커밋·올리기·상황판 게시·장치 설치는 과장 몫이다(사원이 한 일은 늘 시스템구축팀 과장이 검토한 뒤 올린다).
// 회사 기록·업무 폴더 쓰기, 다른 사람의 인사 파일과 기억 노트, 그 밖의 에이전트에게 막힌 것은 모두 막는다.
const SYS_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'Glob', 'Grep', 'Bash', 'WebSearch', 'WebFetch', 'TodoWrite', 'SubagentHandback', 'ToolSearch', NOW_TOOL, CHAT_TOOL, CHAT_READ_TOOL])
// 명령줄에서 쓰는 모양(리디렉션, tee, sed -i, mv, cp, rm 등) 뒤에 회사 기록·업무 폴더가 오는 것
const SYS_OUTSIDE_WRITE = /(\bsed\s+(-[a-zA-Z]*\s+)*-[a-zA-Z]*i|\bperl\s+-[a-zA-Z]*i|\btee\b|\bmv\b|\bcp\b|\brm\b|\btruncate\b|\bln\b|\bmkdir\b|\btouch\b)[^;&|\n]*?(?<![\w.-])(\.\/)?(company|projects)\//
// > 와 >> 는 바로 뒤에 오는 경로만 본다(SYSTEM_REDIRECT와 같은 까닭. awk 'n>3' company/x 같은 읽기는 쓰기가 아니다. 부장 지시, 2026-12-06)
const SYS_OUTSIDE_REDIRECT = />{1,2}\|?[\s'"]*(?:[^\s'";&|<>]*\/)?(?<![\w.-])(company|projects)\//
// git 은 보기(status, diff, log, show, grep, blame, ls-files)만
const SYS_GIT = /\bgit\s+(?:-C\s+\S+\s+|-c\s+\S+\s+|--no-pager\s+)*(?!(status|diff|log|show|grep|blame|ls-files)\b)\S/

async function judgeSys(
  who: { name: string; rank: string; id: string },
  tool: string,
  input: Record<string, unknown>,
  ctx: Ctx,
): Promise<Verdict> {
  if (ctx.role !== 'system') return no('시스템구축팀 사원은 시스템구축팀 세션에서만 일합니다.')
  if (!SYS_TOOLS.has(tool)) return no(`시스템구축팀 사원은 ${tool} 도구를 쓸 수 없습니다. 커밋, 올리기, 상황판 게시는 시스템구축팀 과장이 합니다.`)
  if (tool === CHAT_TOOL) return OK
  if (tool === CHAT_READ_TOOL) {
    const of = typeof input.of === 'string' ? input.of.trim().split(/\s+/).pop() ?? '' : ''
    return of === '' || of === who.name ? OK : no('남의 핸드폰은 볼 수 없습니다.')
  }
  const base = await judgeOthers({ kind: 'other', type: `시스템구축팀 사원 ${who.name}` }, tool, input, ctx)
  if (!base.allow) return base
  const mineDir = `${SYS_DIR}/${who.name}`
  const mineNote = `${SYS_NOTE_DIR}/${who.name}`
  const own = (r: string) => isUnder(r, mineDir) || isUnder(r, mineNote)

  if (tool === 'Bash') {
    const cmd = String(input.command ?? '')
    if (/install-mod\.sh|dev-mods/.test(cmd)) return no('장치 설치는 시스템구축팀 과장이 합니다(명령줄 접근 차단).')
    if (SYS_GIT.test(cmd)) return no('git 은 보기만 합니다. 커밋과 올리기는 시스템구축팀 과장이 합니다(명령줄 접근 차단).')
    if (/(^|[\s;&|(])claude\s+(?!plugin\s+test\b)/.test(cmd)) return no('claude 명령은 시험 돌리기(claude plugin test)만 씁니다(명령줄 접근 차단).')
    if (/agents\.json/.test(cmd)) return no('직원 에이전트 목록은 스토리기획팀 과장 전용입니다(명령줄 접근 차단).')
    if (SYS_OUTSIDE_WRITE.test(cmd) || SYS_OUTSIDE_REDIRECT.test(cmd)) return no('회사 기록(company/)과 업무 폴더(projects/)는 고칠 수 없습니다(명령줄 접근 차단).')
    // 인사 파일과 기억 노트 폴더는 자기 것도 읽기·쓰기 도구로 다룬다
    if (/(^|[\s'"=:/])staff(\/|[\s'"]|$)/.test(cmd)) return no('인사 파일과 기억 노트는 명령줄로 다루지 않습니다. 자기 것은 읽기·쓰기 도구로 다룹니다.')
    return OK
  }

  const op = opOf(tool)
  if (op === null) return OK
  const raw = targetOf(tool, input)
  const r = rel(normalize(raw ?? ctx.cwd, ctx.cwd), ctx.root)
  if (r === null) return op === 'write' || op === 'edit' ? no('저장소 밖에는 쓰지 않습니다.') : OK
  if (r === AGENTS_FILE || (op === 'search' && covers(r, AGENTS_FILE))) return no('직원 에이전트 목록은 스토리기획팀 과장 전용입니다.')
  // 시스템구축팀 인사 파일과 기억 노트: 자기 것만
  if (isUnder(r, SYS_DIR) && !own(r)) return no('다른 사람의 인사 파일과 기억 노트는 볼 수 없습니다.')
  if (op === 'search' && covers(r, SYS_DIR) && !own(r)) return no('다른 사람의 인사 파일과 기억 노트가 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.')
  if (op === 'write' || op === 'edit') {
    if (isUnder(r, mineDir)) return no('인사 파일과 계약서는 시스템구축팀 과장이 씁니다.')
    if (isUnder(r, mineNote)) return OK
    if (r === 'system/허가기록.md') return no('허가 기록은 장치만 씁니다.')
    if (r === 'dashboard/data.json' || isUnder(r, 'dashboard/minutes')) return no('상황판 자료는 스토리기획팀 과장 몫입니다.')
    if (!isUnder(r, 'system') && !isUnder(r, 'dashboard')) return no('시스템구축팀 사원은 system/ 과 상황판 코드(dashboard/)만 고칩니다.')
  }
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

  const system = ctx.role === 'system'
  if (DB_TOOLS.test(tool) && dbPaths(input).some(syslogPath)) {
    if (DB_MUTATE.test(tool)) return no('시스템 기록은 장치만 씁니다. 누구도 고치거나 지울 수 없습니다.')
    if (!(system && who.kind === 'lead')) return no('시스템 기록은 부장과 시스템구축팀 과장만 봅니다.')
  }
  if (DB_TOOLS.test(tool) && dbPaths(input).some(talkPath)) {
    if (DB_MUTATE.test(tool)) return no('대화 기록은 장치만 씁니다. 누구도 고치거나 지울 수 없습니다.')
    if (!(system && who.kind === 'lead')) return no('대화 기록은 부장만 봅니다.')
    return ask(BOSS_OK_TALK)
  }
  if (DB_TOOLS.test(tool) && dbPaths(input).some(bossTalkPath)) {
    if (DB_MUTATE.test(tool)) return no('부장님 말씀은 상황판에서 부장님만 쓰십니다. 누구도 쓰거나 고칠 수 없습니다.')
    if (!(system && who.kind === 'lead')) return no('부장님 말씀은 장치가 부장실에 있는 사람에게 전합니다. 저장 공간에서 읽을 수 없습니다.')
    return ask(BOSS_OK_TALK)
  }
  if (DB_TOOLS.test(tool) && dbPaths(input).some(chatPath)) {
    if (DB_MUTATE.test(tool)) return no('채팅 기록은 장치와 상황판만 씁니다. 누구도 고치거나 지울 수 없습니다.')
    if (!(system && who.kind === 'lead')) return no('채팅은 채팅 도구로 자기가 들어 있는 방만 봅니다.')
    return ask(BOSS_OK_CHAT)
  }
  // 채팅 도구: 과장(두 세션의 메인)과 직원만. 직원이 아닌 에이전트(면접 지원자 등)는 막는다
  if ((tool === CHAT_TOOL || tool === CHAT_READ_TOOL) && who.kind !== 'lead') return no('채팅은 회사 사람만 합니다.')
  if (tool === CHAT_READ_TOOL) {
    const me = system ? SYS_LEAD : { id: LEAD_ID, name: LEAD_NAME }
    if (system && needsBossOk(input, me)) return ask(BOSS_OK_CHAT)
    if (!system && typeof input.of === 'string' && input.of.trim() !== '' && input.of.trim().split(/\s+/).pop() !== LEAD_NAME) {
      return no('남의 핸드폰은 볼 수 없습니다.')
    }
  }
  if (DB_TOOLS.test(tool) && dbPaths(input).some(statsPath)) {
    if (DB_MUTATE.test(tool)) return no('수치는 장치만 씁니다. 누구도 고치거나 지울 수 없습니다.')
    if (!(system && who.kind === 'lead')) return no('그 자료는 볼 수 없습니다.')
    return ask(BOSS_OK_STATS)
  }
  if (tool === EVENT_TOOL && (system || who.kind !== 'lead')) return no('있었던 일은 스토리기획팀 과장이 알립니다.')
  if (DB_TOOLS.test(tool) && dbPaths(input).some(contactPath)) {
    if (DB_MUTATE.test(tool)) return no('팀 연락 기록은 장치만 씁니다. 누구도 고치거나 지울 수 없습니다.')
    if (!(system && who.kind === 'lead')) return no('팀 연락 기록은 부장과 시스템구축팀 과장만 봅니다.')
  }
  // 다른 팀에 글 보내기는 두 팀 과장(각 세션의 메인)만 한다. 직원이 아닌 에이전트(회의 진행, 면접 지원자 등)도 막는다(부장 지시, 2026-12-06)
  if (tool === SEND_TOOL && who.kind !== 'lead') return no('다른 팀에 글을 보내는 일은 두 팀 과장만 합니다.')
  // 에이전트에게 말을 보내 다시 부르는 도구도 각 세션의 과장만 쓴다. 회의 진행 에이전트를 두지 않기로 했고(부장 확인, 2026-12-06),
  // 이 도구로 다른 세션에 닿을 수 있으므로 직원이 아닌 에이전트(면접 지원자 등)도 막는다(부장 지시, 2026-12-06)
  if (tool === 'SendMessage' && who.kind !== 'lead') return no('에이전트를 다시 부르거나 말을 보내는 일은 과장만 합니다.')
  if ((tool === TALK_TOOL || tool === FEEL_TOOL || tool === GO_TOOL) && (system || who.kind !== 'lead')) {
    return no(system ? '시스템구축팀 과장은 팀 대화에 끼지 않습니다.' : '팀 대화는 과장과 직원만 합니다.')
  }
  if (DB_TOOLS.test(tool)) {
    for (const p of dbPaths(input)) {
      const t = notesPath(p)
      if (t === null) continue
      if (DB_MUTATE.test(tool)) return no('기억 노트 사본은 장치만 씁니다.')
      if (who.kind === 'other') return no('기억 노트는 볼 수 없습니다.')
      if (who.kind === 'lead' && !system && t !== `notes/${LEAD_ID}`) return no('과장은 자기 기억 노트만 볼 수 있습니다. 노트 확인은 시스템구축팀 과장이 합니다.')
    }
  }

  if (tool === 'Bash' || tool === 'Monitor') {
    const cmd = String(input.command ?? '')
    if (/(^|[\s'"=:/])mailbox(\/|[\s'"]|$)/.test(cmd)) return no('우체통은 부장 전용입니다(명령줄 접근 차단).')
    // 노트 경로 모양(staff/기억, 기억/<이름>)만 본다. 커밋 문구의 '기억 노트' 같은 낱말은 걸지 않는다
    const names = system ? [] : [...cmd.matchAll(/staff\/기억(?:\/([^/\s'"*?[]*))?|기억\/([^/\s'"*?[]*)/g)].map(m => m[1] ?? m[2] ?? '')
    if (names.length > 0) {
      if (who.kind === 'other' || names.some(n => n !== LEAD_NAME)) {
        return no('다른 사람의 기억 노트는 볼 수 없습니다(명령줄 접근 차단). 자기 노트는 읽기·쓰기 도구로 다룹니다.')
      }
    }
    // 추적만 끊는 git rm --cached 를 뺀 뒤, 쓰기 모양과 폴더를 경로로 가리키는 읽기를 본다
    const plain = cmd.replace(GIT_UNTRACK, '')
    if (ARCHIVE_PATH.test(plain) && (/(\btee\b|\bsed\s+(-[a-zA-Z]*\s+)*-[a-zA-Z]*i|\bperl\s+-[a-zA-Z]*i|\brm\b|\bmv\b|\bcp\b|\btruncate\b|\bln\b)/.test(plain) || />{1,2}\|?[\s'"]*(?:[^\s'";&|<>]*\/)?보관\//.test(plain))) {
      return no('보관 기록은 장치만 씁니다. 누구도 고치거나 지울 수 없습니다(명령줄 접근 차단).')
    }
    if (LOG_WRITE_CMD.test(plain) || LOG_REDIRECT.test(plain)) return no('시스템 기록, 대화 기록, 팀 연락 기록은 장치만 씁니다. 누구도 고치거나 지울 수 없습니다(명령줄 접근 차단).')
    // 읽기는 파일 도구와 같이 시스템구축팀 세션의 메인(시스템구축팀 과장)만
    const reader = system && who.kind === 'lead'
    if (!reader && namesDir(plain, '시스템기록')) return no('시스템 기록은 부장과 시스템구축팀 과장만 봅니다(명령줄 접근 차단).')
    if (namesDir(plain, '대화기록')) return reader ? ask(BOSS_OK_TALK) : no('대화 기록은 부장만 봅니다(명령줄 접근 차단).')
    if (!reader && namesDir(plain, '연락기록')) return no('팀 연락 기록은 부장과 시스템구축팀 과장만 봅니다(명령줄 접근 차단).')
    if (ARCHIVE_PATH.test(plain)) return reader ? ask(BOSS_OK_ARCHIVE) : no('보관 기록은 부장과 시스템구축팀 과장만 봅니다(명령줄 접근 차단).')
    if (TRANSCRIPT_TEXT.test(cmd)) return no('에이전트 대화 기록은 볼 수 없습니다(명령줄 접근 차단).')
    if (individual && /\/work\//.test(cmd)) return no('각자 기획 단계에는 직원 작업 폴더를 볼 수 없습니다(명령줄 접근 차단).')
    if (STAT_TEXT.test(plain)) return reader ? ask(BOSS_OK_STATS) : no('그 자료는 볼 수 없습니다(명령줄 접근 차단).')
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

  // 수치 파일과 수치 기준표: 부장님만 보신다. 시스템구축팀 과장은 기준표를 고치고(시스템 문서), 수치 파일은 볼 때마다 부장 허가
  const statFile = STAT_FILES.find(f => r === f)
  if (statFile) {
    if (!(system && who.kind === 'lead')) return no('그 자료는 볼 수 없습니다.')
    if (statFile !== 'system/수치기준.md') return op === 'write' || op === 'edit' ? no('수치는 장치만 씁니다.') : ask(BOSS_OK_STATS)
  }

  // 시스템 기록: 쓰기는 누구도 못 하고, 읽기와 찾기는 시스템구축팀 세션의 메인(시스템구축팀 과장)만
  if (isUnder(r, LOG_DIR) || (op === 'search' && covers(r, LOG_DIR))) {
    if (op === 'write' || op === 'edit') return no('시스템 기록은 장치만 씁니다. 누구도 고치거나 지울 수 없습니다.')
    if (!(system && who.kind === 'lead')) {
      return no(isUnder(r, LOG_DIR) ? '시스템 기록은 부장과 시스템구축팀 과장만 봅니다.' : '시스템 기록이 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.')
    }
  }

  // 대화 기록: 쓰기는 누구도 못 하고, 읽기는 부장만 늘 본다. 시스템구축팀 과장은 볼 때마다 부장 허가(부장 지시, 2026-12-06)
  if (isUnder(r, TALK_DIR) || (op === 'search' && covers(r, TALK_DIR))) {
    if (op === 'write' || op === 'edit') return no('대화 기록은 장치만 씁니다. 누구도 고치거나 지울 수 없습니다.')
    if (!isUnder(r, TALK_DIR)) return no('대화 기록이 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.')
    if (!(system && who.kind === 'lead')) return no('대화 기록은 부장만 봅니다.')
    return ask(BOSS_OK_TALK)
  }

  // 팀 연락 기록: 시스템 기록과 같다
  if (isUnder(r, CONTACT_DIR) || (op === 'search' && covers(r, CONTACT_DIR))) {
    if (op === 'write' || op === 'edit') return no('팀 연락 기록은 장치만 씁니다. 누구도 고치거나 지울 수 없습니다.')
    if (!(system && who.kind === 'lead')) {
      return no(isUnder(r, CONTACT_DIR) ? '팀 연락 기록은 부장과 시스템구축팀 과장만 봅니다.' : '팀 연락 기록이 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.')
    }
  }

  // 보관 기록(부장 승인, 2026-12-06): 장치만 쓴다. 읽기는 시스템구축팀 과장만, 채팅과 대화 기록 파일은 볼 때마다 부장 허가
  if (isUnder(r, ARCHIVE_DIR) || (op === 'search' && covers(r, ARCHIVE_DIR))) {
    if (op === 'write' || op === 'edit') return no('보관 기록은 장치만 씁니다. 누구도 고치거나 지울 수 없습니다.')
    if (!(system && who.kind === 'lead')) return no('보관 기록은 부장과 시스템구축팀 과장만 봅니다.')
    const f = archiveFileName(r)
    if (!f || !f.endsWith('.jsonl')) {
      if (op === 'search' && tool !== 'Glob') return no('보관 기록은 파일을 지정해 찾습니다(채팅과 대화 기록 파일은 부장 허가).')
    } else if (BOSS_OK_FILES.includes(f)) return ask(BOSS_OK_ARCHIVE)
  }

  // 기억 노트: 과장은 자기 노트만, 시스템구축팀 세션은 읽기만, 그 밖의 에이전트는 막는다
  const owner = noteOwner(r)
  if (owner !== null || (op === 'search' && covers(r, NOTE_DIR))) {
    if (who.kind === 'other') return no('기억 노트는 볼 수 없습니다.')
    if (system) {
      if (op === 'write' || op === 'edit') return no('시스템구축팀 과장은 기억 노트를 확인만 하고 고치지 않습니다.')
    } else if (owner !== LEAD_NAME) {
      return no(owner === null ? '다른 사람의 기억 노트가 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.' : '과장은 자기 기억 노트만 볼 수 있습니다. 노트 확인은 시스템구축팀 과장이 합니다.')
    }
  }

  if (op === 'search') {
    if (covers(r, MAILBOX)) return no('우체통이 포함되는 범위는 검색할 수 없습니다. 하위 폴더를 지정하십시오.')
    if (individual && (r === '' || r === 'projects' || /^projects\/[^/]+(\/work)?$/.test(r))) {
      return no('각자 기획 단계에는 직원 작업 폴더가 포함되는 범위를 검색할 수 없습니다.')
    }
  }

  if (isUnder(r, MAILBOX)) return no('우체통은 부장 전용입니다.')

  const work = WORK.exec(r)
  if (work && individual && who.kind === 'lead' && !system && work[1] !== '한도윤') {
    if (op === 'read' || op === 'search') return no('각자 기획 단계에는 직원 작업 폴더를 볼 수 없습니다.')
  }
  // 시스템구축팀 세션은 과장이 아니므로 한도윤 작업 폴더도 막는다
  if (work && individual && (who.kind === 'other' || system)) {
    return no('각자 기획 단계에는 직원 작업 폴더를 볼 수 없습니다.')
  }
  return OK
}
