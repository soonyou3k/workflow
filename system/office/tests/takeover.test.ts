// 직원 에이전트 이어받기 시험. 작성: 시스템구축팀 사원 임서준
// 1. 같은 세션에서 같은 직원·같은 업무의 에이전트를 새로 띄우면 막고 SendMessage로 이어 부르라고 알린다
// 2. 새로 띄울 때 그 업무에 일한 흔적이 있으면 이어받기 안내를 붙인다(본인 자료만)
// 3. 안내를 붙이면 상태 파일 takeovers 에 한 줄을 더한다(다른 칸은 그대로)
import { expect, mock, test } from 'claude-code/testing'

import { judge } from '../hooks/gate'
import { addTakeover, blockText, busyText, Inflight, INFLIGHT_STALE_MS, isMyMinute, latestSpawn, projectOf, ro, takeoverText, TAKEOVER_HEAD, type SpawnRec } from '../hooks/takeover'

const ROOT = '/home/user/workflow'
const START = Date.UTC(2026, 11, 6, 3, 0, 0) // 한국 시각 12:00

// ── 규칙(순수 함수) ──

test('업무는 project, 없으면 meeting_project, 둘 다 없으면 없음', () => {
  expect(projectOf({ project: '신작', meeting_project: '팀운영' })).toBe('신작')
  expect(projectOf({ project: null, meeting_project: '팀운영' })).toBe('팀운영')
  expect(projectOf({ project: '', meeting_project: null })).toBeNull()
  expect(projectOf({})).toBeNull()
  expect(projectOf(null)).toBeNull()
})

test('같은 직원·같은 업무의 가장 최근 에이전트를 고르고, 이 세션이 모르는 에이전트는 뺀다', () => {
  const recs: SpawnRec[] = [
    { agentId: 'a1', type: 'office:seo-jimin', name: '서지민', project: '신작', at: '2026-12-06T03:00:00.000Z' },
    { agentId: 'a2', type: 'office:seo-jimin', name: '서지민', project: '신작', at: '2026-12-06T04:00:00.000Z' },
    { agentId: 'a3', type: 'office:seo-jimin', name: '서지민', project: '팀운영', at: '2026-12-06T05:00:00.000Z' },
    { agentId: 'a4', type: 'office:jeong-taeo', name: '정태오', project: '신작', at: '2026-12-06T06:00:00.000Z' },
  ]
  expect(latestSpawn(recs, 'office:seo-jimin', '신작')?.agentId).toBe('a2')
  expect(latestSpawn(recs, 'office:seo-jimin', '팀운영')?.agentId).toBe('a3')
  expect(latestSpawn(recs, 'office:seo-jimin', '다른업무')).toBeNull()
  expect(latestSpawn(recs, 'office:seo-jimin', '신작', new Set(['a1', 'a4']))?.agentId).toBe('a1')
  expect(latestSpawn(recs, 'office:seo-jimin', '신작', new Set(['a4']))).toBeNull()
})

test('막을 때 안내문에 직원 이름, 업무, 가장 최근 에이전트 아이디, SendMessage가 들어간다', () => {
  const s = blockText('대리', '서지민', '신작', 'a2')
  expect(s).toContain('대리 서지민')
  expect(s).toContain("'신작'")
  expect(s).toContain('a2')
  expect(s).toContain('SendMessage')
})

test("'부르는 중' 표시: 한 번만 잡히고, 지우면 다시 잡히며, 오래된 표시는 없는 것으로 본다", () => {
  const f = new Inflight()
  expect(f.hold('k', 1000)).toBe(true)
  expect(f.hold('k', 1001)).toBe(false) // 같은 직원·업무를 또 띄우려 하면 막힌다
  expect(f.hold('다른 열쇠', 1001)).toBe(true)
  f.release('k')
  expect(f.has('k', 1002)).toBe(false)
  expect(f.hold('k', 1002)).toBe(true)
  // 지우지 못한 표시가 남아도 오래되면 다시 띄울 수 있다
  expect(f.hold('k', 1002 + INFLIGHT_STALE_MS)).toBe(true)
  const s = busyText('대리', '서지민', '신작')
  expect(s).toContain('대리 서지민')
  expect(s).toContain('부르는 중')
  expect(s).toContain('같은 직원을 이미 부르는 중입니다')
  expect(s).toContain('앞선 호출이 끝나기 전에는 같은 직원을 같은 업무로 다시 부를 수 없습니다')
  expect(s).not.toMatch(/띄우|한 번에 두 번/)
})

