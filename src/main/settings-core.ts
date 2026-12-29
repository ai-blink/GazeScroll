// 설정 값 검증과 안전한 파일 쓰기(electron 의존 없음 — 단위 시험 대상).
import { openSync, writeSync, fsyncSync, closeSync, renameSync, writeFileSync } from 'fs'
import { LANGS } from '../shared/i18n'
import type { ButtonConfig, Settings } from './settings'

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

// 손으로 고친 값도 살리도록 화면의 슬라이더보다 넓게 허용한다. 벗어나면 가장 가까운 값.
const NUMBER_RANGE = {
  dwellMs: [100, 10000],
  restOpacity: [0.05, 1],
  hoverOpacity: [0.05, 1],
  btnSize: [20, 300],
  borderWidth: [0, 20],
  fontSize: [6, 72],
  repeatMs: [30, 10000],
  scrollClicks: [1, 100],
  editHoldMs: [500, 20000]
} as const

const CHOICES = {
  gaugeStyle: ['fill', 'fill-lr', 'circular', 'expand'],
  triggerMode: ['dwell', 'click'],
  repeatMode: ['single', 'repeat'],
  scrollMethod: ['inject', 'post', 'child'],
  attachAnchor: ['tl', 't', 'tr', 'l', 'r', 'bl', 'b', 'br'],
  attachFilterMode: ['all', 'allow', 'block'],
  lang: LANGS.map((l) => l.code as string)
}

function toPoint(v: unknown): { x: number; y: number } | null {
  return isObject(v) && Number.isFinite(v.x) && Number.isFinite(v.y)
    ? { x: v.x as number, y: v.y as number } : null
}

function toButtons(v: unknown): ButtonConfig[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>(['__edit', '__quit'])  // 화면 쪽 고정 버튼이 쓰는 id
  return v.filter((b): b is ButtonConfig => {
    if (!isObject(b) || typeof b.id !== 'string' || !b.id || seen.has(b.id)) return false
    if (!toPoint(b) || !['scroll-up', 'scroll-down', 'key'].includes(b.action as string)) return false
    seen.add(b.id)
    return true
  }).map((b) => ({ ...b, glyph: String(b.glyph ?? ''), label: String(b.label ?? '') }))
}

// 값마다 검사해 잘못된 것만 기본값으로 바꾼다. 나머지 설정과 모르는 키는 그대로 둔다.
export function sanitizeSettings(raw: unknown, defaults: Settings): Settings {
  if (!isObject(raw)) return { ...defaults }
  const out: Record<string, unknown> = { ...defaults, ...raw }
  for (const [key, [min, max]] of Object.entries(NUMBER_RANGE)) {
    const v = raw[key]
    out[key] = typeof v === 'number' && Number.isFinite(v)
      ? Math.min(max, Math.max(min, v)) : defaults[key as keyof Settings]
  }
  for (const [key, allowed] of Object.entries(CHOICES)) {
    if (!allowed.includes(raw[key] as string)) out[key] = defaults[key as keyof Settings]
  }
  // v1.0.0의 '자동'은 지금까지 'post'로 동작했다 — 기존 사용자의 동작을 유지한다.
  if (raw.scrollMethod === 'auto') out.scrollMethod = 'post'
  for (const key of ['gaugeColor', 'btnBg', 'btnFg', 'borderColor', 'btnRadius', 'globalHotkey'] as const) {
    if (typeof raw[key] !== 'string' || !raw[key]) out[key] = defaults[key]
  }
  for (const key of ['attachMode', 'showOverlay'] as const) {
    if (typeof raw[key] !== 'boolean') out[key] = defaults[key]
  }
  out.attachAllow = Array.isArray(raw.attachAllow)
    ? raw.attachAllow.filter((e): e is string => typeof e === 'string' && e !== '').map((e) => e.toLowerCase())
    : defaults.attachAllow
  out.editKey = toPoint(raw.editKey)
  out.quitKey = toPoint(raw.quitKey)
  const buttons = toButtons(raw.buttons)
  out.buttons = buttons.length ? buttons : defaults.buttons
  return out as unknown as Settings
}

// 임시 파일에 다 쓴 뒤 이름을 바꾼다 — 저장 도중 꺼져도 이전 설정이 남는다.
export function writeFileAtomic(path: string, text: string): void {
  const tmp = path + '.tmp'
  const fd = openSync(tmp, 'w')
  try {
    writeSync(fd, text)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  try {
    renameSync(tmp, path)
  } catch {
    writeFileSync(path, text, 'utf-8')  // 다른 프로그램이 잡고 있어 교체가 안 되면 예전 방식으로 저장
  }
}
