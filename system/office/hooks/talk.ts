// 직원 대화(부장 지시, 2026-12-06). 작성: 시스템구축팀 과장
//
// - 과장과 직원은 '말하기' 도구로 말한다. 장치가 같은 방(회의실, 사무실, 탕비실)에 있는 사람에게만 전하고,
//   귓속말은 고른 사람에게만 전한다. 과장이 중간에서 전하지 않는다.
// - 인원과 횟수에 제한이 없다. 같은 방에 있으면 누구든 언제든 끼어든다.
// - 대화가 길어지면 그 자리에서 직급이 가장 높은 사람에게 적당히 마무리하라고 알린다(끊는 것은 사람이 한다).
// - 일하는 중인 사람에게는 하던 작업 단위를 마친 뒤 모아서 전하고, 업무 관련이거나 급한 말은 바로 전한다.
// - 모든 말은 장치가 빠짐없이 원문으로 남긴다. 부장과 시스템구축팀 과장만 본다.
// - 대화한 상대에 대한 느낌(좋았다, 보통, 불편했다)을 남기면 친밀도에 +1, 0, −1로 반영한다(임시).
// - 직원 간의 대화: 장치가 정해진 간격마다 탕비실에서 쉬는 직원 한 명을 불러 동료에게 말을 걸게 한다(부장 승인, 2026-12-06).
// 이 파일은 바깥에 기대지 않는 규칙만 둔다. 실제로 전하고 남기는 일은 register.tsx가 한다.

export type Room = '회의실' | '사무실' | '탕비실' | '부장실' | '비서실'
export const ROOMS: readonly Room[] = ['회의실', '사무실', '탕비실', '부장실', '비서실']

export const TALK_DIR = 'system/대화기록' // 장치만 쓴다. 저장소에 올리지 않는다
export const TALK_DOC_MAX = 100 // 저장 공간 문서 하나에 담는 줄 수
export const LONG_AT = 20 // 한 대화가 이만큼 이어지면 직급이 가장 높은 사람에게 알린다
export const LONG_EVERY = 10 // 그 뒤로는 이만큼마다 다시 알린다
export const GAP_MS = 15 * 60 * 1000 // 이만큼 말이 없으면 다른 대화로 본다

const RANKS = ['인턴', '신입사원', '사원', '주임', '대리', '과장', '차장', '부장']
export const rankValue = (rank: string) => RANKS.indexOf(rank)

export type Person = { id: string; name: string; rank: string; agent?: string; lead: boolean; room: Room }
export const label = (p: Pick<Person, 'rank' | 'name'>) => `${p.rank} ${p.name}`

// 있는 방. 상황판과 같은 규칙이다: 회의 중이면 회의실(과장은 회의가 열려 있으면 회의실), 일하는 중이면 사무실, 대기면 탕비실
export function roomOf(state: string | undefined, lead: boolean, meeting: boolean): Room {
  // 상태가 '부장실 대기'면 비서실, 그 밖에 '부장실'로 시작하면 부장실(과장 보고, 일대일 인사 업무). 상황판과 같은 규칙
  if (/^부장실 대기/.test(state ?? '')) return '비서실'
  if (/^부장실/.test(state ?? '')) return '부장실'
  if (meeting && (lead || state === '회의 중')) return '회의실'
  return !state || state === '대기' ? '탕비실' : '사무실'
}

// 말을 들을 사람. to가 있으면 귓속말: 같은 방에 있는 그 사람들만 듣는다
export function hearers(speaker: Person, people: Person[], to?: string[]): { list: Person[] } | { error: string } {
  const room = people.filter(p => p.room === speaker.room && p.id !== speaker.id)
  if (!to || to.length === 0) return { list: room }
  const list: Person[] = []
  for (const raw of to) {
    const n = raw.trim().split(/\s+/).pop() ?? ''
    if (n === speaker.name) return { error: '자기 자신에게는 귓속말을 할 수 없습니다.' }
    const p = people.find(q => q.name === n)
    if (!p) return { error: `'${raw}'라는 사람이 없습니다. 이름으로 적으십시오.` }
    if (p.room !== speaker.room) return { error: `${label(p)}은(는) 지금 ${p.room}에 있어 귓속말을 할 수 없습니다(나는 ${speaker.room}).` }
    if (!list.includes(p)) list.push(p)
  }
  return { list }
}

// 한 대화를 묶는 열쇠: 방 전체 대화는 방, 귓속말은 함께 듣는 사람들
export const convKey = (speaker: Person, hear: Person[], whisper: boolean) =>
  whisper ? `귓속말:${[speaker.name, ...hear.map(p => p.name)].sort().join(',')}` : `방:${speaker.room}`