test('이어받기 안내는 본인 자료의 실제 경로를 적고, 첫 답에 밝히라고 한다', () => {
  const s = takeoverText(ROOT, '대리', '서지민', '신작', 2, ['projects/신작/minutes/01-아이디어회의/03-대리-서지민.md'])
  expect(s.startsWith(TAKEOVER_HEAD)).toBe(true)
  expect(s).toContain('대리 서지민으로 이 업무')
  expect(s).not.toMatch(/것입니다|넘어오지/)
  expect(s).toContain(`${ROOT}/company/staff/기억/서지민/노트.md`)
  expect(s).toContain(`${ROOT}/company/staff/서지민-log.md`)
  expect(s).toContain(`${ROOT}/projects/신작/work/서지민/`)
  expect(s).toContain('파일 2개')
  expect(s).toContain(`${ROOT}/projects/신작/minutes/01-아이디어회의/03-대리-서지민.md`)
  expect(s).toContain('첫 답이나 첫 회의 발언 맨 앞에')
  expect(takeoverText(ROOT, '신입사원', '최유나', '신작', 0, [])).toContain('최유나로 이 업무')
  expect(takeoverText(ROOT, '신입사원', '최유나', '신작', 0, [])).toContain('아직 파일 없음')
  expect(takeoverText(ROOT, '신입사원', '최유나', '신작', 0, [])).toContain('   - 없음')
  expect([ro('서지민'), ro('정태오'), ro('이하은'), ro('박준호'), ro('물')]).toEqual(['으로', '로', '으로', '로', '로'])
  expect(isMyMinute('03-대리-서지민.md', '서지민')).toBe(true)
  expect(isMyMinute('04-주임-정태오.md', '서지민')).toBe(false)
})

test('이어받기 안내가 가리키는 곳은 각자 기획 단계에도 그 직원이 읽을 수 있다(기존 차단과 부딪치지 않음)', async () => {
  const jimin = { kind: 'staff', name: '서지민', rank: '대리', id: 'seo-jimin' } as const
  const ctx = { root: ROOT, cwd: ROOT, stage: '각자 기획', exists: async () => false }
  const read = async (file_path: string) => (await judge(jimin, 'Read', { file_path }, ctx)).allow
  expect(await read(`${ROOT}/company/staff/기억/서지민/노트.md`)).toBe(true)
  expect(await read(`${ROOT}/company/staff/서지민-log.md`)).toBe(true)
  expect(await read(`${ROOT}/projects/신작/work/서지민/01-조사.md`)).toBe(true)
  expect(await read(`${ROOT}/projects/신작/minutes/01-아이디어회의/03-대리-서지민.md`)).toBe(true)
  expect((await judge(jimin, 'Glob', { pattern: '**/*', path: `${ROOT}/projects/신작/work/서지민` }, ctx)).allow).toBe(true)
})

test('상태 파일 takeovers 에 한 줄을 더하고 다른 칸은 그대로 둔다', () => {
  const entry = { time: '2026-12-06 12:00', project: '신작', why: '세션이 바뀜' }
  const before = { name: '서지민', state: '조사 중', task: 't', updated: 'u', history: [{ time: 'x', text: 'y' }] }
  const once = JSON.parse(addTakeover(JSON.stringify(before), '서지민', entry)!)
  expect(once).toEqual({ ...before, takeovers: [entry] })
  const twice = JSON.parse(addTakeover(JSON.stringify(once), '서지민', { ...entry, project: '팀운영' })!)
  expect(twice.takeovers.map((t: { project: string }) => t.project)).toEqual(['신작', '팀운영'])
  expect(twice.history).toEqual(before.history)
  expect(JSON.parse(addTakeover(null, '서지민', entry)!)).toEqual({ name: '서지민', takeovers: [entry] })
  expect(addTakeover('{깨진 글', '서지민', entry)).toBeNull() // 읽을 수 없는 글은 덮어쓰지 않는다
})

// ── 장치(가짜 엔진) ──

type Agent = { id: string; type: string; status: string; startTime: number; description: string }

