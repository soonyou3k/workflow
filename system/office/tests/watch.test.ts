// 살피는 일이 걸려 서 버리지 않게 지키는 규칙 시험. 작성: 시스템구축팀 과장
// 부장 지시(2026-12-06): 채팅을 살피는 일이 멈춰도 아무도 몰랐던 일의 대책
// 1. 걸린 차례는 STUCK_MS가 지나면 버리고 새로 살핀다. 버린 차례가 나중에 끝나도 상태를 덮어쓰지 않는다
// 2. 거듭 STUCK_FAILS번 실패하면 한 번만 알리고, 다시 성공하면 센 것을 지운다
// 3. 살피는 중에 또 부르면 끝난 뒤 한 번 더 살핀다
import { expect, test } from 'claude-code/testing'

import { runWatched, STUCK_FAILS, watchOf, type Watch } from '../hooks/watch'

const tick = () => new Promise(r => setTimeout(r, 0))

test('걸린 차례는 버리고 새로 살피며, 거듭 실패하면 한 번 알린다', async () => {
  let now = 0
  const told: number[] = []
  const env = { now: () => now, failed: () => undefined, tell: (w: Watch) => told.push(w.fails), stuckMs: 100 }
  const w = watchOf('시험')
  // 1. 끝나지 않는 차례
  let release: () => void = () => undefined
  const hung = new Promise<void>(r => (release = r))
  void runWatched(w, () => hung, env)
  expect(w.busy).toBe(true)
  // 아직 시간이 안 됐으면 기다렸다가 한 번 더 살피기로만 적는다
  let ran = 0
  now = 50
  await runWatched(w, async () => void ran++, env)
  expect(ran).toBe(0)
  expect(w.again).toBe(true)
  // 시간이 지나면 걸린 차례를 버리고 새로 살핀다(실패 1번)
  now = 200
  await runWatched(w, async () => void ran++, env)
  await tick()
  expect(ran).toBe(2) // 새 차례 한 번, 기다리던 '한 번 더'까지
  expect(w.busy).toBe(false)
  expect(w.fails).toBe(0) // 새 차례가 성공해 센 것을 지운다
  expect(w.last).toBe('0초가 지나도 끝나지 않음') // 걸려서 버린 차례의 까닭(stuckMs 100을 초로 반올림)
  // 버린 차례가 나중에 끝나도 상태를 덮어쓰지 않는다
  w.busy = true
  release()
  await tick()
  await tick()
  expect(w.busy).toBe(true)
  w.busy = false

  // 2. 거듭 실패하면 한 번만 알린다
  for (let i = 0; i < STUCK_FAILS + 2; i++) await runWatched(w, async () => { throw new Error('저장 공간 오류') }, env)
  expect(w.fails).toBe(STUCK_FAILS + 2)
  expect(told).toEqual([STUCK_FAILS])
  expect(w.last).toBe('저장 공간 오류') // 알림에 붙일 마지막 오류 문장
  // 다시 성공하면 센 것을 지우고, 다음에 거듭 실패하면 다시 알린다
  await runWatched(w, async () => undefined, env)
  expect(w.fails).toBe(0)
  expect(w.told).toBe(false)
})

test('살피는 중에 또 부르면 끝난 뒤 한 번 더 살핀다', async () => {
  const env = { now: () => 0, failed: () => undefined, tell: () => undefined, stuckMs: 100 }
  const w = watchOf('시험')
  let calls = 0
  let release: () => void = () => undefined
  const gate = new Promise<void>(r => (release = r))
  const fn = async () => {
    calls++
    if (calls === 1) await gate
  }
  const first = runWatched(w, fn, env)
  await runWatched(w, fn, env) // 바쁠 때: 끝난 뒤 한 번 더 살피기로 적는다
  expect(calls).toBe(1)
  release()
  await first
  for (let i = 0; i < 5; i++) await tick()
  expect(calls).toBe(2)
  expect(w.busy).toBe(false)
})
