import { expect, mock, test } from 'claude-code/testing'

const band = (surface: 'terminal' | 'desktop' | 'mobile') => ({
  plugin: 'star-bunny',
  component: 'AbovePrompt',
  surface,
  // isWorking 故意給 false：小兔子靠自己追蹤的狀態，不等 App 的訊號
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20 },
}) as const

const DONE = { answer: '', durationMs: 1, isAborted: false, reason: 'answer', turnId: 't' } as any

const engine = (on: any) => {
  const clock = mock.clock(on)
  on('prompt.submit', (_: unknown, e: { text: string }) => ({ text: e.text }))
  on('turn.complete', () => ({ text: '' }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'bunny' } }))
  return clock
}

test('待機 → 思考 → 工作 → 完成 → 待機 → 久了才睡', async ($, on) => {
  const clock = engine(on)
  let ui: any
  let seenWhileRunning: string | undefined
  on('tool.call', async () => {
    seenWhileRunning = (await ui.find({ type: 'Text', text: /Working/ }))?.text
    return { result: {} }
  })
  for (const surface of ['terminal', 'desktop', 'mobile'] as const) {
    seenWhileRunning = undefined
    ui = await $.ui.mount(band(surface) as any)
    await $.session.start({ cwd: '/', surface, isInteractive: true } as any)
    expect(await ui.find({ type: 'Text', text: /Waiting/ })).toBeDefined()
    expect(await ui.find({ type: surface === 'terminal' ? 'Image' : 'Svg' })).toBeDefined()

    await $.prompt.submit({ text: 'hi' } as any)
    expect(await ui.find({ type: 'Text', text: /Thinking/ })).toBeDefined()
    await $.tool.call({ tool: 'Bash', command: 'ls' })
    expect(seenWhileRunning).toBe('Working…')
    expect(await ui.find({ type: 'Text', text: /Thinking/ })).toBeDefined()

    await $.turn.complete(DONE)
    expect(await ui.find({ type: 'Text', text: /Done!/ })).toBeDefined()
    await clock.advance(8000)
    expect(await ui.find({ type: 'Text', text: /Waiting/ })).toBeDefined()
    await clock.advance(3 * 60 * 1000)
    expect(await ui.find({ type: 'Text', text: /Sleeping/ })).toBeDefined()
    await ui.unmount()
  }
})

test('摸摸會叫醒並害羞', async ($, on) => {
  const clock = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  await clock.advance(3 * 60 * 1000)
  const ui = await $.ui.mount(band('desktop') as any)
  expect(await ui.find({ type: 'Text', text: /Sleeping/ })).toBeDefined()
  await ui.press({ key: 'pat' })
  expect(await ui.find({ type: 'Text', text: /Shy/ })).toBeDefined()
  await clock.advance(5000)
  expect(await ui.find({ type: 'Text', text: /Waiting/ })).toBeDefined()
  await ui.unmount()
})

test('副標顯示最新一步', async ($, on) => {
  engine(on)
  on('tool.call', () => ({ result: {} }))
  await $.prompt.submit({ text: 'go' } as any)
  await $.tool.call({ tool: 'Edit', file_path: '/a/b/app.ts', old_string: 'x', new_string: 'y' })
  const ui = await $.ui.mount(band('desktop') as any)
  expect((await ui.find({ type: 'Text', text: /Edit app\.ts/ }))?.text).toBe('✓ Edit app.ts')
  await ui.unmount()
})

test('預設藏起 Clawd Pet 那一列', async ($, on) => {
  engine(on)
  on('command.run', () => ({ text: '' }))
  const rows = [
    { plugin: 'clawd-pet', tree: { type: 'Text', props: {}, children: ['Done!'] } },
    { plugin: 'other', tree: { type: 'Text', props: {}, children: ['keep'] } },
  ]
  const list = (await $.ui.render({
    plugin: 'star-bunny', component: 'AbovePromptList', surface: 'desktop',
    props: { rows, hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 60, scroll: { bodyRows: 10, offset: 0 }, view: {} },
  } as any)) as any
  expect(JSON.stringify(list)).not.toContain('Done!')
  expect(JSON.stringify(list)).toContain('keep')
})
