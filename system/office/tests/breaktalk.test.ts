// 직원 간의 대화 시계 시험. 작성: 시스템구축팀 과장
// 가짜 시계를 돌려, 세션이 시작되고 간격(1시간)이 지나면 탕비실에서 쉬는 직원 한 명을 부르는지 본다.
import { expect, mock, test } from 'claude-code/testing'

import { BREAK_FILE } from '../hooks/talk'

const ROOT = '/home/user/workflow'
const START = Date.UTC(2026, 11, 6, 3, 0, 0)

// logs: 장치가 남긴 알림(ui.log). 직원 간의 대화를 부르다 실패하면 여기에 남는다
function world(on: any, files: Record<string, string>, spawned: { prompt: string; subagentType?: string }[], opts: { team?: object; logs?: string[]; docs?: Record<string, object> } = {}) {
  on('session.cwd', () => ({ value: ROOT }))
  on('session.start', () => ({ cwd: ROOT }))
  on('command.register', () => ({ value: undefined }))
  on('tool.register', () => ({ value: undefined }))
  on('fs.exists', (_: unknown, e: { path: string }) => ({ value: e.path.slice(ROOT.length + 1) in files || e.path === `${ROOT}/company/roster.json` }))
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
  on('agent.list', () => ({ value: [] }))
  on('agent.spawn', (_: unknown, e: { prompt: string; subagentType?: string; subagent_type?: string }) => {
    spawned.push({ prompt: e.prompt, subagentType: e.subagentType ?? e.subagent_type })
    // 장치가 부른 에이전트는 시험 도구 안에서 Agent 도구 호출로 내려오고, 아이디는 도구 결과(result.agentId)에서 돌려받는다.
    // 위쪽 agentId 만 주면 장치가 아이디를 받지 못해 '직원 간의 대화를 시작하지 못했습니다'를 남긴다
    const agentId = `a${spawned.length}`
    return { agentId, model: 'm', result: { agentId } }
  })
  // 저장 공간 읽기: 부장 [질문]으로 멈춘 상태(status/team.hold)만 흉내 내고, 나머지 문서는 없는 것으로 답한다
  on('tool.call', (_: unknown, e: { tool: string; path?: string }) => {
    const doc = e.tool === 'mcp__claude-artifacts__db_get' ? (e.path === 'status/team' ? opts.team : opts.docs?.[String(e.path)]) : undefined
    const text = doc ? `{"exists":true,"version":1}<untrusted-document-ab12>\n${JSON.stringify(doc)}\n</untrusted-document-ab12>` : '{"exists":false}'
    return { result: {}, text }
  })
  on('ui.log', (_: unknown, e: { text?: string }) => {
    opts.logs?.push(String(e.text ?? ''))
    return { value: undefined }
  })
}

const base = (): Record<string, string> => ({
  'company/roster.json': JSON.stringify({
    members: [
      { id: 'han-doyun', name: '한도윤', rank: '과장', agent: null },
      { id: 'seo-jimin', name: '서지민', rank: '대리', agent: 'office:seo-jimin' },
      { id: 'jeong-taeo', name: '정태오', rank: '주임', agent: 'office:jeong-taeo' },
    ],
  }),
  'company/current.json': JSON.stringify({ project: null, stage: '대기', meeting: null }),
  'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
  'company/status/한도윤.json': JSON.stringify({ state: '대기' }),
  'company/status/서지민.json': JSON.stringify({ state: '대기' }),
  'company/status/정태오.json': JSON.stringify({ state: '대기' }),
})

