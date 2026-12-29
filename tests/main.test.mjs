import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeWindow, startMain } from './helpers.mjs'

const chrome = () => makeWindow(10, 'chrome.exe', 'Chrome_WidgetWin_1', [100, 100, 1100, 900])
const notepad = () => makeWindow(20, 'notepad.exe', 'Notepad', [50, 60, 650, 660])

async function run(t, options) {
  const m = await startMain(options)
  t.after(() => m.close())
  return m
}

test('이미 실행 중이면 두 번째 실행은 창을 만들지 않고 끝난다', async (t) => {
  const m = await run(t, { lock: false })
  assert.equal(m.world.windows, 0)
  assert.equal(m.world.quits, 1)
})

test('다시 실행하면 숨겨 둔 기존 오버레이를 보여 준다', async (t) => {
  const m = await run(t)
  m.world.shortcuts['Alt+F12']()
  const before = m.world.shows
  m.app.emit('second-instance')
  assert.equal(m.world.shows, before + 1)
  m.tick()
  assert.ok(m.last('cursor'), '표시된 뒤 커서 신호가 다시 간다')
})

test('편집모드에서 붙이기를 켜면 편집을 마친 뒤 창 위치를 다시 보낸다', async (t) => {
  const m = await run(t)
  m.world.foreground = chrome()
  m.tick()
  m.send('set-edit-mode', true)
  m.world.foreground = m.overlayWindow
  m.send('save-settings', { attachMode: true })
  m.tick()
  const during = m.count('target-rect')
  m.send('set-edit-mode', false)
  m.tick()
  assert.equal(m.count('target-rect'), during + 1)
  assert.deepEqual(m.last('target-rect'), ['target-rect', 100, 100, 1000, 800])
  m.tick()
  assert.equal(m.count('target-rect'), during + 1, '창이 그대로면 되풀이해 보내지 않는다')
})

test('쓰던 창을 차단하면 그 창을 더는 따라가지 않는다', async (t) => {
  const m = await run(t, { settings: { attachMode: true, scrollMethod: 'post' } })
  m.world.foreground = chrome()
  m.tick()
  m.send('save-settings', { attachFilterMode: 'block', attachAllow: ['chrome.exe'] })
  m.world.messages.length = 0
  m.tick()
  assert.equal(m.count('target-rect'), 0)
  assert.equal(m.count('target-none'), 1)
  m.send('scroll', 'down', 0, 0)
  assert.deepEqual(m.world.sent, [])
})

for (const [mode, under, expected] of [
  ['block', 'chrome', 0], ['block', 'notepad', 1], ['allow', 'chrome', 1], ['allow', 'notepad', 0], ['all', 'chrome', 1]
]) {
  test(`실제 물리휠도 창 필터를 따른다: ${mode} · 커서 아래 ${under}`, async (t) => {
    const m = await run(t, { settings: { scrollMethod: 'inject', attachFilterMode: mode, attachAllow: ['chrome.exe'] } })
    m.world.foreground = m.world.under = under === 'chrome' ? chrome() : notepad()
    m.tick()
    m.send('scroll', 'down', 0, 0)
    assert.equal(m.world.sent.length, expected)
  })
}

test('작업 표시줄·바탕화면이 앞에 와도 직전 창이 대상이다', async (t) => {
  const m = await run(t, { settings: { scrollMethod: 'post' } })
  m.world.foreground = chrome()
  m.tick()
  for (const cls of ['Shell_TrayWnd', 'Progman', 'WorkerW']) {
    m.world.foreground = makeWindow(30, 'explorer.exe', cls)
    m.tick()
    m.send('scroll', 'down', 0, 0)
  }
  assert.deepEqual(m.world.sent, [['post', 'chrome.exe'], ['post', 'chrome.exe'], ['post', 'chrome.exe']])
})

test('처음부터 작업 표시줄만 앞에 있으면 아무 데도 보내지 않는다', async (t) => {
  const m = await run(t, { settings: { scrollMethod: 'post' } })
  m.world.foreground = makeWindow(30, 'explorer.exe', 'Shell_TrayWnd')
  m.tick()
  m.send('scroll', 'down', 0, 0)
  assert.deepEqual(m.world.sent, [])
})

