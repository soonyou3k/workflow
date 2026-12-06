// 직원 대화 규칙 시험. 작성: 시스템 구축 담당
import { expect, test } from 'claude-code/testing'

import { BREAK_DEFAULT, breakPick, breakSettings, breakText, convKey, deliveryText, feelDelta, hearers, LONG_AT, LONG_EVERY, longNotice, pairKey, parseTalk, roomOf, talkBatches, TALK_DOC_MAX, type BreakState, type Person, type TalkLine } from '../hooks/talk'

const P = (id: string, name: string, rank: string, room: Person['room'], lead = false): Person => ({ id, name, rank, room, lead, agent: lead ? undefined : `office:${id}` })
const han = P('han', '한도윤', '과장', '탕비실', true)
const jimin = P('jimin', '서지민', '대리', '탕비실')
const taeo = P('taeo', '정태오', '주임', '탕비실')
const yuna = P('yuna', '최유나', '신입사원', '사무실')
const people = [han, jimin, taeo, yuna]

test('있는 방은 상황판과 같은 규칙으로 정한다', () => {
  expect(roomOf('대기', false, false)).toBe('탕비실')
  expect(roomOf(undefined, false, false)).toBe('탕비실')
  expect(roomOf('기획 중', false, false)).toBe('사무실')
  expect(roomOf('회의 중', false, true)).toBe('회의실')
  expect(roomOf('기획 중', false, true)).toBe('사무실')
  expect(roomOf('대기', true, true)).toBe('회의실')
  expect(roomOf('부장실 보고', true, true)).toBe('부장실')
  expect(roomOf('부장실 면담', false, false)).toBe('부장실')
  expect(roomOf('부장실 대기', false, false)).toBe('비서실')
})

test('방 전체 말은 같은 방 사람만 듣고, 귓속말은 고른 사람만 듣는다', () => {
  const all = hearers(jimin, people)
  expect('list' in all && all.list.map(p => p.name)).toEqual(['한도윤', '정태오'])
  const w = hearers(jimin, people, ['주임 정태오'])
  expect('list' in w && w.list.map(p => p.name)).toEqual(['정태오'])
  expect('error' in hearers(jimin, people, ['최유나'])).toBe(true) // 다른 방
  expect('error' in hearers(jimin, people, ['서지민'])).toBe(true) // 자기 자신
  expect('error' in hearers(jimin, people, ['없는사람'])).toBe(true)
})

test('대화가 길어지면 그 자리에서 직급이 가장 높은 사람에게 알린다', () => {
  expect(longNotice(LONG_AT - 1, jimin, [taeo, han])).toBeNull()
  expect(longNotice(LONG_AT, jimin, [taeo, han])?.name).toBe('한도윤')
  expect(longNotice(LONG_AT + 1, jimin, [taeo])).toBeNull()
  expect(longNotice(LONG_AT + LONG_EVERY, taeo, [jimin])?.name).toBe('서지민')
  expect(convKey(jimin, [taeo], true)).toBe(convKey(taeo, [jimin], true))
  expect(convKey(jimin, [taeo], false)).toBe('방:탕비실')
})

test('전하는 글에 방, 말한 사람, 원문, 같은 방 사람이 들어간다', () => {
  const l: TalkLine = { t: '13:05:01', kind: '말', room: '탕비실', from: '대리 서지민', to: ['주임 정태오'], whisper: true, urgent: false, text: '커피 드실래요?' }
  const s = deliveryText([l], taeo, [han, jimin, taeo], ['[장치 알림] 예시'])
  expect(s).toContain('[귓속말 · 탕비실 · 13:05] 대리 서지민 → 나: 커피 드실래요?')
  expect(s).toContain('[장치 알림] 예시')
  expect(s).toContain('같은 방: 과장 한도윤, 대리 서지민')
})

test('느낌과 친밀도 쌍', () => {
  expect([feelDelta('좋았다'), feelDelta('보통'), feelDelta('불편했다')]).toEqual([1, 0, -1])
  expect(pairKey({ '한도윤|서지민': 50 }, '서지민', '한도윤')).toBe('한도윤|서지민')
  expect(pairKey({ '한도윤|서지민': 50 }, '한도윤', '서지민')).toBe('한도윤|서지민')
})

