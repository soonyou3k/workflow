// 기록 보관 시험. 작성: 시스템구축팀 과장
import { expect, test } from 'claude-code/testing'

import { appendDocs, ARCHIVE_SETS, cutoffDay, dayOfDoc, idsInFile, keepDays, nextCursorOf, planArchive, runArchive, usageOf, type ArchiveIo, type Doc } from '../hooks/archive'
import { judge, type Ctx, type Who } from '../hooks/gate'

test('경계 날짜와 남길 날 수: 한국 시각, 70%가 넘으면 14일', () => {
  const now = Date.UTC(2026, 11, 6, 16, 0) // 한국 12-07 01:00
  expect(cutoffDay(now, 0)).toBe('20261207')
  expect(cutoffDay(now, 30)).toBe('20261107')
  expect(keepDays(319, 25000)).toBe(30)
  expect(keepDays(17500, 25000)).toBe(14)
  expect(keepDays(5, 0)).toBe(30)
  expect(usageOf('{"usage":{"documents":319,"maxDocuments":25000,"bytes":1}}')).toEqual({ docs: 319, max: 25000 })
  expect(nextCursorOf('{"count":2,"nextCursor":"abc"}\n...')).toBe('abc')
  expect(nextCursorOf('{"count":2,"nextCursor":""}')).toBeNull()
})

test('문서 이름의 날짜로 나누고, 달별 파일에 날짜 순으로 넣는다', () => {
  expect(dayOfDoc('chat/20261105101010001-boss')).toBe('20261105')
  expect(dayOfDoc('20261206-lead-00001')).toBe('20261206')
  expect(dayOfDoc('contact/20261206-manual-00001')).toBe('20261206')
  expect(dayOfDoc('chatteam/story')).toBeNull()
  const chat = ARCHIVE_SETS.find(s => s.col === 'chat')!
  const docs = [
    { id: 'chat/20261201090000000-boss', data: { text: '새것' } },
    { id: 'chat/20261031235959999-han-doyun', data: { text: '시월' } },
    { id: 'chat/20261105101010001-boss', data: { text: '십일월 둘' } },
    { id: 'chat/20261104101010001-boss', data: { text: '십일월 하나' } },
  ]
  const plan = planArchive(chat, docs, '20261107')
  expect([...plan.keys()]).toEqual(['system/보관/2026-10/채팅.jsonl', 'system/보관/2026-11/채팅.jsonl'])
  expect(plan.get('system/보관/2026-11/채팅.jsonl')!.map(d => (d.data as { text: string }).text)).toEqual(['십일월 하나', '십일월 둘'])
  expect(ARCHIVE_SETS.map(s => s.col)).toEqual(['chat', 'talk', 'contact', 'syslog'])
})

test('이미 있는 문서는 다시 쓰지 않고, 원문을 그대로 한 줄씩 덧붙인다', () => {
  const a = { id: 'talk/20261101-00001', data: { lines: [{ text: '첫 줄\n둘째 줄' }] } }
  const b = { id: 'talk/20261101-00101', data: { lines: [] } }
  const first = appendDocs('', [a])!
  expect(first.endsWith('\n')).toBe(true)
  expect(JSON.parse(first.trim())).toEqual({ id: '20261101-00001', data: a.data })
  expect(appendDocs(first, [a])).toBeNull()
  const second = appendDocs(first.trimEnd(), [a, b])!
  expect(second.split('\n').filter(Boolean).length).toBe(2)
  expect([...idsInFile(second)]).toEqual(['20261101-00001', '20261101-00101'])
})

const R = '/r'
const lead: Who = { kind: 'lead' }
const jimin: Who = { kind: 'staff', name: '서지민', rank: '대리', id: 'seo-jimin' }
const seojun: Who = { kind: 'sys', name: '임서준', rank: '사원', id: 'im-seojun' }
const base: Ctx = { root: R, cwd: R, stage: '대기', exists: async () => false }
const sys: Ctx = { ...base, role: 'system', slug: 's' }
const lc: Ctx = { ...base, role: 'lead', slug: 's' }
const kind = async (who: Who, tool: string, input: Record<string, unknown>, c: Ctx) => {
  const v = await judge(who, tool, input, c)
  return v.allow ? '통과' : v.askable ? '허가' : '막힘'
}

