// 접근 차단 규칙 시험. 작성: 시스템구축팀 과장
import { expect, test } from 'claude-code/testing'

import { isPrivate, judge, type Ctx, type Who } from '../hooks/gate'

const R = '/r'
const jimin: Who = { kind: 'staff', name: '서지민', rank: '대리', id: 'seo-jimin' }
const lead: Who = { kind: 'lead' }
const other: Who = { kind: 'other', type: 'Explore' }

function ctx(stage: string, existing: string[] = []): Ctx {
  return { root: R, cwd: R, stage, exists: async p => existing.includes(p) }
}

async function allowed(who: Who, tool: string, input: Record<string, unknown>, c = ctx('각자 기획')) {
  return (await judge(who, tool, input, c)).allow
}

test('직원: 자기 작업 폴더만 읽고 쓴다', async () => {
  expect(await allowed(jimin, 'Read', { file_path: '/r/projects/p/work/서지민/01.md' })).toBe(true)
  expect(await allowed(jimin, 'Write', { file_path: 'projects/p/work/서지민/02.md' })).toBe(true)
  expect(await allowed(jimin, 'Read', { file_path: '/r/projects/p/work/정태오/01.md' })).toBe(false)
  expect(await allowed(jimin, 'Read', { file_path: '/r/projects/p/work/서지민/../정태오/01.md' })).toBe(false)
  expect(await allowed(jimin, 'Edit', { file_path: '/r/projects/p/work/정태오/01.md' })).toBe(false)
})

test('직원: 검색은 경로를 지정해야 하고 밖으로 나갈 수 없다', async () => {
  expect(await allowed(jimin, 'Grep', { pattern: '세계관' })).toBe(false)
  expect(await allowed(jimin, 'Grep', { pattern: '세계관', path: '/r' })).toBe(false)
  expect(await allowed(jimin, 'Grep', { pattern: '세계관', path: '/r/projects/p/work' })).toBe(false)
  expect(await allowed(jimin, 'Grep', { pattern: '세계관', path: '/r/projects/p/work/서지민' })).toBe(true)
  expect(await allowed(jimin, 'Glob', { pattern: '../정태오/*', path: '/r/projects/p/work/서지민' })).toBe(false)
  expect(await allowed(jimin, 'Glob', { pattern: '/r/projects/**', path: '/r/projects/p/work/서지민' })).toBe(false)
  expect(await allowed(jimin, 'Glob', { pattern: '**/*.md', path: '/r/projects/p/minutes' })).toBe(true)
})

test('직원: 우체통은 파일로 읽지도 쓰지도 못한다', async () => {
  expect(await allowed(jimin, 'Read', { file_path: '/r/company/mailbox/20261205-1200-서지민.md' })).toBe(false)
  expect(await allowed(jimin, 'Write', { file_path: '/r/company/mailbox/20261205-1200-서지민.md' })).toBe(false)
  expect(await allowed(jimin, 'Write', { file_path: '/r/company/mailbox/20261205-1200-정태오.md' })).toBe(false)
  expect(await allowed(jimin, 'Edit', { file_path: '/r/company/mailbox/20261205-1200-서지민.md' })).toBe(false)
})

test('직원: 회의록은 자기 발언 파일을 새로 만드는 것만', async () => {
  const f = '/r/projects/p/minutes/01-아이디어회의/03-대리-서지민.md'
  expect(await allowed(jimin, 'Write', { file_path: f })).toBe(true)
  expect(await allowed(jimin, 'Read', { file_path: '/r/projects/p/minutes/01-아이디어회의/02-주임-정태오.md' })).toBe(true)
  expect(await allowed(jimin, 'Write', { file_path: '/r/projects/p/minutes/01-아이디어회의/04-주임-정태오.md' })).toBe(false)
  expect(await allowed(jimin, 'Edit', { file_path: f })).toBe(false)
  expect(await allowed(jimin, 'Write', { file_path: f }, ctx('아이디어 회의', [f]))).toBe(false)
})

test('직원: 그 밖의 회사 자료와 명령줄은 막힌다', async () => {
  expect(await allowed(jimin, 'Read', { file_path: '/r/company/stats.json' })).toBe(false)
  expect(await allowed(jimin, 'Read', { file_path: '/r/company/staff/정태오.md' })).toBe(false)
  expect(await allowed(jimin, 'Read', { file_path: '/r/company/staff/서지민.md' })).toBe(true)
  expect(await allowed(jimin, 'Write', { file_path: '/r/company/status/서지민.json' })).toBe(true)
  expect(await allowed(jimin, 'Write', { file_path: '/r/company/status/정태오.json' })).toBe(false)
  expect(await allowed(jimin, 'Read', { file_path: '/etc/passwd' })).toBe(false)
  expect(await allowed(jimin, 'Bash', { command: 'ls' })).toBe(false)
  expect(await allowed(jimin, 'Agent', { prompt: 'x' })).toBe(false)
  expect(await allowed(jimin, 'WebSearch', { query: '메이플스토리 스토리 구조' })).toBe(true)
  expect(await allowed(jimin, 'SubagentHandback', { message: '보고' })).toBe(true)
  expect(await allowed(jimin, 'SendMessage', { to: 'jeong-taeo', message: 'x' })).toBe(false)
})

test('과장: 우체통은 읽을 수 없다', async () => {
  expect(await allowed(lead, 'Read', { file_path: '/r/company/mailbox/a.md' })).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'cat company/mailbox/a.md' })).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'ls mailbox' })).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'grep -n mailboxView hooks/register.tsx' })).toBe(true)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r' })).toBe(false)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r/company' })).toBe(false)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/' })).toBe(false)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r/projects/p/minutes' })).toBe(true)
  // 수치는 부장님만 보신다(부장 지시, 2026-12-06)
  expect(await allowed(lead, 'Read', { file_path: '/r/company/stats.json' })).toBe(false)
})

const SLUG = 'dash-slug'
const W = 'mcp__claude-artifacts__db_write'
const one = (path: string, extra: Record<string, unknown> = {}) => ({ slug: SLUG, ops: [{ op: 'set', path, data: { text: 'x' }, ...extra }] })

test('직원: 상황판 저장 공간 우체통은 자기 아이디의 새 글 쓰기만', async () => {
  const c = { ...ctx('각자 기획'), slug: SLUG }
  expect(await allowed(jimin, W, one('mailbox/20261205-1830-seo-jimin'), c)).toBe(true)
  expect(await allowed(jimin, W, one('mailbox/20261205-1830-jeong-taeo'), c)).toBe(false)
  expect(await allowed(jimin, W, one('mailbox/20261205-1830-seo-jimin', { ifVersion: 3 }), c)).toBe(false)
  expect(await allowed(jimin, W, { slug: SLUG, ops: [{ op: 'delete', path: 'mailbox/20261205-1830-seo-jimin' }] }, c)).toBe(false)
  expect(await allowed(jimin, W, { ...one('mailbox/20261205-1830-seo-jimin'), slug: 'other' }, c)).toBe(false)
  expect(await allowed(jimin, W, one('status/seo-jimin'), c)).toBe(false)
  expect(await allowed(jimin, 'mcp__claude-artifacts__db_list', { slug: SLUG, collection: 'mailbox' }, c)).toBe(false)
  expect(await allowed(jimin, 'mcp__claude-artifacts__db_get', { slug: SLUG, path: 'mailbox/20261205-1830-seo-jimin' }, c)).toBe(false)
  expect(await allowed(jimin, 'ToolSearch', { query: 'select:mcp__claude-artifacts__db_write' }, c)).toBe(true)
})

