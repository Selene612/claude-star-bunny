import { expect, test } from 'claude-code/testing'

const band = (isWorking: boolean, surface: 'terminal' | 'desktop' | 'mobile') => ({
  plugin: 'star-bunny',
  component: 'AbovePrompt',
  surface,
  props: { hasSurvey: false, isCollapsed: false, isWorking, maxRows: 20 },
}) as const

test('工作、睡覺在每個介面都畫得出來', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  for (const surface of ['terminal', 'desktop', 'mobile'] as const) {
    const idle = await $.ui.mount(band(false, surface) as any)
    expect(await idle.find({ type: 'Text', text: /Sleeping/ })).toBeDefined()
    expect(await idle.find({ type: surface === 'terminal' ? 'Image' : 'Svg' })).toBeDefined()
    await idle.unmount()
    const busy = await $.ui.mount(band(true, surface) as any)
    expect(await busy.find({ type: 'Text', text: /Working/ })).toBeDefined()
    await busy.unmount()
  }
})

test('摸摸會害羞，收起來會消失', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  const ui = await $.ui.mount(band(false, 'desktop') as any)
  await ui.press({ key: 'pat' })
  expect(await ui.find({ type: 'Text', text: /Shy/ })).toBeDefined()
  await ui.press({ key: 'hide' })
  expect(await ui.find({ type: 'Text', text: /Shy/ })).toBeUndefined()
  await ui.unmount()
})

test('工作時顯示正在跑的指令', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({ tool: 'Bash', command: 'npm   test\n--watch' })
  await $.tool.call({ tool: 'Edit', file_path: '/a/b/app.ts', old_string: 'x', new_string: 'y' })
  const ui = await $.ui.mount(band(true, 'desktop') as any)
  expect((await ui.find({ type: 'Text', text: /npm test --watch/ }))?.text).toBe('✓ $ npm test --watch')
  expect(await ui.find({ type: 'Text', text: /Edit app\.ts/ })).toBeDefined()
  expect(await ui.find({ key: 'pat' })).toBeDefined()
  await ui.unmount()
})