// opts.agentCall: 엔진 쪽 Agent 도구 실행을 대신한다(기다리게 하거나 실패하게 할 때). opts.logs: 장치 알림(ui.log)
// opts.existsFails: 참이면 파일 있음 확인이 실패한다(장치 쪽 오류를 일으킬 때)
type WorldOpts = { agentCall?: (e: Record<string, unknown>) => unknown; logs?: string[]; existsFails?: () => boolean }
function world(on: any, files: Record<string, string>, agents: Agent[], spawned: { prompt: string; type: string }[], opts: WorldOpts = {}) {
  on('session.cwd', () => ({ value: ROOT }))
  on('session.start', () => ({ cwd: ROOT }))
  on('command.register', () => ({ value: undefined }))
  on('tool.register', () => ({ value: undefined }))
  const has = (rel: string) => rel in files || Object.keys(files).some(k => k.startsWith(`${rel}/`))
  on('fs.exists', (_: unknown, e: { path: string }) => {
    if (opts.existsFails?.()) throw new Error('파일 있음 확인 실패')
    return { value: has(e.path.slice(ROOT.length + 1)) }
  })
  on('fs.read', (_: unknown, e: { path: string }) => {
    const rel = e.path.slice(ROOT.length + 1)
    if (rel in files) return { value: files[rel] }
    throw new Error(`없음: ${rel}`)
  })
  on('fs.list', (_: unknown, e: { path: string }) => {
    const dir = `${e.path.slice(ROOT.length + 1).replace(/\/$/, '')}/`
    const seen = new Map<string, 'file' | 'dir'>()
    for (const k of Object.keys(files)) {
      if (!k.startsWith(dir)) continue
      const rest = k.slice(dir.length)
      const i = rest.indexOf('/')
      seen.set(i < 0 ? rest : rest.slice(0, i), i < 0 ? 'file' : 'dir')
    }
    if (!seen.size) throw new Error(`폴더 없음: ${dir}`)
    return { value: [...seen].map(([name, kind]) => ({ name, kind, size: 1, mtimeMs: 0, isLink: false })) }
  })
  on('fs.write', (_: unknown, e: { path: string; text: string }) => {
    files[e.path.slice(ROOT.length + 1)] = e.text
    return { value: undefined }
  })
  on('agent.list', () => ({ value: agents }))
  on('agent.spawn', (_: unknown, e: { prompt: string; subagentType?: string; subagent_type?: string }) => {
    const id = `a${agents.length + 1}`
    const type = e.subagentType ?? e.subagent_type ?? ''
    agents.push({ id, type, status: 'running', startTime: agents.length + 1, description: '' })
    spawned.push({ prompt: e.prompt, type })
    // 장치가 부른 에이전트는 Agent 도구 호출로 내려와 result.agentId 에서 아이디를 받는다(breaktalk.test.ts 참고)
    return { agentId: id, model: 'm', result: { agentId: id } }
  })
  // 엔진 쪽 도구 실행과 저장 공간: 통과시키고, 저장 공간 문서는 없는 것으로 답한다
  on('tool.call', (_: unknown, e: Record<string, unknown>) =>
    e.tool === 'Agent' && opts.agentCall ? opts.agentCall(e) : { result: {}, text: '{"exists":false}' },
  )
  on('ui.log', (_: unknown, e: { text?: string }) => {
    opts.logs?.push(String(e.text ?? ''))
    return { value: undefined }
  })
}

const base = (extra: Record<string, string> = {}): Record<string, string> => ({
  'company/roster.json': JSON.stringify({
    members: [
      { id: 'han-doyun', name: '한도윤', rank: '과장', agent: null },
      { id: 'seo-jimin', name: '서지민', rank: '대리', agent: 'office:seo-jimin' },
      { id: 'jeong-taeo', name: '정태오', rank: '주임', agent: 'office:jeong-taeo' },
    ],
  }),
  'company/current.json': JSON.stringify({ project: '신작', stage: '각자 기획', meeting: null }),
  'company/status/한도윤.json': JSON.stringify({ name: '한도윤', state: '기획 중' }),
  'company/status/서지민.json': JSON.stringify({ name: '서지민', state: '대기', task: '', updated: '2026-12-06 11:00', history: [{ time: '2026-12-06 10:00', text: '조사 1건 저장' }] }),
  'company/status/정태오.json': JSON.stringify({ name: '정태오', state: '대기' }),
  ...extra,
})

