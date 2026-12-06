// 팀 연락 기록 시험. 작성: 시스템구축팀 사원 임서준
// 1. 보내기 도구의 입력과 세션 정보에서 기록 한 줄을 만든다(받는 사람, 세션 제목, 원문)
// 2. 저장 공간 문서로 나누고, 문서 경로에 세션 역할이 들어간다
// 3. 장치: 보내기가 성공하면 한 줄을 남기고 contact/ 에 올리며, 실패하면 남기지 않는다
import { expect, test } from 'claude-code/testing'

import { CONTACT_DOC_MAX, contactBatches, parseContact, receiver, SEND_TOOL, SENDER, SESSION_TOOL, sendInput, titleOf, type ContactLine } from '../hooks/contact'

const ROOT = '/home/user/workflow'

test('보내기 입력에서 받는 세션 번호와 원문을 꺼낸다(줄바꿈 그대로)', () => {
  expect(sendInput({ session_id: 'session_01A', message: '첫 줄\n\n둘째 줄' })).toEqual({ key: 'session_id', sessionId: 'session_01A', text: '첫 줄\n\n둘째 줄' })
  expect(sendInput({ sessionId: 's2', text: '안녕하세요' })?.text).toBe('안녕하세요')
  expect(sendInput({ session_id: 's3', content: [{ type: 'text', text: '가' }, { type: 'text', text: '나' }] })?.text).toBe('가\n나')
  // 글 칸 이름을 모르면 입력 전체를 남겨 글을 잃지 않는다
  expect(sendInput({ tool: SEND_TOOL, session_id: 's4', note: '모르는 칸' })?.text).toBe('{"note":"모르는 칸"}')
  expect(sendInput({ message: '받는 세션 없음' })).toBeNull()
})

test('세션 제목을 찾고, 두 팀 세션이면 받는 사람을 과장 이름으로 적는다', () => {
  expect(titleOf('{"id":"s","title":"WF_TEAM: Story","status":"idle"}')).toBe('WF_TEAM: Story')
  expect(titleOf('{"session":{"title":"WF_TEAM: System"}}')).toBe('WF_TEAM: System')
  expect(titleOf('세션 정보\n{"title": "다른 세션", "x": 1}')).toBe('다른 세션')
  expect(titleOf('id: s\ntitle: 글로 된 제목')).toBe('글로 된 제목')
  expect(titleOf('알 수 없는 답')).toBe('')
  expect(receiver('WF_TEAM: Story', 's')).toBe('스토리기획팀 과장 한도윤')
  expect(receiver(' wf_team:  system ', 's')).toBe('시스템구축팀 과장 오세진')
  expect(receiver('다른 세션', 's')).toBe('다른 세션')
  expect(receiver('', 'session_01X')).toBe('session_01X')
  expect(SENDER.system).toBe('시스템구축팀 과장 오세진')
  expect(SENDER.lead).toBe('스토리기획팀 과장 한도윤')
})

test('기록을 문서로 나누고 문서 경로에 세션 역할이 들어간다. 덜 찬 마지막 문서는 다시 보낸다', () => {
  const line = (i: number): ContactLine => ({ t: '2026-12-06 17:13', from: SENDER.system, session_id: 's', title: 'WF_TEAM: Story', to: '스토리기획팀 과장 한도윤', text: `글 ${i}\n둘째 줄` })
  const text = Array.from({ length: CONTACT_DOC_MAX + 3 }, (_, i) => JSON.stringify(line(i))).join('\n') + '\n깨진 줄\n'
  const rows = parseContact(text)
  expect(rows.length).toBe(CONTACT_DOC_MAX + 3)
  expect(rows[0]!.text).toBe('글 0\n둘째 줄')
  const sys = contactBatches(rows, 0, '2026-12-06', 'system')
  expect(sys.map(b => b.path)).toEqual(['contact/20261206-system-00001', `contact/20261206-system-${String(CONTACT_DOC_MAX + 1).padStart(5, '0')}`])
  expect(sys[0]!.data).toMatchObject({ day: '2026-12-06', role: 'system', from: '2026-12-06 17:13', to: '2026-12-06 17:13', start: 1 })
  expect(contactBatches(rows, 0, '2026-12-06', 'lead')[0]!.path).toBe('contact/20261206-lead-00001')
  const again = contactBatches(rows, CONTACT_DOC_MAX + 1, '2026-12-06', 'lead')
  expect(again.length).toBe(1)
  expect(again[0]!.end).toBe(CONTACT_DOC_MAX + 3)
  expect((again[0]!.data.lines as unknown[]).length).toBe(3)
  expect(contactBatches(rows, CONTACT_DOC_MAX + 3, '2026-12-06', 'lead').length).toBe(1) // 다 올렸으면 장치가 건너뛴다(보냄 표시로)
})

