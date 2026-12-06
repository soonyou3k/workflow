// 회사 채팅(부장 지시, 2026-12-06). 작성: 시스템구축팀 과장
//
// 회사 사람 모두(부장, 비서, 스토리기획팀, 시스템구축팀)가 한 사람에 핸드폰 하나를 가진 것으로 보고,
// 어느 방에 있든 채팅한다. 일하는 사람, 쉬는 사람 모두 같은 규칙이다. 쓸지 말지는 각자 정한다.
// 누가 묻거나 말을 걸면 반드시 답하고, 무엇을 답할지는 받은 사람이 정한다.
//
// - 단톡방은 둘뿐이다: 스토리기획팀(story), 시스템구축팀(system). 부장과 비서는 두 방에 모두 있다.
//   채용되면 자기 팀 방에 들어오고 해고되면 나간다(장치가 직원 명단으로 맞춘다). 스스로 나가거나 새 단톡방을 만들지 못한다.
// - 1:1 채팅방은 누구나 누구와(팀이 달라도) 연다. 방 이름은 dm:<아이디>|<아이디>(아이디 순서대로).
// - 모든 메시지는 상황판 저장 공간에 원문 그대로 모인다. 두 세션의 장치가 저장 공간을 살펴 자기 팀 사람에게 바로 전하고,
//   부장은 상황판에서 보고 쓴다. 누구도 보낸 말을 고치거나 지우지 못한다(저장 공간 chat/ 은 장치와 상황판만 쓴다).
// - 보는 권한: 부장은 모두 본다. 시스템구축팀 과장은 자기가 들어 있는 방만 그냥 보고, 그 밖의 방은 볼 때마다 부장 허가.
//   비서, 과장, 직원은 자기가 들어 있는 방만 본다.
//
// 저장 공간 형식
// - chatteam/<story|system>: { team, updated, members: [{ id, name, rank, lead, agent?, dept? }] }
//     그 팀 세션의 장치가 직원 명단으로 쓴다. dept '비서실'인 사람은 비서로 보고 두 단톡방에 모두 넣는다.
// - chat/<YYYYMMDDHHMMSSmmm>-<보낸 사람 아이디>: { day, t, at, room, from, fromName, fromRank, text, members }
//     day 'YYYY-MM-DD', t 'HH:MM:SS'(한국 시각), at 밀리초, members 보낼 때의 방 사람 아이디(안 읽은 사람 수를 셀 때 쓴다)
// - chatread/<아이디>: { rooms: { <방>: 마지막으로 읽은 at } }
//     그 사람이 있는 곳(그 팀 세션의 장치, 부장은 상황판)만 쓴다.
// 이 파일은 바깥에 기대지 않는 규칙만 둔다. 실제로 전하고 남기는 일은 register.tsx가 한다.

export const CHAT_TOOL = 'mcp__office__chat'
export const CHAT_READ_TOOL = 'mcp__office__chat_read'
export const CHAT = 'chat'
export const CHAT_TEAM = 'chatteam'
export const CHAT_READ = 'chatread'
export const CHAT_POLL_MS = 15 * 1000 // 저장 공간을 살피는 간격
export const CHAT_MAX = 2000 // 한 메시지 글자 수 한도
export const SECRETARY = '비서실'

export type Team = 'story' | 'system'
export const TEAMS: readonly Team[] = ['story', 'system']
export const TEAM_NAME: Record<Team, string> = { story: '스토리기획팀', system: '시스템구축팀' }

export type ChatMember = { id: string; name: string; rank: string; lead: boolean; agent?: string; dept?: string }
export const BOSS: ChatMember = { id: 'boss', name: '규냥', rank: '부장', lead: false }

export type ChatMsg = {
  day: string
  t: string
  at: number
  room: string
  from: string
  fromName: string
  fromRank: string
  text: string
  members: string[]
}

export type Rosters = Partial<Record<Team, ChatMember[]>>

const isSecretary = (m: ChatMember) => m.dept === SECRETARY
export const secretaries = (r: Rosters) => TEAMS.flatMap(t => (r[t] ?? []).filter(isSecretary))

// 회사 사람 모두(부장 먼저, 같은 사람은 한 번만)
export function everyone(r: Rosters): ChatMember[] {
  const out: ChatMember[] = [BOSS]
  for (const t of TEAMS) for (const m of r[t] ?? []) if (!out.some(x => x.id === m.id)) out.push(m)
  return out
}

