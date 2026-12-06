// 두 팀 과장 연락 기록(부장 지시, 2026-12-06). 작성: 시스템구축팀 사원 임서준
//
// 시스템구축팀 과장(시스템구축팀 세션)과 스토리기획팀 과장(기획팀 세션)이 다른 세션에 글을 보내는 도구(send_message)로
// 주고받은 글을 장치가 원문 그대로 남긴다. 보낸 쪽 세션만 남긴다(두 세션 모두 장치가 있으므로 양쪽 글이 다 남는다).
// - 기록 파일: system/연락기록/YYYY-MM/DD.jsonl(장치만 쓴다. 저장소에 올리지 않는다)
// - 상황판 저장 공간: contact/<YYYYMMDD>-<세션 역할>-<시작 줄 번호>. 두 세션이 같은 문서를 덮어쓰지 않게 역할을 경로에 넣는다
// - 부장(상황판 기록 창 '팀 연락 기록' 칸)과 시스템구축팀 과장만 본다. 누구도 고치거나 지우지 못한다
// 이 파일은 바깥에 기대지 않는 규칙만 둔다. 실제로 남기고 올리는 일은 register.tsx가 한다.

export const SEND_TOOL = 'mcp__claude-code-remote__send_message'
export const SESSION_TOOL = 'mcp__claude-code-remote__get_session'
export const CONTACT_DIR = 'system/연락기록' // 장치만 쓴다. 저장소에 올리지 않는다
export const CONTACT_DOC_MAX = 50 // 저장 공간 문서 하나에 담는 줄 수(글이 길 수 있어 대화 기록보다 적게)

export type SessionRole = 'lead' | 'system'

// 보낸 사람: 세션 역할로 정한다
export const SENDER: Record<SessionRole, string> = {
  system: '시스템구축팀 과장 오세진',
  lead: '스토리기획팀 과장 한도윤',
}

// 받는 세션 제목 → 받는 사람
const RECEIVERS: [string, string][] = [
  ['wf_team: story', '스토리기획팀 과장 한도윤'],
  ['wf_team: system', '시스템구축팀 과장 오세진'],
]

export type ContactLine = {
  t: string // 한국 시각 YYYY-MM-DD HH:MM
  from: string // 보낸 사람
  session_id: string // 받는 세션 번호
  title: string // 받는 세션 제목(알아내지 못하면 빈 값)
  to: string // 받는 사람
  text: string // 글 원문(줄바꿈 그대로)
}

const SESSION_KEYS = ['session_id', 'sessionId', 'session', 'to'] as const
const TEXT_KEYS = ['message', 'text', 'content', 'body', 'prompt'] as const

// 글 칸의 값을 글자로: 글자면 그대로, 글 조각 목록이면 이어 붙인다
function textOf(v: unknown): string | null {
  if (typeof v === 'string') return v
  if (Array.isArray(v)) {
    const parts = v.map(x => (typeof x === 'string' ? x : x && typeof x === 'object' && typeof (x as { text?: unknown }).text === 'string' ? (x as { text: string }).text : null))
    if (parts.every(p => p !== null)) return parts.join('\n')
  }
  return null
}

// 보내기 도구의 입력에서 받는 세션 번호와 글을 꺼낸다. 세션 번호가 없으면 null.
// 글 칸 이름을 모르면 세션 번호와 도구 이름을 뺀 입력 전체를 그대로 남긴다(글을 잃지 않게)
export function sendInput(input: Record<string, unknown>): { key: string; sessionId: string; text: string } | null {
  const key = SESSION_KEYS.find(k => typeof input[k] === 'string' && (input[k] as string).trim() !== '')
  if (!key) return null
  for (const k of TEXT_KEYS) {
    const t = textOf(input[k])
    if (t !== null) return { key, sessionId: String(input[key]).trim(), text: t }
  }
  const rest = Object.fromEntries(Object.entries(input).filter(([k]) => k !== key && k !== 'tool'))
  return { key, sessionId: String(input[key]).trim(), text: JSON.stringify(rest) }
}

// 세션 정보 도구의 결과에서 세션 제목을 찾는다. 못 찾으면 빈 값
export function titleOf(text: string): string {
  const s = String(text ?? '')
  const pick = (o: unknown): string | null => {
    if (!o || typeof o !== 'object') return null
    const r = o as Record<string, unknown>
    if (typeof r.title === 'string' && r.title.trim()) return r.title.trim()
    for (const k of ['session', 'data', 'result']) {
      const got = pick(r[k])
      if (got) return got
    }
    return null
  }
  try {
    const got = pick(JSON.parse(s))
    if (got) return got
  } catch {
    // 글로 된 결과는 아래에서 찾는다
  }
  const m = /"title"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(s)
  if (m) {
    try {
      const t = JSON.parse(m[1]!) as string
      if (t.trim()) return t.trim()
    } catch {
      // 깨진 값은 건너뛴다
    }
  }
  const line = /^\s*(?:title|제목)\s*[:：]\s*(.+?)\s*$/im.exec(s)
  return line ? line[1]! : ''
}

// 받는 사람: 세션 제목이 두 팀 세션이면 그 과장, 아니면 세션 제목, 제목도 없으면 세션 번호
export function receiver(title: string, sessionId: string): string {
  const t = title.trim().replace(/\s+/g, ' ').toLowerCase()
  const hit = RECEIVERS.find(([k]) => k === t)
  return hit ? hit[1] : title.trim() || sessionId
}

// 기록 파일(한 줄에 한 글, JSON)의 줄
export function parseContact(text: string): ContactLine[] {
  const out: ContactLine[] = []
  for (const l of text.split('\n')) {
    if (!l.trim()) continue
    try {
      out.push(JSON.parse(l) as ContactLine)
    } catch {
      // 깨진 줄은 건너뛴다
    }
  }
  return out
}

// 아직 올리지 않은 줄을 저장 공간 문서로 나눈다. 문서 경로는 날짜, 세션 역할, 시작 줄 번호로 정해 다시 보내도 같은 문서가 된다.
// 덜 찬 마지막 문서는 줄이 늘면 통째로 다시 보낸다
export function contactBatches(rows: ContactLine[], sent: number, day: string, role: SessionRole) {
  const out: { path: string; end: number; data: Record<string, unknown> }[] = []
  const first = Math.floor(Math.max(0, sent) / CONTACT_DOC_MAX) * CONTACT_DOC_MAX
  for (let i = first; i < rows.length; i += CONTACT_DOC_MAX) {
    const part = rows.slice(i, i + CONTACT_DOC_MAX)
    out.push({
      path: `contact/${day.replace(/-/g, '')}-${role}-${String(i + 1).padStart(5, '0')}`,
      end: i + part.length,
      data: { day, role, from: part[0]!.t, to: part[part.length - 1]!.t, start: i + 1, lines: part },
    })
  }
  return out
}
