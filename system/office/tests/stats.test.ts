// 수치(열정, 행복도, 목표 달성도, 친밀도) 시험. 작성: 시스템구축팀 과장
// 부장 지시(2026-12-06): 수치는 부장님만 보신다. 과장과 직원은 숫자를 모른다.
// 1. 기준표대로 바꾸고 변동 기록을 남긴다. 목표 달성도는 사건과 맞춘다
// 2. 기획팀 세션이 켜지면 저장소의 예전 수치 파일을 저장 공간으로 옮기고 지운다
// 3. 있었던 일 알리기와 느낌 남기기의 답에 숫자가 없다
// 4. 차단: 수치 파일, 저장 공간 stats/·statlog/, 수치 기준표는 과장, 직원, 그 밖의 에이전트가 못 본다. 직원은 운영 문서를 읽지 않는다
import { expect, test } from 'claude-code/testing'

import { judge, type Ctx, type Who } from '../hooks/gate'
import { applyEvent, ensurePeople, gradeOf, parseOldLog, parseSteps, raiseDelta, type Stats } from '../hooks/stats'

const ROOT = '/home/user/workflow'

test('기준표대로 바꾸고 목표 달성도를 사건과 맞춘다', () => {
  expect(parseSteps('3안 30%, 2안 60%, 최종 100%', '내 기획안 최종 채택')).toEqual([
    { 사건: '3안', 달성도: 30 },
    { 사건: '2안', 달성도: 60 },
    { 사건: '최종', 달성도: 100 },
  ])
  expect(parseSteps('진입 시 100%', '내 기획안 3안 후보 진입')).toEqual([{ 사건: '3안', 달성도: 100 }])
  expect(parseSteps('승진 시 100%', '대리 승진')).toEqual([{ 사건: '승진', 달성도: 100 }])
  expect(parseSteps('평가 등급에 따라', '첫 업무평가에서 좋은 평가 받기')).toEqual([{ 사건: '평가', 달성도: 0 }])
  expect(parseSteps('부장님이 보시고 정함', '좋은 평가')).toBeNull()
  expect(raiseDelta(3)).toBe(5)
  expect(raiseDelta(7)).toBe(7)
  expect(raiseDelta(20)).toBe(10)

  const s: Stats = {
    updated: '',
    people: {
      서지민: { 열정: 70, 행복도: 70, 목표: { 내용: '내 기획안 최종 채택', 기준: '3안 30%, 2안 60%, 최종 100%', 달성도: 0 } },
      정태오: { 열정: 98, 행복도: 5, 목표: { 내용: '대리 승진', 기준: '승진 시 100%', 달성도: 0 } },
      최유나: { 열정: 70, 행복도: 70, 목표: { 내용: '첫 업무평가에서 좋은 평가 받기', 기준: '평가 등급에 따라', 달성도: 0 } },
      이하은: { 열정: 70, 행복도: 70, 목표: { 내용: '좋은 평가', 기준: '부장님이 보시고 정함', 달성도: 0 } },
    },
    pairs: { '서지민|정태오': 50 },
  }
  expect(ensurePeople(s, ['서지민', '정태오', '최유나', '이하은', '윤재민'])).toBe(true)
  expect(s.people['윤재민']!.열정).toBe(70)
  const day = '2026-12-06'
  const r1 = applyEvent(s, { kind: '2안', who: '서지민', why: '회의록 a.md' }, day)
  expect('error' in r1).toBe(false)
  expect(s.people['서지민']!.열정).toBe(75)
  expect(s.people['서지민']!.목표.달성도).toBe(60)
  // 낮은 단계가 와도 달성도는 내려가지 않는다
  applyEvent(s, { kind: '3안 후보', who: '서지민' }, day)
  expect(s.people['서지민']!.목표.달성도).toBe(60)
  // 0~100을 넘지 않는다
  applyEvent(s, { kind: '승진', who: '정태오' }, day)
  expect(s.people['정태오']!.열정).toBe(100)
  expect(s.people['정태오']!.목표.달성도).toBe(100)
  applyEvent(s, { kind: '감봉', who: '정태오' }, day)
  expect(s.people['정태오']!.행복도).toBe(0)
  // 친밀도: 지지 +3, 같은 업무 세 번째 충돌부터 −5 더
  applyEvent(s, { kind: '의견 지지', who: '정태오', other: '서지민' }, day)
  expect(s.pairs['서지민|정태오']).toBe(53)
  for (let i = 0; i < 3; i++) applyEvent(s, { kind: '의견 충돌', who: '서지민', other: '정태오', project: 'p' }, day)
  expect(s.pairs['서지민|정태오']).toBe(53 - 2 - 2 - 7)
  applyEvent(s, { kind: '함께 디벨롭', who: '최유나', other: '윤재민' }, day)
  expect(s.pairs['최유나|윤재민']).toBe(55)
  // 평가 등급으로 정하는 목표: S·A 100, B 50, C 이하 0. '첫 업무평가'는 처음 받은 평가만 센다
  expect('error' in applyEvent(s, { kind: '업무평가', who: '최유나', grade: '우수' }, day)).toBe(true)
  expect(s.people['최유나']!.목표.평가).toBeUndefined()
  // 등급: S 90점 이상, A 80점 이상, B 70점 이상, C 50점 이상, D 50점 미만. 점수로 적어도 된다
  expect([gradeOf('90'), gradeOf('89'), gradeOf('80점'), gradeOf('79.5'), gradeOf('70'), gradeOf('50'), gradeOf('49'), gradeOf('0')]).toEqual(['S', 'A', 'A', 'B', 'B', 'C', 'D', 'D'])
  expect([gradeOf('a'), gradeOf('101'), gradeOf('AB'), gradeOf('')]).toEqual(['A', null, null, null])
  const g1 = applyEvent(s, { kind: '업무평가', who: '최유나', grade: '75' }, day)
  expect('rows' in g1 && g1.rows[0]!.change).toBe('0 → 50')
  expect(s.people['최유나']!.목표.달성도).toBe(50)
  applyEvent(s, { kind: '업무평가', who: '최유나', grade: 'A' }, day)
  expect(s.people['최유나']!.목표.달성도).toBe(50)
  // 사건과 맞출 수 없는 목표 기준은 부장님 판단으로 기록만
  const r2 = applyEvent(s, { kind: '업무평가', who: '이하은', grade: 'A' }, day)
  expect('rows' in r2 && r2.rows[0]!.change).toBe('부장님 판단')
  expect(s.people['이하은']!.목표.달성도).toBe(0)
  // 연봉 인상은 인상률이 있어야 한다
  expect('error' in applyEvent(s, { kind: '연봉 인상', who: '최유나' }, day)).toBe(true)
  applyEvent(s, { kind: '연봉 인상', who: '최유나', rate: 8 }, day)
  expect(s.people['최유나']!.행복도).toBe(78)
  // 새 목표: 기준이 사건과 맞아야 한다. 정하면 달성도는 0부터
  expect('error' in applyEvent(s, { kind: '목표 정하기', who: '윤재민', goal: '정규직 전환', criteria: '열심히' }, day)).toBe(true)
  expect('error' in applyEvent(s, { kind: '목표 정하기', who: '윤재민', goal: '정규직 전환', criteria: '전환 시 100%' }, day)).toBe(false)
  applyEvent(s, { kind: '정규직 전환', who: '윤재민' }, day)
  expect(s.people['윤재민']!.목표.달성도).toBe(100)
  // 잘못된 사건과 사람
  expect('error' in applyEvent(s, { kind: '칭찬', who: '서지민' }, day)).toBe(true)
  expect('error' in applyEvent(s, { kind: '포상', who: '없는사람' }, day)).toBe(true)
  expect('error' in applyEvent(s, { kind: '의견 지지', who: '서지민' }, day)).toBe(true)
  // 예전 변동 기록 표
  expect(parseOldLog('| 날짜 | 대상 | 항목 | 변동 | 이유 | 근거 |\n|---|---|---|---|---|---|\n| 2026-12-05 | 서지민 | 열정 | 70 → 73 | 3안 | a.md |\n')).toEqual([
    { day: '2026-12-05', who: '서지민', field: '열정', change: '70 → 73', why: '3안', ground: 'a.md' },
  ])
})

