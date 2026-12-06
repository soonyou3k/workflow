// 기록 보관(부장 승인, 2026-12-06). 작성: 시스템구축팀 과장
//
// 상황판 저장 공간은 문서 수 한도(25,000개)가 있어 언젠가 찬다. 그래서 오래된 기록을 저장소로 옮긴다.
// - 대상: 채팅(chat/), 직원 대화 기록(talk/), 팀 연락 기록(contact/), 시스템 기록(syslog/). 우체통과 메모장은 옮기지 않는다.
// - 저장 공간에는 최근 KEEP_DAYS일 치만 둔다. 저장 공간이 FULL_RATIO를 넘으면 KEEP_DAYS_FULL일 치만 둔다.
// - 그보다 오래된 문서는 장치(시스템구축팀 세션)가 달별 파일 system/보관/YYYY-MM/<채팅|대화|연락|시스템기록>.jsonl 에
//   한 줄에 문서 하나씩 원문 그대로 쓰고(이미 있는 문서는 다시 쓰지 않는다), 커밋해 시스템구축팀 브랜치에 올린 뒤,
//   올라간 파일에 그 문서가 있는 것을 확인한 것만 저장 공간에서 지운다. 중간에 실패하면 지우지 않는다.
// - 보관 파일은 장치만 쓴다. 읽기는 저장 공간에 있을 때와 같다: 채팅과 대화 기록은 시스템구축팀 과장도 볼 때마다 부장 허가,
//   연락 기록과 시스템 기록은 시스템구축팀 과장이 그냥 본다. 기획팀 과장, 직원, 그 밖의 에이전트는 읽지 못한다.
// 이 파일은 바깥에 기대지 않는 규칙만 둔다. 실제로 옮기는 일은 register.tsx가 한다.

export const ARCHIVE_DIR = 'system/보관'
export const KEEP_DAYS = 30
export const KEEP_DAYS_FULL = 14
export const FULL_RATIO = 0.7

export const ARCHIVE_SETS = [
  { col: 'chat', file: '채팅' },
  { col: 'talk', file: '대화' },
  { col: 'contact', file: '연락' },
  { col: 'syslog', file: '시스템기록' },
] as const
export type ArchiveSet = (typeof ARCHIVE_SETS)[number]

// 볼 때마다 부장 허가가 드는 보관 파일(채팅, 대화 기록)
export const BOSS_OK_FILES: readonly string[] = ['채팅.jsonl', '대화.jsonl']

// 보관 폴더 안의 파일 이름(그 밖이면 null)
export function archiveFileName(rel: string): string | null {
  if (!rel.startsWith(`${ARCHIVE_DIR}/`)) return null
  return rel.split('/').pop() ?? ''
}

// 문서 이름의 마지막 조각(저장 공간 도구는 'chat/2026…'이나 '2026…'으로 준다)
export const lastSeg = (id: string) => id.split('/').pop() ?? id

// 문서 이름에서 날짜(YYYYMMDD). 네 기록 모두 문서 이름이 날짜로 시작한다
export function dayOfDoc(id: string): string | null {
  const m = /^(\d{8})/.exec(lastSeg(id))
  return m ? m[1]! : null
}

// 남길 날 수에 맞춘 경계 날짜(한국 시각 YYYYMMDD). 이 날보다 앞선 문서를 옮긴다
export function cutoffDay(nowMs: number, days: number): string {
  const d = new Date(nowMs + 9 * 3600e3 - days * 864e5)
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
}

export const keepDays = (docs: number, max: number) => (max > 0 && docs / max >= FULL_RATIO ? KEEP_DAYS_FULL : KEEP_DAYS)

export const archivePath = (file: string, day: string) => `${ARCHIVE_DIR}/${day.slice(0, 4)}-${day.slice(4, 6)}/${file}.jsonl`

export const archiveLine = (id: string, data: unknown) => JSON.stringify({ id: lastSeg(id), data })

// 파일에 이미 있는 문서 이름
export function idsInFile(text: string): Set<string> {
  const out = new Set<string>()
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const o = JSON.parse(line) as { id?: unknown }
      if (typeof o.id === 'string') out.add(o.id)
    } catch {
      // 깨진 줄은 건너뛴다
    }
  }
  return out
}

export type Doc = { id: string; data: unknown }

// 옮길 문서를 파일별로 나눈다: { 파일 경로: 문서들 }. 경계 날짜보다 앞선 문서만, 날짜 순으로
export function planArchive(set: ArchiveSet, docs: Doc[], cut: string): Map<string, Doc[]> {
  const out = new Map<string, Doc[]>()
  const old = docs.filter(d => {
    const day = dayOfDoc(d.id)
    return day !== null && day < cut
  })
  old.sort((a, b) => lastSeg(a.id).localeCompare(lastSeg(b.id)))
  for (const d of old) {
    const path = archivePath(set.file, dayOfDoc(d.id)!)
    const list = out.get(path) ?? []
    list.push(d)
    out.set(path, list)
  }
  return out
}

// 기존 파일 글에 아직 없는 문서만 덧붙인 글(바뀐 것이 없으면 null)
export function appendDocs(existing: string, docs: Doc[]): string | null {
  const have = idsInFile(existing)
  const add = docs.filter(d => !have.has(lastSeg(d.id))).map(d => archiveLine(d.id, d.data))
  if (!add.length) return null
  const base = existing === '' || existing.endsWith('\n') ? existing : `${existing}\n`
  return `${base}${add.join('\n')}\n`
}

// 저장 공간 도구 답의 첫 줄에서 nextCursor
export function nextCursorOf(text: string): string | null {
  const m = /"nextCursor"\s*:\s*"([^"]+)"/.exec(text)
  return m ? m[1]! : null
}

