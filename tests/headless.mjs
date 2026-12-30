// 화면 없는 브라우저(headless Edge/Chrome)로 실제 renderer를 띄워 배치를 재는 도우미.
// 창이 생기지 않고, 클릭·끌기는 브라우저 안쪽 페이지에만 전달된다(이 PC의 마우스는 움직이지 않음).
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildSync } from 'esbuild'

const SRC = process.env.GAZESCROLL_SRC ?? resolve(import.meta.dirname, '../src')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function findBrowser() {
  const roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
  return [
    process.env.GAZESCROLL_BROWSER,
    ...roots.map((r) => join(r, 'Microsoft/Edge/Application/msedge.exe')),
    ...roots.map((r) => join(r, 'Google/Chrome/Application/chrome.exe'))
  ].find((p) => p && existsSync(p))
}

const WINDOWS = Array.from({ length: 16 }, (_, i) => ({
  title: `아주 긴 창 제목이 들어가는 시험용 창 ${i} — Example Document`, className: 'X', exe: `sample-app-${i}.exe`
}))

const SETTINGS = {
  buttons: [
    { id: 'scroll-up', glyph: '▲', label: '', x: 20, y: 20, action: 'scroll-up' },
    { id: 'scroll-down', glyph: '▼', label: '', x: 20, y: 92, action: 'scroll-down' }
  ],
  dwellMs: 700, restOpacity: 0.55, btnSize: 60, btnRadius: '50%', gaugeStyle: 'fill', gaugeColor: '#38bdf8',
  btnBg: '#1e293b', btnFg: '#e2e8f0', borderWidth: 1, borderColor: '#334155', fontSize: 18, triggerMode: 'dwell',
  repeatMode: 'repeat', repeatMs: 250, scrollClicks: 3, scrollMethod: 'inject', editKey: null, quitKey: null,
  editHoldMs: 3000, attachMode: false, attachAnchor: 'r', attachAllow: ['sample-app-1.exe'], attachFilterMode: 'all'
}

// preload의 window.api 자리에 들어가는 가짜. __on = renderer가 등록한 콜백, __edit = main에 알린 편집모드 값.
function pageStub(settings, windows, area) {
  const on = {}
  const nop = () => {}
  Object.assign(window, { __on: on, __edit: [], __ignore: true })
  window.api = {
    setIgnoreMouse: (v) => { window.__ignore = v },
    setEditMode: (v) => window.__edit.push(v),
    getSettings: async () => settings, getVersion: async () => '1.3.0',
    getScreenArea: async () => area, listWindows: async () => windows,
    scroll: nop, keyPress: nop, saveButtons: nop, saveSettings: nop, openExternal: nop, toggleOverlay: nop, quit: nop
  }
  for (const n of ['SetEditMode', 'Cursor', 'CursorLost', 'ScreenArea', 'TargetRect', 'TargetNone']) {
    window.api['on' + n] = (f) => { on[n] = f }
  }
}

export async function startBrowser(exe) {
  const dir = mkdtempSync(join(tmpdir(), 'gazescroll-headless-'))
  const built = buildSync({
    entryPoints: [join(SRC, 'renderer/src/main.ts')], bundle: true, write: false, outdir: dir, format: 'iife', logLevel: 'silent'
  })
  const text = (ext) => built.outputFiles.find((f) => f.path.endsWith(ext)).text
  writeFileSync(join(dir, 'main.js'), text('.js'))
  writeFileSync(join(dir, 'style.css'), text('.css'))

  const child = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(dir, 'profile')}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-gpu', 'about:blank'
  ], { windowsHide: true, stdio: 'ignore' })
  const exited = new Promise((r) => child.once('exit', r))

  const portFile = join(dir, 'profile', 'DevToolsActivePort')
  let port = ''
  for (let i = 0; i < 200 && !port; i++) {
    await sleep(100)
    if (existsSync(portFile)) port = readFileSync(portFile, 'utf-8').split('\n')[0]
  }
  if (!port) { child.kill(); throw new Error('화면 없는 브라우저가 시작되지 않음') }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((r, e) => { ws.onopen = r; ws.onerror = e })
  let id = 0
  const waiting = new Map()
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (!waiting.has(m.id)) return
    const { ok, fail } = waiting.get(m.id)
    waiting.delete(m.id)
    m.error ? fail(new Error(m.error.message)) : ok(m.result)
  }
  const send = (method, params = {}) => new Promise((ok, fail) => {
    waiting.set(++id, { ok, fail })
    ws.send(JSON.stringify({ id, method, params }))
  })
  const run = async (fn, ...args) => {
    const r = await send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true
    })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 })

  return {
    run, send,
    // workH = 작업 표시줄(48px)을 뺀 높이. 오버레이는 실제 앱처럼 화면 전체를 덮는다.
    async open({ workH, width = 1024, lang = 'ko' }) {
      const area = { w: width, h: workH + 48, work: { x: 0, y: 0, w: width, h: workH } }
      await send('Emulation.setDeviceMetricsOverride', { width, height: area.h, deviceScaleFactor: 1, mobile: false })
      const file = join(dir, 'index.html')
      writeFileSync(file, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css">
<body><div class="overlay" id="overlay"></div>
<script>(${pageStub})(${JSON.stringify({ ...SETTINGS, lang })}, ${JSON.stringify(WINDOWS)}, ${JSON.stringify(area)})</script>
<script src="main.js"></script>`)
      const query = `?${++id}`
      await send('Page.navigate', { url: pathToFileURL(file) + query })
      for (let i = 0; i < 100; i++) {
        // 버튼까지 그려져야 설정을 다 읽은 것이다.
        if (await run((q) => location.search === q && !!document.querySelector('.quit-key'), query).catch(() => false)) break
        await sleep(20)
      }
      await run(async () => {
        window.__on.SetEditMode(true)
        await new Promise((r) => setTimeout(r, 30))
      })
    },
    async click(x, y) {
      await mouse('mouseMoved', x, y, 0)
      await mouse('mousePressed', x, y, 1)
      await mouse('mouseReleased', x, y, 0)
    },
    async drag(from, to) {
      await mouse('mouseMoved', from.x, from.y, 0)
      await mouse('mousePressed', from.x, from.y, 1)
      await mouse('mouseMoved', (from.x + to.x) / 2, (from.y + to.y) / 2, 1)
      await mouse('mouseMoved', to.x, to.y, 1)
      await mouse('mouseReleased', to.x, to.y, 0)
    },
    async close() {
      await send('Browser.close').catch(() => {})
      ws.close()
      await Promise.race([exited, sleep(5000).then(() => child.kill())])
      rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 })
    }
  }
}