type Doc = { id: string; data: Record<string, unknown>; version: number }
function world(on: any, files: Record<string, string>, db: Map<string, Doc>) {
  on('session.cwd', () => ({ value: ROOT }))
  on('session.start', () => ({ cwd: ROOT }))
  on('command.register', () => ({ value: undefined }))
  on('tool.register', () => ({ value: undefined }))
  on('fs.exists', (_: unknown, e: { path: string }) => ({ value: e.path.slice(ROOT.length + 1) in files }))
  on('fs.read', (_: unknown, e: { path: string }) => {
    const rel = e.path.slice(ROOT.length + 1)
    if (rel in files) return { value: files[rel] }
    throw new Error(`없음: ${rel}`)
  })
  on('fs.list', () => ({ value: [] }))
  on('fs.write', (_: unknown, e: { path: string; text: string }) => {
    files[e.path.slice(ROOT.length + 1)] = e.text
    return { value: undefined }
  })
  on('fs.remove', (_: unknown, e: { path: string }) => {
    delete files[e.path.slice(ROOT.length + 1)]
    return { value: undefined }
  })
  on('agent.list', () => ({ value: [] }))
  on('prompt.submit', (_: unknown, e: { text: string }) => ({ text: e.text }))
  on('session.send', () => ({ isDelivered: true }))
  on('ui.log', () => ({ value: undefined }))
  const wrap = (docs: Doc[]) => `{"count":${docs.length}}\n<untrusted-document-abc123>\n${docs.map(d => JSON.stringify(d)).join('\n')}\n</untrusted-document-abc123>\n끝`
  on('tool.call', (_: unknown, e: Record<string, unknown>) => {
    const A = 'mcp__claude-artifacts__'
    if (e.tool === `${A}db_write`) {
      for (const op of e.ops as { path: string; data: Record<string, unknown> }[]) {
        const prev = db.get(op.path)
        db.set(op.path, { id: op.path, data: op.data, version: (prev?.version ?? 0) + 1 })
      }
      return { result: {}, text: '{"ok":true}' }
    }
    if (e.tool === `${A}db_get`) {
      const d = db.get(String(e.path))
      return { result: {}, text: d ? `{"exists":true,"version":${d.version}}\n<untrusted-document-abc123>\n${JSON.stringify(d.data)}\n</untrusted-document-abc123>` : '{"exists":false}' }
    }
    if (e.tool === `${A}db_list` || e.tool === `${A}db_query`) {
      const col = String(e.collection)
      return { result: {}, text: wrap([...db.values()].filter(d => d.id.startsWith(`${col}/`))) }
    }
    return { result: {}, text: '{}' }
  })
}
const settle = async (done: () => boolean) => {
  for (let i = 0; i < 300 && !done(); i++) await new Promise(r => setTimeout(r, 10))
}
const textOf = (out: unknown) => {
  const o = out as { text?: string; result?: unknown }
  return String(o.text ?? (typeof o.result === 'string' ? o.result : JSON.stringify(o.result)))
}

