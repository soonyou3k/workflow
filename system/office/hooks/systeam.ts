// 시스템구축팀(부장 지시, 2026-12-06). 작성: 시스템구축팀 과장
//
// 시스템구축팀은 스토리기획팀과 별개다. 기록은 system/staff/ 에 두고 회사 기록(company/)과 섞지 않는다.
// - 과장 오세진: 시스템구축팀 세션의 메인. 사원이 한 일은 늘 과장이 검토한 뒤 올린다.
// - 사원 임서준: 전용 에이전트(office:im-seojun). 시스템구축팀 세션만 부를 수 있다.
//   system/ 과 상황판 코드를 읽고 고치고 시험을 돌린다. 커밋, 올리기, 상황판 게시, 장치 설치는 하지 않는다.
// 기억 노트는 기획팀과 같은 형식으로 system/staff/기억/<이름>/노트.md 에 둔다.

export const SYS_DIR = 'system/staff'
export const SYS_NOTE_DIR = 'system/staff/기억'

export type SysMember = { agent: string; name: string; rank: string; id: string }

export const SYS_LEAD = { name: '오세진', rank: '과장', id: 'oh-sejin' } as const
export const SYS_STAFF: readonly SysMember[] = [{ agent: 'office:im-seojun', name: '임서준', rank: '사원', id: 'im-seojun' }]

export const sysStaffOf = (type: string): SysMember | null => SYS_STAFF.find(m => m.agent === type) ?? null
