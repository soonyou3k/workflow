// 시스템 기록 올리기 시험. 작성: 시스템구축팀 과장
import { expect, test } from 'claude-code/testing'

import { batches, DOC_MAX, parseRows } from '../hooks/syslog'

const head = '# 시스템 기록\n\n| 시각 | 누가 | 한 일 | 대상 | 결과 |\n|---|---|---|---|---|\n'
const row = (i: number) => `| 11:${String(i % 60).padStart(2, '0')}:00 | 대리 서지민 | 파일 쓰기 | a\\|b.md | 통과 |`

test('기록 파일의 표 줄만 읽고, 칸 안의 세로줄을 살린다', () => {
  const rows = parseRows(`${head}${row(1)}\n${row(2)}\n`)
  expect(rows.length).toBe(2)
  expect(rows[0]).toEqual({ t: '11:01:00', who: '대리 서지민', act: '파일 쓰기', target: 'a|b.md', result: '통과' })
})

test('올린 줄 다음부터 나누고, 문서 경로는 시작 줄 번호로 정한다', () => {
  const rows = parseRows(head + Array.from({ length: DOC_MAX + 15 }, (_, i) => row(i)).join('\n'))
  const all = batches(rows, 0, '2026-12-06', 'lead')
  expect(all.length).toBe(2)
  expect(all[0]!.path).toBe('syslog/20261206-lead-00001')
  expect(all[1]!.path).toBe(`syslog/20261206-lead-${String(DOC_MAX + 1).padStart(5, '0')}`)
  expect(all[1]!.end).toBe(DOC_MAX + 15)
  expect(batches(rows, DOC_MAX + 15, '2026-12-06', 'lead').length).toBe(0)
  const rest = batches(rows, 10, '2026-12-06', 'system')
  expect(rest[0]!.path).toBe('syslog/20261206-system-00011')
  expect((rest[0]!.data as { session: string }).session).toBe('시스템구축팀 세션')
})
