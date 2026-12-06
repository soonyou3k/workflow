// 저장 공간을 살피는 일(회사 채팅, 부장님 말씀)이 걸려 서 버리지 않게 지킨다. 작성: 시스템구축팀 과장
// 부장 지시(2026-12-06): 시스템구축팀 세션에서 채팅을 살피는 일이 20:51부터 멈춰, 부장님 채팅과 임 사원의 답이 전해지지 않았다.
// 멈춰도 아무도 몰랐다. 그래서
// - 한 번 살피는 데 STUCK_MS가 넘으면 그 차례를 버리고 새로 살핀다(버린 차례가 나중에 끝나도 상태를 덮어쓰지 않는다)
// - 거듭 STUCK_FAILS번 실패하면(걸림 포함) 한 번 알린다. 다시 성공하면 센 것을 지운다
// 바깥(시계, 알리기)에 기대지 않게 now와 told를 받는다

export const STUCK_MS = 90 * 1000
export const STUCK_FAILS = 3

// last: 마지막 실패의 오류 문장(알림에 붙여 원인을 바로 알게 한다)
export type Watch = { name: string; gen: number; started: number; busy: boolean; again: boolean; fails: number; told: boolean; last: string }
export const watchOf = (name: string): Watch => ({ name, gen: 0, started: 0, busy: false, again: false, fails: 0, told: false, last: '' })

export type WatchEnv = { now: () => number; failed: (w: Watch) => void; tell: (w: Watch) => void; stuckMs?: number }

function fail(w: Watch, env: WatchEnv, why: string) {
  w.fails++
  w.last = why
  env.failed(w)
  if (w.fails >= STUCK_FAILS && !w.told) {
    w.told = true
    env.tell(w)
  }
}

export async function runWatched(w: Watch, fn: () => Promise<void>, env: WatchEnv): Promise<void> {
  const stuck = env.stuckMs ?? STUCK_MS
  if (w.busy && env.now() - w.started < stuck) {
    w.again = true
    return
  }
  if (w.busy) fail(w, env, `${Math.round(stuck / 1000)}초가 지나도 끝나지 않음`) // 앞 차례가 걸렸다: 버리고 새로 살핀다
  const gen = ++w.gen
  w.busy = true
  w.started = env.now()
  try {
    await fn()
    if (gen === w.gen) {
      w.fails = 0
      w.told = false
    }
  } catch (err) {
    if (gen === w.gen) fail(w, env, String((err as Error)?.message ?? err).slice(0, 300) || '알 수 없는 오류')
  } finally {
    if (gen === w.gen) {
      w.busy = false
      if (w.again) {
        w.again = false
        void runWatched(w, fn, env)
      }
    }
  }
}