test('과장: 상황판 저장 공간의 우체통은 읽지도 쓰지도 못한다', async () => {
  expect(await allowed(lead, 'mcp__claude-artifacts__db_list', { slug: SLUG, collection: 'mailbox' })).toBe(false)
  expect(await allowed(lead, 'mcp__claude-artifacts__db_list', { slug: SLUG, collection: '/mailbox/' })).toBe(false)
  expect(await allowed(lead, 'mcp__claude-artifacts__db_query', { slug: SLUG, collection: 'mailbox', where: {} })).toBe(false)
  expect(await allowed(lead, 'mcp__claude-artifacts__db_get', { slug: SLUG, path: 'mailbox/20261205-1830-seo-jimin' })).toBe(false)
  expect(await allowed(lead, W, one('mailbox/20261205-1830-seo-jimin'))).toBe(false)
  expect(await allowed(lead, W, { slug: SLUG, ops: [{ op: 'delete', path: 'mailbox/x' }] })).toBe(false)
  expect(await allowed(lead, 'mcp__claude-artifacts__db_list', { slug: SLUG, collection: 'requests' })).toBe(true)
  expect(await allowed(other, 'mcp__claude-artifacts__db_get', { slug: SLUG, path: 'mailbox/a' })).toBe(false)
})

test('부장 메모장: 과장, 직원, 그 밖의 에이전트 모두 읽지도 쓰지도 못한다', async () => {
  const c = { ...ctx('아이디어 회의'), slug: SLUG }
  for (const who of [lead, other]) {
    expect(await allowed(who, 'mcp__claude-artifacts__db_list', { slug: SLUG, collection: 'memos' }, c)).toBe(false)
    expect(await allowed(who, 'mcp__claude-artifacts__db_list', { slug: SLUG, collection: '/memos/' }, c)).toBe(false)
    expect(await allowed(who, 'mcp__claude-artifacts__db_query', { slug: SLUG, collection: 'memos', where: {} }, c)).toBe(false)
    expect(await allowed(who, 'mcp__claude-artifacts__db_get', { slug: SLUG, path: 'memos/m1' }, c)).toBe(false)
    expect(await allowed(who, W, one('memos/m1'), c)).toBe(false)
    expect(await allowed(who, 'mcp__claude-artifacts__db_str_replace', { slug: SLUG, path: 'memos/m1', field: 'text' }, c)).toBe(false)
  }
  expect(await allowed(jimin, W, one('memos/m1'), c)).toBe(false)
  expect(await allowed(jimin, 'mcp__claude-artifacts__db_get', { slug: SLUG, path: 'memos/m1' }, c)).toBe(false)
  expect(await allowed(lead, 'mcp__claude-artifacts__db_get', { slug: SLUG, path: 'memosx/m1' }, c)).toBe(true)
})

test('과장과 그 밖의 에이전트: 각자 기획 단계에만 직원 작업 폴더가 막힌다', async () => {
  const f = { file_path: '/r/projects/p/work/서지민/01.md' }
  expect(await allowed(lead, 'Read', f)).toBe(false)
  expect(await allowed(lead, 'Read', { file_path: '/r/projects/p/work/한도윤/01.md' })).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'cat projects/p/work/서지민/01.md' })).toBe(false)
  expect(await allowed(other, 'Read', f)).toBe(false)
  expect(await allowed(lead, 'Read', f, ctx('아이디어 회의'))).toBe(true)
  expect(await allowed(other, 'Read', { file_path: '/r/company/mailbox/a.md' }, ctx('아이디어 회의'))).toBe(false)
})

const TR = '/root/.claude/projects/-r/sid/subagents/agent-a1.jsonl'
const TASK = '/tmp/claude-0/-r/sid/tasks/a1.output'

test('과장과 그 밖의 에이전트: 에이전트 대화 기록은 단계와 상관없이 볼 수 없다', async () => {
  for (const c of [ctx('각자 기획'), ctx('아이디어 회의')]) {
    for (const who of [lead, other]) {
      expect(await allowed(who, 'Read', { file_path: TR }, c)).toBe(false)
      expect(await allowed(who, 'Read', { file_path: '/root/.claude/projects/-r/sid.jsonl' }, c)).toBe(false)
      expect(await allowed(who, 'Read', { file_path: TASK }, c)).toBe(false)
      expect(await allowed(who, 'Grep', { pattern: 'mailbox', path: '/root/.claude' }, c)).toBe(false)
      expect(await allowed(who, 'Grep', { pattern: 'x', path: '/root' }, c)).toBe(false)
      expect(await allowed(who, 'Grep', { pattern: 'x', path: '/tmp/claude-0/-r' }, c)).toBe(false)
      expect(await allowed(who, 'Glob', { pattern: '/root/.claude/projects/**/*.jsonl', path: '/r/projects/p/minutes' }, c)).toBe(false)
      expect(await allowed(who, 'Grep', { pattern: 'x', path: '/r/projects/p/minutes', glob: '**/*.jsonl' }, c)).toBe(false)
      expect(await allowed(who, 'Bash', { command: `cat ${TR}` }, c)).toBe(false)
      expect(await allowed(who, 'Bash', { command: 'cd ~/.claude && cat projects/-r/sid.jsonl' }, c)).toBe(false)
      expect(await allowed(who, 'Bash', { command: `tail ${TASK}` }, c)).toBe(false)
    }
  }
  // 시스템 관리와 저장소 밖의 다른 곳은 그대로 쓸 수 있다
  expect(await allowed(lead, 'Bash', { command: 'bash system/install-mod.sh' })).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'python3 system/snapshot.py && git add -A && git commit -m x' })).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'claude plugin test system/office' })).toBe(true)
  expect(await allowed(lead, 'Read', { file_path: '/tmp/claude-0/s/1/scratchpad/a.md' })).toBe(true)
  expect(await allowed(lead, 'Read', { file_path: '/root/.claude/dev-mods/x/office/hooks/gate.ts' })).toBe(true)
})

// ── 세션 역할 분리(부장 지시, 2026-12-06) ──
const sys = (stage = '아이디어 회의'): Ctx => ({ ...ctx(stage), role: 'system', slug: SLUG })
const lc = (stage = '아이디어 회의'): Ctx => ({ ...ctx(stage), role: 'lead', slug: SLUG })
const A = 'mcp__claude-artifacts__'