// 과장(메인)이 Agent 도구로 직원 에이전트를 띄운다. 막히면 그 사유를 돌려준다
async function leadSpawn($: any, type: string): Promise<string | null> {
  const out = (await $.tool.call({ tool: 'Agent', subagent_type: type, description: '업무', prompt: '업무 지시' })) as { deny?: string; isError?: boolean; text?: string }
  if (out.deny) return out.deny
  if (out.isError) return String(out.text ?? '')
  await $.agent.spawn({ prompt: '업무 지시', subagentType: type, description: '업무' })
  return null
}

test('같은 직원·같은 업무 에이전트가 이미 있으면(멈춘 것 포함) 새로 부르지 못하고 이어 부르라는 안내를 받는다', async ($, on) => {
  mock.clock(on, { now: START })
  const files = base()
  const agents: Agent[] = []
  const spawned: { prompt: string; type: string }[] = []
  world(on, files, agents, spawned)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })

  expect(await leadSpawn($, 'office:seo-jimin')).toBeNull()
  expect(spawned.length).toBe(1)
  agents[0]!.status = 'killed' // 도중에 멈춘 에이전트도 센다

  const why = await leadSpawn($, 'office:seo-jimin')
  expect(why).toContain('대리 서지민')
  expect(why).toContain('a1')
  expect(why).toContain('SendMessage')
  expect(spawned.length).toBe(1)

  // 다른 직원은 띄울 수 있다
  expect(await leadSpawn($, 'office:jeong-taeo')).toBeNull()
  expect(spawned.length).toBe(2)

  // 업무가 바뀌면 같은 직원도 새로 띄울 수 있다
  files['company/current.json'] = JSON.stringify({ project: null, stage: '대기', meeting: '01-팀운영회의', meeting_project: '팀운영' })
  expect(await leadSpawn($, 'office:seo-jimin')).toBeNull()
  expect(spawned.length).toBe(3)
  // 그 업무로 다시 띄우면 이번에는 새 에이전트 아이디를 알려 준다
  expect(await leadSpawn($, 'office:seo-jimin')).toContain('a3')

  // 이 세션이 더는 모르는 에이전트는 이어 부를 수 없으므로 막지 않는다
  files['company/current.json'] = JSON.stringify({ project: '신작', stage: '각자 기획', meeting: null })
  agents.splice(0, 1)
  expect(await leadSpawn($, 'office:seo-jimin')).toBeNull()
})

test('업무가 없을 때는 막지 않는다', async ($, on) => {
  mock.clock(on, { now: START })
  const files = base({ 'company/current.json': JSON.stringify({ project: null, stage: '대기', meeting: null }) })
  const agents: Agent[] = []
  const spawned: { prompt: string; type: string }[] = []
  world(on, files, agents, spawned)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  expect(await leadSpawn($, 'office:seo-jimin')).toBeNull()
  expect(await leadSpawn($, 'office:seo-jimin')).toBeNull()
  expect(spawned.length).toBe(2)
  expect(spawned.some(s => s.prompt.includes(TAKEOVER_HEAD))).toBe(false)
})

