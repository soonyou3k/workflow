// 직원 대화(부장 지시, 2026-12-06). 작성: 시스템구축팀 과장
//
// - 과장과 직원은 '말하기' 도구로 말한다. 장치가 같은 방(회의실, 사무실, 탕비실)에 있는 사람에게만 전하고,
//   귓속말은 고른 사람에게만 전한다. 과장이 중간에서 전하지 않는다.
// - 인원과 횟수에 제한이 없다. 같은 방에 있으면 누구든 언제든 끼어든다.
// - 대화가 길어지면 그 자리에서 직급이 가장 높은 사람에게 적당히 마무리하라고 알린다(끊는 것은 사람이 한다).
// - 일하는 중인 사람에게는 하던 작업 단위를 마친 뒤 모아서 전하고, 업무 관련이거나 급한 말은 바로 전한다.
// - 모든 말은 장치가 빠짐없이 원문으로 남긴다. 부장과 시스템구축팀 과장만 본다.
// - 대화한 상대에 대한 느낌(좋았다, 보통, 불편했다)을 남기면 친밀도에 +1, 0, −1로 반영한다(임시).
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
    const n = personName(raw)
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

// ── 부장님 말씀과 부장실 호출(부장 지시, 2026-12-06) ──
// - 부장님은 늘 부장실에 계신다. 상황판 부장실 화면의 말하기 칸에서 말씀하시면 부장실에 있는 사람이 듣는다(귓속말은 고른 사람만).
// - 상황판이 저장 공간 bosstalk/ 에 남기고(state '대기'), 기획팀 세션의 장치가 살펴 전한 뒤 state를 '전함'이나 '못 전함'으로 고친다.
// - 부장실에 있는 과장과 직원은 말하기 도구로 부장님께 대답한다(부장님도 같은 방 사람으로 듣는다).
// - 부장님 말씀과 부장실에서 하는 말은 일하는 중이어도 바로 전한다(부장실에 있다는 것은 부장님을 뵙는 중이라는 뜻이다).
// - 부장님이 부르시면(채팅, 말하기, 과장이나 동료가 전한 말 어느 것이든) 그 사람은 go 도구로 부장실에 간다. 돌아갈 때도 go 도구로 돌아가 하던 상태로 돌아간다.
export const BOSS: Person = { id: 'boss', name: '규냥', rank: '부장', lead: false, room: '부장실' }
export const BOSS_TALK = 'bosstalk'
export const BOSS_NAMES = ['규냥', '부장', '부장님']
export const isBoss = (p: Pick<Person, 'id'>) => p.id === BOSS.id
export const CALL_STATE = '부장실 면담'
export const CALL_TASK = '부장님 호출'

// 사람 이름 하나로(직급을 앞에 붙였거나 '부장님'이라고 적어도 찾는다)
export function personName(raw: string): string {
  const n = raw.trim().split(/\s+/).pop() ?? ''
  return BOSS_NAMES.includes(n) || raw.trim() === '부장 규냥' ? BOSS.name : n
}

// 상황판이 남긴 부장님 말씀
export type BossSay = { at: number; t?: string; text: string; to?: string[]; state: '대기' | '전함' | '못 전함'; heard?: string[]; why?: string; done?: string }

// 부장님 말씀을 들을 사람. 부장실에 아무도 없거나 고른 사람이 부장실에 없으면 오류
export function bossHearers(people: Person[], to: string[] = []): { list: Person[] } | { error: string } {
  const others = people.filter(p => !isBoss(p))
  const h = hearers(BOSS, others, to)
  if ('error' in h) return h
  if (!h.list.length) return { error: '부장실에 아무도 없습니다.' }
  return h
}

// 부장실로 가기와 돌아가기: 상태 파일의 새 내용(가기 전 상태는 called에 남겨 두었다가 돌아갈 때 되돌린다)
export type StatusFile = { state?: string; task?: string; updated?: string; called?: { state: string; task: string; at: string } } & Record<string, unknown>
export function goStatus(cur: StatusFile, where: string, now: string): { next: StatusFile; text: string } | { error: string } {
  const state = cur.state ?? '대기'
  if (where === '부장실') {
    if (/^부장실/.test(state) && state !== '부장실 대기') return { error: '이미 부장실에 있습니다.' }
    return {
      next: { ...cur, state: CALL_STATE, task: CALL_TASK, updated: now, called: { state, task: String(cur.task ?? ''), at: now } },
      text: `부장실로 왔습니다(가기 전: ${state}${cur.task ? ` · ${cur.task}` : ''}).`,
    }
  }
  if (where === '돌아가기') {
    if (!cur.called) return { error: '부장님 호출로 부장실에 와 있지 않습니다. 상태는 평소대로 상태 파일에서 고칩니다.' }
    const { called, ...rest } = cur
    const back = called.state === CALL_STATE || /^부장실/.test(called.state) ? '대기' : called.state || '대기'
    return { next: { ...rest, state: back, task: back === '대기' ? '' : called.task, updated: now }, text: `부장실에서 나왔습니다(지금: ${back}${back !== '대기' && called.task ? ` · ${called.task}` : ''}).` }
  }
  return { error: "where는 '부장실'이나 '돌아가기' 가운데 하나입니다." }
}

// 그 사람에게 건 말인가(그 사람에게 한 귓속말, 그 사람 혼자 들은 말, 그 사람을 부른 말). 부장님은 세지 않는다
export function addressedTo(p: Person, hear: Person[], say: string, whisper: boolean): boolean {
  if (whisper) return true
  if (hear.filter(q => !isBoss(q)).length === 1) return true
  const family = p.name.slice(0, 1)
  const calls = [p.name, `${family} ${p.rank}`, `${family}${p.rank}`, ...(p.lead ? ['과장'] : [])]
  return calls.some(c => say.includes(c))
}