test('시스템구축팀 세션: 과장 업무를 할 수 없다', async () => {
  const c = sys()
  for (const who of [lead, other]) {
    expect(await allowed(who, 'Agent', { subagent_type: 'office:seo-jimin', prompt: 'x' }, c)).toBe(false)
    expect(await allowed(who, 'Task', { subagent_type: 'office:seo-jimin', prompt: 'x' }, c)).toBe(false)
    expect(await allowed(who, 'Write', { file_path: '/r/company/current.json' }, c)).toBe(false)
    expect(await allowed(who, 'Edit', { file_path: 'company/contracts/서지민-채용계약서.md' }, c)).toBe(false)
    expect(await allowed(who, 'Write', { file_path: '/r/projects/p/minutes/01/01-과장-한도윤.md' }, c)).toBe(false)
    expect(await allowed(who, 'Read', { file_path: '/r/company/agents.json' }, c)).toBe(false)
    expect(await allowed(who, 'Grep', { pattern: 'x', path: '/r/company' }, c)).toBe(false)
    expect(await allowed(who, 'Bash', { command: 'cat company/agents.json' }, c)).toBe(false)
    expect(await allowed(who, W, one('requests/20261206-0100-order'), c)).toBe(false)
    expect(await allowed(who, W, one('status/seo-jimin'), c)).toBe(false)
    expect(await allowed(who, W, one('minutes/x'), c)).toBe(false)
    expect(await allowed(who, `${A}watch`, { slug: SLUG }, c)).toBe(false)
    expect(await allowed(who, `${A}reply_comment`, { slug: SLUG, comment_id: 'c1', body: 'x' }, c)).toBe(false)
    expect(await allowed(who, `${A}publish_files`, { slug: SLUG, files: [{ as: 'data.json' }] }, c)).toBe(false)
    expect(await allowed(who, `${A}edit_version`, { slug: SLUG, path: 'data.json', edits: [] }, c)).toBe(false)
  }
  // 각자 기획 단계에는 한도윤 작업 폴더도 막힌다(시스템구축팀 과장은 과장이 아니다)
  expect(await allowed(lead, 'Read', { file_path: '/r/projects/p/work/한도윤/01.md' }, sys('각자 기획'))).toBe(false)
  expect(await allowed(lead, 'Read', { file_path: '/r/projects/p/work/한도윤/01.md' }, lc('각자 기획'))).toBe(true)
})

test('시스템구축팀 세션: 시스템 업무는 할 수 있다', async () => {
  const c = sys()
  expect(await allowed(lead, 'Edit', { file_path: '/r/system/office/hooks/gate.ts' }, c)).toBe(true)
  expect(await allowed(lead, 'Write', { file_path: '/r/system/requests/20261206-0110-order.md' }, c)).toBe(true)
  expect(await allowed(lead, 'Edit', { file_path: '/r/dashboard/index.html' }, c)).toBe(true)
  expect(await allowed(lead, 'Edit', { file_path: '/r/CLAUDE.md' }, c)).toBe(true)
  expect(await allowed(lead, 'Read', { file_path: '/r/company/current.json' }, c)).toBe(true)
  expect(await allowed(lead, 'Read', { file_path: '/r/projects/p/minutes/01/01-과장-한도윤.md' }, c)).toBe(true)
  expect(await allowed(lead, 'Agent', { subagent_type: 'Explore', prompt: 'x' }, c)).toBe(true)
  expect(await allowed(lead, W, one('reports/20261206-0900-system'), c)).toBe(true)
  expect(await allowed(lead, `${A}db_query`, { slug: SLUG, collection: 'requests' }, c)).toBe(true)
  expect(await allowed(lead, `${A}publish_files`, { slug: SLUG, files: [{ as: 'index.html' }, { as: 'office.js' }] }, c)).toBe(true)
  expect(await allowed(lead, `${A}watch`, { slug: 'another-artifact' }, c)).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'bash system/install-mod.sh system' }, c)).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'claude plugin test system/office' }, c)).toBe(true)
  // 우체통과 메모장은 시스템구축팀 세션도 막힌다
  expect(await allowed(lead, `${A}db_list`, { slug: SLUG, collection: 'mailbox' }, c)).toBe(false)
  expect(await allowed(lead, `${A}db_get`, { slug: SLUG, path: 'memos/m1' }, c)).toBe(false)
})

test('기획팀 세션: 시스템을 고칠 수 없다', async () => {
  const c = lc()
  for (const who of [lead, other]) {
    expect(await allowed(who, 'Edit', { file_path: '/r/system/office/hooks/gate.ts' }, c)).toBe(false)
    expect(await allowed(who, 'Write', { file_path: 'system/README.md' }, c)).toBe(false)
    expect(await allowed(who, 'Edit', { file_path: '/r/dashboard/index.html' }, c)).toBe(false)
    expect(await allowed(who, 'Write', { file_path: '/r/dashboard/sprites/sit.js' }, c)).toBe(false)
    expect(await allowed(who, 'Bash', { command: "sed -i 's/a/b/' system/office/hooks/gate.ts" }, c)).toBe(false)
    expect(await allowed(who, 'Bash', { command: 'echo x > system/office/hooks/role.ts' }, c)).toBe(false)
    expect(await allowed(who, 'Bash', { command: 'cp /tmp/x.html dashboard/index.html' }, c)).toBe(false)
    expect(await allowed(who, `${A}publish_version`, { slug: SLUG, content: '<!DOCTYPE html>' }, c)).toBe(false)
    expect(await allowed(who, `${A}edit_version`, { slug: SLUG, edits: [] }, c)).toBe(false)
    expect(await allowed(who, `${A}declare_capabilities`, { slug: SLUG }, c)).toBe(false)
    expect(await allowed(who, `${A}publish_files`, { slug: SLUG, files: [{ as: 'data.json' }, { as: 'index.html' }] }, c)).toBe(false)
    expect(await allowed(who, `${A}publish_files`, { slug: SLUG, files: [{ as: 'data.json' }], mode: 'replace' }, c)).toBe(false)
  }
})

test('기획팀 세션: 과장 업무와 상황판 자료 게시는 그대로 할 수 있다', async () => {
  const c = lc()
  expect(await allowed(lead, 'Write', { file_path: '/r/company/current.json' }, c)).toBe(true)
  expect(await allowed(lead, 'Write', { file_path: '/r/dashboard/data.json' }, c)).toBe(true)
  expect(await allowed(lead, 'Agent', { subagent_type: 'office:seo-jimin', prompt: 'x' }, c)).toBe(true)
  expect(await allowed(lead, 'Read', { file_path: '/r/company/agents.json' }, c)).toBe(true)
  expect(await allowed(lead, W, one('status/seo-jimin'), c)).toBe(true)
  expect(await allowed(lead, `${A}watch`, { slug: SLUG }, c)).toBe(true)
  expect(await allowed(lead, `${A}publish_files`, { slug: SLUG, files: [{ as: 'data.json' }] }, c)).toBe(true)
  expect(await allowed(lead, `${A}edit_version`, { slug: SLUG, path: 'data.json', edits: [] }, c)).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'python3 system/snapshot.py && git add -A && git commit -m x' }, c)).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'python3 system/snapshot.py > /dev/null' }, c)).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'bash system/install-mod.sh' }, c)).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'git pull origin claude/x && claude plugin test system/office' }, c)).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'cat system/README.md | head -20' }, c)).toBe(true)
})