test('세션이 시작되고 1시간이 지나면 탕비실에서 쉬는 직원 한 명을 부른다', { timeoutMs: 20000 }, async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const files = base()
  const spawned: { prompt: string; subagentType?: string }[] = []
  const logs: string[] = []
  world(on, files, spawned, { logs })
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await clock.advance(5 * 60 * 1000) // 첫 확인: 이때부터 간격을 센다
  expect(spawned.length).toBe(0)
  await clock.advance(50 * 60 * 1000)
  expect(spawned.length).toBe(0) // 아직 1시간이 안 됐다
  await clock.advance(15 * 60 * 1000)
  expect(spawned.length).toBe(1)
  expect(spawned[0]!.prompt).toContain('[쉬는 시간]')
  expect(['office:seo-jimin', 'office:jeong-taeo']).toContain(spawned[0]!.subagentType)
  await clock.advance(30 * 60 * 1000)
  expect(spawned.length).toBe(1) // 다음은 부른 때부터 다시 1시간 뒤
  await clock.advance(35 * 60 * 1000)
  expect(spawned.length).toBe(2)
  expect(spawned[1]!.subagentType).not.toBe(spawned[0]!.subagentType) // 가장 오래 불리지 않은 사람
  // 부르기에 성공했으므로 실패 기록이 남지 않고, 오늘 부른 횟수가 2로 남는다
  expect(logs.filter(l => l.includes('직원 간의 대화를 시작하지 못했습니다'))).toEqual([])
  expect(JSON.parse(files[BREAK_FILE]!).count).toBe(2)
})

test('회의가 열려 있으면 부르지 않는다', { timeoutMs: 20000 }, async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const files = base()
  files['company/current.json'] = JSON.stringify({ project: '신작', stage: '아이디어 회의', meeting: '01' })
  const spawned: { prompt: string; subagentType?: string }[] = []
  world(on, files, spawned)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await clock.advance(3 * 60 * 60 * 1000)
  expect(spawned.length).toBe(0)
})

test('부장 질문으로 멈춰 있으면 부르지 않는다', { timeoutMs: 20000 }, async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const spawned: { prompt: string; subagentType?: string }[] = []
  world(on, base(), spawned, { team: { hold: { request: 'x', at: '2026-12-06 12:00' } } })
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await clock.advance(3 * 60 * 60 * 1000)
  expect(spawned.length).toBe(0)
})

// 일하는 직원(부장 지시, 2026-12-06): 과장이 직원 에이전트를 부르면 지시 끝에 [직원 간의 대화] 안내가 붙는다
test('과장이 직원을 부르면 작업 단위를 마칠 때 동료에게 말할 때를 지시 끝에 붙인다', { timeoutMs: 20000 }, async ($, on) => {
  const files = base()
  const spawned: { prompt: string; subagentType?: string }[] = []
  world(on, files, spawned)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await $.agent.spawn({ prompt: '조사해 주십시오.', subagentType: 'office:seo-jimin', description: '조사' })
  expect(spawned.length).toBe(1)
  expect(spawned[0]!.prompt.startsWith('조사해 주십시오.')).toBe(true)
  expect(spawned[0]!.prompt).toContain('[직원 간의 대화]')
})

test('직원 간의 대화가 꺼져 있거나 회의 중이면 지시 끝에 붙이지 않는다', { timeoutMs: 20000 }, async ($, on) => {
  const files = base()
  const spawned: { prompt: string; subagentType?: string }[] = []
  world(on, files, spawned, { docs: { 'status/breaktalk': { on: false, everyMin: 60, perDay: 10 } } })
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await $.agent.spawn({ prompt: '조사해 주십시오.', subagentType: 'office:seo-jimin', description: '조사' })
  expect(spawned[0]!.prompt).not.toContain('[직원 간의 대화]')
})

test('회의 중에 부른 직원에게는 붙이지 않는다', { timeoutMs: 20000 }, async ($, on) => {
  const files = base()
  files['company/current.json'] = JSON.stringify({ project: null, stage: '아이디어 회의', meeting: '01' })
  const spawned: { prompt: string; subagentType?: string }[] = []
  world(on, files, spawned)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await $.agent.spawn({ prompt: '발언해 주십시오.', subagentType: 'office:seo-jimin', description: '회의' })
  expect(spawned[0]!.prompt).not.toContain('[직원 간의 대화]')
})

test('같은 세션에서 장치가 다시 시작해도 간격을 처음부터 세지 않는다', { timeoutMs: 20000 }, async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const files = base()
  const spawned: { prompt: string; subagentType?: string }[] = []
  world(on, files, spawned)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await clock.advance(5 * 60 * 1000) // 첫 확인: 이때부터 간격을 센다
  await clock.advance(40 * 60 * 1000)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false }) // 다시 읽힌 것처럼 다시 시작
  await clock.advance(25 * 60 * 1000)
  expect(spawned.length).toBe(1) // 첫 확인에서 1시간이 지났으니 부른다(다시 세었다면 아직 0)
})