test('일한 흔적이 있으면 이어받기 안내를 붙이고 상태 파일에 이어받음을 남긴다', async ($, on) => {
  mock.clock(on, { now: START })
  const files = base({
    'projects/신작/work/서지민/01-조사.md': '# 조사',
    'projects/신작/work/서지민/자료/02-표.md': '# 표',
    'projects/신작/work/정태오/01-조사.md': '# 남의 작업',
    'projects/신작/minutes/01-아이디어회의/03-대리-서지민.md': '# 03',
    'projects/신작/minutes/01-아이디어회의/04-주임-정태오.md': '# 04',
    'projects/신작/minutes/02-3안회의/01-대리-서지민.md': '# 01',
  })
  const agents: Agent[] = []
  const spawned: { prompt: string; type: string }[] = []
  world(on, files, agents, spawned)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })

  const before = JSON.parse(files['company/status/서지민.json']!)
  expect(await leadSpawn($, 'office:seo-jimin')).toBeNull()
  const p = spawned[0]!.prompt
  expect(p.startsWith('업무 지시')).toBe(true) // 원래 지시 끝에 붙는다
  expect(p).toContain(TAKEOVER_HEAD)
  expect(p).toContain(`${ROOT}/company/staff/기억/서지민/노트.md`)
  expect(p).toContain(`${ROOT}/company/staff/서지민-log.md`)
  expect(p).toContain(`${ROOT}/projects/신작/work/서지민/`)
  expect(p).toContain('파일 2개')
  expect(p).toContain(`${ROOT}/projects/신작/minutes/01-아이디어회의/03-대리-서지민.md`)
  expect(p).toContain(`${ROOT}/projects/신작/minutes/02-3안회의/01-대리-서지민.md`)
  expect(p).not.toContain('정태오') // 본인 자료만 가리킨다

  const after = JSON.parse(files['company/status/서지민.json']!)
  expect(after.takeovers).toEqual([{ time: '2026-12-06 12:00', project: '신작', why: '세션이 바뀜' }])
  const { takeovers: _t, ...rest } = after
  expect(rest).toEqual(before) // 다른 칸은 그대로

  // 흔적이 없는 직원에게는 붙이지 않고 상태 파일도 건드리지 않는다
  const taeoBefore = files['company/status/정태오.json']
  delete files['projects/신작/work/정태오/01-조사.md']
  delete files['projects/신작/minutes/01-아이디어회의/04-주임-정태오.md']
  expect(await leadSpawn($, 'office:jeong-taeo')).toBeNull()
  expect(spawned[1]!.prompt).not.toContain(TAKEOVER_HEAD)
  expect(files['company/status/정태오.json']).toBe(taeoBefore)
})

test('회의록 발언만 있어도 흔적으로 본다', async ($, on) => {
  mock.clock(on, { now: START })
  const files = base({ 'projects/신작/minutes/01-아이디어회의/03-대리-서지민.md': '# 03' })
  const agents: Agent[] = []
  const spawned: { prompt: string; type: string }[] = []
  world(on, files, agents, spawned)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  expect(await leadSpawn($, 'office:seo-jimin')).toBeNull()
  expect(spawned[0]!.prompt).toContain(TAKEOVER_HEAD)
  expect(spawned[0]!.prompt).toContain('아직 파일 없음')
  expect(JSON.parse(files['company/status/서지민.json']!).takeovers.length).toBe(1)
})

test('장치가 직원 간의 대화를 전하려고 부른 에이전트는 막지 않고, 업무 에이전트로 세지 않으며, 안내도 붙이지 않는다', { timeoutMs: 20000 }, async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const files = base({
    'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
    'projects/신작/work/서지민/01-조사.md': '# 조사',
    'projects/신작/work/정태오/01-조사.md': '# 조사',
  })
  const agents: Agent[] = []
  const spawned: { prompt: string; type: string }[] = []
  const logs: string[] = []
  world(on, files, agents, spawned, { logs })
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await clock.advance(5 * 60 * 1000) // 첫 확인: 이때부터 간격을 센다
  await clock.advance(60 * 60 * 1000)
  expect(spawned.length).toBe(1)
  expect(spawned[0]!.prompt).toContain('[쉬는 시간]')
  expect(spawned[0]!.prompt).not.toContain(TAKEOVER_HEAD)
  expect(logs.filter(l => l.includes('직원 간의 대화를 시작하지 못했습니다'))).toEqual([])
  const chatType = spawned[0]!.type
  const name = chatType === 'office:seo-jimin' ? '서지민' : '정태오'
  expect(JSON.parse(files[`company/status/${name}.json`]!).takeovers).toBeUndefined()
  agents[0]!.status = 'completed'

  // 대화로 띄운 에이전트가 있어도 과장은 그 직원의 업무 에이전트를 띄울 수 있다
  expect(await leadSpawn($, chatType)).toBeNull()
  expect(spawned.length).toBe(2)
  expect(spawned[1]!.prompt).toContain(TAKEOVER_HEAD)
})

// Agent 도구 호출만 한다(엔진이 에이전트를 띄우는 일은 시험에서 따로 부른다)
const agentCall = ($: any, type: string) =>
  $.tool.call({ tool: 'Agent', subagent_type: type, description: '업무', prompt: '업무 지시' }) as Promise<{ deny?: string; isError?: boolean; text?: string }>
const refusal = (out: { deny?: string; isError?: boolean; text?: string }) => out.deny ?? (out.isError ? String(out.text ?? '') : null)

