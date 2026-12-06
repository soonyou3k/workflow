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
function world(on: any, files: Record<string, string>, db: Map<string, Doc>, log: { spawns: string[]; submits: string[]; sends: string[] }) {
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
    log.spawns.push(e.prompt)
    const id = `a${log.spawns.length}`
    return { agentId: id, model: 'm', result: { agentId: id } }
  })
  on('prompt.submit', (_: unknown, e: { text: string }) => {
    log.submits.push(e.text)
    return { text: e.text }
  })
  on('session.send', (_: unknown, e: { text: string }) => {
    log.sends.push(e.text)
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
