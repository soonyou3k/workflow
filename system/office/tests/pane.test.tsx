// 상황판 시험. 작성: 시스템 구축 담당(과장 한도윤)
import { expect, test } from 'claude-code/testing'

const ROOT = '/home/user/workflow'
const FILES: Record<string, string> = {
  'company/roster.json': JSON.stringify({
    members: [
      { id: 'han-doyun', name: '한도윤', rank: '과장', role: '팀장', seat: 'lead', agent: null },
      { id: 'seo-jimin', name: '서지민', rank: '대리', role: '', seat: 'r1', agent: 'office:seo-jimin' },
    ],
  }),
  'company/stats.json': JSON.stringify({
    people: {
      한도윤: { 열정: 70, 행복도: 70, 목표: { 내용: '보고 통과', 기준: '', 달성도: 0 } },
      서지민: { 열정: 72, 행복도: 65, 목표: { 내용: '최종 채택', 기준: '', 달성도: 30 } },
    },
  }),
  'company/relations.json': JSON.stringify({ pairs: { '한도윤|서지민': 58 } }),
  'company/current.json': JSON.stringify({ project: '신작', stage: '각자 기획', meeting: null }),
  'company/status/서지민.json': JSON.stringify({
    name: '서지민',
    state: '조사 중',
    task: '참고작 분석',
    updated: '',
    history: [{ time: '2026-12-05 14:02', text: '메이플스토리 구조 분석 1절 저장' }],
  }),
  'projects/신작/board.json': JSON.stringify({
    cards: [{ id: 'C01', title: '서지민 예시안', assignee: '서지민', column: '진행 중', stage: '각자 기획' }],
  }),
  'company/staff/서지민.md': '# 인사 파일: 대리 서지민',
  'company/stat-log.md': '| a | 서지민 | 열정 | 70 → 72 | 3안 진입 | x |',
  'company/mailbox/20261205-1200-서지민.md': '# 불만\n업무가 몰렸습니다.',
}

const PANE = {
  plugin: 'office',
  component: 'Pane',
  requestId: 'office',
  props: { title: '스토리기획팀 상황판', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

function engine(on: any, sent: string[], written: string[]) {
  on('session.cwd', () => ({ value: ROOT }))
  on('fs.exists', (_: unknown, e: { path: string }) => ({ value: e.path === `${ROOT}/company/roster.json` }))
  on('fs.read', (_: unknown, e: { path: string }) => {
    const rel = e.path.slice(ROOT.length + 1)
    if (rel in FILES) return { value: FILES[rel] }
    throw new Error(`없음: ${rel}`)
  })
  on('fs.list', (_: unknown, e: { path: string }) => {
    const rel = e.path.slice(ROOT.length + 1) + '/'
    const names = Object.keys(FILES)
      .filter(k => k.startsWith(rel) && !k.slice(rel.length).includes('/'))
      .map(k => ({ name: k.slice(rel.length), kind: 'file', size: 1, mtimeMs: 0, isLink: false }))
    return { value: names }
  })
  on('fs.write', (_: unknown, e: { path: string }) => {
    written.push(e.path)
    return { value: undefined }
  })
  on('clock.now', () => ({ value: Date.UTC(2026, 11, 5, 3, 0, 0) }))
  on('prompt.submit', (_: unknown, e: { text: string }) => {
    sent.push(e.text)
    return { text: e.text }
  })
  on('ui.toast', () => ({ value: undefined }))
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`배치도와 버튼이 그려진다 (${surface})`, async ($, on) => {
    const sent: string[] = []
    const written: string[] = []
    engine(on, sent, written)
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /단계: 각자 기획/ })).toBeTruthy()
    expect(await ui.find({ type: 'Button', key: 'w-내부회의' })).toBeTruthy()
    // 작업보드 카드와 한 일 기록
    expect(await ui.find({ type: 'Text', text: /^서지민 예시안$/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /진행 중 1/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /메이플스토리 구조 분석 1절 저장/ })).toBeTruthy()
    if (surface === 'desktop') {
      expect(await ui.find({ type: 'Svg' })).toBeTruthy()
    }

    // [내부회의]: 요청 파일을 남기고 팀장에게 전달
    await ui.press({ key: 'w-내부회의' })
    expect(written.some(p => p.includes('/company/requests/') && p.includes('내부회의'))).toBe(true)
    expect(sent.some(t => t.startsWith('[상황판 요청] 내부회의'))).toBe(true)

    // 직원 대상 버튼은 직원을 고르기 전에는 전달하지 않는다
    const before = sent.length
    await ui.press({ key: 't-포상' })
    expect(sent.length).toBe(before)

    // 직원을 고르면 프로필 카드, 그 뒤 포상 버튼은 대상과 함께 전달
    await ui.press({ key: 'seat-seo-jimin' })
    expect(await ui.find({ type: 'Text', text: /열정 72/ })).toBeTruthy()
    expect(await ui.find({ type: 'Button', key: 'open-staff' })).toBeTruthy()
    await ui.press({ key: 't-포상' })
    expect(sent.some(t => t.includes('포상 (대상: 대리 서지민)'))).toBe(true)

    // 우체통은 부장 화면에만: 열어도 팀장에게 아무것도 가지 않는다
    const n = sent.length
    await ui.press({ key: 'mailbox' })
    expect(await ui.find({ type: 'Text', text: /우체통 \(부장 전용\)/ })).toBeTruthy()
    expect(sent.length).toBe(n)
    await ui.unmount()
  })
}
