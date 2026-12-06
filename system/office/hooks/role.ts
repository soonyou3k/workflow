// 이 세션의 역할. 작성: 시스템구축팀 과장
// 원본은 늘 'lead'(기획팀 세션)다. 시스템구축팀 세션은 `bash system/install-mod.sh system`으로 설치하면 설치본에서 'system'으로 바뀐다.
import type { Role } from './gate'

export const ROLE: Role = 'lead'
