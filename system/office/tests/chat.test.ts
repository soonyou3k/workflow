// 회사 채팅 규칙 시험. 작성: 시스템구축팀 과장
import { expect, test } from 'claude-code/testing'
import {
  BOSS, chatDelivery, withGwa, roomDocId, summarizeRoom, ROOM_ATS, dmRoom, everyone, groupsOf, kst, makeMsg, needsBossOk, receives, resolveTo, roomMembers, roomName, unreadCount,
  type ChatMember, type Rosters,
} from '../hooks/chat'

const han: ChatMember = { id: 'han-doyun', name: '한도윤', rank: '과장', lead: true }
const jimin: ChatMember = { id: 'seo-jimin', name: '서지민', rank: '대리', lead: false, agent: 'office:seo-jimin' }
const oh: ChatMember = { id: 'oh-sejin', name: '오세진', rank: '과장', lead: true }
const im: ChatMember = { id: 'im-seojun', name: '임서준', rank: '사원', lead: false, agent: 'office:im-seojun' }
const sec: ChatMember = { id: 'secretary-1', name: '비서', rank: '사원', lead: false, agent: 'office:sec', dept: '비서실' }
const R: Rosters = { story: [han, jimin], system: [oh, im] }

test('단톡방 둘: 팀 사람 + 부장, 비서는 두 방 모두', () => {
  expect(roomMembers('story', R)).toEqual(['han-doyun', 'seo-jimin', 'boss'])
  expect(roomMembers('system', R)).toEqual(['oh-sejin', 'im-seojun', 'boss'])
  const R2: Rosters = { story: [han, jimin, sec], system: [oh, im] }
  expect(roomMembers('story', R2)).toEqual(['han-doyun', 'seo-jimin', 'boss', 'secretary-1'])
  expect(roomMembers('system', R2)).toEqual(['oh-sejin', 'im-seojun', 'boss', 'secretary-1'])
  expect(groupsOf('boss', R)).toEqual(['story', 'system'])
  expect(groupsOf('im-seojun', R)).toEqual(['system'])
  expect(groupsOf('secretary-1', R2)).toEqual(['story', 'system'])
  // 해고되어 명단에서 빠지면 방에서도 빠진다
  expect(roomMembers('story', { ...R, story: [han] })).toEqual(['han-doyun', 'boss'])
  expect(everyone(R).map(m => m.id)).toEqual(['boss', 'han-doyun', 'seo-jimin', 'oh-sejin', 'im-seojun'])
})

test('보내는 곳: 단톡방 이름, 사람 이름(팀이 달라도 1:1), 들어 있지 않은 방과 자기 자신은 안 됨', () => {
  expect(resolveTo('스토리기획팀', jimin, R)).toEqual({ room: 'story' })
  expect(resolveTo('시스템구축팀 단톡방', im, R)).toEqual({ room: 'system' })
  expect('error' in resolveTo('시스템구축팀', jimin, R)).toBe(true)
  expect(resolveTo('사원 임서준', jimin, R)).toEqual({ room: dmRoom('seo-jimin', 'im-seojun') })
  expect(resolveTo('규냥', jimin, R)).toEqual({ room: 'dm:boss|seo-jimin' })
  expect(resolveTo('부장 규냥', oh, R)).toEqual({ room: 'dm:boss|oh-sejin' })
  expect('error' in resolveTo('서지민', jimin, R)).toBe(true)
  expect('error' in resolveTo('아무개', jimin, R)).toBe(true)
  expect(dmRoom('b', 'a')).toBe(dmRoom('a', 'b'))
})

test('메시지 문서와 안 읽은 사람 수', () => {
  const at = Date.UTC(2026, 11, 6, 10, 30, 5, 7) // 한국 19:30:05
  expect(kst(at)).toEqual({ day: '2026-12-06', t: '19:30:05', id: '20261206193005007' })
  const m = makeMsg(jimin, 'story', '안녕하세요', at, R)
  expect(m.path).toBe('chat/20261206193005007-seo-jimin')
  expect(m.data).toEqual({ day: '2026-12-06', t: '19:30:05', at, room: 'story', from: 'seo-jimin', fromName: '서지민', fromRank: '대리', text: '안녕하세요', members: ['han-doyun', 'seo-jimin', 'boss'] })
  expect(receives(m.data, 'han-doyun')).toBe(true)
  expect(receives(m.data, 'seo-jimin')).toBe(false)
  expect(receives(m.data, 'oh-sejin')).toBe(false)
  expect(unreadCount(m.data, {})).toBe(2)
  expect(unreadCount(m.data, { boss: { story: at } })).toBe(1)
  expect(unreadCount(m.data, { boss: { story: at }, 'han-doyun': { story: at + 5 } })).toBe(0)
})

