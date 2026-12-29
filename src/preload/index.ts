import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  setIgnoreMouse: (ignore: boolean) =>
    ipcRenderer.send('set-ignore-mouse', ignore),

  scroll: (dir: 'up' | 'down', screenX: number, screenY: number) =>
    ipcRenderer.send('scroll', dir, screenX, screenY),

  keyPress: (vk: number, scan: number, scanMode: boolean) =>
    ipcRenderer.send('key-press', vk, scan, scanMode),

  saveButtons: (buttons: unknown[]) =>
    ipcRenderer.send('save-buttons', buttons),

  getSettings: (): Promise<unknown> =>
    ipcRenderer.invoke('get-settings'),

  getVersion: (): Promise<string> =>
    ipcRenderer.invoke('get-version'),

  openExternal: (url: string) =>
    ipcRenderer.send('open-external', url),

  // 붙일 창 허용 목록 UI: 현재 보이는 창 목록(제목·클래스·exe명)
  listWindows: (): Promise<Array<{ title: string; className: string; exe: string }>> =>
    ipcRenderer.invoke('list-windows'),

  saveSettings: (settings: unknown) =>
    ipcRenderer.send('save-settings', settings),

  toggleOverlay: () =>
    ipcRenderer.send('toggle-overlay'),

  setEditMode: (enabled: boolean) =>
    ipcRenderer.send('set-edit-mode', enabled),

  onSetEditMode: (callback: (enabled: boolean) => void) =>
    ipcRenderer.on('set-edit-mode', (_e, enabled) => callback(enabled)),

  // pressed=지금 눌림, clicked=지난 폴링 뒤 눌린 적 있음(짧은 클릭)
  onCursor: (callback: (x: number, y: number, pressed: boolean, clicked: boolean) => void) =>
    ipcRenderer.on('cursor', (_e, x, y, pressed, clicked) => callback(x, y, pressed, clicked)),

  // 숨김·화면 잠금으로 커서 신호가 끊김
  onCursorLost: (callback: () => void) =>
    ipcRenderer.on('cursor-lost', () => callback()),

  // 주 모니터 크기·작업 영역(처음 한 번 조회 + 바뀔 때 알림)
  getScreenArea: (): Promise<unknown> =>
    ipcRenderer.invoke('get-screen-area'),

  onScreenArea: (callback: (area: unknown) => void) =>
    ipcRenderer.on('screen-area', (_e, area) => callback(area)),

  // 붙이기 모드: 대상 창 사각형(오버레이 기준 CSS px)
  onTargetRect: (callback: (x: number, y: number, w: number, h: number) => void) =>
    ipcRenderer.on('target-rect', (_e, x, y, w, h) => callback(x, y, w, h)),

  // 붙이기 모드: 따라갈 창이 없음
  onTargetNone: (callback: () => void) =>
    ipcRenderer.on('target-none', () => callback()),

  quit: () => ipcRenderer.send('quit'),
})