test('두 세션 모두: 설치본을 고치거나 역할을 바꿀 수 없다', async () => {
  for (const c of [sys(), lc()]) {
    expect(await allowed(lead, 'Edit', { file_path: '/root/.claude/dev-mods/x/office/hooks/role.ts' }, c)).toBe(false)
    expect(await allowed(lead, 'Bash', { command: "sed -i 's/system/lead/' ~/.claude/dev-mods/x/office/hooks/role.ts" }, c)).toBe(false)
    expect(await allowed(lead, 'Read', { file_path: '/root/.claude/dev-mods/x/office/hooks/gate.ts' }, c)).toBe(true)
  }
  expect(await allowed(lead, 'Bash', { command: 'bash system/install-mod.sh' }, sys())).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'bash system/install-mod.sh system' }, lc())).toBe(false)
  // 역할을 지정하지 않은 장치(이전 설치본과 시험)는 기획팀 세션으로 본다
  expect(await allowed(lead, 'Bash', { command: 'bash system/install-mod.sh system' })).toBe(false)
})

test('허가 창: 역할 분리 차단만 부장 허가로 열 수 있다', async () => {
  const kind = async (who: Who, tool: string, input: Record<string, unknown>, c: Ctx) => {
    const r = await judge(who, tool, input, c)
    return r.allow ? 'allow' : r.askable ? 'ask' : 'deny'
  }
  // 역할 분리: 허가 창
  expect(await kind(lead, 'Write', { file_path: '/r/company/current.json' }, sys())).toBe('ask')
  expect(await kind(lead, 'Read', { file_path: '/r/company/agents.json' }, sys())).toBe('ask')
  expect(await kind(other, 'Agent', { subagent_type: 'office:seo-jimin', prompt: 'x' }, sys())).toBe('ask')
  expect(await kind(lead, 'Edit', { file_path: '/r/system/office/hooks/gate.ts' }, lc())).toBe('ask')
  expect(await kind(lead, `${A}publish_version`, { slug: SLUG, content: 'x' }, lc())).toBe('ask')
  // 무조건 막음: 우체통, 메모장, 대화 기록, 각자 기획 단계의 직원 작업 폴더, 설치본, 역할 바꾸기, 직원 쪽 규칙
  for (const c of [sys('각자 기획'), lc('각자 기획')]) {
    expect(await kind(lead, `${A}db_list`, { slug: SLUG, collection: 'mailbox' }, c)).toBe('deny')
    expect(await kind(lead, `${A}db_get`, { slug: SLUG, path: 'memos/m1' }, c)).toBe('deny')
    expect(await kind(lead, 'Read', { file_path: TR }, c)).toBe('deny')
    expect(await kind(lead, 'Read', { file_path: '/r/projects/p/work/서지민/01.md' }, c)).toBe('deny')
    expect(await kind(lead, 'Edit', { file_path: '/root/.claude/dev-mods/x/office/hooks/role.ts' }, c)).toBe('deny')
    expect(await kind(lead, 'Write', { file_path: '/r/company/mailbox/a.md' }, c)).toBe('deny')
  }
  // 시스템구축팀 세션의 한도윤 작업 폴더(각자 기획)도 직원 작업 폴더 원칙이라 무조건 막는다
  expect(await kind(lead, 'Read', { file_path: '/r/projects/p/work/한도윤/01.md' }, sys('각자 기획'))).toBe('deny')
  expect(await kind(lead, 'Bash', { command: 'bash system/install-mod.sh' }, sys())).toBe('deny')
  expect(await kind(jimin, 'Read', { file_path: '/r/projects/p/work/정태오/01.md' }, lc())).toBe('deny')
  expect(await kind(jimin, 'Bash', { command: 'ls' }, lc())).toBe('deny')
})

// ── 기억 노트(부장 지시, 2026-12-06) ──
const NOTE = (n: string) => `/r/company/staff/기억/${n}/노트.md`

test('기억 노트: 직원은 자기 노트 폴더만 읽고 쓴다', async () => {
  for (const tool of ['Read', 'Write', 'Edit']) {
    expect(await allowed(jimin, tool, { file_path: NOTE('서지민') })).toBe(true)
    expect(await allowed(jimin, tool, { file_path: NOTE('정태오') })).toBe(false)
    expect(await allowed(jimin, tool, { file_path: NOTE('한도윤') })).toBe(false)
  }
  expect(await allowed(jimin, 'Write', { file_path: '/r/company/staff/기억/서지민/상세-2026-12.md' })).toBe(true)
  expect(await allowed(jimin, 'Grep', { pattern: 'x', path: '/r/company/staff/기억/서지민' })).toBe(true)
  expect(await allowed(jimin, 'Grep', { pattern: 'x', path: '/r/company/staff/기억' })).toBe(false)
  expect(await allowed(jimin, 'mcp__office__now', {})).toBe(true)
})

