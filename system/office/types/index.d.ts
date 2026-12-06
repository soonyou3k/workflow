export type View = 'office' | 'staff'

declare module 'claude-code' {
  interface PluginState {
    office: {
      view: View
      selected: string | null
      tick: number
      // 이 세션에서 업무 에이전트로 띄운 직원 에이전트(takeover.ts 의 SpawnRec). 세션이 바뀌면 비어 있다
      spawns: { agentId: string; type: string; name: string; project: string; at: string }[]
      // 이 세션에서 직원 간의 대화 시계를 이미 한 번 보았는지. 장치를 다시 읽혀도 남아, 간격을 처음부터 다시 세지 않게 한다
      breakSeen: boolean
    }
  }
}
