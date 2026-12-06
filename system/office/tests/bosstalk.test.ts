// 부장님 말씀과 부장실 호출 시험. 작성: 시스템구축팀 과장
// 1. 상황판이 bosstalk/ 에 남긴 말씀을 부장실에 있는 사람에게 바로 전하고, '전함'(들은 사람)으로 고친다
// 2. 부장실에 없는 사람에게 한 귓속말은 '못 전함'으로 고친다
// 3. 부장실로 가기와 돌아가기: 상태 파일과 저장 공간 status/ 를 함께 옮기고, 돌아가면 가기 전 상태로 되돌린다
// 4. 부장실에서 하는 말은 부장님도 듣는다
// 5. 일하는 사람에게 말을 걸면 장치가 '잠시만요.'라고 대신 답하고 바로 전하며, 하던 일을 정리한 뒤 대답하게 한다
import { expect, test } from 'claude-code/testing'

import { addressedTo, BOSS, bossHearers, goStatus, hearers, personName, type Person } from '../hooks/talk'
import { judge, type Ctx, type Who } from '../hooks/gate'

const ROOT = '/home/user/workflow'
const ROSTER = {
  members: [
    { id: 'han-doyun', name: '한도윤', rank: '과장', agent: null },
    { id: 'seo-jimin', name: '서지민', rank: '대리', agent: 'office:seo-jimin' },
  ],
}

type Doc = { id: string; data: Record<string, unknown>; version: number }
function world(on: any, files: Record<string, string>, db: Map<string, Doc>, appends: string[], agents: unknown[] = [], sends: string[] = []) {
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
  on('agent.list', () => ({ value: agents }))
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm', result: { agentId: 'a1' } }))
  on('prompt.submit', (_: unknown, e: { text: string }) => {
    appends.push(e.text)
    return { text: e.text }
  })
  on('session.send', (_: unknown, e: { text: string }) => {
    sends.push(e.text)
    return { isDelivered: true }
  })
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
      let docs = [...db.values()].filter(d => d.id.startsWith(`${col}/`))
      for (const w of (e.where as { field: string; op: string; value: unknown }[] | undefined) ?? []) {
        docs = docs.filter(d => (w.op === '==' ? d.data[w.field] === w.value : w.op === '>' ? (d.data[w.field] as number) > (w.value as number) : true))
      }
      return { result: {}, text: wrap(docs) }
    }
    return { result: {}, text: '{}' }
  })
}
const NOTE = `# 기억 노트: 과장 한도윤\n마지막으로 고친 시각: 2026-12-06 20:00\n\n## 핵심\n- 처음 (2026-12-06 20:00)\n\n## 진행 중인 일\n\n## 안건별 내 입장과 이유\n\n## 동료와 있었던 일\n\n## 다음 할 일\n\n## 바뀐 것 (이전 → 지금, 이유)\n`
const settle = async (done: () => boolean) => {
  for (let i = 0; i < 300 && !done(); i++) await new Promise(r => setTimeout(r, 10))
}
const textOf = (out: unknown) => {
  const o = out as { text?: string; result?: unknown }
  return String(o.text ?? (typeof o.result === 'string' ? o.result : JSON.stringify(o.result)))
}