test('따라가던 창이 최소화되면 대상 없음으로 알린다', async (t) => {
  const m = await run(t, { settings: { attachMode: true } })
  const w = m.world.foreground = chrome()
  m.tick()
  w.iconic = true
  w.rect = [-32000, -32000, -31840, -31972]
  m.world.messages.length = 0
  m.tick()
  assert.equal(m.count('target-rect'), 0)
  assert.equal(m.count('target-none'), 1)
})

test('숨기면 반복을 멈추게 알리고, 숨긴 동안의 스크롤 요청은 버린다', async (t) => {
  const m = await run(t)
  m.world.foreground = m.world.under = chrome()
  m.tick()
  m.world.shortcuts['Alt+F12']()
  assert.equal(m.count('cursor-lost'), 1)
  m.send('scroll', 'down', 0, 0)
  assert.deepEqual(m.world.sent, [])
})

test('화면 잠금으로 커서를 못 읽으면 한 번 알리고, 돌아오면 다시 동작한다', async (t) => {
  const m = await run(t)
  m.world.foreground = m.world.under = chrome()
  m.tick()
  m.world.cursor = null
  m.tick(); m.tick()
  assert.equal(m.count('cursor-lost'), 1)
  m.send('scroll', 'down', 0, 0)
  assert.equal(m.world.sent.length, 0)
  m.world.cursor = { x: 1, y: 1 }
  m.tick()
  m.send('scroll', 'down', 0, 0)
  assert.equal(m.world.sent.length, 1)
})

test('폴링 사이에 끝난 짧은 클릭도 renderer에 전한다', async (t) => {
  const m = await run(t)
  m.world.mouse = 1  // 지금은 떼어져 있지만 지난 호출 뒤 눌린 적이 있음
  m.tick()
  assert.deepEqual(m.last('cursor').slice(3), [false, true])
  m.tick()
  assert.deepEqual(m.last('cursor').slice(3), [false, false])
})

test('해상도가 바뀌면 오버레이 크기를 맞추고 새 화면 영역을 알린다', async (t) => {
  const m = await run(t)
  m.world.display = { bounds: { x: 0, y: 0, width: 1280, height: 720 }, workArea: { x: 0, y: 0, width: 1280, height: 672 } }
  m.screen.emit('display-metrics-changed')
  assert.deepEqual(m.world.bounds, m.world.display.bounds)
  assert.deepEqual(m.last('screen-area')?.[1], { w: 1280, h: 720, work: { x: 0, y: 0, w: 1280, h: 672 } })
})

test('깨진 설정 파일은 옆에 보관하고 기본값으로 시작한다', async (t) => {
  const m = await run(t, { settingsText: '{"buttons": [' })
  assert.equal(m.invoke('get-settings').buttons.length, 2)
  assert.equal(m.invoke('get-settings').lang, 'en')
  assert.equal(readFileSync(join(m.dir, 'gazescroll', 'settings.broken.json'), 'utf-8'), '{"buttons": [')
})

test('여러 번 바꿔도 종료할 때 마지막 값이 저장된다', async (t) => {
  const m = await run(t)
  for (let v = 300; v <= 900; v += 50) m.send('save-settings', { dwellMs: v })
  m.app.emit('before-quit')
  assert.equal(JSON.parse(readFileSync(m.settingsPath, 'utf-8')).dwellMs, 900)
  assert.equal(existsSync(m.settingsPath + '.tmp'), false)
})

test('화면에서 온 잘못된 값은 현재 설정을 바꾸지 않는다', async (t) => {
  const m = await run(t, { settings: { dwellMs: 500 } })
  m.send('save-settings', { dwellMs: 'x', attachAllow: null, buttons: null })
  const s = m.invoke('get-settings')
  assert.equal(s.dwellMs, 500)
  assert.deepEqual(s.attachAllow, [])
  assert.equal(s.buttons.length, 2)
})