export const dmRoom = (a: string, b: string) => `dm:${[a, b].sort().join('|')}`
export const isDm = (room: string) => room.startsWith('dm:')
export const dmPair = (room: string): [string, string] | null => {
  const m = /^dm:([^|]+)\|([^|]+)$/.exec(room)
  return m ? [m[1]!, m[2]!] : null
}

// 방 사람 아이디
export function roomMembers(room: string, r: Rosters): string[] {
  if (room === 'story' || room === 'system') {
    const own = (r[room] ?? []).filter(m => !isSecretary(m)).map(m => m.id)
    const sec = secretaries(r).map(m => m.id)
    return [...new Set([...own, BOSS.id, ...sec])]
  }
  return dmPair(room) ?? []
}

// 그 사람이 들어 있는 방(단톡방만. 1:1은 메시지가 있어야 생긴다)
export function groupsOf(id: string, r: Rosters): Team[] {
  return TEAMS.filter(t => roomMembers(t, r).includes(id))
}

export const label = (m: Pick<ChatMember, 'rank' | 'name'>) => `${m.rank} ${m.name}`

// 사람 이름(직급을 붙여도 됨)으로 찾기
export function findPerson(raw: string, r: Rosters): ChatMember | null {
  const n = raw.trim().split(/\s+/).pop() ?? ''
  return everyone(r).find(m => m.name === n) ?? null
}

// 받침이 있으면 '과', 없으면 '와'(한글이 아니면 '와(과)')
export function withGwa(word: string): string {
  const c = word.charCodeAt(word.length - 1) - 0xac00
  if (c < 0 || c > 11171) return `${word}와(과)`
  return `${word}${c % 28 ? '과' : '와'}`
}

// 방 이름을 사람이 읽는 말로
export function roomName(room: string, me: string, r: Rosters): string {
  if (room === 'story' || room === 'system') return `${TEAM_NAME[room]} 단톡방`
  const pair = dmPair(room)
  if (!pair) return room
  const other = pair[0] === me ? pair[1] : pair[1] === me ? pair[0] : null
  const all = everyone(r)
  const nm = (id: string) => {
    const p = all.find(m => m.id === id)
    return p ? label(p) : id
  }
  return other ? `${withGwa(nm(other))}의 1:1` : `${nm(pair[0])}, ${nm(pair[1])}의 1:1`
}

