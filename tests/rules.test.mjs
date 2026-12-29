import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadModule } from './helpers.mjs'

const { defaultStack, fitPoint, fitButtons, attachStack } = loadModule('shared/layout.ts')
const { PressTracker } = loadModule('shared/press-tracker.ts')
const { liveNumber, finalNumber } = loadModule('shared/number-input.ts')
const { sanitizeSettings } = loadModule('main/settings-core.ts')
const { STRINGS, LANGS } = loadModule('shared/i18n.ts')

const FHD = { w: 1920, h: 1080, work: { x: 0, y: 0, w: 1920, h: 1032 } }

// ── 버튼 위치 ──
test('기본 배치는 작업 표시줄 위에 있다', () => {
  assert.deepEqual(defaultStack(2, 60, FHD.work), [{ x: 960, y: 888 }, { x: 960, y: 960 }])
})
test('화면 안의 위치는 작업 표시줄 위라도 그대로 둔다', () => {
  assert.deepEqual(fitPoint({ x: 10, y: 1030 }, 42, FHD), { x: 10, y: 1030 })
})
test('화면 밖 위치는 작업 영역 안으로 당긴다', () => {
  assert.deepEqual(fitPoint({ x: 3000, y: 2000 }, 60, FHD), { x: 1860, y: 972 })
  assert.deepEqual(fitPoint({ x: -500, y: -5 }, 60, FHD), { x: 0, y: 0 })
})
test('4K에서 저장한 버튼이 FHD에서 겹치지 않게 다시 놓인다', () => {
  const [a, b] = fitButtons([{ x: 1920, y: 2028 }, { x: 1920, y: 2100 }], 60, FHD)
  assert.ok(Math.abs(a.y - b.y) >= 60)
  for (const p of [a, b]) assert.ok(p.x >= 0 && p.x + 60 <= 1920 && p.y >= 0 && p.y + 60 <= 1032)
})
test('사용자가 일부러 겹쳐 둔 버튼은 화면 안이면 건드리지 않는다', () => {
  const points = [{ x: 100, y: 100 }, { x: 110, y: 110 }]
  assert.deepEqual(fitButtons(points, 60, FHD), points)
})
test('붙인 창이 오른쪽·아래·왼쪽 모니터에 있어도 버튼은 주 모니터 안에 남는다', () => {
  for (const target of [{ x: 2000, y: 0, w: 1000, h: 800 }, { x: 0, y: 1100, w: 1000, h: 800 }, { x: -1900, y: 0, w: 1000, h: 800 }]) {
    for (const anchor of ['tl', 't', 'tr', 'l', 'r', 'bl', 'b', 'br']) {
      const [a, b] = attachStack(target, anchor, 2, 60, FHD)
      for (const p of [a, b]) assert.ok(p.x >= 0 && p.x + 60 <= 1920 && p.y >= 0 && p.y + 60 <= 1080, anchor)
      assert.equal(b.y - a.y, 72)
    }
  }
})
test('주 모니터 안의 창에는 예전과 같은 자리에 붙는다', () => {
  const target = { x: 100, y: 100, w: 1000, h: 800 }
  assert.deepEqual(attachStack(target, 'r', 2, 60, FHD), [{ x: 1016, y: 434 }, { x: 1016, y: 506 }])
  assert.deepEqual(attachStack(target, 'tl', 2, 60, FHD), [{ x: 124, y: 124 }, { x: 124, y: 196 }])
  assert.deepEqual(attachStack(target, 'b', 2, 60, FHD), [{ x: 570, y: 744 }, { x: 570, y: 816 }])
})

// ── 클릭 모드 ──
const track = (...steps) => {
  const p = new PressTracker()
  p.update(null, false, false)
  return steps.map((s) => p.update(...s))
}
test('폴링 사이에 끝난 짧은 클릭은 한 번 발동하고 반복하지 않는다', () => {
  assert.deepEqual(track(['down', false, true]), [{ fire: 'down', hold: null, stop: null }])
})
test('누르고 있으면 한 번 발동한 뒤 유지되고 떼면 멈춘다', () => {
  const [a, b, c] = track(['down', true, true], ['down', true, false], ['down', false, false])
  assert.deepEqual(a, { fire: 'down', hold: 'down', stop: null })
  assert.deepEqual(b, { fire: null, hold: 'down', stop: null })
  assert.deepEqual(c, { fire: null, hold: null, stop: 'down' })
})
test('다른 곳에서 누른 채 버튼 위로 끌고 오면 발동하지 않는다', () => {
  const r = track([null, true, true], ['up', true, false], ['up', false, false])
  assert.ok(r.every((x) => x.fire === null))
})
test('버튼 밖으로 나가면 멈추고, 누른 채 돌아와도 다시 발동하지 않는다', () => {
  const r = track(['up', true, true], [null, true, false], ['up', true, false])
  assert.equal(r[1].stop, 'up')
  assert.equal(r[2].fire, null)
})
test('편집 완료 직후 남은 클릭 기록은 무시한다', () => {
  const p = new PressTracker()
  assert.equal(p.update('up', false, true).fire, null)
  assert.equal(p.update('up', false, true).fire, 'up')
})

