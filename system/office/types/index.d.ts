export type View = 'office' | 'staff'

declare module 'claude-code' {
  interface PluginState {
    office: {
      view: View
      selected: string | null
      tick: number
    }
  }
}