test('예전 수치를 저장 공간으로 옮기고, 있었던 일과 느낌을 숫자 없이 받는다', { timeoutMs: 20000 }, async ($, on) => {
  const files: Record<string, string> = {
    'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
    'company/roster.json': JSON.stringify({
      members: [
        { id: 'han-doyun', name: '한도윤', rank: '과장', agent: null },
        { id: 'seo-jimin', name: '서지민', rank: '대리', agent: 'office:seo-jimin' },
        { id: 'jeong-taeo', name: '정태오', rank: '주임', agent: 'office:jeong-taeo' },
      ],
    }),
    'company/current.json': JSON.stringify({ project: 'p', meeting: null }),
    'company/status/한도윤.json': JSON.stringify({ name: '한도윤', state: '대기', task: '', history: [] }),
    'company/status/서지민.json': JSON.stringify({ name: '서지민', state: '대기', task: '', history: [] }),
    'company/status/정태오.json': JSON.stringify({ name: '정태오', state: '대기', task: '', history: [] }),
    'system/채팅기록/lead.받음': '0\n',
    'dashboard/data.json': JSON.stringify({ members: [{ name: '서지민', stat: { 열정: 72 } }], pairs: { 'a|b': 1 }, statLog: [['x']], cards: [] }),
    'company/stats.json': JSON.stringify({
      people: {
        한도윤: { 열정: 70, 행복도: 70, 목표: { 내용: '보고 통과', 기준: '보고 1회 통과 시 100%', 달성도: 0 } },
        서지민: { 열정: 72, 행복도: 70, 목표: { 내용: '내 기획안 최종 채택', 기준: '3안 30%, 2안 60%, 최종 100%', 달성도: 30 } },
      },
    }),
    'company/relations.json': JSON.stringify({ pairs: { '한도윤|서지민': 51 } }),
    'company/stat-log.md': '| 날짜 | 대상 | 항목 | 변동 | 이유 | 근거 |\n|---|---|---|---|---|---|\n| 2026-12-05 | 서지민 | 열정 | 70 → 72 | 3안 | a.md |\n',
  }
  const db = new Map<string, Doc>()
  world(on, files, db)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await settle(() => db.has('stats/all') && !('company/stats.json' in files))
  const all = () => db.get('stats/all')!.data as unknown as Stats
  expect(all().people['서지민']!.열정).toBe(72)
  expect(all().people['정태오']!.열정).toBe(70) // 명단에 있는데 수치가 없던 사람은 기본값
  expect(all().people['서지민']!.목표.단계?.length).toBe(3)
  expect(all().pairs['한도윤|서지민']).toBe(51)
  expect([...db.values()].filter(d => d.id.startsWith('statlog/')).map(d => d.data.change)).toEqual(['70 → 72'])
  expect('company/relations.json' in files || 'company/stat-log.md' in files).toBe(false)
  await settle(() => !files['dashboard/data.json']!.includes('pairs'))
  expect(JSON.parse(files['dashboard/data.json']!)).toEqual({ members: [{ name: '서지민' }], cards: [] })

  // 있었던 일 알리기: 답에 숫자가 없다
  const ev = textOf(await $.tool.call({ tool: 'mcp__office__event', kind: '2안', who: '대리 서지민', why: '회의록 b.md' } as never))
  expect(ev).toBe('알렸습니다.')
  expect(all().people['서지민']!.열정).toBe(77)
  expect(all().people['서지민']!.목표.달성도).toBe(60)
  expect(textOf(await $.tool.call({ tool: 'mcp__office__event', kind: '의견 지지', who: '정태오', other: '서지민', why: 'c.md' } as never))).toBe('알렸습니다.')
  expect(all().pairs['정태오|서지민']).toBe(53)
  const bad = textOf(await $.tool.call({ tool: 'mcp__office__event', kind: '연봉 인상', who: '정태오', why: 'r1' } as never))
  expect(bad).toContain('인상률')
  expect(/\d/.test(bad.replace(/\d+\s*%/g, ''))).toBe(false)

  // 느낌 남기기: 친밀도에 반영하되 숫자는 알리지 않는다
  await $.tool.call({ tool: 'mcp__office__talk', say: '서 대리, 오늘 수고 많았어요.' } as never)
  const fe = textOf(await $.tool.call({ tool: 'mcp__office__feel', about: '서지민', feel: '좋았다', why: '대화가 편했다' } as never))
  expect(fe).toBe('남겼습니다.')
  expect(all().pairs['한도윤|서지민']).toBe(52)
  const rows = [...db.values()].filter(d => d.id.startsWith('statlog/')).map(d => d.data)
  expect(rows.some(x => x.field === '친밀도' && x.change === '51 → 52')).toBe(true)
  expect(rows.some(x => x.field === '목표 달성도' && x.change === '30 → 60')).toBe(true)
})

