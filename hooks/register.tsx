import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Burst } from '../types'
import { ANIMS } from './assets'
import type { Anim } from './assets'

const tick = atom({ plugin: 'star-bunny', key: 'tick' } as const, 0)
const burst = atom({ plugin: 'star-bunny', key: 'burst' } as const, null as Burst)
const isHidden = atom({ plugin: 'star-bunny', key: 'isHidden' } as const, false)

const LABEL = { work: '小兔在燒腦中…', sleep: '小兔抱著星球睡著了', happy: '做完了！小兔好開心', shy: '被摸摸，害羞了～' }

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

export const register: Register = on => {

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

    return (
      <Box flexDirection="row" alignItems="flex-end">
        {pet}
        <Box flexDirection="column">
          <Text dimColor>{LABEL[mood]}</Text>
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