test('전하는 글: 방, 시각, 보낸 사람, 원문, 반드시 답하기', () => {
  const at = Date.UTC(2026, 11, 6, 5, 21, 0)
  const a = makeMsg(BOSS, 'dm:boss|han-doyun', '한 과장, 잠깐 와요.', at, R).data
  const t = chatDelivery([a], han, R)
  expect(t).toContain('[채팅 · 부장 규냥과의 1:1 · 14:21] 부장 규냥: 한 과장, 잠깐 와요.')
  expect(t).toContain('반드시 답하고')
  expect(roomName('story', 'boss', R)).toBe('스토리기획팀 단톡방')
  expect(roomName('dm:im-seojun|oh-sejin', 'oh-sejin', R)).toBe('사원 임서준과의 1:1')
  expect(roomName('dm:han-doyun|seo-jimin', 'han-doyun', R)).toBe('대리 서지민과의 1:1')
  expect(roomName('dm:boss|seo-jimin', 'boss', R)).toBe('대리 서지민과의 1:1')
  expect(withGwa('정태오')).toBe('정태오와')
})

test('시스템구축팀 과장이 남의 채팅을 보면 부장 허가', () => {
  const me = { id: 'oh-sejin', name: '오세진' }
  expect(needsBossOk({}, me)).toBe(false)
  expect(needsBossOk({ room: '시스템구축팀' }, me)).toBe(false)
  expect(needsBossOk({ room: '한도윤' }, me)).toBe(false)
  expect(needsBossOk({ room: 'dm:han-doyun|oh-sejin' }, me)).toBe(false)
  expect(needsBossOk({ room: '스토리기획팀' }, me)).toBe(true)
  expect(needsBossOk({ room: 'story' }, me)).toBe(true)
  expect(needsBossOk({ room: 'dm:boss|han-doyun' }, me)).toBe(true)
  expect(needsBossOk({ of: '서지민' }, me)).toBe(true)
  expect(needsBossOk({ of: '과장 오세진' }, me)).toBe(false)
})

test('방 요약: 마지막 메시지, 최근 시각과 보낸 사람, 메시지 수. 방 문서 이름은 : 와 | 를 _ 로', () => {
  expect(roomDocId('dm:boss|han-doyun')).toBe('dm_boss_han-doyun')
  expect(roomDocId('story')).toBe('story')
  const at = Date.UTC(2026, 11, 6, 10, 0)
  const a = makeMsg(jimin, 'story', '첫 말', at, R).data
  const b = makeMsg(han, 'story', '둘째 말', at + 1000, R).data
  const c = makeMsg(han, 'dm:han-doyun|seo-jimin', '다른 방', at + 2000, R).data
  const sum = summarizeRoom('story', [b, c, a], R, '2026-12-06 19:00')
  expect(sum).toEqual({ room: 'story', members: ['han-doyun', 'seo-jimin', 'boss'], last: { at: at + 1000, from: 'han-doyun', fromName: '한도윤', fromRank: '과장', text: '둘째 말' }, ats: [[at, 'seo-jimin'], [at + 1000, 'han-doyun']], count: 2, updated: '2026-12-06 19:00' })
  // 메시지가 없는 방은 방 사람 규칙으로, 최근 ROOM_ATS건만 담는다
  expect(summarizeRoom('system', [], R, 'x')).toMatchObject({ members: ['oh-sejin', 'im-seojun', 'boss'], last: null, ats: [], count: 0 })
  const many = Array.from({ length: ROOM_ATS + 5 }, (_, i) => makeMsg(jimin, 'story', String(i), at + i, R).data)
  const big = summarizeRoom('story', many, R, 'x')
  expect(big.count).toBe(ROOM_ATS + 5)
  expect(big.ats.length).toBe(ROOM_ATS)
  expect(big.ats[0]![0]).toBe(at + 5)
})
