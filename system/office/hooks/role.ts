// 이 세션의 역할. 작성: 시스템 구축 담당
// 원본은 늘 'lead'(과장 세션)다. 시스템 세션은 `bash system/install-mod.sh system`으로 설치하면 설치본에서 'system'으로 바뀐다.
import type { Role } from './gate'

export const ROLE: Role = 'lead'
