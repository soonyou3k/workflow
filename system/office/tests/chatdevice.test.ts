// 회사 채팅 장치 시험(가짜 엔진과 가짜 저장 공간). 작성: 시스템구축팀 과장
// 1. 과장이 단톡방에 보내면 chat/ 에 원문 그대로 한 건 쓰고, 방 사람 아이디를 함께 남긴다
// 2. 저장 공간을 살펴 새 메시지를 우리 팀 사람에게 전한다: 쉬는 직원은 장치가 부르고, 과장(메인)은 차례에 넣는다
// 3. 전한 사람의 읽음 기록을 고치고, 같은 메시지를 두 번 전하지 않는다
import { expect, test } from 'claude-code/testing'

const ROOT = '/home/user/workflow'
const ROSTER = {
  members: [
    { id: 'han-doyun', name: '한도윤', rank: '과장', agent: null },
    { id: 'seo-jimin', name: '서지민', rank: '대리', agent: 'office:seo-jimin' },
  ],
}

type Doc = { id: string; data: Record<string, unknown>; version: number }
// log.failSpawn, log.failSubmit: 처음 그 수만큼 직원 부르기와 과장 차례 넣기가 실패한다
// log.slow: 찾기(db_query, db_list)가 그만큼(밀리초) 걸린다. log.queries: 찾기가 저장 공간에 닿은 모음 이름
function world(on: any, files: Record<string, string>, db: Map<string, Doc>, log: { spawns: string[]; submits: string[]; sends: string[]; failSpawn?: number; failSubmit?: number; slow?: number; queries?: string[] }) {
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
  on('agent.spawn', (_: unknown, e: { prompt: string }) => {
    if (log.failSpawn && log.failSpawn-- > 0) throw new Error('부르지 못함')
    log.spawns.push(e.prompt)
    const id = `a${log.spawns.length}`
    return { agentId: id, model: 'm', result: { agentId: id } }
  })
  on('prompt.submit', (_: unknown, e: { text: string }) => {
    if (!e.text.includes('[장치 알림]') && log.failSubmit && log.failSubmit-- > 0) throw new Error('넣지 못함')
    log.submits.push(e.text)
    return { text: e.text }
  })
  on('session.send', (_: unknown, e: { text: string }) => {
    log.sends.push(e.text)
    return { isDelivered: true }
  })
  on('ui.log', () => ({ value: undefined }))
  const wrap = (docs: Doc[]) => `{"count":${docs.length}}\n<untrusted-document-abc123>\n${docs.map(d => JSON.stringify(d)).join('\n')}\n</untrusted-document-abc123>\n끝`
  on('tool.call', async (_: unknown, e: Record<string, unknown>) => {
    const A = 'mcp__claude-artifacts__'
    if (e.tool === `${A}db_write`) {
      // 실제 저장 공간처럼: 이미 있는 문서를 고쳐 쓰려면 지금 판 번호(ifVersion)를 함께 보내야 한다. 아니면 하나도 쓰지 않는다
      const ops = e.ops as { path: string; data: Record<string, unknown>; ifVersion?: number }[]
      const bad = ops.findIndex(op => db.has(op.path) && op.ifVersion !== db.get(op.path)!.version)
      if (bad >= 0) return { result: {}, isError: true, text: `{"error":{"code":"version_mismatch","index":${bad},"status":409}}` }
      for (const op of ops) {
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
      log.queries?.push(col)
      if (log.slow) await new Promise(r => setTimeout(r, log.slow))
      let docs = [...db.values()].filter(d => d.id.startsWith(`${col}/`))
      for (const w of (e.where as { field: string; op: string; value: unknown }[] | undefined) ?? []) {
        docs = docs.filter(d => {
          const v = d.data[w.field]
          if (w.op === '>') return (v as number) > (w.value as number)
          if (w.op === '==') return v === w.value
          if (w.op === 'array-contains') return Array.isArray(v) && v.includes(w.value)
          return true
        })
      }
      return { result: {}, text: wrap(docs) }
    }
    return { result: {}, text: '{}' }
  })
}

const settle = async (done: () => boolean) => {
  for (let i = 0; i < 300 && !done(); i++) await new Promise(r => setTimeout(r, 10))
}

test('보내면 chat/ 에 한 건, 새 메시지는 우리 팀 사람에게 한 번씩 전하고 읽음을 고친다', { timeoutMs: 20000 }, async ($, on) => {
  const files: Record<string, string> = {
    'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
    'company/roster.json': JSON.stringify(ROSTER),
    'system/채팅기록/lead.받음': '0\n',
  }
  const db = new Map<string, Doc>()
  db.set('chatteam/system', { id: 'chatteam/system', version: 1, data: { team: 'system', members: [{ id: 'oh-sejin', name: '오세진', rank: '과장', lead: true }] } })
  const log = { spawns: [] as string[], submits: [] as string[], sends: [] as string[] }
  world(on, files, db, log)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await settle(() => db.has('chatteam/story'))
  expect((db.get('chatteam/story')!.data.members as { id: string }[]).map(m => m.id)).toEqual(['han-doyun', 'seo-jimin'])

  // 1. 과장이 단톡방에 보낸다
  const out = (await $.tool.call({ tool: 'mcp__office__chat', to: '스토리기획팀', text: '오늘 3시 회의입니다.' } as never)) as { text?: string; result?: unknown }
  expect(String(out.text ?? JSON.stringify(out.result))).toContain('스토리기획팀 단톡방에 보냈습니다')
  const sent = [...db.values()].filter(d => d.id.startsWith('chat/'))
  expect(sent.length).toBe(1)
  expect(sent[0]!.data).toMatchObject({ room: 'story', from: 'han-doyun', text: '오늘 3시 회의입니다.', members: ['han-doyun', 'seo-jimin', 'boss'] })

  // 2. 저장 공간을 살펴 쉬고 있는 서지민 대리를 장치가 부른다(과장은 자기가 보낸 말이라 받지 않는다)
  await settle(() => log.spawns.length > 0)
  expect(log.spawns.length).toBe(1)
  expect(log.spawns[0]).toContain('[채팅 · 스토리기획팀 단톡방 · ')
  expect(log.spawns[0]).toContain('과장 한도윤: 오늘 3시 회의입니다.')
  expect(log.submits.length).toBe(0)
  await settle(() => db.has('chatread/seo-jimin'))
  // 방 요약: 새 메시지가 들어온 방을 다시 계산해 쓴다
  await settle(() => Number((db.get('chatroom/story')?.data as { count?: number } | undefined)?.count) === 1)
  expect(db.get('chatroom/story')!.data).toMatchObject({ room: 'story', count: 1, last: { from: 'han-doyun', text: '오늘 3시 회의입니다.' } })
  expect((db.get('chatread/seo-jimin')!.data.rooms as Record<string, number>).story).toBe(sent[0]!.data.at)

  // 3. 부장님이 상황판에서 과장에게 1:1로 보낸 메시지는 과장 차례에 넣는다
  const at = Number(sent[0]!.data.at) + 1000
  db.set('chat/x-boss', { id: 'chat/x-boss', version: 1, data: { day: '2026-12-06', t: '20:00:00', at, room: 'dm:boss|han-doyun', from: 'boss', fromName: '규냥', fromRank: '부장', text: '한 과장, 잠깐 와요.', members: ['boss', 'han-doyun'] } })
  await $.tool.call({ tool: 'mcp__office__chat_read', room: '서지민' } as never) // 아무 도구나 불러 살피게 한다(보내기가 살피기를 다시 부름)
  await $.tool.call({ tool: 'mcp__office__chat', to: '서지민', text: '확인 부탁합니다.' } as never)
  await settle(() => log.submits.length > 0)
  expect(log.submits[0]).toContain('부장 규냥: 한 과장, 잠깐 와요.')
  await settle(() => db.has('chatroom/dm_boss_han-doyun'))
  expect(db.get('chatroom/dm_boss_han-doyun')!.data).toMatchObject({ room: 'dm:boss|han-doyun', count: 1, members: ['boss', 'han-doyun'] })
  // 같은 메시지를 두 번 전하지 않는다
  await $.tool.call({ tool: 'mcp__office__chat', to: '서지민', text: '한 번 더' } as never)
  await settle(() => log.spawns.length + log.sends.length >= 3)
  expect(log.submits.filter(t => t.includes('잠깐 와요')).length).toBe(1)
})

// 부장 지시(2026-12-06): 전하기를 시도만 하고 읽음으로 바꾸지 않는다. 전하지 못한 메시지는 다음 차례에 다시 전한다
test('전하지 못하면 읽음으로 바꾸지 않고 다음 차례에 다시 전한다(직원, 과장 모두)', { timeoutMs: 20000 }, async ($, on) => {
  const files: Record<string, string> = {
    'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
    'company/roster.json': JSON.stringify(ROSTER),
    'system/채팅기록/lead.받음': '0\n',
  }
  const db = new Map<string, Doc>()
  db.set('chatteam/system', { id: 'chatteam/system', version: 1, data: { team: 'system', members: [{ id: 'oh-sejin', name: '오세진', rank: '과장', lead: true }] } })
  // 처음 한 번은 직원 부르기와 과장 차례 넣기가 실패한다
  const log = { spawns: [] as string[], submits: [] as string[], sends: [] as string[], failSpawn: 1, failSubmit: 1 }
  world(on, files, db, log)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await settle(() => db.has('chatteam/story'))
  // 깨어 있음 표시: 상황판이 잠든 세션을 가릴 때 본다
  expect(typeof db.get('chatteam/story')!.data.alive).toBe('number')
  db.set('chat/x1', { id: 'chat/x1', version: 1, data: { day: '2026-12-06', t: '22:37:53', at: 1000, room: 'dm:boss|seo-jimin', from: 'boss', fromName: '규냥', fromRank: '부장', text: '서 대리님', members: ['boss', 'seo-jimin'] } })
  db.set('chat/x2', { id: 'chat/x2', version: 1, data: { day: '2026-12-06', t: '22:42:39', at: 2000, room: 'dm:boss|han-doyun', from: 'boss', fromName: '규냥', fromRank: '부장', text: '과장님, 부장실로 와주세요.', members: ['boss', 'han-doyun'] } })
  // 첫 차례: 둘 다 실패한다. 읽음으로 바꾸지 않는다
  await $.tool.call({ tool: 'mcp__office__chat_read' } as never)
  await settle(() => log.failSpawn === 0 && log.failSubmit === 0)
  await new Promise(r => setTimeout(r, 50))
  expect(db.has('chatread/seo-jimin')).toBe(false)
  expect((db.get('chatread/han-doyun')?.data.rooms as Record<string, number> | undefined)?.['dm:boss|han-doyun']).toBeUndefined()
  expect(log.spawns.length + log.submits.length).toBe(0)
  // 다음 차례: 다시 전하고, 전해진 뒤에 읽음으로 바꾼다
  await $.tool.call({ tool: 'mcp__office__chat', to: '스토리기획팀', text: '다시 살핍니다.' } as never)
  await settle(() => log.spawns.length > 0 && log.submits.length > 0 && db.has('chatread/seo-jimin'))
  expect(log.spawns[0]).toContain('부장 규냥: 서 대리님')
  expect(log.submits[0]).toContain('부장 규냥: 과장님, 부장실로 와주세요.')
  await settle(() => (db.get('chatread/han-doyun')?.data.rooms as Record<string, number> | undefined)?.['dm:boss|han-doyun'] === 2000)
  expect((db.get('chatread/seo-jimin')!.data.rooms as Record<string, number>)['dm:boss|seo-jimin']).toBe(1000)
  // 한 번만 전한다
  await $.tool.call({ tool: 'mcp__office__chat_read' } as never)
  await new Promise(r => setTimeout(r, 100))
  expect(log.spawns.filter(t => t.includes('서 대리님')).length).toBe(1)
  expect(log.submits.filter(t => t.includes('부장실로 와주세요')).length).toBe(1)
})

// 새 컨테이너로 켜지면(받은 곳 파일이 없음) 잠든 동안 온 메시지 가운데 아직 읽지 않은 것만 전한다(부장 지시, 2026-12-06)
test('처음 켤 때: 최근 하루 치 가운데 읽지 않은 메시지만 전한다. 읽음 기록이 없는 사람에게는 지난 메시지를 전하지 않는다', { timeoutMs: 20000 }, async ($, on) => {
  const files: Record<string, string> = {
    'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
    'company/roster.json': JSON.stringify(ROSTER),
  }
  const now = Date.now()
  const db = new Map<string, Doc>()
  db.set('chatteam/system', { id: 'chatteam/system', version: 1, data: { team: 'system', members: [{ id: 'oh-sejin', name: '오세진', rank: '과장', lead: true }] } })
  db.set('chatread/seo-jimin', { id: 'chatread/seo-jimin', version: 1, data: { rooms: { 'dm:boss|seo-jimin': now - 7200e3 } } })
  const msg = (id: string, at: number, room: string, text: string, members: string[]) =>
    db.set(`chat/${id}`, { id: `chat/${id}`, version: 1, data: { day: '2026-12-06', t: '20:00:00', at, room, from: 'boss', fromName: '규냥', fromRank: '부장', text, members } })
  msg('old', now - 30 * 3600e3, 'dm:boss|seo-jimin', '하루보다 오래된 말', ['boss', 'seo-jimin'])
  msg('read', now - 7200e3, 'dm:boss|seo-jimin', '이미 읽은 말', ['boss', 'seo-jimin'])
  msg('unread', now - 3600e3, 'dm:boss|seo-jimin', '10분째 안 오시네요', ['boss', 'seo-jimin'])
  msg('lead', now - 3600e3, 'dm:boss|han-doyun', '과장님', ['boss', 'han-doyun'])
  const log = { spawns: [] as string[], submits: [] as string[], sends: [] as string[] }
  world(on, files, db, log)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await settle(() => log.spawns.length > 0)
  await new Promise(r => setTimeout(r, 100))
  expect(log.spawns.length).toBe(1)
  expect(log.spawns[0]).toContain('10분째 안 오시네요')
  expect(log.spawns[0]).not.toContain('이미 읽은 말')
  expect(log.spawns[0]).not.toContain('하루보다 오래된 말')
  // 읽음 기록이 없는 과장에게는 지난 메시지를 전하지 않는다
  expect(log.submits.length).toBe(0)
  // 받은 곳 파일을 적는다
  expect(Number(files['system/채팅기록/lead.받음'])).toBeGreaterThan(now - 7200e3)
})

// 장치가 같은 도구로 두 곳을 동시에 찾아도 둘 다 차단 장치를 지난다(2026-12-06: 채팅 살피기와 부장님 말씀 살피기가 동시에 돌면
// 한쪽이 차단 장치에 막혀 채팅이 전해지지 않았다). 직원이 아닌 메인이 같은 찾기를 직접 하면 지금처럼 막힌다
test('장치의 찾기 둘이 겹쳐도 둘 다 지나고, 장치가 아닌 같은 찾기는 막힌다', { timeoutMs: 20000 }, async ($, on) => {
  const files: Record<string, string> = {
    'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
    'company/roster.json': JSON.stringify(ROSTER),
    'system/채팅기록/lead.받음': '0\n',
  }
  const db = new Map<string, Doc>()
  db.set('chatteam/system', { id: 'chatteam/system', version: 1, data: { team: 'system', members: [{ id: 'oh-sejin', name: '오세진', rank: '과장', lead: true }] } })
  db.set('chat/y1', { id: 'chat/y1', version: 1, data: { day: '2026-12-06', t: '23:40:00', at: 1000, room: 'dm:han-doyun|oh-sejin', from: 'oh-sejin', fromName: '오세진', fromRank: '과장', text: '시험 한 줄입니다.', members: ['han-doyun', 'oh-sejin'] } })
  const log = { spawns: [] as string[], submits: [] as string[], sends: [] as string[], slow: 30, queries: [] as string[] }
  world(on, files, db, log)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  // 켜질 때 채팅 살피기와 부장님 말씀 살피기가 함께 돈다. 둘 다 저장 공간에 닿고, 시험 한 줄이 과장에게 전해진다
  await settle(() => log.submits.some(t => t.includes('시험 한 줄입니다.')))
  expect(log.submits.some(t => t.includes('시험 한 줄입니다.'))).toBe(true)
  expect(log.queries).toContain('bosstalk')
  expect(log.queries).toContain('chat')
  expect(log.submits.some(t => t.includes('[장치 알림]'))).toBe(false)
  // 장치가 아닌 메인이 같은 찾기를 직접 하면 막힌다
  const before = log.queries.length
  const ran = (await $.tool.call({ tool: 'mcp__claude-artifacts__db_query', slug: 'slug-1', collection: 'bosstalk', where: [{ field: 'state', op: '==', value: '대기' }], limit: 50 } as never)) as { deny?: string }
  expect(String(ran.deny ?? '')).toContain('부장님 말씀')
  expect(log.queries.length).toBe(before)
})

// 이미 있는 방 요약은 판 번호를 함께 보내 고쳐 쓴다. 켜질 때 요약을 다시 만들지 못해도 채팅은 전한다(2026-12-06)
test('켜질 때 이미 있는 방 요약을 판 번호와 함께 고쳐 쓰고, 채팅을 전한다', { timeoutMs: 20000 }, async ($, on) => {
  const files: Record<string, string> = {
    'company/dashboard.json': JSON.stringify({ slug: 'slug-1' }),
    'company/roster.json': JSON.stringify(ROSTER),
    'system/채팅기록/lead.받음': '0\n',
  }
  const db = new Map<string, Doc>()
  db.set('chatteam/system', { id: 'chatteam/system', version: 1, data: { team: 'system', members: [{ id: 'oh-sejin', name: '오세진', rank: '과장', lead: true }] } })
  const room = 'dm:han-doyun|oh-sejin'
  db.set('chat/z1', { id: 'chat/z1', version: 1, data: { day: '2026-12-06', t: '23:54:00', at: 1000, room, from: 'oh-sejin', fromName: '오세진', fromRank: '과장', text: '다시 설치한 뒤 시험 한 줄입니다.', members: ['han-doyun', 'oh-sejin'] } })
  // 처음 만든 뒤 한 번도 고쳐지지 않은 요약(판 번호 1)
  db.set('chatroom/dm_han-doyun_oh-sejin', { id: 'chatroom/dm_han-doyun_oh-sejin', version: 1, data: { room, count: 0 } })
  const log = { spawns: [] as string[], submits: [] as string[], sends: [] as string[] }
  world(on, files, db, log)
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  await settle(() => log.submits.some(t => t.includes('다시 설치한 뒤 시험 한 줄입니다.')))
  expect(log.submits.some(t => t.includes('다시 설치한 뒤 시험 한 줄입니다.'))).toBe(true)
  expect(log.submits.some(t => t.includes('[장치 알림]'))).toBe(false)
  await settle(() => Number(db.get('chatroom/dm_han-doyun_oh-sejin')!.data.count) === 1)
  expect(db.get('chatroom/dm_han-doyun_oh-sejin')!.version).toBeGreaterThan(1)
  expect(db.get('chatroom/dm_han-doyun_oh-sejin')!.data).toMatchObject({ room, count: 1 })
})
