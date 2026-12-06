// 기억 노트 형식과 달별 나누기 시험. 작성: 시스템구축팀 과장
import { expect, test } from 'claude-code/testing'

import { applyEdits, checkNote, HEADINGS, kstNow, mergeLog, splitHistory, splitLog, stampNote } from '../hooks/memo'

const good = (body = '- 세계관은 산해도 방향으로 간다 (2026-12-06 10:00)') =>
  `# 기억 노트: 대리 서지민\n마지막으로 고친 시각: 2026-12-06 10:00\n\n${HEADINGS.map(h => `## ${h}\n${h === '핵심' ? body : ''}\n`).join('\n')}`

test('형식: 맞는 노트는 통과한다', () => {
  expect(checkNote(good())).toBe(null)
  expect(checkNote(good(''))).toBe(null)
})

test('형식: 제목, 시각, 길이를 본다', () => {
  expect(checkNote('아무 글')).not.toBe(null)
  expect(checkNote(good().replace('## 다음 할 일', '## 할 일'))).toContain('다음 할 일')
  expect(checkNote(good('- 시각 없는 항목'))).toContain('시각이 없는 항목')
  expect(checkNote(good('- 첫 줄 (2026-12-06 10:00)\n  이어지는 설명'))).toBe(null)
  expect(checkNote(good(`- ${'가'.repeat(7000)} (2026-12-06 10:00)`))).toContain('6000자')
})

test('형식: 여섯 제목은 한 번씩만 둔다', () => {
  // 노트 끝에 빈 제목 넷이 한 번 더 붙은 경우(2026-12-06 사원 임서준 노트에서 실제로 생김)
  const dup = `${good()}\n## 안건별 내 입장과 이유\n\n## 동료와 있었던 일\n\n## 다음 할 일\n\n## 바뀐 것 (이전 → 지금, 이유)\n`
  const why = checkNote(dup)
  expect(why).toContain('같은 제목이 두 번 이상 있습니다')
  expect(why).toContain('"## 안건별 내 입장과 이유" 2번')
  expect(why).toContain('"## 바뀐 것" 2번')
  expect(why).not.toContain('"## 핵심"')
  expect(checkNote(good().replace('## 핵심', '## 핵심\n- 가 (2026-12-06 10:00)\n\n## 핵심'))).toContain('"## 핵심" 2번')
  // 제목이 아닌 본문 줄에 같은 낱말이 있는 것은 괜찮다
  expect(checkNote(good('- 다음 할 일은 정리다 (2026-12-06 10:00)'))).toBe(null)
  expect(checkNote(good('- ### 핵심 메모 (2026-12-06 10:00)'))).toBe(null)
})

test('시각 줄 채우기와 고치기 적용', () => {
  expect(stampNote(good(), '2026-12-07 09:30')).toContain('마지막으로 고친 시각: 2026-12-07 09:30')
  expect(applyEdits('가나다', [{ old_string: '나', new_string: '라' }])).toBe('가라다')
  expect(applyEdits('가나나', [{ old_string: '나', new_string: '라' }])).toBe(null)
  expect(applyEdits('가나나', [{ old_string: '나', new_string: '라', replace_all: true }])).toBe('가라라')
  expect(applyEdits('가', [{ old_string: '없음', new_string: '라' }])).toBe(null)
  expect(kstNow(Date.UTC(2026, 11, 6, 15, 30))).toBe('2026-12-07 00:30')
})

test('달별 나누기: 지난달 것만 옮긴다', () => {
  const h = [{ time: '2026-12-01 10:00' }, { time: '2026-11-30 09:00' }, { time: '2026-10-02 09:00' }]
  const { keep, moved } = splitHistory(h, '2026-12')
  expect(keep.length).toBe(1)
  expect(Object.keys(moved).sort()).toEqual(['2026-10', '2026-11'])

  const log = '# 기록\n\n## 회의 발언\n\n| 일자 | 회의 |\n|---|---|\n| 2026-11-20 | 가 |\n| 2026-12-02 | 나 |\n\n## 받은 피드백\n\n| 일자 | 내용 |\n|---|---|\n| 2026-11-21 | 다 |\n'
  const s = splitLog(log, '2026-12')
  expect(s.keep).toContain('| 2026-12-02 | 나 |')
  expect(s.keep).not.toContain('2026-11-20')
  expect(s.keep).toContain('|---|---|')
  const nov = s.moved['2026-11'] ?? []
  expect(nov.length).toBe(2)
  const merged = mergeLog(null, '# 지난 기록', nov)
  expect(merged).toContain('## 회의 발언')
  expect(merged).toContain('| 2026-11-21 | 다 |')
  const again = mergeLog(merged, '# 지난 기록', [{ heading: '## 회의 발언', header: [], rows: ['| 2026-11-25 | 라 |'] }])
  expect(again.indexOf('| 2026-11-25 | 라 |')).toBeGreaterThan(again.indexOf('| 2026-11-20 | 가 |'))
  expect(again.indexOf('| 2026-11-25 | 라 |')).toBeLessThan(again.indexOf('## 받은 피드백'))
})
