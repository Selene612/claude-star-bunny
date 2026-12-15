export type Mood = 'happy' | 'shy'
export type Burst = { mood: Mood; until: number } | null

declare module 'claude-code' {
  interface PluginState {
    'star-bunny': { tick: number; burst: Burst; isHidden: boolean }
  }
}