test('대화 기록을 문서로 나누고, 덜 찬 마지막 문서는 다시 보낸다', () => {
  const line = (i: number): TalkLine => ({ t: `13:00:${String(i % 60).padStart(2, '0')}`, kind: '말', room: '사무실', from: 'a', to: [], whisper: false, urgent: false, text: String(i) })
  const text = Array.from({ length: TALK_DOC_MAX + 5 }, (_, i) => JSON.stringify(line(i))).join('\n') + '\n깨진 줄\n'
  const rows = parseTalk(text)
  expect(rows.length).toBe(TALK_DOC_MAX + 5)
  expect(talkBatches(rows, 0, '2026-12-06').map(b => b.path)).toEqual(['talk/20261206-00001', `talk/20261206-${String(TALK_DOC_MAX + 1).padStart(5, '0')}`])
  const again = talkBatches(rows, TALK_DOC_MAX + 2, '2026-12-06')
  expect(again.length).toBe(1)
  expect(again[0]!.end).toBe(TALK_DOC_MAX + 5)
  expect((again[0]!.data.lines as unknown[]).length).toBe(5)
})

test('쉬는 시간 대화 설정: 없으면 처음 값(1시간, 하루 10번), 범위 밖은 가장자리로', () => {
  expect(breakSettings(null)).toEqual(BREAK_DEFAULT)
  expect(BREAK_DEFAULT.everyMin).toBe(60)
  expect(breakSettings({ on: false, everyMin: 5, perDay: 100 })).toEqual({ on: false, everyMin: 30, perDay: 48 })
  expect(breakSettings({ everyMin: '90', perDay: '3' })).toEqual({ on: true, everyMin: 90, perDay: 3 })
  expect(breakSettings({ everyMin: 'x', perDay: null })).toEqual(BREAK_DEFAULT)
})

test('쉬는 시간 대화: 탕비실에서 쉬는 직원 가운데 가장 오래 불리지 않은 사람을 부른다', () => {
  const day = '2026-12-06'
  const st: BreakState = { day, count: 0, lastRun: 1, called: { jimin: 100 } }
  const o = { day, meeting: false, hold: false, rand: () => 0 }
  const got = breakPick(people, st, BREAK_DEFAULT, o)
  expect('who' in got && got.who.name).toBe('정태오')                // 과장은 부르지 않고, 서지민은 최근에 불렸다
  expect(breakPick(people, st, BREAK_DEFAULT, { ...o, busy: p => p.id === 'taeo' })).toEqual({ who: jimin })
  expect(breakPick(people, st, { ...BREAK_DEFAULT, on: false }, o)).toEqual({ skip: '꺼져 있음' })
  expect(breakPick(people, st, BREAK_DEFAULT, { ...o, meeting: true })).toEqual({ skip: '회의 중' })
  expect(breakPick(people, st, BREAK_DEFAULT, { ...o, hold: true })).toEqual({ skip: '부장 질문으로 멈춤' })
  expect(breakPick(people, { ...st, count: 10 }, BREAK_DEFAULT, o)).toEqual({ skip: '오늘 한도를 다 씀' })
  expect('who' in breakPick(people, { ...st, day: '2026-12-05', count: 10 }, BREAK_DEFAULT, o)).toBe(true) // 날이 바뀌면 다시 센다
  expect(breakPick([han, jimin, yuna], st, BREAK_DEFAULT, o)).toEqual({ skip: '탕비실에서 쉬는 직원이 둘보다 적음' })
})

test('쉬는 시간에 부른 직원에게 보내는 글: 같은 방 사람과, 할 말이 없으면 말하지 않는다는 지침', () => {
  const s = breakText(taeo, [han, jimin, taeo])
  expect(s).toContain('같은 방: 과장 한도윤, 대리 서지민')
  expect(s).toContain('할 말이 없으면 아무것도 하지 말고 끝냅니다')
})
