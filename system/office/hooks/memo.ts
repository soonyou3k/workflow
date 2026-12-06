// 기억 노트와 기록 나누기 규칙. 작성: 시스템구축팀 과장
//
// 부장 지시(2026-12-06): 직원과 과장은 업무와 상관없이 사람마다 기억 노트 하나를 두고,
// 아무 때나 적고 고치고 합칠 수 있다. 일을 시작하면 먼저 읽고, 작업 단위를 마치거나 보고하기 전에는 고친다.
// 항목마다 시각을 붙이고, 노트를 확인하는 사람은 시스템구축팀 과장이다(과장은 남의 노트를 볼 수 없다).
// 쌓이는 문제: 노트는 핵심만 6,000자 안으로 두고 지난 내용은 달별 상세 기록으로 옮긴다.
// '한 일' 기록과 개인 업무 기록은 달이 바뀌면 지난달 것을 달별 파일로 옮긴다.

export const NOTE_DIR = 'company/staff/기억'
export const NOTE_LIMIT = 6000
export const HEADINGS = ['핵심', '진행 중인 일', '안건별 내 입장과 이유', '동료와 있었던 일', '다음 할 일', '바뀐 것'] as const
const TIME = /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/
const STAMP = /^마지막으로 고친 시각:.*$/m

export const noteFile = (name: string) => `${NOTE_DIR}/${name}/노트.md`

// 저장소 기준 경로가 누구의 노트 폴더 안인가. 노트 폴더 밖이면 null
export function noteOwner(rel: string): string | null {
  if (!rel.startsWith(NOTE_DIR + '/')) return null
  const name = rel.slice(NOTE_DIR.length + 1).split('/')[0]
  return name ? name : null
}

export function kstNow(ms: number = Date.now()): string {
  return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')
}

const DAYS = ['일', '월', '화', '수', '목', '금', '토']
export function kstLong(ms: number = Date.now()): string {
  const d = new Date(ms + 9 * 3600 * 1000)
  return `${kstNow(ms)} (${DAYS[d.getUTCDay()]}요일, 한국 시각)`
}

// 노트 형식 확인. 맞으면 null, 어긋나면 고칠 점
export function checkNote(text: string): string | null {
  if (text.length > NOTE_LIMIT) {
    return `노트가 ${text.length}자로 ${NOTE_LIMIT}자를 넘습니다. 지난 내용을 같은 폴더의 상세 기록(상세-YYYY-MM.md)으로 옮기고 목차.md에 적은 뒤 다시 저장하십시오. 내용은 버리지 않고 옮깁니다.`
  }
  const lines = text.replace(/\r/g, '').split('\n')
  const first = lines.find(l => l.trim() !== '') ?? ''
  if (!first.startsWith('# 기억 노트')) return '첫 줄은 "# 기억 노트: <직급> <이름>"이어야 합니다.'
  if (!STAMP.test(text)) return '"마지막으로 고친 시각:" 줄이 있어야 합니다. 시각은 저장할 때 장치가 채웁니다.'
  const isHead = (l: string, h: string) => l === `## ${h}` || l.startsWith(`## ${h} `) || l.startsWith(`## ${h}(`)
  const missing = HEADINGS.filter(h => !lines.some(l => isHead(l, h)))
  if (missing.length) return `빠진 제목이 있습니다: ${missing.map(h => `"## ${h}"`).join(', ')}`
  // 여섯 제목은 한 번씩만 둔다. 겹치면 같은 칸의 내용이 두 곳에 나뉘어 쌓인다
  const twice = HEADINGS.map(h => ({ h, n: lines.filter(l => isHead(l, h)).length })).filter(x => x.n > 1)
  if (twice.length) {
    return `같은 제목이 두 번 이상 있습니다: ${twice.map(x => `"## ${x.h}" ${x.n}번`).join(', ')}. 제목마다 한 번만 두고, 겹친 칸의 항목은 한 칸으로 합치십시오.`
  }
  const bad: string[] = []
  let inSection = false
  for (const l of lines) {
    if (l.startsWith('## ')) {
      inSection = HEADINGS.some(h => l.slice(3).startsWith(h))
      continue
    }
    if (!inSection) continue
    // 맨 앞 항목(들여쓰지 않은 목록 줄)마다 시각이 있어야 한다. 들여 쓴 이어지는 줄은 보지 않는다
    if (/^([-*]|\d+\.)\s+\S/.test(l) && !TIME.test(l)) bad.push(l.length > 40 ? `${l.slice(0, 40)}…` : l)
  }
  if (bad.length) {
    return `시각이 없는 항목이 ${bad.length}개 있습니다. 항목마다 끝에 (YYYY-MM-DD HH:MM)을 붙이십시오. 지금 시각은 mcp__office__now 도구로 알 수 있습니다. 예: ${bad.slice(0, 3).map(b => `"${b}"`).join(', ')}`
  }
  return null
}