test('보관 파일: 장치만 쓰고, 시스템구축팀 과장만 읽는다. 채팅과 대화 기록은 볼 때마다 부장 허가', async () => {
  const f = (n: string) => `/r/system/보관/2026-11/${n}.jsonl`
  expect(await kind(lead, 'Read', { file_path: f('시스템기록') }, sys)).toBe('통과')
  expect(await kind(lead, 'Read', { file_path: f('연락') }, sys)).toBe('통과')
  expect(await kind(lead, 'Read', { file_path: f('채팅') }, sys)).toBe('허가')
  expect(await kind(lead, 'Read', { file_path: f('대화') }, sys)).toBe('허가')
  expect(await kind(lead, 'Grep', { pattern: 'x', path: f('연락') }, sys)).toBe('통과')
  expect(await kind(lead, 'Grep', { pattern: 'x', path: f('채팅') }, sys)).toBe('허가')
  expect(await kind(lead, 'Grep', { pattern: 'x', path: '/r/system/보관' }, sys)).toBe('막힘')
  expect(await kind(lead, 'Glob', { pattern: '*/*', path: '/r/system/보관' }, sys)).toBe('통과')
  for (const tool of ['Write', 'Edit']) expect(await kind(lead, tool, { file_path: f('시스템기록'), content: 'x', old_string: 'a', new_string: 'b' }, sys)).toBe('막힘')
  // 기획팀 과장, 직원, 시스템구축팀 사원은 읽지 못한다
  expect(await kind(lead, 'Read', { file_path: f('시스템기록') }, lc)).toBe('막힘')
  expect(await kind(jimin, 'Read', { file_path: f('채팅') }, lc)).toBe('막힘')
  expect(await kind(seojun, 'Read', { file_path: f('연락') }, sys)).toBe('막힘')
  // 명령줄
  expect(await kind(lead, 'Bash', { command: 'cat system/보관/2026-11/연락.jsonl' }, sys)).toBe('허가')
  expect(await kind(lead, 'Bash', { command: 'rm -r system/보관' }, sys)).toBe('막힘')
  expect(await kind(lead, 'Bash', { command: 'echo x > system/보관/2026-11/채팅.jsonl' }, sys)).toBe('막힘')
  expect(await kind(lead, 'Bash', { command: 'git show HEAD:system/보관/2026-11/연락.jsonl' }, lc)).toBe('막힘')
  // 낱말 '보관'만 든 명령은 막지 않는다(커밋 문구 등)
  expect(await kind(lead, 'Bash', { command: 'git commit -m "기록 보관 장치"' }, sys)).toBe('통과')
  expect(await kind(lead, 'Bash', { command: 'git merge origin/WF-TEAM-SS' }, lc)).toBe('통과')
})

