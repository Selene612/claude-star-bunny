import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Burst, Step, Turn } from '../types'
import { ANIMS } from './assets'
import type { Anim } from './assets'

const tick = atom({ plugin: 'star-bunny', key: 'tick' } as const, 0)
const burst = atom({ plugin: 'star-bunny', key: 'burst' } as const, null as Burst)
const steps = atom({ plugin: 'star-bunny', key: 'steps' } as const, [] as Step[])
const last = atom({ plugin: 'star-bunny', key: 'last' } as const, null as Turn)
const isBusy = atom({ plugin: 'star-bunny', key: 'isBusy' } as const, false)
const isDozing = atom({ plugin: 'star-bunny', key: 'isDozing' } as const, false)
const showClawd = atom({ plugin: 'star-bunny', key: 'showClawd' } as const, false)
const isHidden = atom({ plugin: 'star-bunny', key: 'isHidden' } as const, false)

const PURPLE = '#9780cf'

const LABEL = {
  idle: 'Waiting',
  think: 'Thinking…',
  work: 'Working…',
  sleep: 'Sleeping',
  happy: 'Done!',
  shy: 'Shy',
}

// 終端機沒有 SVG：照每格的時間挑出現在該顯示的 PNG
const frameAt = (anim: Anim, now: number) => {
  const total = anim.frames.reduce((s, f) => s + f[1], 0)
  let t = now % total
  for (const f of anim.frames) {
    if (t < f[1]) return f[0]
    t -= f[1]
  }
  return anim.frames[0]?.[0] ?? ''
}

// 把一次工具呼叫寫成一行：指令、檔名或搜尋字
function describe(e: { tool: string } & Record<string, unknown>) {
  const str = (k: string) => (typeof e[k] === 'string' ? (e[k] as string) : '')
  const base = (p: string) => p.split('/').pop() ?? p
  const oneLine = (t: string) => t.replace(/\s+/g, ' ').trim()
  switch (e.tool) {
    case 'Bash':
      return `$ ${oneLine(str('command'))}`
    case 'Read':
    case 'Edit':
    case 'Write':
    case 'NotebookEdit':
      return `${e.tool} ${base(str('file_path') || str('notebook_path'))}`
    case 'Grep':
    case 'Glob':
      return `${e.tool} ${oneLine(str('pattern'))}`
    case 'WebSearch':
      return `Search ${oneLine(str('query'))}`
    case 'Agent':
      return `Agent ${oneLine(str('description'))}`
    default:
      return e.tool.startsWith('mcp__') ? e.tool.split('__').slice(1).join(' ') : e.tool
  }
}

// 「完成／害羞」只維持一下子：時間到就自己清掉，畫面馬上換回去
async function flash($: EngineInterface, mood: 'happy' | 'shy', ms: number) {
  const until = (await $.clock.now()) + ms
  await update($, burst, () => ({ mood, until }))
  $.clock.after(ms, () => {
    void update($, burst, b => (b && b.until <= until ? null : b))
  })
}

// 待機多久才睡著
const DOZE_MS = 3 * 60 * 1000
let wakeGen = 0

// 醒來，並在 DOZE_MS 沒動靜後睡著
async function wake($: EngineInterface) {
  const gen = ++wakeGen
  await update($, isDozing, () => false)
  $.clock.after(DOZE_MS, () => {
    if (gen === wakeGen) void update($, isDozing, () => true)
  })
}