// ── 숫자 칸 ──
test('900을 한 글자씩 쳐도 중간 값이 바뀌지 않는다', () => {
  assert.deepEqual(['9', '90', '900'].map((s) => liveNumber(s, 200, 2000)), [null, null, 900])
})
test('다 친 뒤에는 범위로 맞추고, 빈 칸은 이전 값을 유지한다', () => {
  assert.equal(finalNumber('9', 200, 2000), 200)
  assert.equal(finalNumber('99999', 200, 2000), 2000)
  assert.equal(finalNumber('', 200, 2000), null)
})

// ── 설정 검증 ──
const defaults = {
  buttons: [{ id: 'scroll-up', glyph: '▲', label: '', x: 1, y: 2, action: 'scroll-up' }],
  dwellMs: 700, restOpacity: 0.55, hoverOpacity: 1, btnSize: 60, btnRadius: '50%', gaugeStyle: 'fill',
  gaugeColor: '#38bdf8', btnBg: '#1e293b', btnFg: '#e2e8f0', borderWidth: 1, borderColor: '#334155', fontSize: 18,
  triggerMode: 'dwell', repeatMode: 'repeat', repeatMs: 250, scrollClicks: 3, scrollMethod: 'inject',
  editKey: null, quitKey: null, editHoldMs: 3000, attachMode: false, attachAnchor: 'r', attachAllow: [],
  attachFilterMode: 'all', globalHotkey: 'Alt+F12', showOverlay: true, lang: 'ko'
}
test('정상 설정은 모르는 키까지 그대로 읽는다', () => {
  const saved = { ...defaults, dwellMs: 900, editKey: { x: 5, y: 6 }, attachAllow: ['a.exe'], attachFilterMode: 'block', lang: 'ja', extra: 1 }
  assert.deepEqual(sanitizeSettings(saved, defaults), saved)
})
test('잘못된 값만 기본값으로 바꾸고 나머지는 살린다', () => {
  const s = sanitizeSettings({
    buttons: null, dwellMs: 'x', btnSize: 1e9, gaugeColor: null, triggerMode: 'zzz', attachAllow: [1, 'A.exe'],
    editKey: { x: null, y: 3 }, attachMode: 'yes', lang: 'xx', repeatMs: 400
  }, defaults)
  assert.deepEqual(s, { ...defaults, btnSize: 300, attachAllow: ['a.exe'], repeatMs: 400 })
})
test('v1.0.0의 자동 방식은 지금까지처럼 post로 동작한다', () => {
  assert.equal(sanitizeSettings({ scrollMethod: 'auto' }, defaults).scrollMethod, 'post')
})
test('쓸 수 없는 버튼만 버린다', () => {
  const ok = { id: 'k', glyph: 'P', label: 'PgDn', x: 1, y: 1, action: 'key', vk: 34 }
  const s = sanitizeSettings({ buttons: [ok, { ...ok }, { ...ok, id: 'n', x: null }, { ...ok, id: '__quit' }, 3] }, defaults)
  assert.deepEqual(s.buttons, [ok])
})

// ── 라이선스 문구 ──
test('앱 안의 라이선스 안내가 LICENSE와 어긋나지 않는다', () => {
  const root = resolve(import.meta.dirname, '..')
  assert.match(readFileSync(resolve(root, 'LICENSE'), 'utf-8'), /^BlinkLabs Personal Use License/)
  for (const { code } of LANGS) {
    assert.doesNotMatch(STRINGS[code].licenseNote, /MIT/)
    assert.match(STRINGS[code].licenseNote, /LICENSE\.txt/)
    assert.ok(STRINGS[code].resetPositions)
  }
  assert.doesNotMatch(readFileSync(resolve(root, 'src/renderer/src/main.ts'), 'utf-8'), /\bMIT\b/)
  assert.notEqual(JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf-8')).license, 'MIT')
  assert.match(readFileSync(resolve(root, 'electron-builder.yml'), 'utf-8'), /from: LICENSE\s+to: LICENSE\.txt/)
})
