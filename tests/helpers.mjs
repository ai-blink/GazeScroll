// 시험용 도우미. TypeScript 원본을 esbuild(vite에 딸려 옴)로 묶어 메모리에서 불러온다.
// 창·마우스·실제 Windows 함수는 쓰지 않는다: electron과 koffi를 가짜로 바꿔 끼운다.
import { buildSync } from 'esbuild'
import { createRequire } from 'node:module'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { EventEmitter } from 'node:events'

const nodeRequire = createRequire(import.meta.url)
// GAZESCROLL_SRC로 다른 원본(예: 고치기 전 폴더)을 같은 시험으로 돌려 볼 수 있다.
const SRC = process.env.GAZESCROLL_SRC ?? resolve(import.meta.dirname, '../src')

export function loadModule(entry, { stubs = {}, globals = {} } = {}) {
  const { outputFiles } = buildSync({
    entryPoints: [join(SRC, entry)], bundle: true, write: false,
    platform: 'node', format: 'cjs', external: ['electron', 'koffi'], logLevel: 'silent'
  })
  const module = { exports: {} }
  const names = Object.keys(globals)
  const run = new Function('require', 'module', 'exports', '__dirname', ...names, outputFiles[0].text)
  run((id) => stubs[id] ?? nodeRequire(id), module, module.exports, SRC, ...names.map((n) => globals[n]))
  return module.exports
}

// 가짜 창: { addr, exe, cls, rect, iconic, closed }
export function makeWindow(addr, exe, cls = 'Window', rect = [0, 0, 1000, 800]) {
  return { addr, exe, cls, rect, iconic: false, closed: false }
}

function fakeKoffi(world) {
  const writeText = (buf, text) => { buf.write(text, 0, 'utf16le'); return text.length }
  const api = {
    GetForegroundWindow: () => world.foreground,
    GetWindowRect: (h, r) => { [r.left, r.top, r.right, r.bottom] = h.rect; return true },
    PostMessageW: (h) => { world.sent.push(['post', h.exe]); return true },
    SendInput: () => { world.sent.push(['wheel', world.under?.exe]); return 1 },
    ScreenToClient: () => true,
    ChildWindowFromPointEx: () => null,
    GetClassNameW: (h, buf) => writeText(buf, h.cls),
    GetCursorPos: (p) => { if (!world.cursor) return false; Object.assign(p, world.cursor); return true },
    GetAsyncKeyState: () => { const v = world.mouse; world.mouse &= ~1; return v },
    IsWindow: (h) => !h.closed,
    IsIconic: (h) => h.iconic,
    WindowFromPoint: () => world.under,
    GetAncestor: (h) => h,
    EnumWindows: () => true,
    IsWindowVisible: () => true,
    GetWindowTextW: () => 0,
    GetWindowThreadProcessId: (h, box) => { box[0] = h.addr; world.pids.set(h.addr, h); return 1 },
    OpenProcess: (_a, _i, pid) => world.pids.get(pid),
    CloseHandle: () => true,
    QueryFullProcessImageNameW: (h, _f, buf, size) => { size[0] = writeText(buf, 'C:\\app\\' + h.exe); return true }
  }
  return {
    load: () => ({ func: (name) => api[name] }),
    struct: () => ({}), pointer: () => ({}), out: () => ({}), inout: () => ({}), proto: () => ({}),
    register: (f) => f, unregister: () => {},
    address: (h) => BigInt(h.addr)
  }
}

// main/index.ts를 가짜 환경에서 시작한다. tick()은 50ms 폴링 한 번에 해당한다.
export async function startMain({ settings, settingsText, lock = true, display } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gazescroll-test-'))
  mkdirSync(join(dir, 'gazescroll'))
  const settingsPath = join(dir, 'gazescroll', 'settings.json')
  if (settings) writeFileSync(settingsPath, JSON.stringify(settings))
  if (settingsText !== undefined) writeFileSync(settingsPath, settingsText)

  const overlayWindow = makeWindow(1, 'gazescroll.exe')
  const world = {
    foreground: null, under: null, cursor: { x: 5, y: 5 }, mouse: 0, sent: [], pids: new Map(),
    messages: [], bounds: null, windows: 0, shows: 0, quits: 0, ticks: [], shortcuts: {},
    display: display ?? { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }
  }
  const ipc = new EventEmitter()
  const handlers = {}
  class BrowserWindow extends EventEmitter {
    constructor(o) { super(); world.windows++; world.overlay = this; world.bounds = { x: o.x, y: o.y, width: o.width, height: o.height } }
    webContents = Object.assign(new EventEmitter(), {
      send: (...m) => world.messages.push(m), isDestroyed: () => false
    })
    isDestroyed() { return false }
    getBounds() { return world.bounds }
    setBounds(b) { world.bounds = { ...b } }
    loadFile() { return Promise.resolve() }
    getNativeWindowHandle() { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(overlayWindow.addr)); return b }
    show() { world.shows++ }
    showInactive() { world.shows++ }
    hide() {}
    moveTop() {}
    focus() {}
    setFocusable() {}
    setAlwaysOnTop() {}
    setIgnoreMouseEvents() {}
  }
  const app = Object.assign(new EventEmitter(), {
    requestSingleInstanceLock: () => lock,
    whenReady: () => Promise.resolve(), isReady: () => lock,
    getPath: () => dir, getLocale: () => 'en-US', getVersion: () => '0',
    quit: () => { world.quits++ }
  })
  const screen = Object.assign(new EventEmitter(), {
    getPrimaryDisplay: () => world.display, screenToDipPoint: (p) => p
  })
  class Tray extends EventEmitter { setToolTip() {} setContextMenu() {} }
  const electron = {
    app, BrowserWindow, screen, Tray,
    ipcMain: { on: (c, f) => ipc.on(c, f), handle: (c, f) => { handlers[c] = f } },
    Menu: { buildFromTemplate: (x) => x }, nativeImage: { createFromDataURL: () => ({}) },
    globalShortcut: { register: (k, f) => { world.shortcuts[k] = f }, unregisterAll() {} }, shell: {}
  }
  loadModule('main/index.ts', {
    stubs: { electron, koffi: fakeKoffi(world) },
    globals: { setInterval: (f) => { world.ticks.push(f); return 1 }, clearInterval: () => {} }
  })
  await new Promise((r) => setImmediate(r))
  return {
    world, app, screen, overlayWindow, settingsPath, dir,
    tick: () => world.ticks.forEach((f) => f()),
    send: (channel, ...args) => ipc.emit(channel, {}, ...args),
    invoke: (channel) => handlers[channel]?.(),
    count: (channel) => world.messages.filter((m) => m[0] === channel).length,
    last: (channel) => world.messages.filter((m) => m[0] === channel).at(-1),
    // 미뤄 둔 저장까지 마친 뒤 임시 폴더를 지운다.
    close: () => { app.emit('before-quit'); rmSync(dir, { recursive: true, force: true }) }
  }
}