test('부장님 말씀을 부장실에 있는 사람에게 바로 전하고, 부장실로 가고 돌아간다', { timeoutMs: 20000 }, async ($, on) => {
  const files: Record<string, string> = {
    'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
    'company/roster.json': JSON.stringify(ROSTER),
    'company/current.json': JSON.stringify({ meeting: null }),
    'company/status/한도윤.json': JSON.stringify({ name: '한도윤', state: '부장실 보고', task: '보고', history: [] }),
    'company/status/서지민.json': JSON.stringify({ name: '서지민', state: '기획 중', task: '자료 조사', history: [] }),
    'system/채팅기록/lead.받음': '0\n',
    'company/staff/기억/한도윤/노트.md': NOTE,
  }
  const db = new Map<string, Doc>()
  const at = Date.UTC(2026, 11, 6, 11, 0)
  db.set('bosstalk/20261206200000000-boss', { id: 'bosstalk/20261206200000000-boss', version: 1, data: { at, t: '20:00:00', text: '한 과장, 서 대리 좀 불러 주세요.', to: [], state: '대기' } })
  db.set('bosstalk/20261206200001000-boss', { id: 'bosstalk/20261206200001000-boss', version: 1, data: { at: at + 1000, t: '20:00:01', text: '서 대리, 잠깐.', to: ['서지민'], state: '대기' } })
  const appends: string[] = []
  world(on, files, db, appends)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })

  // 1. 부장실에 있는 과장에게 바로 전하고 '전함'으로 고친다
  await settle(() => db.get('bosstalk/20261206200000000-boss')!.data.state !== '대기' && db.get('bosstalk/20261206200001000-boss')!.data.state !== '대기')
  expect(db.get('bosstalk/20261206200000000-boss')!.data).toMatchObject({ state: '전함', heard: ['과장 한도윤'], text: '한 과장, 서 대리 좀 불러 주세요.' })
  await settle(() => appends.length > 0)
  expect(appends[0]).toContain('[대화 · 부장실 · 20:00] 부장 규냥: 한 과장, 서 대리 좀 불러 주세요.')
  expect(appends[0]).toContain('같은 방: 부장 규냥')
  // 2. 부장실에 없는 사람에게 한 귓속말은 전하지 않는다
  expect(db.get('bosstalk/20261206200001000-boss')!.data).toMatchObject({ state: '못 전함' })
  expect(String(db.get('bosstalk/20261206200001000-boss')!.data.why)).toContain('사무실')
  // 대화 기록에 원문 그대로 남는다
  await settle(() => Object.keys(files).some(k => k.startsWith('system/대화기록/') && files[k]!.includes('불러 주세요')))
  const rec = Object.entries(files).find(([k, v]) => k.startsWith('system/대화기록/') && v.includes('불러 주세요'))![1]
  expect(JSON.parse(rec.trim().split('\n')[0]!)).toMatchObject({ room: '부장실', from: '부장 규냥', to: ['과장 한도윤'], whisper: false })

  // 4. 부장실에서 과장이 하는 말은 부장님도 듣는다
  expect(textOf(await $.tool.call({ tool: 'mcp__office__talk', say: '네, 바로 부르겠습니다.' } as never))).toContain('들은 사람: 부장 규냥')
  expect(textOf(await $.tool.call({ tool: 'mcp__office__talk', say: '보고 자료는 여기 있습니다.', to: ['부장님'] } as never))).toContain('귓속말을 전했습니다. 들은 사람: 부장 규냥')
  expect(textOf(await $.tool.call({ tool: 'mcp__office__feel', about: '규냥', feel: '좋았다', why: 'x' } as never))).toContain('부장님에 대한 느낌은 남기지 않습니다')

  // 3. 부장실로 가기와 돌아가기
  expect(textOf(await $.tool.call({ tool: 'mcp__office__go', where: '부장실' } as never))).toContain('이미 부장실에 있습니다')
  files['company/status/한도윤.json'] = JSON.stringify({ name: '한도윤', state: '작성 중', task: '정리', history: [{ time: 't', text: 'h' }] })
  // 일하는 중이면 먼저 기억 노트에 멈춘 자리를 적어야 간다(업무가 없으면 작업 폴더는 보지 않는다)
  expect(textOf(await $.tool.call({ tool: 'mcp__office__go', where: '부장실' } as never))).toContain('[부장실 호출]')
  expect(textOf(await $.tool.call({ tool: 'mcp__office__go', where: '부장실' } as never))).toContain('아직 기억 노트에')
  expect(JSON.parse(files['company/status/한도윤.json']!).state).toBe('작성 중')
  const notePath = `${ROOT}/company/staff/기억/한도윤/노트.md`
  await $.tool.call({ tool: 'Read', file_path: notePath } as never)
  await $.tool.call({ tool: 'Write', file_path: notePath, content: NOTE.replace('## 진행 중인 일\n', '## 진행 중인 일\n- 정리 작성 중 3쪽까지, 부장님 호출로 멈춤 (2026-12-06 21:00)\n') } as never)
  const went = textOf(await $.tool.call({ tool: 'mcp__office__go', where: '부장실' } as never))
  expect(went).toContain('부장실로 왔습니다(가기 전: 작성 중 · 정리)')
  expect(went).toContain('같은 방: 부장 규냥')
  expect(JSON.parse(files['company/status/한도윤.json']!)).toMatchObject({ state: '부장실 면담', task: '부장님 호출', called: { state: '작성 중', task: '정리' }, history: [{ time: 't', text: 'h' }] })
  expect(db.get('status/han-doyun')!.data).toMatchObject({ state: '부장실 면담', task: '부장님 호출' })
  expect(String(db.get('status/han-doyun')!.data.at)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  const back = textOf(await $.tool.call({ tool: 'mcp__office__go', where: '돌아가기' } as never))
  expect(back).toContain('부장실에서 나왔습니다(지금: 작성 중 · 정리)')
  const after = JSON.parse(files['company/status/한도윤.json']!)
  expect(after).toMatchObject({ state: '작성 중', task: '정리' })
  expect(after.called).toBeUndefined()
  expect(db.get('status/han-doyun')!.data).toMatchObject({ state: '작성 중', task: '정리' })
  expect(textOf(await $.tool.call({ tool: 'mcp__office__go', where: '돌아가기' } as never))).toContain('와 있지 않습니다')
})

