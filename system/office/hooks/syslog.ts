// 시스템 기록을 상황판 저장 공간에 올리는 규칙. 작성: 시스템구축팀 과장
//
// 부장 지시(2026-12-06): 기록 파일을 저장소에 두면 커밋 알림과 기록이 서로를 계속 부른다.
// 그래서 기록 파일(system/시스템기록/)은 저장소에 올리지 않고, 장치가 묶어서 저장 공간 syslog/ 에 올린다.
// 어디까지 올렸는지는 같은 폴더의 <날짜>-<세션>.보냄 파일에 줄 수로 적는다.

export type LogRow = { t: string; who: string; act: string; target: string; result: string }

export const BATCH = 30 // 이만큼 쌓이면 턴이 끝나기 전에도 올린다
export const DOC_MAX = 200 // 문서 하나에 담는 줄 수

// 기록 파일의 표 줄을 읽는다. 머리줄과 구분줄은 뺀다
export function parseRows(text: string): LogRow[] {
  const out: LogRow[] = []
  for (const l of text.split('\n')) {
    if (!/^\| \d{2}:\d{2}:\d{2} \|/.test(l)) continue
    const cells = l
      .replace(/^\|\s?/, '')
      .replace(/\s?\|$/, '')
      .split(/(?<!\\)\|/)
      .map(c => c.trim().replace(/\\\|/g, '|'))
    out.push({ t: cells[0] ?? '', who: cells[1] ?? '', act: cells[2] ?? '', target: cells[3] ?? '', result: cells[4] ?? '' })
  }
  return out
}

// 아직 올리지 않은 줄을 문서로 나눈다. 문서 경로는 시작 줄 번호로 정해 다시 보내도 같은 문서가 된다
export function batches(rows: LogRow[], sent: number, day: string, session: 'lead' | 'system') {
  const label = session === 'system' ? '시스템구축팀 세션' : '기획팀 세션'
  const out: { path: string; end: number; data: Record<string, unknown> }[] = []
  for (let i = Math.max(0, sent); i < rows.length; i += DOC_MAX) {
    const part = rows.slice(i, i + DOC_MAX)
    out.push({
      path: `syslog/${day.replace(/-/g, '')}-${session}-${String(i + 1).padStart(5, '0')}`,
      end: i + part.length,
      data: { day, session: label, from: part[0]!.t, to: part[part.length - 1]!.t, start: i + 1, lines: part },
    })
  }
  return out
}