// '마지막으로 고친 시각' 줄을 실제 시각으로 바꾼다
export function stampNote(text: string, kst: string): string {
  return STAMP.test(text) ? text.replace(STAMP, `마지막으로 고친 시각: ${kst}`) : text
}

export type FileEdit = { old_string?: unknown; new_string?: unknown; replace_all?: unknown }

// 고치기 도구를 적용한 결과. 바꿀 글이 없거나 여러 곳이면(replace_all이 아닐 때) null
export function applyEdits(current: string, edits: FileEdit[]): string | null {
  let s = current
  for (const e of edits) {
    const a = typeof e.old_string === 'string' ? e.old_string : null
    const b = typeof e.new_string === 'string' ? e.new_string : null
    if (a === null || b === null || a === '') return null
    const n = s.split(a).length - 1
    if (n === 0) return null
    if (e.replace_all === true) s = s.split(a).join(b)
    else if (n !== 1) return null
    else s = s.replace(a, () => b)
  }
  return s
}

// ── 달별 나누기 ──

type Entry = { time?: unknown }
// '한 일' 기록에서 이번 달보다 앞선 줄을 달별로 떼어 낸다
export function splitHistory<T extends Entry>(history: readonly T[], month: string): { keep: T[]; moved: Record<string, T[]> } {
  const keep: T[] = []
  const moved: Record<string, T[]> = {}
  for (const h of history) {
    const m = typeof h.time === 'string' ? h.time.slice(0, 7) : ''
    if (/^\d{4}-\d{2}$/.test(m) && m < month) (moved[m] ??= []).push(h)
    else keep.push(h)
  }
  return { keep, moved }
}

type Section = { heading: string; header: string[]; rows: string[] }

// 개인 업무 기록(제목 아래 표)에서 이번 달보다 앞선 표 줄을 달별로 떼어 낸다
export function splitLog(md: string, month: string): { keep: string; moved: Record<string, Section[]> } {
  const lines = md.split('\n')
  const out: string[] = []
  const moved: Record<string, Section[]> = {}
  let heading = ''
  let header: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!
    if (l.startsWith('## ')) {
      heading = l
      header = []
      out.push(l)
      continue
    }
    if (l.startsWith('|')) {
      // 표의 머리줄과 구분줄은 남긴다
      if (header.length < 2 && (header.length === 0 || /^\|[\s:|-]+\|$/.test(l))) {
        header.push(l)
        out.push(l)
        continue
      }
      const first = l.split('|')[1]?.trim() ?? ''
      const m = first.slice(0, 7)
      if (/^\d{4}-\d{2}$/.test(m) && m < month) {
        const secs = (moved[m] ??= [])
        let sec = secs.find(s => s.heading === heading)
        if (!sec) secs.push((sec = { heading, header: [...header], rows: [] }))
        sec.rows.push(l)
        continue
      }
    }
    out.push(l)
  }
  return { keep: out.join('\n'), moved }
}

// 달별 파일에 떼어 낸 표 줄을 같은 제목 아래로 합친다
export function mergeLog(existing: string | null, title: string, sections: Section[]): string {
  let s = existing ?? `${title}\n\n지난달 기록을 장치가 옮겨 둔 파일이다. 손으로 고치지 않는다.\n`
  for (const sec of sections) {
    if (sec.heading && s.includes(`\n${sec.heading}\n`)) {
      const start = s.indexOf(`\n${sec.heading}\n`) + sec.heading.length + 2
      const next = s.indexOf('\n## ', start)
      const end = next === -1 ? s.length : next
      const body = s.slice(start, end).replace(/\n+$/, '')
      s = `${s.slice(0, start)}${body}\n${sec.rows.join('\n')}\n${s.slice(end)}`
    } else {
      s = `${s.replace(/\n*$/, '\n')}\n${sec.heading}\n\n${[...sec.header, ...sec.rows].join('\n')}\n`
    }
  }
  return s
}