// 대화가 길어졌을 때 알릴 사람(그 자리에서 직급이 가장 높은 사람). 알릴 때가 아니면 null
export function longNotice(count: number, speaker: Person, hear: Person[]): Person | null {
  if (count < LONG_AT || (count - LONG_AT) % LONG_EVERY !== 0) return null
  return [speaker, ...hear].reduce((a, b) => (rankValue(b.rank) > rankValue(a.rank) ? b : a))
}
export const longText = (count: number) =>
  `[장치 알림] 이 대화가 ${count}마디째 이어지고 있습니다. 이 자리에서 직급이 가장 높은 사람은 당신입니다. 대화는 업무보다 뒤입니다. 분위기를 보아 적당히 마무리하십시오(끊을지는 직접 판단합니다).`

export type TalkLine = {
  t: string // 시각 HH:MM:SS
  kind: '말' | '느낌'
  room: Room
  from: string // 직급 이름
  to: string[] // 들은 사람(직급 이름)
  whisper: boolean
  urgent: boolean
  text: string
  about?: string // 느낌: 상대
  feel?: Feel
  delta?: number
  auto?: boolean // 장치가 대신 한 말(과장이 일하는 중일 때 '잠시만요.')
}

// 일하는 중인 사람에게 전할 말의 앞머리, 쉬는 사람에게 전할 말의 앞머리
export function deliveryText(lines: TalkLine[], me: Person, roomPeople: Person[], notes: string[] = []): string {
  const others = roomPeople.filter(p => p.id !== me.id).map(label)
  const said = lines.map(l =>
    l.whisper
      ? `[귓속말 · ${l.room} · ${l.t.slice(0, 5)}] ${l.from} → ${l.to.length > 1 ? l.to.join(', ') : '나'}: ${l.text}`
      : `[대화 · ${l.room} · ${l.t.slice(0, 5)}] ${l.from}: ${l.text}${l.urgent ? ' (급함)' : ''}`,
  )
  return [
    ...said,
    ...notes,
    `(지금 나는 ${me.room}에 있다. 같은 방: ${others.length ? others.join(', ') : '없음'})`,
    '말할지는 직접 판단합니다. 말하려면 talk 도구를 쓰고(귓속말은 to에 이름), 할 말이 없으면 아무것도 하지 말고 끝냅니다. 대화는 업무보다 뒤이고, 직급에 맞게 눈치를 봅니다. 대화를 마쳤으면 feel 도구로 상대를 어떻게 느꼈는지 남깁니다.',
  ].join('\n')
}

export type Feel = '좋았다' | '보통' | '불편했다'
export const FEELS: readonly Feel[] = ['좋았다', '보통', '불편했다']
export const feelDelta = (f: Feel) => (f === '좋았다' ? 1 : f === '불편했다' ? -1 : 0)

// 친밀도 쌍의 열쇠(relations.json의 쌍 이름 순서를 따른다)
export function pairKey(pairs: Record<string, number>, a: string, b: string): string {
  return `${b}|${a}` in pairs ? `${b}|${a}` : `${a}|${b}`
}

// 대화 기록 파일(한 줄에 한 말, JSON)의 줄
export function parseTalk(text: string): TalkLine[] {
  const out: TalkLine[] = []
  for (const l of text.split('\n')) {
    if (!l.trim()) continue
    try {
      out.push(JSON.parse(l) as TalkLine)
    } catch {
      // 깨진 줄은 건너뛴다
    }
  }
  return out
}

// 아직 올리지 않은 줄을 저장 공간 문서로 나눈다. 문서 경로는 시작 줄 번호로 정해 다시 보내도 같은 문서가 된다
export function talkBatches(rows: TalkLine[], sent: number, day: string) {
  const out: { path: string; end: number; data: Record<string, unknown> }[] = []
  const first = Math.floor(Math.max(0, sent) / TALK_DOC_MAX) * TALK_DOC_MAX
  for (let i = first; i < rows.length; i += TALK_DOC_MAX) {
    const part = rows.slice(i, i + TALK_DOC_MAX)
    out.push({
      path: `talk/${day.replace(/-/g, '')}-${String(i + 1).padStart(5, '0')}`,
      end: i + part.length,
      data: { day, from: part[0]!.t, to: part[part.length - 1]!.t, start: i + 1, lines: part },
    })
  }
  return out
}

