export type View = 'office' | 'staff' | 'mailbox'

declare module 'claude-code' {
  interface PluginState {
    office: {
      view: View
      selected: string | null
      showAll: boolean
      tick: number
    }
  }
}