// 보내는 곳(단톡방 이름이나 사람 이름)을 방으로 바꾼다
export function resolveTo(to: string, me: ChatMember, r: Rosters): { room: string } | { error: string } {
  const t = to.trim()
  for (const team of TEAMS) {
    if (t === team || t === TEAM_NAME[team] || t === `${TEAM_NAME[team]} 단톡방`) {
      return roomMembers(team, r).includes(me.id) ? { room: team } : { error: `${TEAM_NAME[team]} 단톡방에는 들어 있지 않습니다.` }
    }
  }
  const p = findPerson(t, r)
  if (!p) return { error: `'${to}'라는 단톡방이나 사람이 없습니다. 단톡방은 '스토리기획팀', '시스템구축팀'이고, 사람은 이름으로 적습니다.` }
  if (p.id === me.id) return { error: '자기 자신에게는 보낼 수 없습니다.' }
  return { room: dmRoom(me.id, p.id) }
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')
// 한국 시각
export function kst(ms: number) {
  const d = new Date(ms + 9 * 3600e3)
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  const t = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
  return { day, t, id: `${day.replace(/-/g, '')}${t.replace(/:/g, '')}${pad(d.getUTCMilliseconds(), 3)}` }
}

export function makeMsg(me: ChatMember, room: string, text: string, at: number, r: Rosters): { path: string; data: ChatMsg } {
  const k = kst(at)
  return {
    path: `${CHAT}/${k.id}-${me.id}`,
    data: { day: k.day, t: k.t, at, room, from: me.id, fromName: me.name, fromRank: me.rank, text, members: roomMembers(room, r) },
  }
}

// 이 사람이 받을 메시지인가(방 사람이고, 자기가 보낸 것이 아님)
export const receives = (m: ChatMsg, id: string) => m.from !== id && (m.members ?? []).includes(id)

// 안 읽은 사람 수(보낸 사람 빼고)
export function unreadCount(m: ChatMsg, reads: Record<string, Record<string, number> | undefined>): number {
  return (m.members ?? []).filter(id => id !== m.from && (reads[id]?.[m.room] ?? 0) < m.at).length
}

// 받은 메시지를 전하는 글
export function chatDelivery(msgs: ChatMsg[], me: ChatMember, r: Rosters): string {
  const lines = msgs.map(m => `[채팅 · ${roomName(m.room, me.id, r)} · ${m.t.slice(0, 5)}] ${m.fromRank} ${m.fromName}: ${m.text}`)
  return [
    ...lines,
    '(핸드폰으로 받은 채팅입니다. 답하려면 chat 도구로 보냅니다(to: 단톡방은 \'스토리기획팀\'·\'시스템구축팀\', 1:1은 상대 이름). ' +
      '누가 나에게 묻거나 말을 걸면 반드시 답하고, 무엇을 답할지는 직접 정합니다. 단톡방에 한 말에 내가 할 말이 없으면 아무것도 하지 않고 끝냅니다. ' +
      '하던 일이 있으면 답한 뒤 하던 일을 이어 갑니다.)',
  ].join('\n')
}

// 채팅방 목록 한 줄
export function listLine(room: string, last: ChatMsg | undefined, unread: number, me: string, r: Rosters) {
  const head = `${roomName(room, me, r)} (${room})`
  if (!last) return `- ${head}: 아직 메시지 없음`
  return `- ${head}: 안 읽음 ${unread} · 마지막 ${last.day.slice(5)} ${last.t.slice(0, 5)} ${last.fromRank} ${last.fromName}: ${last.text.slice(0, 40)}`
}

export const historyLine = (m: ChatMsg) => `[${m.day.slice(5)} ${m.t.slice(0, 5)}] ${m.fromRank} ${m.fromName}: ${m.text}`

// 시스템구축팀 과장이 남의 채팅을 보려는가(부장 허가가 필요한가)
// room: 단톡방 이름·사람 이름·방 아이디, of: 누구 핸드폰으로 볼지(비우면 자기)
export function needsBossOk(input: { room?: unknown; of?: unknown }, me: Pick<ChatMember, 'id' | 'name'>): boolean {
  const of = typeof input.of === 'string' ? input.of.trim().split(/\s+/).pop() ?? '' : ''
  if (of !== '' && of !== me.name && of !== me.id) return true
  const room = typeof input.room === 'string' ? input.room.trim() : ''
  if (room === '' ) return false
  if (room === 'story' || room === TEAM_NAME.story || room === `${TEAM_NAME.story} 단톡방`) return true
  const pair = dmPair(room)
  if (pair) return !pair.includes(me.id)
  return false
}

// ── 방 요약(부장 승인, 2026-12-06) ──
// 상황판은 최근 메시지 일부만 받으므로, 채팅 목록과 안 읽은 수는 방마다 요약 문서로 센다.
// chatroom/<방 문서 이름>: { room, members, last, ats: [[at, 보낸 사람]…](최근 ROOM_ATS건, 시간순), count, updated }
// 두 세션의 장치가 새 메시지를 볼 때마다 그 방 메시지 전체로 다시 계산해 쓴다. 원래 메시지에서 늘 같은 결과가 나오므로
// 두 장치가 함께 써도 어긋나지 않는다.
export const CHAT_ROOM = 'chatroom'
export const ROOM_ATS = 500
export const roomDocId = (room: string) => room.replace(/[:|]/g, '_')

export type RoomSummary = {
  room: string
  members: string[]
  last: { at: number; from: string; fromName: string; fromRank: string; text: string } | null
  ats: [number, string][]
  count: number
  updated: string
}

export function summarizeRoom(room: string, msgs: ChatMsg[], r: Rosters, updated: string): RoomSummary {
  const list = msgs.filter(m => m.room === room && typeof m.at === 'number').sort((a, b) => a.at - b.at)
  const lm = list[list.length - 1]
  return {
    room,
    members: lm?.members?.length ? lm.members : roomMembers(room, r),
    last: lm ? { at: lm.at, from: lm.from, fromName: lm.fromName, fromRank: lm.fromRank, text: lm.text } : null,
    ats: list.slice(-ROOM_ATS).map(m => [m.at, m.from] as [number, string]),
    count: list.length,
    updated,
  }
}