// ── 장치(가짜 엔진) ──

type Write = { path: string; data: Record<string, unknown> }
function world(on: any, files: Record<string, string>, writes: Write[], sessionCalls: string[]) {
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
  on('agent.list', () => ({ value: [] }))
  on('ui.log', () => ({ value: undefined }))
  // 엔진 쪽 도구: 보내기는 받는 세션이 'session_bad'면 실패, 세션 정보는 제목을 돌려준다, 저장 공간은 쓴 것을 모은다
  on('tool.call', (_: unknown, e: Record<string, unknown>) => {
    if (e.tool === SEND_TOOL) return e.session_id === 'session_bad' ? { isError: true, result: '보내지 못함', text: '보내지 못함' } : { result: { ok: true }, text: '보냈습니다' }
    if (e.tool === SESSION_TOOL) {
      sessionCalls.push(String(e.session_id))
      return { result: {}, text: JSON.stringify({ id: e.session_id, title: e.session_id === 'session_story' ? 'WF_TEAM: Story' : '' }) }
    }
    if (e.tool === 'mcp__claude-artifacts__db_write') {
      // 회사 채팅이 세션 시작 때 쓰는 팀 명단(chatteam/) 등은 이 시험에서 세지 않는다
      for (const op of e.ops as { path: string; data: Record<string, unknown> }[]) if (op.path.startsWith('contact/')) writes.push({ path: op.path, data: op.data })
      return { result: {}, text: '{"ok":true}' }
    }
    return { result: {}, text: '{"exists":false}' }
  })
}

const settle = async (done: () => boolean) => {
  for (let i = 0; i < 200 && !done(); i++) await new Promise(r => setTimeout(r, 10))
}

test('보내기가 성공하면 장치가 원문을 한 줄 남기고 contact/ 에 올린다. 실패하면 남기지 않는다', { timeoutMs: 20000 }, async ($, on) => {
  const files: Record<string, string> = { 'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }) }
  const writes: Write[] = []
  const sessionCalls: string[] = []
  world(on, files, writes, sessionCalls)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  const logFile = () => Object.keys(files).find(k => /^system\/연락기록\/\d{4}-\d{2}\/\d{2}\.jsonl$/.test(k))
  const lines = () => parseContact(files[logFile() ?? ''] ?? '')

  const out = (await $.tool.call({ tool: SEND_TOOL, session_id: 'session_story', message: '[시험] 받았습니다.\n둘째 줄' } as never)) as { isError?: boolean; deny?: string }
  expect(out.isError || out.deny).toBeFalsy()
  await settle(() => writes.length > 0)
  expect(lines().length).toBe(1)
  const l = lines()[0]!
  expect(l).toMatchObject({ from: '스토리기획팀 과장 한도윤', session_id: 'session_story', title: 'WF_TEAM: Story', to: '스토리기획팀 과장 한도윤', text: '[시험] 받았습니다.\n둘째 줄' })
  expect(l.t).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
  // 원본 장치는 기획팀 세션(lead) 역할이므로 문서 경로에 lead 가 들어간다
  expect(writes[0]!.path).toMatch(/^contact\/\d{8}-lead-00001$/)
  expect((writes[0]!.data.lines as ContactLine[])[0]!.text).toBe('[시험] 받았습니다.\n둘째 줄')
  expect(writes[0]!.data.role).toBe('lead')

  // 실패한 보내기는 남기지 않는다
  const bad = (await $.tool.call({ tool: SEND_TOOL, session_id: 'session_bad', message: '못 간 글' } as never)) as { isError?: boolean }
  expect(bad.isError).toBe(true)
  // 제목을 모르는 세션은 받는 사람 칸에 세션 번호를 적고, 알아낸 제목은 다시 묻지 않는다
  await $.tool.call({ tool: SEND_TOOL, session_id: 'session_other', message: '다른 세션에' } as never)
  await $.tool.call({ tool: SEND_TOOL, session_id: 'session_story', message: '한 번 더' } as never)
  await settle(() => lines().length >= 3 && writes.length >= 3)
  expect(lines().map(x => x.text)).toEqual(['[시험] 받았습니다.\n둘째 줄', '다른 세션에', '한 번 더'])
  expect(lines()[1]!.to).toBe('session_other')
  expect(sessionCalls.filter(s => s === 'session_story').length).toBe(1)
  // 덜 찬 문서는 같은 경로로 다시 보낸다
  expect(new Set(writes.map(w => w.path)).size).toBe(1)
  expect((writes[writes.length - 1]!.data.lines as unknown[]).length).toBe(3)
})
