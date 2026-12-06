// 상황판 시험. 작성: 시스템구축팀 과장
import { expect, test } from 'claude-code/testing'

const ROOT = '/home/user/workflow'
const FILES: Record<string, string> = {
  'company/roster.json': JSON.stringify({
    members: [
      { id: 'han-doyun', name: '한도윤', rank: '과장', role: '과장', seat: 'lead', agent: null },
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
    takeovers: [{ time: '2026-12-05 15:10', project: '신작', why: '세션이 바뀜' }],
  }),
  'projects/신작/board.json': JSON.stringify({
    cards: [{ id: 'C01', title: '서지민 예시안', assignee: '서지민', column: '진행 중', stage: '각자 기획' }],
  }),
  'company/staff/서지민.md': '# 인사 파일: 대리 서지민',
  'company/stat-log.md': '| a | 서지민 | 열정 | 70 → 72 | 3안 진입 | x |',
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
  test(`배치도가 그려지고 버튼은 없다 (${surface})`, async ($, on) => {
    const sent: string[] = []
    const written: string[] = []
    engine(on, sent, written)
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /단계: 각자 기획/ })).toBeTruthy()
    // 버튼과 우체통은 HTML 상황판에만 있다
    expect(await ui.find({ type: 'Button', key: 'w-내부회의' })).toBeFalsy()
    expect(await ui.find({ type: 'Button', key: 'mailbox' })).toBeFalsy()
    expect(await ui.find({ type: 'Text', text: /버튼과 우체통은 HTML 상황판에 있습니다/ })).toBeTruthy()
    // 작업보드 카드와 한 일 기록
    expect(await ui.find({ type: 'Text', text: /^서지민 예시안$/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /진행 중 1/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /메이플스토리 구조 분석 1절 저장/ })).toBeTruthy()
    if (surface === 'desktop') {
      expect(await ui.find({ type: 'Svg' })).toBeTruthy()
    }

    // 직원을 고르면 프로필 카드
    await ui.press({ key: 'seat-seo-jimin' })
    expect(await ui.find({ type: 'Text', text: /열정 72/ })).toBeTruthy()
    expect(await ui.find({ type: 'Button', key: 'open-staff' })).toBeTruthy()

    // 인사 파일 전체 화면: 한 일 사이에 이어받은 기록이 상황판처럼 보인다
    await ui.press({ key: 'open-staff' })
    expect(await ui.find({ type: 'Text', text: /이어받음 · 업무 신작 · 2026-12-05 15:10/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /2026-12-05 14:02 메이플스토리 구조 분석 1절 저장/ })).toBeTruthy()
    await ui.press({ key: 'back' })

    // 패널은 보기 전용: 무엇을 눌러도 과장에게 요청이 가거나 파일이 생기지 않는다
    expect(sent.length).toBe(0)
    expect(written.length).toBe(0)
    await ui.unmount()
  })
}