test('기억 노트: 과장은 자기 노트만, 그 밖의 에이전트는 막힌다', async () => {
  const c = lc()
  expect(await allowed(lead, 'Read', { file_path: NOTE('한도윤') }, c)).toBe(true)
  expect(await allowed(lead, 'Write', { file_path: NOTE('한도윤') }, c)).toBe(true)
  expect(await allowed(lead, 'Read', { file_path: NOTE('서지민') }, c)).toBe(false)
  expect(await allowed(lead, 'Glob', { pattern: '*', path: '/r/company/staff/기억' }, c)).toBe(false)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r/company/staff' }, c)).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'cat company/staff/기억/서지민/노트.md' }, c)).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'ls company/staff/기억' }, c)).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'cat company/staff/기억/한도윤/노트.md' }, c)).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'git commit -m "기억 노트 작성"' }, c)).toBe(true)
  expect(await allowed(other, 'Read', { file_path: NOTE('한도윤') }, c)).toBe(false)
  expect(await allowed(other, 'Bash', { command: 'cat company/staff/기억/한도윤/노트.md' }, c)).toBe(false)
  // 상황판 사본: 장치만 쓰고, 과장은 자기 사본만 읽는다
  expect(await allowed(lead, `${A}db_get`, { slug: SLUG, path: 'notes/han-doyun' }, c)).toBe(true)
  expect(await allowed(lead, `${A}db_get`, { slug: SLUG, path: 'notes/seo-jimin' }, c)).toBe(false)
  expect(await allowed(lead, `${A}db_list`, { slug: SLUG, collection: 'notes' }, c)).toBe(false)
  expect(await allowed(lead, `${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: 'notes/han-doyun', data: {} }] }, c)).toBe(false)
})

test('기억 노트: 시스템구축팀 세션은 확인만 하고 고치지 않는다(허가로도 열리지 않음)', async () => {
  const c = sys()
  expect(await allowed(lead, 'Read', { file_path: NOTE('서지민') }, c)).toBe(true)
  expect(await allowed(lead, 'Glob', { pattern: '*/노트.md', path: '/r/company/staff/기억' }, c)).toBe(true)
  expect(await allowed(lead, `${A}db_list`, { slug: SLUG, collection: 'notes' }, c)).toBe(true)
  const w = await judge(lead, 'Edit', { file_path: NOTE('서지민') }, c)
  expect(w.allow).toBe(false)
  expect(!w.allow && w.askable).toBeFalsy()
})

test('회의록 파일: 기획팀 세션은 회의별 회의록 파일을 올리고, 시스템구축팀 세션은 못 올린다', async () => {
  const mf = 'minutes/0123456789ab.json'
  expect(await allowed(lead, `${A}publish_files`, { slug: SLUG, files: [{ as: 'data.json' }, { as: mf }] }, lc())).toBe(true)
  expect(await allowed(lead, 'Write', { file_path: `/r/dashboard/${mf}` }, lc())).toBe(true)
  expect(await allowed(lead, `${A}publish_files`, { slug: SLUG, files: [{ as: 'minutes/x.js' }] }, lc())).toBe(false)
  expect(await allowed(lead, `${A}publish_files`, { slug: SLUG, files: [{ as: mf }] }, sys())).toBe(false)
})

test('시스템 기록: 시스템구축팀 과장만 읽고, 누구도 고치지 못한다(허가로도 열리지 않음)', async () => {
  const f = '/r/system/시스템기록/2026-12/06-과장세션.md'
  expect(await allowed(lead, 'Read', { file_path: f }, sys())).toBe(true)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r/system/시스템기록' }, sys())).toBe(true)
  expect(await allowed(lead, 'Read', { file_path: f }, lc())).toBe(false)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r/system' }, lc())).toBe(false)
  expect(await allowed(other, 'Read', { file_path: f }, sys())).toBe(false)
  expect(await allowed(jimin, 'Read', { file_path: f })).toBe(false)
  for (const c of [sys(), lc()]) {
    const w = await judge(lead, 'Write', { file_path: f }, c)
    expect(w.allow).toBe(false)
    expect(!w.allow && w.askable).toBeFalsy()
    expect(await allowed(lead, 'Edit', { file_path: f }, c)).toBe(false)
    expect(await allowed(lead, 'Bash', { command: 'rm system/시스템기록/2026-12/06-과장세션.md' }, c)).toBe(false)
    expect(await allowed(lead, 'Bash', { command: 'echo x >> system/시스템기록/2026-12/06-과장세션.md' }, c)).toBe(false)
  }
  expect(await allowed(lead, 'Bash', { command: 'cat system/시스템기록/2026-12/06-과장세션.md' }, sys())).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'git rm -r -q --cached system/시스템기록' }, sys())).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'git rm -r system/시스템기록' }, sys())).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'git rm --cached x && rm system/시스템기록/a.md' }, sys())).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'cat system/시스템기록/2026-12/06-과장세션.md' }, lc())).toBe(false)
  expect(await allowed(lead, 'Bash', { command: 'git add -A && git commit -m "작업 단위"' }, lc())).toBe(true)
})

test('시스템 기록·대화 기록: 명령줄은 폴더를 경로로 가리킬 때만 막고, 이름이 든 검색어와 커밋 메시지는 통과', async () => {
  const pass = [
    'grep -n "시스템기록\\|SYSLOG" system/office/hooks/gate.ts',
    'git status --porcelain | cut -c1-3 | sort | uniq -c; git status --porcelain | grep -v 시스템기록 | head',
    "grep -n '시스템기록' system/README.md",
    'grep -e 시스템기록 -n system/README.md',
    'git add -A && git commit -m "시스템기록 폴더는 저장소에 올리지 않음"',
    'git commit -m "$(cat <<\'EOF\'\n대화기록 확인\nEOF\n)"',
    'grep -n "대화기록" system/README.md',
  ]
  const block = [
    'cat system/시스템기록/2026-12/06-과장세션.md',
    'ls system/시스템기록',
    'grep -r x system/시스템기록',
    'tail "system/시스템기록/2026-12/06-과장세션.md"',
    'ls 시스템기록',
    "ls '시스템기록'",
    'cd system && cat 시스템기록/2026-12/06-과장세션.md',
    'cat ./시스템기록/2026-12/*.md',
    'ls system/{시스템기록,office}',
    'find system -path "*시스템기록*" -exec cat {} +',
    'D=시스템기록; cat system/$D/x',
    "bash -c 'cd system; ls 시스템기록'",
    'echo "$(ls 시스템기록)"',
    'grep -rn 시스템기록 system',
    'grep -f system/시스템기록/a x',
    'git rm --cached x $(cat system/시스템기록/a)',
    'git rm --cached system/시스템기록 > system/시스템기록/a',
    'git rm --cached --pathspec-from-file=system/시스템기록/a',
    'git commit -m "$(cat system/시스템기록/a)"',
    'cat system/대화기록/2026-12/06.jsonl',
    'ls 대화기록',
  ]
  // 허가로도 열리지 않는 막힘(기록 규칙)인지 본다. 어긋난 명령을 모아 보여 준다
  const hard = async (who: Who, command: string, c?: Ctx) => {
    const v = await judge(who, 'Bash', { command }, c ?? ctx('각자 기획'))
    return !v.allow && !v.askable
  }
  const wrong: string[] = []
  for (const command of pass) if (!(await allowed(lead, 'Bash', { command }, lc()))) wrong.push(`과장 통과: ${command}`)
  for (const command of block) {
    if (!(await hard(lead, command, lc()))) wrong.push(`과장 막힘: ${command}`)
    if (!(await hard(other, command, lc()))) wrong.push(`그 밖의 에이전트 막힘: ${command}`)
    if (!(await hard(other, command, sys()))) wrong.push(`시스템구축팀 세션의 그 밖의 에이전트 막힘: ${command}`)
    if (!(await hard(jimin, command))) wrong.push(`직원 막힘: ${command}`)
  }
  for (const command of block.slice(0, 4)) if (!(await allowed(lead, 'Bash', { command }, sys()))) wrong.push(`시스템구축팀 과장 통과: ${command}`)
  expect(wrong).toEqual([])

  // 추적만 끊는 git rm --cached 는 기록 규칙에 걸리지 않는다. 기획팀 세션에서는 system/ 아래라 역할 분리(부장 허가)에 걸린다
  for (const command of ['git rm -r --cached system/시스템기록', 'git rm -r --cached system/대화기록']) {
    expect(await allowed(lead, 'Bash', { command }, sys())).toBe(true)
    const v = await judge(lead, 'Bash', { command }, lc())
    expect(!v.allow && v.askable).toBe(true)
  }
})

test('시스템 기록: 우체통과 메모장 행동은 남기지 않는다', () => {
  expect(isPrivate(`${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: 'mailbox/20261206-1200-seo-jimin' }] })).toBe(true)
  expect(isPrivate(`${A}db_list`, { slug: SLUG, collection: 'memos' })).toBe(true)
  expect(isPrivate('Read', { file_path: '/r/company/mailbox/a.md' })).toBe(true)
  expect(isPrivate(`${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: 'reports/x' }] })).toBe(false)
  expect(isPrivate('Read', { file_path: '/r/projects/p/work/서지민/01.md' })).toBe(false)
})

test('시스템 기록 저장 공간(syslog/): 시스템구축팀 과장만 읽고, 누구도 쓰지 못한다', async () => {
  expect(await allowed(lead, `${A}db_get`, { slug: SLUG, path: 'syslog/20261206-lead-00001' }, sys())).toBe(true)
  expect(await allowed(lead, `${A}db_query`, { slug: SLUG, collection: 'syslog' }, sys())).toBe(true)
  expect(await allowed(lead, `${A}db_get`, { slug: SLUG, path: 'syslog/20261206-lead-00001' }, lc())).toBe(false)
  expect(await allowed(other, `${A}db_list`, { slug: SLUG, collection: 'syslog' }, sys())).toBe(false)
  for (const c of [sys(), lc()]) {
    const w = await judge(lead, `${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: 'syslog/x', data: {} }] }, c)
    expect(w.allow).toBe(false)
    expect(!w.allow && w.askable).toBeFalsy()
  }
  expect(await allowed(jimin, `${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: 'syslog/x', data: {} }] })).toBe(false)
})

test('대화 기록: 시스템구축팀 과장은 볼 때마다 부장 허가, 누구도 고치지 못한다. 대화 도구는 과장과 직원만 쓴다', async () => {
  const f = '/r/system/대화기록/2026-12/06.jsonl'
  const ask = async (who: Who, tool: string, input: Record<string, unknown>, c: Ctx) => {
    const v = await judge(who, tool, input, c)
    return !v.allow && v.askable === true
  }
  expect(await ask(lead, 'Read', { file_path: f }, sys())).toBe(true)
  expect(await ask(lead, 'Bash', { command: 'cat system/대화기록/2026-12/06.jsonl' }, sys())).toBe(true)
  expect(await ask(lead, `${A}db_query`, { slug: SLUG, collection: 'talk' }, sys())).toBe(true)
  // 대화 기록을 품는 범위의 검색은 허가 없이 막는다(하위 폴더를 지정)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r/system' }, sys())).toBe(false)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r/system/office' }, sys())).toBe(true)
  expect(await allowed(lead, 'Read', { file_path: f }, lc())).toBe(false)
  expect(await allowed(jimin, 'Read', { file_path: f })).toBe(false)
  for (const c of [sys(), lc()]) {
    const w = await judge(lead, 'Write', { file_path: f, content: 'x' }, c)
    expect(w.allow).toBe(false)
    expect(!w.allow && w.askable).toBeFalsy()
    expect(await allowed(lead, 'Bash', { command: 'rm system/대화기록/2026-12/06.jsonl' }, c)).toBe(false)
  }
  expect(await allowed(lead, 'Bash', { command: 'cat system/대화기록/2026-12/06.jsonl' }, lc())).toBe(false)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r/system' }, lc())).toBe(false)
  expect(await allowed(lead, `${A}db_query`, { slug: SLUG, collection: 'talk' }, lc())).toBe(false)
  expect(await allowed(lead, `${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: 'talk/x', data: {} }] }, sys())).toBe(false)
  expect(await allowed(jimin, 'mcp__office__talk', { say: '안녕하세요' })).toBe(true)
  expect(await allowed(jimin, 'mcp__office__feel', { about: '정태오', feel: '좋았다', why: 'x' })).toBe(true)
  expect(await allowed(lead, 'mcp__office__talk', { say: '안녕하세요' }, lc())).toBe(true)
  expect(await allowed(lead, 'mcp__office__talk', { say: '안녕하세요' }, sys())).toBe(false)
  expect(await allowed(other, 'mcp__office__talk', { say: '안녕하세요' }, lc())).toBe(false)
})

