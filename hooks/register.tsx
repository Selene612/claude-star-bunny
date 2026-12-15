import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Burst, Step } from '../types'
import { ANIMS } from './assets'
import type { Anim } from './assets'

const tick = atom({ plugin: 'star-bunny', key: 'tick' } as const, 0)
const burst = atom({ plugin: 'star-bunny', key: 'burst' } as const, null as Burst)
const steps = atom({ plugin: 'star-bunny', key: 'steps' } as const, [] as Step[])
const isHidden = atom({ plugin: 'star-bunny', key: 'isHidden' } as const, false)

const PURPLE = '#9780cf'

const LABEL = { work: 'Working', sleep: 'Sleeping', happy: 'Done', shy: 'Shy' }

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

export const register: Register = on => {
  let nextId = 0

  on('prompt.submit', async ($, e, next) => {
    await update($, steps, () => [])
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const id = ++nextId
    const text = describe(e as { tool: string } & Record<string, unknown>)
    await update($, steps, list => [{ id, text, isRunning: true, isError: false }, ...list].slice(0, 3))
    const result = await next(e)
    const isError = !!(result as { isError?: boolean }).isError
    await update($, steps, list => list.map(s => (s.id === id ? { ...s, isRunning: false, isError } : s)))
    return result
  })

  on('session.start', ($, e, next) => {
    $.command.register({ name: 'bunny', description: '叫星星口袋小兔子回來' })
    $.clock.every(200, () => {
      void update($, tick, t => (t + 1) % 100000)
    })
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const now = await $.clock.now()
    await update($, burst, () => ({ mood: 'happy' as const, until: now + 8000 }))
    return next(e)
  })

  on('command.run', { command: 'bunny' }, async ($, e, next) => {
    await update($, isHidden, () => false)
    return { text: '小兔子回來了！' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await read($, isHidden))) return next(e)

    const now = await $.clock.now()
    const b = await read($, burst)
    const mood = e.props.isWorking ? 'work' : b && b.until > now ? b.mood : 'sleep'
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

    const recent = mood === 'sleep' ? [] : await read($, steps)

    return (
      <Box flexDirection="row" alignItems="flex-end" gap={1}>
        {pet}
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          <Text bold color={PURPLE}>{LABEL[mood]}</Text>
          {recent.map(s => (
            <Text dimColor={!s.isRunning} color={s.isError ? 'error' : PURPLE} wrap="truncate-end">
              {s.isRunning ? '▸ ' : s.isError ? '✗ ' : '✓ '}
              {s.text}
            </Text>
          ))}
        </Box>
        <Box flexDirection="column" alignItems="flex-end">
          <Button
            key="pat"
            label="摸摸"
            onPress={async () => {
              const t = await $.clock.now()
              await update($, burst, () => ({ mood: 'shy' as const, until: t + 5000 }))
            }}
          />
          <Button key="hide" label="收起來" onPress={() => update($, isHidden, () => true)} />
        </Box>
      </Box>
    )
  })
}