test('일하는 직원에게 말을 걸면 장치가 잠시만요라고 대신 답하고 바로 전해 정리한 뒤 대답하게 한다', { timeoutMs: 20000 }, async ($, on) => {
  const files: Record<string, string> = {
    'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
    'company/roster.json': JSON.stringify({ members: [...ROSTER.members, { id: 'jeong-taeo', name: '정태오', rank: '주임', agent: 'office:jeong-taeo' }] }),
    'company/current.json': JSON.stringify({ meeting: null }),
    'company/status/한도윤.json': JSON.stringify({ name: '한도윤', state: '기획 중', task: '기획', history: [] }),
    'company/status/서지민.json': JSON.stringify({ name: '서지민', state: '기획 중', task: '자료 조사', history: [] }),
    'company/status/정태오.json': JSON.stringify({ name: '정태오', state: '기획 중', task: '자료 조사', history: [] }),
    'system/채팅기록/lead.받음': '0\n',
  }
  const db = new Map<string, Doc>()
  const sends: string[] = []
  const agents = [
    { id: 'a9', type: 'office:seo-jimin', status: 'running', startTime: 1 },
    { id: 'a8', type: 'office:jeong-taeo', status: 'running', startTime: 1 },
  ]
  world(on, files, db, [], agents, sends)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  // 셋 다 사무실에 있다. 이름을 불러 말을 걸면 그 사람만 '잠시만요.'
  const out = textOf(await $.tool.call({ tool: 'mcp__office__talk', say: '서 대리, 지난 회의 자료 어디 있어요?' } as never))
  expect(out).toContain('들은 사람: 대리 서지민, 주임 정태오')
  expect(out).toContain('대리 서지민: "잠시만요."')
  expect(out).not.toContain('주임 정태오: "잠시만요."')
  await settle(() => sends.length > 0)
  expect(sends.length).toBe(1) // 말을 건 서지민에게만 바로 전하고, 정태오에게는 작업 단위 뒤에 전한다
  expect(sends[0]).toContain('과장 한도윤: 서 대리, 지난 회의 자료 어디 있어요?')
  expect(sends[0]).toContain('작업 폴더의 하던 파일과 기억 노트')
  await settle(() => Object.keys(files).some(k => k.startsWith('system/대화기록/') && files[k]!.includes('잠시만요')))
  const rec = Object.entries(files).find(([k, v]) => k.startsWith('system/대화기록/') && v.includes('잠시만요'))![1]
  expect(rec.trim().split('\n').map(l => JSON.parse(l)).find(l => l.auto)).toMatchObject({ from: '대리 서지민', to: ['과장 한도윤'], text: '잠시만요.' })
  // 같은 차례에 다시 말을 걸면 '잠시만요.'를 또 하지 않는다
  expect(textOf(await $.tool.call({ tool: 'mcp__office__talk', say: '서 대리, 급하지 않아요.' } as never))).not.toContain('잠시만요')
})

const P = (id: string, name: string, rank: string, room: Person['room'], lead = false): Person => ({ id, name, rank, room, lead, agent: lead ? undefined : `office:${id}` })