test('팀 연락 기록: 시스템구축팀 과장만 읽고, 누구도 고치지 못한다(허가로도 열지 않음)', async () => {
  const f = '/r/system/연락기록/2026-12/06.jsonl'
  const hard = async (who: Who, tool: string, input: Record<string, unknown>, c: Ctx) => {
    const v = await judge(who, tool, input, c)
    return !v.allow && !v.askable
  }
  // 파일
  expect(await allowed(lead, 'Read', { file_path: f }, sys())).toBe(true)
  expect(await allowed(lead, 'Grep', { pattern: 'x', path: '/r/system/연락기록' }, sys())).toBe(true)
  for (const [who, c] of [[lead, lc()], [other, sys()], [other, lc()], [jimin, ctx('각자 기획')]] as [Who, Ctx][]) {
    expect(await hard(who, 'Read', { file_path: f }, c)).toBe(true)
  }
  expect(await hard(lead, 'Grep', { pattern: 'x', path: '/r/system' }, lc())).toBe(true)
  for (const c of [sys(), lc()]) {
    expect(await hard(lead, 'Write', { file_path: f, content: 'x' }, c)).toBe(true)
    expect(await hard(lead, 'Edit', { file_path: f, old_string: 'a', new_string: 'b' }, c)).toBe(true)
    expect(await hard(lead, 'Bash', { command: 'rm system/연락기록/2026-12/06.jsonl' }, c)).toBe(true)
    expect(await hard(lead, 'Bash', { command: 'echo x >> system/연락기록/2026-12/06.jsonl' }, c)).toBe(true)
  }
  // 명령줄 읽기: 시스템구축팀 과장만. 손으로 적는 연락 기록 문서(기획팀연락기록.md)는 이 기록이 아니다
  // .jsonl 파일은 에이전트 대화 기록 검사에 걸려 명령줄로 읽지 못한다(전부터 그렇다). 시스템구축팀 과장은 읽기 도구로 읽는다
  expect(await allowed(lead, 'Bash', { command: 'ls system/연락기록/2026-12' }, sys())).toBe(true)
  expect(await hard(lead, 'Bash', { command: 'cat system/연락기록/2026-12/06.jsonl' }, lc())).toBe(true)
  expect(await hard(lead, 'Bash', { command: 'ls 연락기록' }, lc())).toBe(true)
  expect(await hard(other, 'Bash', { command: 'tail system/연락기록/2026-12/06.jsonl' }, sys())).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'cat system/기획팀연락기록.md' }, lc())).toBe(true)
  expect(await allowed(lead, 'Bash', { command: 'grep -n "연락기록" system/README.md' }, lc())).toBe(true)
  expect(await allowed(lead, 'Read', { file_path: '/r/system/기획팀연락기록.md' }, lc())).toBe(true)
  // 저장 공간 contact/
  expect(await allowed(lead, `${A}db_get`, { slug: SLUG, path: 'contact/20261206-system-00001' }, sys())).toBe(true)
  expect(await allowed(lead, `${A}db_query`, { slug: SLUG, collection: 'contact' }, sys())).toBe(true)
  expect(await hard(lead, `${A}db_query`, { slug: SLUG, collection: 'contact' }, lc())).toBe(true)
  expect(await hard(other, `${A}db_get`, { slug: SLUG, path: 'contact/20261206-lead-00001' }, sys())).toBe(true)
  expect(await hard(lead, `${A}db_list`, { slug: SLUG, collection: '' }, lc())).toBe(true)
  for (const c of [sys(), lc()]) {
    expect(await hard(lead, `${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: 'contact/20261206-lead-00001', data: {} }] }, c)).toBe(true)
    expect(await hard(lead, `${A}db_write`, { slug: SLUG, ops: [{ op: 'delete', path: 'contact/20261206-system-00001' }] }, c)).toBe(true)
    expect(await hard(lead, `${A}db_str_replace`, { slug: SLUG, path: 'contact/20261206-system-00001', field: 'lines' }, c)).toBe(true)
  }
  expect(await hard(jimin, `${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: 'contact/x', data: {} }] }, ctx('각자 기획'))).toBe(true)
  // 보내기 도구는 두 세션의 과장만 쓴다. 직원, 시스템구축팀 사원, 직원이 아닌 에이전트는 못 쓴다
  const send = { session_id: 's', message: 'x' }
  expect(await allowed(lead, 'mcp__claude-code-remote__send_message', send, sys())).toBe(true)
  expect(await allowed(lead, 'mcp__claude-code-remote__send_message', send, lc())).toBe(true)
  expect(await allowed(jimin, 'mcp__claude-code-remote__send_message', send)).toBe(false)
  expect(await allowed({ kind: 'sys', name: '임서준', rank: '사원', id: 'im-seojun' }, 'mcp__claude-code-remote__send_message', send, sys())).toBe(false)
  // 직원이 아닌 에이전트(회의 진행, 면접 지원자 등)도 두 세션 모두에서 못 쓴다(부장 지시, 2026-12-06)
  for (const c of [sys(), lc()]) {
    expect(await hard({ kind: 'other', type: 'general-purpose' }, 'mcp__claude-code-remote__send_message', send, c)).toBe(true)
    // 에이전트에게 말 보내기(SendMessage)도 과장만. 과장은 직원을 이어 부를 때 쓴다
    expect(await hard({ kind: 'other', type: 'general-purpose' }, 'SendMessage', { to: 'x', message: 'y' }, c)).toBe(true)
    expect(await allowed(lead, 'SendMessage', { to: 'x', message: 'y' }, c)).toBe(true)
  }
})

