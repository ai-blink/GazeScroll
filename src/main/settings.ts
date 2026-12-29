import { app } from 'electron'
import { join } from 'path'
import { readFileSync, existsSync, mkdirSync, renameSync } from 'fs'
import { resolveDefaultLang, type Lang } from '../shared/i18n'
import { defaultStack, type Area } from '../shared/layout'
import { sanitizeSettings, writeFileAtomic } from './settings-core'

export interface ButtonConfig {
  id: string
  glyph: string
  label: string
  x: number
  y: number
  action: 'scroll-up' | 'scroll-down' | 'key'
  vk?: number
  scan?: number
  scanMode?: boolean
}

export interface Settings {
  buttons: ButtonConfig[]
  dwellMs: number
  restOpacity: number
  hoverOpacity: number
  btnSize: number
  btnRadius: string        // 버튼 모양: 원형('50%')/둥근('16px')/각짐('6px')
  gaugeStyle: 'fill' | 'fill-lr' | 'circular' | 'expand'  // dwell 게이지 형태:
  // fill=채움(아래→위) / fill-lr=채움(왼→오) / circular=원형 링(도넛 스윕) / expand=확산(가운데 작은 점→커지며 채움)
  gaugeColor: string       // 게이지(dwell 충전) 색
  btnBg: string            // 버튼 배경색
  btnFg: string            // 버튼 텍스트/글리프 색
  borderWidth: number      // 테두리 굵기(px)
  borderColor: string      // 테두리 색
  fontSize: number
  triggerMode: 'dwell' | 'click'   // 작동 방식: 응시 게이지 / 실제 클릭
  repeatMode: 'single' | 'repeat'  // 활성화 모드: 단발 / 반복(뗄 때까지)
  repeatMs: number
  scrollClicks: number
  scrollMethod: 'inject' | 'post' | 'child'  // 스크롤 방식(기본 inject):
  // inject=SendInput 실제 물리휠(기본 — 부착이 버튼을 대상 창 위에 유지→앱 안 가리고 다 됨) / post=top-level PostMessage(크롬 등) / child=자식 컨트롤 PostMessage(메모장 등 클래식)
  editKey: { x: number; y: number } | null  // 🔑 편집키 위치(null=기본 좌하단)
  quitKey: { x: number; y: number } | null  // ⏻ 전원 버튼 위치(null=기본 우하단)
  editHoldMs: number  // 🔑 편집 진입까지 길게 누름/응시 시간
  attachMode: boolean  // 붙이기: 스크롤 버튼이 대상 창을 자동 추종(창 이동/리사이즈 따라감)
  attachAnchor: 'tl' | 't' | 'tr' | 'l' | 'r' | 'bl' | 'b' | 'br'  // 붙는 위치(대상 창 기준 8분할)
  attachAllow: string[]  // 창 필터 목록(exe명, 소문자). 비어 있으면 전체 허용(기본)
  attachFilterMode: 'all' | 'allow' | 'block'  // 필터 방식: all=전체 창 추종 / allow=목록 창에서만 / block=목록 창만 제외
  globalHotkey: string
  showOverlay: boolean
  lang: Lang  // UI 언어(ko/en/ja/zh-CN/zh-TW/hi/es). 최초 실행 시 OS 로케일로 자동 감지, 이후 저장된 값 유지.
}

// work = 작업 표시줄을 뺀 영역(오버레이 기준)
function computeDefaultButtons(work: Area): ButtonConfig[] {
  const [up, down] = defaultStack(2, DEFAULT_SETTINGS.btnSize, work)
  return [
    { id: 'scroll-up', glyph: '▲', label: '스크롤↑', ...up, action: 'scroll-up' },
    { id: 'scroll-down', glyph: '▼', label: '스크롤↓', ...down, action: 'scroll-down' }
  ]
}

const DEFAULT_SETTINGS: Settings = {
  buttons: [
    { id: 'scroll-up', glyph: '▲', label: '스크롤↑', x: 960, y: 888, action: 'scroll-up' },
    { id: 'scroll-down', glyph: '▼', label: '스크롤↓', x: 960, y: 960, action: 'scroll-down' }
  ],
  dwellMs: 700,
  restOpacity: 0.55,
  hoverOpacity: 1.0,
  btnSize: 60,
  btnRadius: '50%',
  gaugeStyle: 'fill',
  gaugeColor: '#38bdf8',
  btnBg: '#1e293b',
  btnFg: '#e2e8f0',
  borderWidth: 1,
  borderColor: '#334155',
  fontSize: 18,
  triggerMode: 'dwell',
  repeatMode: 'repeat',
  repeatMs: 250,
  scrollClicks: 3,
  scrollMethod: 'inject',   // 기본=실제 물리휠(부착이 버튼을 대상 창 위에 유지 → 앱 안 가리고 다 됨). auto/post/child는 폴백으로 선택 가능
  editKey: null,
  quitKey: null,
  editHoldMs: 3000,
  attachMode: false,
  attachAnchor: 'r',
  attachAllow: [],
  attachFilterMode: 'all',
  globalHotkey: 'Alt+F12',
  showOverlay: true,
  lang: 'ko'
}

function getSettingsPath(): string {
  const dir = join(app.getPath('userData'), 'gazescroll')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return join(dir, 'settings.json')
}

export function loadSettings(work: Area): Settings {
  const defaults: Settings = {
    ...DEFAULT_SETTINGS,
    buttons: computeDefaultButtons(work),
    lang: resolveDefaultLang(app.getLocale())
  }
  try {
    const p = getSettingsPath()
    if (!existsSync(p)) return defaults
    const text = readFileSync(p, 'utf-8')
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch (e) {
      // 깨진 파일은 다음 저장에 덮이지 않게 옆에 남긴다.
      console.error('settings.json 해석 실패 — settings.broken.json으로 보관:', e)
      renameSync(p, p.replace(/\.json$/, '.broken.json'))
      return defaults
    }
    // 언어 키가 없는 예전 파일은 지금까지처럼 한국어를 유지한다.
    return sanitizeSettings(raw, { ...defaults, lang: DEFAULT_SETTINGS.lang })
  } catch (e) {
    console.error('loadSettings error:', e)
    return defaults
  }
}

// 화면에서 받은 값 검증. 잘못된 항목은 현재 설정을 유지한다.
export function mergeSettings(current: Settings, patch: unknown): Settings {
  return typeof patch === 'object' && patch !== null ? sanitizeSettings({ ...current, ...patch }, current) : current
}

// 슬라이더를 끄는 동안 매번 디스크에 쓰지 않도록 잠깐 모았다가 저장한다.
const SAVE_DELAY_MS = 300
let saveTimer: ReturnType<typeof setTimeout> | null = null
let pendingText: string | null = null

export function saveSettings(s: Settings): void {
  pendingText = JSON.stringify(s, null, 2)
  if (!saveTimer) saveTimer = setTimeout(flushSettings, SAVE_DELAY_MS)
}

// 미뤄 둔 저장을 바로 쓴다(종료·로그오프 때도 호출).
export function flushSettings(): void {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
  if (pendingText === null) return
  const text = pendingText
  pendingText = null
  try {
    writeFileAtomic(getSettingsPath(), text)
  } catch (e) {
    console.error('saveSettings error:', e)
  }
}
