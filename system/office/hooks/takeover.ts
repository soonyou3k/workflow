// 직원 에이전트 이어받기(부장 승인, 2026-12-06). 작성: 시스템구축팀 사원 임서준
//
// 직원은 업무가 끝날 때까지 같은 에이전트로 일한다(CLAUDE.md 3-2).
// 1. 같은 세션에서 같은 직원·같은 업무로 띄운 에이전트가 이미 있으면(멈춘 것 포함) 새로 띄우지 못하게 막고,
//    SendMessage로 그 에이전트를 이어 부르라고 알린다. 업무는 띄울 때 company/current.json 의 project(없으면 meeting_project)다.
// 2. 막히지 않고 새로 띄울 때 그 업무에 그 직원이 이미 일한 흔적(작업 폴더의 파일, 회의록의 자기 발언 파일)이 있으면
//    지시 끝에 '이어받기 안내'를 붙인다. 안내는 본인 자료만 가리킨다(각자 기획 단계에도 직원이 읽을 수 있는 곳).
// 3. 안내를 붙일 때 그 직원의 상태 파일 takeovers 목록에 한 줄을 더한다. 상황판 정보 창에 '이어받음'으로 보인다.
// 장치가 직원 대화를 전하려고 띄우는 에이전트(쉬는 시간 대화 포함)는 막지 않고, 업무 에이전트로 세지도 않는다.

// 장치가 세션 동안 기억하는 직원 에이전트 한 건(업무 에이전트로 띄운 것만)
export type SpawnRec = { agentId: string; type: string; name: string; project: string; at: string }

// 상태 파일 takeovers 한 줄
export type Takeover = { time: string; project: string; why: string }

export const TAKEOVER_WHY = '세션이 바뀜'
export const TAKEOVER_HEAD = '[이어받기 안내]'

// 띄울 때의 업무. project 가 없으면 meeting_project. 둘 다 없으면 null(업무 없음: 막지 않고 안내도 붙이지 않는다)
export function projectOf(cur: { project?: unknown; meeting_project?: unknown } | null | undefined): string | null {
  const pick = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
  return pick(cur?.project) ?? pick(cur?.meeting_project)
}

// 같은 직원·같은 업무로 띄운 가장 최근 에이전트. alive 가 있으면 그 안에 있는(이 세션이 아직 아는) 에이전트만 본다
export function latestSpawn(recs: readonly SpawnRec[], type: string, project: string, alive?: ReadonlySet<string>): SpawnRec | null {
  let last: SpawnRec | null = null
  for (const r of recs) {
    if (r.type !== type || r.project !== project) continue
    if (alive && !alive.has(r.agentId)) continue
    if (!last || r.at >= last.at) last = r
  }
  return last
}

// 막을 때 안내문
export function blockText(rank: string, name: string, project: string, agentId: string): string {
  return (
    `[같은 업무 에이전트] 이 세션에 ${rank} ${name}의 '${project}' 업무 에이전트가 이미 있습니다(가장 최근 에이전트 아이디: ${agentId}). ` +
    `직원은 업무가 끝날 때까지 같은 에이전트로 일하므로 새로 띄우지 않습니다. ` +
    `SendMessage의 to에 ${agentId}를 넣어 그 에이전트를 이어 부르십시오. 도중에 멈춘 에이전트도 이어 부를 수 있고, 앞서 한 일을 기억하고 있습니다.`
  )
}

// 회의록 발언 파일이 그 직원의 것인가(<번호>-<직급>-<이름>.md)
export const isMyMinute = (file: string, name: string): boolean => file.endsWith(`-${name}.md`)

// 이름 뒤 조사 '(으)로': 받침이 없거나 ㄹ 받침이면 '로'
export function ro(word: string): string {
  const c = word.charCodeAt(word.length - 1) - 0xac00
  if (c < 0 || c > 11171) return '(으)로'
  const tail = c % 28
  return tail === 0 || tail === 8 ? '로' : '으로'
}

// 이어받기 안내. root 는 저장소 절대 경로, minutes 는 자기 발언 파일의 저장소 기준 경로, workFiles 는 작업 폴더의 파일 수
export function takeoverText(root: string, rank: string, name: string, project: string, workFiles: number, minutes: readonly string[]): string {
  const at = (p: string) => `${root}/${p}`
  const shown = minutes.slice(0, 30)
  const more = minutes.length - shown.length
  const mine = shown.length
    ? [...shown.map(p => `   - ${at(p)}`), ...(more > 0 ? [`   - 그 밖에 ${more}개(같은 회의록 폴더에서 이름이 -${name}.md로 끝나는 파일)`] : [])]
    : ['   - 없음']
  return [
    TAKEOVER_HEAD,
    `이 업무('${project}')는 앞서 다른 에이전트가 ${rank} ${name}${ro(name)} 일하던 것입니다. 세션이 바뀌어 그 에이전트를 다시 부를 수 없어서, 지금부터 내가 그 일을 이어받습니다. 앞 에이전트의 대화 기억은 넘어오지 않으므로, 지시받은 일을 시작하기 전에 아래 자료를 차례로 읽습니다.`,
    `1. 내 기억 노트: ${at(`company/staff/기억/${name}/노트.md`)}`,
    `2. 내 개인 업무 기록: ${at(`company/staff/${name}-log.md`)}`,
    `3. 이 업무의 내 작업 폴더: ${at(`projects/${project}/work/${name}`)}/ (${workFiles ? `파일 ${workFiles}개` : '아직 파일 없음'}. 찾기 도구에 이 폴더를 경로로 지정해 목록을 봅니다)`,
    `4. 이 업무 회의록 가운데 내 발언 파일:`,
    ...mine,
    `과장에게 보내는 첫 답이나 첫 회의 발언 맨 앞에, 앞 에이전트의 일을 이어받았다는 사실을 한 줄로 밝힙니다(예: "앞 에이전트의 일을 이어받았습니다. 기억 노트와 작업 기록을 읽고 이어서 합니다.").`,
  ].join('\n')
}

// 상태 파일 글에 takeovers 한 줄을 더한 글. 다른 칸은 건드리지 않는다.
// 파일이 없으면(null) 이름과 takeovers 만 둔다. 읽을 수 없는 글이면 null(덮어쓰지 않는다)
export function addTakeover(text: string | null, name: string, entry: Takeover): string | null {
  let st: Record<string, unknown>
  if (text === null || text.trim() === '') st = { name }
  else {
    try {
      const o = JSON.parse(text) as unknown
      if (!o || typeof o !== 'object' || Array.isArray(o)) return null
      st = o as Record<string, unknown>
    } catch {
      return null
    }
  }
  const prev = Array.isArray(st.takeovers) ? st.takeovers : []
  return `${JSON.stringify({ ...st, takeovers: [...prev, entry] }, null, 2)}\n`
}