test('명령줄 쓰기 검사: > 와 >> 는 바로 뒤에 오는 경로만 본다(따옴표 안의 비교 표시는 쓰기가 아니다)', async () => {
  // 기획팀 세션: system/·dashboard/ 쓰기는 역할 분리(부장 허가 창)
  const askable = async (command: string) => {
    const v = await judge(lead, 'Bash', { command }, lc())
    return !v.allow && !!v.askable
  }
  const wrong: string[] = []
  for (const command of [
    "awk '/^## 5/{f=1} f{print; n++} n>40{exit}' system/README.md",
    "awk 'NR>3' dashboard/index.html | head",
    'grep x system/a | head -n 3 > /tmp/x',
    'cat system/README.md >/tmp/readme.txt',
    'ls system 2>/dev/null',
    'echo > dashboard/data.json',
    'python3 system/snapshot.py > dashboard/data.json',
    'cat system/a | sort >> /tmp/b',
  ]) if (!(await allowed(lead, 'Bash', { command }, lc()))) wrong.push(`통과해야 함: ${command}`)
  for (const command of [
    'echo hi > system/a',
    'echo hi >> "system/a"',
    'cat x >./dashboard/a.js',
    "echo hi > 'dashboard/office.js'",
    'echo hi >/home/user/workflow/system/a',
    'echo hi 2> system/err.txt',
    'echo hi >| system/a',
    'sed -i s/a/b/ system/README.md',
    'cp /tmp/x dashboard/index.html',
  ]) if (!(await askable(command))) wrong.push(`허가 창이 떠야 함: ${command}`)
  // 기록 폴더 쪽도 같은 짝: 읽기·비교 표시는 기록 규칙에 걸리지 않고, 기록 폴더로 보내는 쓰기는 누구도 못 한다(허가로도)
  const hard = async (command: string, c: Ctx) => {
    const v = await judge(lead, 'Bash', { command }, c)
    return !v.allow && !v.askable
  }
  for (const command of [
    "awk 'n>40{exit}' system/시스템기록/2026-12/06-과장세션.md",
    "awk 'n>40{exit}' system/연락기록/2026-12/06.보냄",
    'grep x system/시스템기록/2026-12/06-과장세션.md | head -n 3 > /tmp/x',
  ]) if (!(await allowed(lead, 'Bash', { command }, sys()))) wrong.push(`시스템구축팀 과장 통과해야 함: ${command}`)
  // 대화 기록 읽기는 시스템구축팀 과장도 부장 허가(부장 지시, 2026-12-06)
  const v = await judge(lead, 'Bash', { command: "awk 'n>40{exit}' system/대화기록/2026-12/06.보냄" }, sys())
  if (v.allow || !v.askable) wrong.push('시스템구축팀 과장 허가 창이 떠야 함: 대화기록 읽기')
  for (const command of [
    'echo hi > system/시스템기록/a.md',
    'echo hi >> "system/대화기록/2026-12/06.jsonl"',
    'cat x >./system/연락기록/2026-12/06.jsonl',
    'echo hi > 연락기록/a',
  ]) {
    if (!(await hard(command, sys()))) wrong.push(`시스템구축팀 세션에서 막혀야 함: ${command}`)
    if (!(await hard(command, lc()))) wrong.push(`기획팀 세션에서 막혀야 함: ${command}`)
  }
  // 손으로 적는 연락 기록 문서로 보내는 쓰기는 기록 규칙이 아니라 역할 분리(기획팀 세션은 허가 창)
  if (!(await allowed(lead, 'Bash', { command: 'echo hi >> system/기획팀연락기록.md' }, sys()))) wrong.push('시스템구축팀 세션 통과해야 함: 기획팀연락기록.md 쓰기')
  if (!(await askable('echo hi >> system/기획팀연락기록.md'))) wrong.push('기획팀 세션 허가 창: 기획팀연락기록.md 쓰기')
  expect(wrong).toEqual([])
})