// db_usage 답에서 문서 수와 한도
export function usageOf(text: string): { docs: number; max: number } | null {
  const d = /"documents"\s*:\s*(\d+)/.exec(text)
  const m = /"maxDocuments"\s*:\s*(\d+)/.exec(text)
  return d && m ? { docs: Number(d[1]), max: Number(m[1]) } : null
}

// ── 옮기는 순서(바깥 일은 io로 받는다. register.tsx가 실제 저장 공간과 git을 넘기고, 시험은 가짜를 넘긴다) ──
export const ARCHIVE_BRANCH = 'WF-Team-system'
export type ArchiveIo = {
  usage: () => Promise<{ docs: number; max: number } | null>
  list: (collection: string) => Promise<Doc[]>
  readFile: (path: string) => Promise<string | null> // 저장소 안 경로
  writeFile: (path: string, text: string) => Promise<void>
  git: (args: string[]) => Promise<{ exitCode: number; stdout: string; stderr: string; truncated?: boolean }>
  remove: (paths: string[]) => Promise<void> // 저장 공간 문서 지우기(한 번에 100건까지)
  report: (key: string, title: string, body: string) => Promise<void>
}
export type ArchiveResult = { moved: number; removed: number; done: boolean; text: string }

export async function runArchive(io: ArchiveIo, now: number): Promise<ArchiveResult> {
  const use = await io.usage()
  const days = use ? keepDays(use.docs, use.max) : KEEP_DAYS
  const cut = cutoffDay(now, days)
  const stop = (text: string, moved = 0): ArchiveResult => ({ moved, removed: 0, done: false, text })
  if (use && days !== KEEP_DAYS) {
    await io.report('storage', '상황판 저장 공간이 많이 찼습니다', `상황판 저장 공간 문서 ${use.docs}개 / 한도 ${use.max}개(${Math.round((use.docs / use.max) * 100)}%). 이번 보관부터 최근 ${days}일 치만 남기고 그보다 오래된 기록을 저장소 ${ARCHIVE_DIR}/ 로 옮깁니다.`)
  }
  // 1) 파일에 쓴다(이미 있는 문서는 다시 쓰지 않는다)
  const plan = new Map<string, Doc[]>()
  const targets: { col: string; path: string; id: string }[] = []
  for (const set of ARCHIVE_SETS) {
    for (const [path, list] of planArchive(set, await io.list(set.col), cut)) {
      plan.set(path, list)
      for (const d of list) targets.push({ col: set.col, path, id: lastSeg(d.id) })
    }
  }
  if (!targets.length) return { moved: 0, removed: 0, done: true, text: `옮길 기록이 없습니다(최근 ${days}일 치를 남김).` }
  for (const [path, list] of plan) {
    const next = appendDocs((await io.readFile(path)) ?? '', list)
    if (next !== null) await io.writeFile(path, next)
  }
  // 2) 커밋해 시스템구축팀 브랜치에 올린다
  const branch = (await io.git(['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim()
  if (branch !== ARCHIVE_BRANCH) return stop(`보관 파일을 썼지만 지금 브랜치가 ${branch}라 올리지 않았습니다. 저장 공간에서는 지우지 않았습니다.`, targets.length)
  await io.git(['add', '--', ARCHIVE_DIR])
  if ((await io.git(['status', '--porcelain', '--', ARCHIVE_DIR])).stdout.trim()) {
    const c = await io.git(['commit', '-q', '-m', `기록 보관: 최근 ${days}일보다 오래된 기록 ${targets.length}건을 ${ARCHIVE_DIR}/ 로 옮김(장치)`, '--', ARCHIVE_DIR])
    if (c.exitCode !== 0) return stop(`보관 파일 커밋에 실패해 저장 공간에서 지우지 않았습니다: ${c.stderr.trim().slice(0, 200)}`, targets.length)
  }
  const pushed = await io.git(['push', 'origin', `HEAD:${ARCHIVE_BRANCH}`])
  if (pushed.exitCode !== 0) return stop(`보관 파일을 올리지 못해 저장 공간에서 지우지 않았습니다: ${pushed.stderr.trim().slice(0, 200)}`, targets.length)
  await io.git(['fetch', '-q', 'origin', ARCHIVE_BRANCH])
  // 3) 올라간 파일에 있는 문서만 지운다
  const remote = new Map<string, Set<string>>()
  for (const path of plan.keys()) {
    const shown = await io.git(['show', `origin/${ARCHIVE_BRANCH}:${path}`])
    remote.set(path, shown.exitCode === 0 && !shown.truncated ? idsInFile(shown.stdout) : new Set())
  }
  const sure = targets.filter(d => remote.get(d.path)?.has(d.id))
  let removed = 0
  for (let i = 0; i < sure.length; i += 100) {
    const batch = sure.slice(i, i + 100).map(d => `${d.col}/${d.id}`)
    try {
      await io.remove(batch)
      removed += batch.length
    } catch {
      break
    }
  }
  const months = [...new Set([...plan.keys()].map(p => p.split('/')[2]))].join(', ')
  const text = `기록 ${targets.length}건을 ${ARCHIVE_DIR}/(${months})에 보관하고 ${ARCHIVE_BRANCH}에 올렸습니다. 저장 공간에서 ${removed}건을 지웠습니다(최근 ${days}일 치를 남김).`
  const left = targets.length - removed
  await io.report('archive', '기록 보관', `${text}\n공용 브랜치에는 시스템구축팀 과장이 보고 뒤에 올립니다.${left ? `\n지우지 못한 ${left}건은 다음 보관 때 다시 확인합니다.` : ''}`).catch(() => {})
  return { moved: targets.length, removed, done: left === 0, text }
}
