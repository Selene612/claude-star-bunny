export type Mood = 'happy' | 'shy'
export type Burst = { mood: Mood; until: number } | null
export type Turn = { seconds: number; tools: number } | null
export type Step = { id: number; text: string; isRunning: boolean; isError: boolean }

declare module 'claude-code' {
  interface PluginState {
    'star-bunny': { tick: number; burst: Burst; isHidden: boolean; steps: Step[]; last: Turn; isBusy: boolean; isDozing: boolean; showClawd: boolean }
  }
}