test('시스템구축팀 사원: 시스템구축팀 세션에서만, system/·상황판 코드만 고치고 커밋·게시는 못 한다', async () => {
  const seojun: Who = { kind: 'sys', name: '임서준', rank: '사원', id: 'im-seojun' }
  const S = sys()
  const ok = async (tool: string, input: Record<string, unknown>) => (await judge(seojun, tool, input, S)).allow
  const hard = async (tool: string, input: Record<string, unknown>) => {
    const v = await judge(seojun, tool, input, S)
    return !v.allow && !v.askable
  }
  const CONTACTS = ['company', 'agents' + '.json'].join('/')
  // 부르기: 시스템구축팀 세션만
  expect(await allowed(lead, 'Agent', { subagent_type: 'office:im-seojun', prompt: 'x' }, sys())).toBe(true)
  const fromLead = await judge(lead, 'Agent', { subagent_type: 'office:im-seojun', prompt: 'x' }, lc())
  expect(!fromLead.allow && !fromLead.askable).toBe(true)
  expect((await judge(lead, 'Agent', { subagent_type: 'office:seo-jimin', prompt: 'x' }, sys())).askable).toBe(true)
  // 기획팀 세션에서는 아무것도 못 한다
  expect((await judge(seojun, 'Read', { file_path: '/r/system/README.md' }, lc())).allow).toBe(false)

  // 할 수 있는 일
  expect(await ok('Read', { file_path: '/r/system/office/hooks/gate.ts' })).toBe(true)
  expect(await ok('Edit', { file_path: '/r/system/office/hooks/gate.ts' })).toBe(true)
  expect(await ok('Write', { file_path: '/r/dashboard/index.html' })).toBe(true)
  expect(await ok('Bash', { command: 'cd system/office && claude plugin test .' })).toBe(true)
  expect(await ok('Bash', { command: 'git diff system/office/hooks/gate.ts' })).toBe(true)
  // 따옴표 안의 비교 표시 > 는 쓰기가 아니다(부장 지시, 2026-12-06)
  expect(await ok('Bash', { command: "awk 'n>3{exit}' company/roster.json" })).toBe(true)
  expect(await ok('Bash', { command: "awk '{n++} n>40{exit}' projects/p/minutes/01.md | head -n 3 > /tmp/x" })).toBe(true)
  expect(await ok('Read', { file_path: '/r/system/staff/기억/임서준/노트.md' })).toBe(true)
  expect(await ok('Edit', { file_path: '/r/system/staff/기억/임서준/노트.md' })).toBe(true)
  expect(await ok('Read', { file_path: '/r/system/staff/임서준/인사.md' })).toBe(true)
  expect(await ok('Read', { file_path: '/r/company/staff/서지민.md' })).toBe(true)
  expect(await ok('mcp__office__now', {})).toBe(true)

  // 막는 일
  for (const [tool, input] of [
    ['Agent', { subagent_type: 'general-purpose', prompt: 'x' }],
    ['SendMessage', { to: 'x', message: 'y' }],
    ['mcp__claude-artifacts__publish_files', { slug: SLUG, files: [] }],
    ['mcp__claude-artifacts__db_get', { slug: SLUG, path: 'reports/a' }],
    ['mcp__office__talk', { say: 'x' }],
    ['Bash', { command: 'git commit -m x' }],
    ['Bash', { command: 'git push origin HEAD' }],
    ['Bash', { command: 'git -C /r add -A' }],
    ['Bash', { command: 'bash system/install-mod.sh system' }],
    ['Bash', { command: 'claude -p "x"' }],
    ['Bash', { command: 'echo x > company/roster.json' }],
    ['Bash', { command: 'cat x >>"projects/p/a.md"' }],
    ['Bash', { command: 'echo x >| ./company/roster.json' }],
    ['Bash', { command: 'cat system/staff/오세진/인사.md' }],
    ['Bash', { command: `cat ${CONTACTS}` }],
    ['Bash', { command: 'cat system/시스템기록/2026-12/06-시스템세션.md' }],
    ['Write', { file_path: '/r/company/roster.json' }],
    ['Edit', { file_path: '/r/projects/p/work/서지민/01.md' }],
    ['Write', { file_path: '/r/dashboard/data.json' }],
    ['Write', { file_path: '/r/system/허가기록.md' }],
    ['Write', { file_path: '/r/system/staff/임서준/인사.md' }],
    ['Write', { file_path: '/r/CLAUDE.md' }],
    ['Write', { file_path: '/tmp/x.md' }],
    ['Read', { file_path: '/r/system/staff/기억/오세진/노트.md' }],
    ['Read', { file_path: '/r/system/staff/오세진/인사.md' }],
    ['Grep', { pattern: 'x', path: '/r/system/staff' }],
    ['Read', { file_path: '/r/company/staff/기억/서지민/노트.md' }],
    ['Read', { file_path: `/r/${CONTACTS}` }],
    ['Read', { file_path: '/r/system/시스템기록/2026-12/06-시스템세션.md' }],
  ] as [string, Record<string, unknown>][]) {
    if (!(await hard(tool, input))) throw new Error(`막혀야 함: ${tool} ${JSON.stringify(input)}`)
  }
})

test('회사 채팅: 채팅 도구는 회사 사람만, 저장 공간은 장치와 상황판만, 남의 채팅은 시스템구축팀 과장도 부장 허가', async () => {
  const seojun: Who = { kind: 'sys', name: '임서준', rank: '사원', id: 'im-seojun' }
  const kind = async (who: Who, tool: string, input: Record<string, unknown>, c: Ctx) => {
    const v = await judge(who, tool, input, c)
    return v.allow ? '통과' : v.askable ? '허가' : '막힘'
  }
  const CHAT = 'mcp__office__chat'
  const READ = 'mcp__office__chat_read'
  // 보내기: 과장(두 세션), 직원, 시스템구축팀 사원. 그 밖의 에이전트는 막는다
  expect(await kind(jimin, CHAT, { to: '스토리기획팀', text: '안녕하세요' }, lc())).toBe('통과')
  expect(await kind(lead, CHAT, { to: '서지민', text: 'x' }, lc())).toBe('통과')
  expect(await kind(lead, CHAT, { to: '시스템구축팀', text: 'x' }, sys())).toBe('통과')
  expect(await kind(seojun, CHAT, { to: '시스템구축팀', text: 'x' }, sys())).toBe('통과')
  expect(await kind(other, CHAT, { to: '서지민', text: 'x' }, lc())).toBe('막힘')
  // 보기: 자기 핸드폰은 통과, 남의 핸드폰은 직원·과장·사원은 막고 시스템구축팀 과장은 허가
  expect(await kind(jimin, READ, {}, lc())).toBe('통과')
  expect(await kind(jimin, READ, { room: '스토리기획팀' }, lc())).toBe('통과')
  expect(await kind(jimin, READ, { of: '정태오' }, lc())).toBe('막힘')
  expect(await kind(lead, READ, { of: '서지민' }, lc())).toBe('막힘')
  expect(await kind(seojun, READ, { of: '오세진' }, sys())).toBe('막힘')
  expect(await kind(seojun, READ, { room: '시스템구축팀' }, sys())).toBe('통과')
  expect(await kind(lead, READ, { room: '시스템구축팀' }, sys())).toBe('통과')
  expect(await kind(lead, READ, { room: '서지민' }, sys())).toBe('통과') // 내 1:1
  expect(await kind(lead, READ, { room: 'dm:han-doyun|oh-sejin' }, sys())).toBe('통과')
  expect(await kind(lead, READ, { room: '스토리기획팀' }, sys())).toBe('허가')
  expect(await kind(lead, READ, { room: 'dm:han-doyun|seo-jimin' }, sys())).toBe('허가')
  expect(await kind(lead, READ, { of: '한도윤' }, sys())).toBe('허가')
  expect(await kind(other, READ, {}, sys())).toBe('막힘')
  // 저장 공간 chat/, chatteam/, chatread/, chatroom/: 누구도 도구로 쓰지 못하고, 읽기는 시스템구축팀 과장만 부장 허가
  for (const col of ['chat', 'chatteam', 'chatread', 'chatroom']) {
    expect(await kind(lead, `${A}db_query`, { slug: SLUG, collection: col }, lc())).toBe('막힘')
    expect(await kind(lead, `${A}db_query`, { slug: SLUG, collection: col }, sys())).toBe('허가')
    expect(await kind(lead, `${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: `${col}/x`, data: {} }] }, sys())).toBe('막힘')
    expect(await kind(jimin, `${A}db_write`, { slug: SLUG, ops: [{ op: 'set', path: `${col}/x`, data: {} }] }, lc())).toBe('막힘')
  }
})
