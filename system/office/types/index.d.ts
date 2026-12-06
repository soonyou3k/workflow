export type View = 'office' | 'staff'

declare module 'claude-code' {
  interface PluginState {
    office: {
      view: View
      selected: string | null
      tick: number
      // 이 세션에서 업무 에이전트로 띄운 직원 에이전트(takeover.ts 의 SpawnRec). 세션이 바뀌면 비어 있다
      spawns: { agentId: string; type: string; name: string; project: string; at: string }[]
    }
  }
}