test('부장님 이름, 부장님 말씀을 들을 사람, 상태 옮기기 규칙', () => {
  expect(personName('부장님')).toBe('규냥')
  expect(personName('부장 규냥')).toBe('규냥')
  expect(personName('대리 서지민')).toBe('서지민')
  const han = P('han', '한도윤', '과장', '부장실', true)
  const jimin = P('jimin', '서지민', '대리', '비서실')
  expect(bossHearers([jimin, BOSS])).toEqual({ error: '부장실에 아무도 없습니다.' })
  const h = bossHearers([han, jimin, BOSS])
  expect('list' in h && h.list.map(p => p.name)).toEqual(['한도윤'])
  expect('error' in bossHearers([han, jimin, BOSS], ['서지민'])).toBe(true)
  // 부장실에 있으면 부장님께 귓속말할 수 있다. 다른 방에서는 못 한다
  const w = hearers(han, [han, jimin, BOSS], ['부장님'])
  expect('list' in w && w.list.map(p => p.name)).toEqual(['규냥'])
  expect('error' in hearers(jimin, [han, jimin, BOSS], ['부장님'])).toBe(true)
  // 상태 옮기기
  const go = goStatus({ state: '부장실 대기', task: '보고 대기' }, '부장실', '2026-12-06 21:00')
  expect('next' in go && go.next).toMatchObject({ state: '부장실 면담', called: { state: '부장실 대기' } })
  const back = 'next' in go ? goStatus(go.next, '돌아가기', '2026-12-06 21:10') : null
  expect(back && 'next' in back && back.next).toMatchObject({ state: '대기', task: '' }) // 비서실 대기로 되돌리지 않고 대기로
  expect('error' in goStatus({ state: '부장실 면담' }, '부장실', 'x')).toBe(true)
  expect('error' in goStatus({ state: '대기' }, '돌아가기', 'x')).toBe(true)
  expect('error' in goStatus({ state: '대기' }, '탕비실', 'x')).toBe(true)
  // 그 사람에게 건 말
  const taeo = P('taeo', '정태오', '주임', '부장실')
  expect(addressedTo(taeo, [han, taeo], '오늘 점심 뭐 먹지', false)).toBe(false)
  expect(addressedTo(taeo, [han, taeo], '정 주임, 점심 같이 해요', false)).toBe(true)
  expect(addressedTo(taeo, [han, taeo], '정태오 씨', false)).toBe(true)
  expect(addressedTo(taeo, [taeo, BOSS], '아무 말', false)).toBe(true) // 부장님 말고는 혼자 들음
  expect(addressedTo(han, [han, taeo], '과장님 보고서요', false)).toBe(true)
  expect(addressedTo(han, [han, taeo], '아무 말', true)).toBe(true) // 귓속말
})

test('차단 장치: 부장실 오가기는 기획팀 과장과 직원만, 부장님 말씀(bosstalk/)은 누구도 쓰지 못한다', async () => {
  const R = '/r'
  const lead: Who = { kind: 'lead' }
  const jimin: Who = { kind: 'staff', name: '서지민', rank: '대리', id: 'seo-jimin' }
  const seojun: Who = { kind: 'sys', name: '임서준', rank: '사원', id: 'im-seojun' }
  const other: Who = { kind: 'other' } as Who
  const base: Ctx = { root: R, cwd: R, stage: '대기', exists: async () => false }
  const lc: Ctx = { ...base, role: 'lead', slug: 's' }
  const sys: Ctx = { ...base, role: 'system', slug: 's' }
  const kind = async (who: Who, tool: string, input: Record<string, unknown>, c: Ctx) => {
    const v = await judge(who, tool, input, c)
    return v.allow ? '통과' : v.askable ? '허가' : '막힘'
  }
  expect(await kind(lead, 'mcp__office__go', { where: '부장실' }, lc)).toBe('통과')
  expect(await kind(jimin, 'mcp__office__go', { where: '부장실' }, lc)).toBe('통과')
  expect(await kind(lead, 'mcp__office__go', { where: '부장실' }, sys)).toBe('막힘')
  expect(await kind(seojun, 'mcp__office__go', { where: '부장실' }, sys)).toBe('막힘')
  expect(await kind(other, 'mcp__office__go', { where: '부장실' }, lc)).toBe('막힘')
  const w = { slug: 's', ops: [{ op: 'set', path: 'bosstalk/20261206200000000-boss', data: { text: '가짜' } }] }
  expect(await kind(lead, 'mcp__claude-artifacts__db_write', w, lc)).toBe('막힘')
  expect(await kind(jimin, 'mcp__claude-artifacts__db_write', w, lc)).toBe('막힘')
  expect(await kind(lead, 'mcp__claude-artifacts__db_write', w, sys)).toBe('막힘')
  expect(await kind(lead, 'mcp__claude-artifacts__db_list', { slug: 's', collection: 'bosstalk' }, lc)).toBe('막힘')
  expect(await kind(lead, 'mcp__claude-artifacts__db_list', { slug: 's', collection: 'bosstalk' }, sys)).toBe('허가')
})