const R = '/r'
const SLUG = 'dash-slug'
const jimin: Who = { kind: 'staff', name: '서지민', rank: '대리', id: 'seo-jimin' }
const lead: Who = { kind: 'lead' }
const other: Who = { kind: 'other', type: 'Explore' }
const im: Who = { kind: 'other', type: 'office:im-seojun' }
const ctx = (role: 'lead' | 'system' = 'lead'): Ctx => ({ root: R, cwd: R, stage: '아이디어 회의', exists: async () => false, role, slug: SLUG })
const verdict = async (who: Who, tool: string, input: Record<string, unknown>, c = ctx()) => {
  const v = await judge(who, tool, input, c)
  return v.allow ? 'allow' : v.askable ? 'ask' : 'deny'
}

test('차단: 수치는 부장님만 보신다. 직원은 운영 문서를 읽지 않는다', async () => {
  for (const f of ['company/stats.json', 'company/relations.json', 'company/stat-log.md', 'system/수치기준.md']) {
    expect(await verdict(lead, 'Read', { file_path: `${R}/${f}` })).toBe('deny')
    expect(await verdict(jimin, 'Read', { file_path: `${R}/${f}` })).toBe('deny')
    expect(await verdict(other, 'Read', { file_path: `${R}/${f}` })).toBe('deny')
    expect(await verdict(im, 'Read', { file_path: `${R}/${f}` }, ctx('system'))).toBe('deny')
  }
  // 시스템구축팀 과장: 수치 파일은 볼 때마다 부장 허가, 수치 기준표는 시스템 문서라 고친다
  expect(await verdict(lead, 'Read', { file_path: `${R}/company/stats.json` }, ctx('system'))).toBe('ask')
  expect(await verdict(lead, 'Read', { file_path: `${R}/system/수치기준.md` }, ctx('system'))).toBe('allow')
  expect(await verdict(lead, 'Edit', { file_path: `${R}/system/수치기준.md` }, ctx('system'))).toBe('allow')
  // 저장 공간
  const q = { slug: SLUG, collection: 'statlog' }
  expect(await verdict(lead, 'mcp__claude-artifacts__db_query', q)).toBe('deny')
  expect(await verdict(lead, 'mcp__claude-artifacts__db_get', { slug: SLUG, path: 'stats/all' })).toBe('deny')
  expect(await verdict(lead, 'mcp__claude-artifacts__db_get', { slug: SLUG, path: 'stats/all' }, ctx('system'))).toBe('ask')
  expect(await verdict(lead, 'mcp__claude-artifacts__db_write', { slug: SLUG, ops: [{ op: 'set', path: 'stats/all', data: {} }] }, ctx('system'))).toBe('deny')
  expect(await verdict(jimin, 'mcp__claude-artifacts__db_write', { slug: SLUG, ops: [{ op: 'set', path: 'stats/all', data: {} }] })).toBe('deny')
  // 명령줄
  expect(await verdict(lead, 'Bash', { command: 'cat company/stats.json' })).toBe('deny')
  expect(await verdict(lead, 'Bash', { command: 'git diff -- company/relations.json' })).toBe('deny')
  expect(await verdict(lead, 'Bash', { command: 'git status' })).toBe('allow')
  // 있었던 일 알리기는 스토리기획팀 과장만
  expect(await verdict(lead, 'mcp__office__event', { kind: '포상', who: '서지민', why: 'r' })).toBe('allow')
  expect(await verdict(jimin, 'mcp__office__event', { kind: '포상', who: '서지민', why: 'r' })).toBe('deny')
  expect(await verdict(other, 'mcp__office__event', { kind: '포상', who: '서지민', why: 'r' })).toBe('deny')
  expect(await verdict(lead, 'mcp__office__event', { kind: '포상', who: '서지민', why: 'r' }, ctx('system'))).toBe('deny')
  // 직원은 운영 문서를 읽지 않는다(지침에 필요한 규칙이 있다)
  expect(await verdict(jimin, 'Read', { file_path: `${R}/CLAUDE.md` })).toBe('deny')
  expect(await verdict(lead, 'Read', { file_path: `${R}/CLAUDE.md` })).toBe('allow')
})