test('같은 직원을 같은 업무로 한 번에 두 번 부르면 하나만 통과하고 나머지는 부르는 중이라고 막힌다', { timeoutMs: 20000 }, async ($, on) => {
  mock.clock(on, { now: START })
  const files = base()
  const agents: Agent[] = []
  const spawned: { prompt: string; type: string }[] = []
  let open!: () => void
  const gate = new Promise<void>(r => (open = r))
  let reached = 0
  // 엔진 쪽 Agent 실행이 끝나지 않은 채로 두 번째 호출이 들어오게 한다
  world(on, files, agents, spawned, {
    agentCall: async () => {
      reached++
      await gate
      return { result: {}, text: 'ok' }
    },
  })
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })

  const p1 = agentCall($, 'office:seo-jimin').then(out => ({ i: 1, out }))
  const p2 = agentCall($, 'office:seo-jimin').then(out => ({ i: 2, out }))
  const first = await Promise.race([p1, p2]) // 먼저 끝나는 쪽이 막힌 호출이다(다른 하나는 엔진 실행에서 기다리는 중)
  expect(refusal(first.out)).toContain('부르는 중')
  expect(refusal(first.out)).toContain('대리 서지민')

  // 그동안 다른 직원은 띄울 수 있다
  const other = agentCall($, 'office:jeong-taeo')
  open()
  expect(refusal((await other))).toBeNull()
  const rest = await (first.i === 1 ? p2 : p1)
  expect(refusal(rest.out)).toBeNull()
  expect(reached).toBe(2) // 막힌 호출은 엔진까지 내려가지 않았다(서지민 한 번, 정태오 한 번)
  await $.agent.spawn({ prompt: '업무 지시', subagentType: 'office:seo-jimin', description: '업무' })

  // 띄운 뒤에는 '부르는 중'이 아니라 이미 있는 에이전트로 막히고 아이디를 알려 준다
  const after = refusal(await agentCall($, 'office:seo-jimin'))
  expect(after).toContain('이미 있습니다')
  expect(after).toContain('새 에이전트로 부르지 못하게 막았습니다')
  expect(after).not.toContain('띄우')
  expect(after).toContain('a1')
})

test('부르기가 실패하거나 막히거나 장치 오류가 나도 부르는 중 표시가 지워져 다시 부를 수 있다', { timeoutMs: 20000 }, async ($, on) => {
  mock.clock(on, { now: START })
  const files = base()
  const agents: Agent[] = []
  const spawned: { prompt: string; type: string }[] = []
  let mode: 'fail' | 'deny' | 'error' | 'ok' = 'fail'
  let calls = 0
  world(on, files, agents, spawned, {
    agentCall: () => {
      calls++
      if (mode === 'fail') return { result: {}, isError: true, text: '엔진이 부르지 못함' }
      if (mode === 'deny') return { deny: '엔진이 거절함' }
      return { result: {}, text: 'ok' }
    },
    // 장치가 '부르는 중'을 적은 뒤 과장 기억 노트를 확인하다 오류가 나게 한다
    existsFails: () => mode === 'error',
  })
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })

  // 1. 엔진이 띄우지 못함
  expect(refusal(await agentCall($, 'office:seo-jimin'))).toContain('엔진이 부르지 못함')
  // 2. 그 뒤 다시 부르면 부르는 중으로 막히지 않는다. 이번에는 엔진이 거절한다
  mode = 'deny'
  const denied = refusal(await agentCall($, 'office:seo-jimin'))
  expect(denied ?? '').not.toContain('부르는 중')
  // 3. 장치 오류: 메인 세션 쪽은 장치 고장으로 막지 않고 그대로 넘긴다. 표시는 지워져야 한다
  mode = 'error'
  const errored = refusal(await agentCall($, 'office:seo-jimin'))
  expect(errored ?? '').not.toContain('부르는 중')
  // 4. 모두 지나간 뒤에도 다시 띄울 수 있다
  mode = 'ok'
  expect(refusal(await agentCall($, 'office:seo-jimin'))).toBeNull()
  expect(calls).toBe(4) // 네 번 모두 엔진까지 내려갔다(부르는 중으로 막힌 호출 없음)
  expect(spawned.length).toBe(0) // 엔진이 에이전트를 띄운 적은 없다
})