export const register: Register = on => {
  let nextId = 0
  let startedAt = 0
  let tools = 0

  on('prompt.submit', async ($, e, next) => {
    startedAt = await $.clock.now()
    tools = 0
    await update($, isBusy, () => true)
    await wake($)
    await update($, steps, () => [])
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const id = ++nextId
    tools += 1
    const text = describe(e as { tool: string } & Record<string, unknown>)
    await update($, steps, list => [{ id, text, isRunning: true, isError: false }, ...list].slice(0, 3))
    const result = await next(e)
    const isError = !!(result as { isError?: boolean }).isError
    await update($, steps, list => list.map(s => (s.id === id ? { ...s, isRunning: false, isError } : s)))
    return result
  })

  on('session.start', ($, e, next) => {
    $.command.register({ name: 'bunny', description: '叫星星口袋小兔子回來' })
    $.command.register({ name: 'clawd', description: '顯示或藏起 Clawd Pet 的橘色小傢伙' })
    void wake($)
    $.clock.every(200, () => {
      void update($, tick, t => (t + 1) % 100000)
    })
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (!e.agentId) {
      await update($, isBusy, () => true)
      await wake($)
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId) return next(e) // 子代理做完不算
    await update($, isBusy, () => false)
    await wake($)
    const now = await $.clock.now()
    const turn = { seconds: startedAt ? Math.round((now - startedAt) / 1000) : 0, tools }
    await update($, last, () => turn)
    await flash($, 'happy', 8000)
    return next(e)
  })

  on('command.run', { command: 'bunny' }, async ($, e, next) => {
    await update($, isHidden, () => false)
    return { text: '小兔子回來了！' }
  })

  on('command.run', { command: 'clawd' }, async ($, e, next) => {
    const shown = await update($, showClawd, v => !v)
    return { text: shown ? '橘色小傢伙回來了' : '橘色小傢伙藏起來了' }
  })

  // 輸入框上方只留小兔子：把 Clawd Pet 那一列拿掉（/clawd 切換）
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    if (await read($, showClawd)) return next(e)
    const rows = e.props.rows.filter(r => !/clawd/i.test(r.plugin) && !r.plugin.startsWith('49c91fcb-'))
    return next({ ...e, props: { ...e.props, rows } })
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await read($, isHidden))) return next(e)

    const now = await $.clock.now()
    const busy = await read($, isBusy)
    const list = await read($, steps)
    const b = await read($, burst)
    // 工作中：有工具在跑；思考中：忙但沒在跑工具；平常：待機，久了才睡
    const mood = busy
      ? list.some(s => s.isRunning) ? 'work' : 'think'
      : b && b.until > now ? b.mood
      : (await read($, isDozing)) ? 'sleep' : 'idle'
    const anim = ANIMS[mood]
    const { Box, Text, Button } = $.ui.resolve(e)

    let pet
    if (e.surface === 'terminal') {
      await read($, tick) // 終端機沒有 SVG：逐格換 PNG
      const { Image } = $.ui.resolve(e)
      pet = <Image key="pet" source={{ png: frameAt(anim, now) }} columns={20} rows={7} alt={LABEL[mood]} />
    } else if (e.surface === 'desktop' || e.surface === 'mobile') {
      const { Svg } = $.ui.resolve(e)
      pet = <Svg source={anim.svg} alt={LABEL[mood]} width={120} height={84} isInteractive />
    }

    // 副標：工作時是最新一步，完成時是花了幾秒、用了幾個工具
    let sub: { text: string; isError: boolean } | null = null
    if (mood === 'work' || mood === 'think') {
      const s = list.find(s => s.isRunning) ?? list[0]
      if (s) sub = { text: `${s.isRunning ? '▸' : s.isError ? '✗' : '✓'} ${s.text}`, isError: s.isError }
    } else if (mood === 'happy') {
      const t = await read($, last)
      if (t) sub = { text: `${t.seconds}s · ${t.tools} tools`, isError: false }
    }

    return (
      <Box flexDirection="row" alignItems="center" gap={1}>
        {pet}
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          <Text bold color={PURPLE}>{LABEL[mood]}</Text>
          {sub && (
            <Text dimColor color={sub.isError ? 'error' : undefined} wrap="truncate-end">
              {sub.text}
            </Text>
          )}
        </Box>
        <Button
          key="pat"
          label="摸摸"
          onPress={async () => {
            await wake($)
            await flash($, 'shy', 5000)
          }}
        />
      </Box>
    )
  })
}