// ── 옮기는 순서(가짜 저장 공간과 가짜 git) ──
function fake(opts: { branch?: string; pushFails?: boolean; remoteDrops?: string; docs?: number } = {}) {
  const db = new Map<string, Doc[]>([
    ['chat', [
      { id: '20261001090000000-boss', data: { room: 'story', text: '시월 채팅' } },
      { id: '20261205090000000-boss', data: { room: 'story', text: '최근 채팅' } },
    ]],
    ['talk', [{ id: '20261002-00001', data: { lines: [{ text: '말' }] } }]],
    ['contact', []],
    ['syslog', [{ id: '20261003-system-00001', data: { lines: [] } }]],
  ])
  const files = new Map<string, string>()
  const remote = new Map<string, string>()
  const removed: string[] = []
  const reports: string[] = []
  const gitLog: string[] = []
  const io: ArchiveIo = {
    usage: async () => ({ docs: opts.docs ?? 319, max: 25000 }),
    list: async col => db.get(col) ?? [],
    readFile: async p => files.get(p) ?? null,
    writeFile: async (p, t) => void files.set(p, t),
    git: async args => {
      gitLog.push(args[0]!)
      if (args[0] === 'rev-parse') return { exitCode: 0, stdout: `${opts.branch ?? 'WF-Team-system'}\n`, stderr: '' }
      if (args[0] === 'status') return { exitCode: 0, stdout: ' M x\n', stderr: '' }
      if (args[0] === 'push') {
        if (opts.pushFails) return { exitCode: 1, stdout: '', stderr: 'rejected' }
        for (const [p, t] of files) remote.set(p, opts.remoteDrops && p.includes(opts.remoteDrops) ? '' : t)
        return { exitCode: 0, stdout: '', stderr: '' }
      }
      if (args[0] === 'show') {
        const t = remote.get(args[1]!.replace('origin/WF-Team-system:', ''))
        return t === undefined ? { exitCode: 128, stdout: '', stderr: 'no' } : { exitCode: 0, stdout: t, stderr: '' }
      }
      return { exitCode: 0, stdout: '', stderr: '' }
    },
    remove: async paths => void removed.push(...paths),
    report: async (k, t) => void reports.push(`${k}:${t}`),
  }
  return { io, files, removed, reports, gitLog }
}
const NOW = Date.UTC(2026, 11, 6, 12, 0) // 한국 12-06 21:00, 경계 11-06

test('오래된 기록을 달별 파일에 쓰고, 올린 뒤 올라간 것만 저장 공간에서 지운다', async () => {
  const f = fake()
  const res = await runArchive(f.io, NOW)
  expect([...f.files.keys()].sort()).toEqual(['system/보관/2026-10/대화.jsonl', 'system/보관/2026-10/시스템기록.jsonl', 'system/보관/2026-10/채팅.jsonl'])
  expect(JSON.parse(f.files.get('system/보관/2026-10/채팅.jsonl')!.trim())).toEqual({ id: '20261001090000000-boss', data: { room: 'story', text: '시월 채팅' } })
  expect(f.removed.sort()).toEqual(['chat/20261001090000000-boss', 'syslog/20261003-system-00001', 'talk/20261002-00001'])
  expect(res).toMatchObject({ moved: 3, removed: 3, done: true })
  expect(f.gitLog).toEqual(['rev-parse', 'add', 'status', 'commit', 'push', 'fetch', 'show', 'show', 'show'])
  expect(f.reports).toEqual(['archive:기록 보관'])
  // 다시 돌려도 파일에 같은 문서를 두 번 쓰지 않는다
  const again = fake()
  for (const [p, t] of f.files) again.files.set(p, t)
  await runArchive(again.io, NOW)
  expect(again.files.get('system/보관/2026-10/채팅.jsonl')!.trim().split('\n').length).toBe(1)
})

test('올리지 못하거나, 다른 브랜치거나, 올라간 파일에 없으면 지우지 않는다', async () => {
  const push = fake({ pushFails: true })
  expect((await runArchive(push.io, NOW)).done).toBe(false)
  expect(push.removed).toEqual([])
  const br = fake({ branch: 'WF-TEAM-SS' })
  const r2 = await runArchive(br.io, NOW)
  expect(r2.text).toContain('지우지 않았습니다')
  expect(br.removed).toEqual([])
  expect(br.gitLog).toEqual(['rev-parse'])
  const drop = fake({ remoteDrops: '채팅' })
  const r3 = await runArchive(drop.io, NOW)
  expect(drop.removed.sort()).toEqual(['syslog/20261003-system-00001', 'talk/20261002-00001'])
  expect(r3.done).toBe(false)
})

test('저장 공간이 70%를 넘으면 14일 치만 남기고 보고함에 알린다', async () => {
  const f = fake({ docs: 18000 })
  const res = await runArchive(f.io, NOW)
  expect(f.reports[0]).toBe('storage:상황판 저장 공간이 많이 찼습니다')
  expect(res.text).toContain('최근 14일 치를 남김')
})