// ── 직원 간의 대화(부장 승인, 2026-12-06) ──
// 쉬는 직원: 기획팀 세션이 켜져 있는 동안 장치가 정해진 간격(처음 1시간)마다 탕비실에서 쉬는 직원 한 명을 불러,
// 같은 방 동료에게 말을 걸게 한다. 할 말이 없으면 말하지 않아도 된다. 설정은 부장만 상황판에서 바꾼다(저장 공간 status/breaktalk).
export const BREAK_DOC = 'status/breaktalk'
export const BREAK_FILE = `${TALK_DIR}/쉬는시간.json` // 장치만 쓴다: 오늘 부른 횟수, 마지막으로 부른 때, 사람별 마지막으로 불린 때
export type BreakSettings = { on: boolean; everyMin: number; perDay: number }
export const BREAK_DEFAULT: BreakSettings = { on: true, everyMin: 60, perDay: 10 }
export type BreakState = { day: string; count: number; lastRun: number; called: Record<string, number> }

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, n)) : d
}
// 상황판에서 읽은 설정을 고른다: 간격 30분~8시간, 하루 0~48번. 없으면 처음 값
export function breakSettings(raw: unknown): BreakSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    on: typeof o.on === 'boolean' ? o.on : BREAK_DEFAULT.on,
    everyMin: num(o.everyMin, 30, 480, BREAK_DEFAULT.everyMin),
    perDay: num(o.perDay, 0, 48, BREAK_DEFAULT.perDay),
  }
}

// 이번에 부를 사람. 부르지 않을 때는 이유를 돌려준다.
// 탕비실에서 쉬는 직원(과장 제외, 에이전트가 있는 사람)이 둘 이상이어야 하고, 회의 중이거나 [질문]으로 멈춰 있으면 부르지 않는다.
// 가장 오래 불리지 않은 사람을 고르고, 같으면 rand로 고른다.
export function breakPick(
  people: Person[],
  st: BreakState,
  set: BreakSettings,
  opt: { day: string; meeting: boolean; hold: boolean; busy?: (p: Person) => boolean; rand?: () => number },
): { who: Person } | { skip: string } {
  if (!set.on) return { skip: '꺼져 있음' }
  if (opt.meeting) return { skip: '회의 중' }
  if (opt.hold) return { skip: '부장 질문으로 멈춤' }
  const count = st.day === opt.day ? st.count : 0
  if (count >= set.perDay) return { skip: '오늘 한도를 다 씀' }
  const resting = people.filter(p => !p.lead && p.agent && p.room === '탕비실')
  if (resting.length < 2) return { skip: '탕비실에서 쉬는 직원이 둘보다 적음' }
  const free = resting.filter(p => !opt.busy?.(p))
  if (!free.length) return { skip: '쉬는 직원이 모두 다른 일을 하는 중' }
  const at = (p: Person) => st.called[p.id] ?? 0
  const oldest = Math.min(...free.map(at))
  const pool = free.filter(p => at(p) === oldest)
  const r = opt.rand ? opt.rand() : Math.random()
  return { who: pool[Math.min(pool.length - 1, Math.floor(r * pool.length))]! }
}

// 부른 직원에게 보낼 말
export function breakText(me: Person, roomPeople: Person[]): string {
  const others = roomPeople.filter(p => p.id !== me.id).map(label)
  return [
    `[쉬는 시간] 지금 나는 탕비실에서 쉬는 중이다. 같은 방: ${others.join(', ')}`,
    '같은 방 동료에게 하고 싶은 말이 있으면 talk 도구로 말을 겁니다(귓속말은 to에 이름). 업무 이야기도 됩니다.',
    '할 말이 없으면 아무것도 하지 말고 끝냅니다. 억지로 말을 만들지 않습니다. 직급에 맞게 눈치를 봅니다.',
    '대화를 마쳤으면 feel 도구로 상대를 어떻게 느꼈는지 남깁니다.',
  ].join('\n')
}

// 일하는 직원에게: 과장이 부를 때 지시 끝에 붙이는 글(부장 지시, 2026-12-06).
// 직원 에이전트는 누가 불러야만 움직이므로, 작업 단위를 마치는 때를 말할 때로 삼는다. 따로 부르지 않아 사용량이 늘지 않는다.
export function workTalkText(): string {
  return [
    '[직원 간의 대화] 작업 단위를 마칠 때마다, 보고하기 전에 같은 방 동료에게 할 말이 있는지 한 번 생각합니다.',
    '있으면 talk 도구로 말합니다(같은 방 사람에게만 전해지고, 업무 이야기도 됩니다). 없으면 그대로 보고합니다.',
    '억지로 말을 만들지 않습니다. 대화는 업무보다 뒤이고, 직급에 맞게 눈치를 봅니다.',
  ].join('\n')
}
