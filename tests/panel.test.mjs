// 설정 창이 낮은 화면에서도 잘리지 않는지 실제 배치로 확인한다(화면 없는 브라우저).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { findBrowser, startBrowser } from './headless.mjs'

const exe = findBrowser()
const options = { skip: exe ? false : 'Edge·Chrome을 찾지 못함(GAZESCROLL_BROWSER로 지정 가능)' }
const LANGS = ['ko', 'en', 'ja', 'zh-CN', 'zh-TW', 'hi', 'es']
const STATES = [['behavior'], ['style'], ['attach', 'all'], ['attach', 'allow'], ['attach', 'block']]

let b
before(async () => { if (exe) b = await startBrowser(exe) })
after(async () => { await b?.close() })

const show = (tab, filter) => b.run((tab, filter) => {
  document.querySelector(`.sp-tab[data-tab="${tab}"]`).click()
  if (filter) document.querySelector(`[data-group="filtermode"] [data-val="${filter}"]`).click()
}, tab, filter)

const measure = () => b.run(() => {
  const panel = document.querySelector('#settings-panel')
  const rect = (sel) => { const r = panel.querySelector(sel).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  const mid = (sel) => { const r = rect(sel); return { x: r.x + r.w / 2, y: r.y + r.h / 2 } }
  const hit = (sel) => { const m = mid(sel); return !!document.elementFromPoint(m.x, m.y)?.closest(sel) }
  const names = ['.sp-title', '.sp-tabs', '.sp-tab.active', '.sp-done', '#sp-ver', '#sp-contact', '.sp-copyright']
  return {
    box: panel.getBoundingClientRect().toJSON(),
    parts: Object.fromEntries(names.map((n) => [n, { ...rect(n), hit: hit(n) }])),
    done: mid('.sp-done'),
    title: mid('.sp-title'),
    // 지금 실제로 스크롤되는 칸
    scrollers: [...panel.querySelectorAll('*')].filter((e) => e.clientHeight > 0 && e.scrollHeight > e.clientHeight + 1 &&
      /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => ({ cls: e.className, bar: e.offsetWidth - e.clientWidth }))
  }
})

// 제목·탭·편집 완료·버전이 모두 작업 영역 안에 있고 가려지지 않았는지
function problems(m, workH, width = 1024) {
  return Object.entries(m.parts).filter(([, r]) =>
    r.y < 0 || r.y + r.h > workH || r.x < 0 || r.x + r.w > width || !r.hit).map(([n, r]) => `${n} y=${Math.round(r.y)}..${Math.round(r.y + r.h)}`)
}

for (const workH of [600, 720, 816, 1040]) {
  test(`높이 ${workH}: 모든 언어·탭·필터에서 편집 완료가 보이고 눌린다`, options, async () => {
    const bad = []
    for (const lang of LANGS) {
      await b.open({ workH, lang })
      for (const [tab, filter] of STATES) {
        const name = `${lang}/${tab}${filter ? '/' + filter : ''}`
        await show(tab, filter)
        const m = await measure()
        const p = problems(m, workH)
        if (m.box.bottom > workH) p.push(`창 아래 끝 ${Math.round(m.box.bottom)}`)
        if (m.scrollers.length > 1) p.push('스크롤이 이중: ' + m.scrollers.map((s) => s.cls).join(' + '))
        await b.run(() => { window.__edit.length = 0 })
        await b.click(m.done.x, m.done.y)
        const closed = await b.run(() => window.__edit.at(-1) === false)
        if (!closed) p.push('편집 완료가 눌리지 않음')
        else await b.run(() => window.__on.SetEditMode(true))
        if (p.length) bad.push(`${name}: ${p.join(', ')}`)
      }
    }
    assert.deepEqual(bad, [])
  })
}

test('낮은 화면에서는 창 전체가 한 번만 스크롤되고, 끝까지 내리면 마지막 단추도 눌린다', options, async () => {
  await b.open({ workH: 720 })
  await show('attach', 'allow')
  const m = await measure()
  assert.equal(m.scrollers.length, 1)
  assert.ok(m.scrollers[0].bar >= 32, `스크롤 막대 폭 ${m.scrollers[0].bar}`)
  const hit = await b.run(() => {
    const el = document.querySelector('#sp-winrefresh')
    document.querySelector('.sp-body').scrollTop = 1e6
    const r = el.getBoundingClientRect()
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
  })
  assert.equal(hit, true)
})

test('스크롤 막대의 빈 곳과 화살표를 클릭만 해도 내려간다', options, async () => {
  await b.open({ workH: 720 })
  await show('attach', 'allow')
  const bar = await b.run(async () => {
    // 막대는 화면에 한 번 그려진 뒤에야 클릭을 받는다.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const e = document.querySelector('.sp-body')
    const r = e.getBoundingClientRect()
    return { x: r.right - (e.offsetWidth - e.clientWidth) / 2, bottom: r.bottom }
  })
  const top = () => b.run(async () => {
    await new Promise((r) => setTimeout(r, 300))
    return document.querySelector('.sp-body').scrollTop
  })
  await b.click(bar.x, bar.bottom - 20)
  const afterArrow = await top()
  assert.ok(afterArrow > 0, '아래 화살표')
  await b.click(bar.x, bar.bottom - 60)
  assert.ok(await top() > afterArrow, '막대의 빈 곳')
})

test('스크롤 위치는 체크해도 유지되고, 탭을 바꾸면 처음부터 보인다', options, async () => {
  await b.open({ workH: 720 })
  await show('attach', 'allow')
  const r = await b.run(() => {
    const body = document.querySelector('.sp-body')
    body.scrollTop = 200
    document.querySelectorAll('#sp-winlist input')[5].click()
    document.querySelector('[data-group="filtermode"] [data-val="block"]').click()
    const kept = body.scrollTop
    document.querySelector('.sp-tab[data-tab="style"]').click()
    return { kept, after: body.scrollTop }
  })
  assert.deepEqual(r, { kept: 200, after: 0 })
})

for (const [where, to] of [['오른쪽 아래', { x: 1020, y: 760 }], ['왼쪽 위', { x: 2, y: 2 }]]) {
  test(`${where}로 끌어 옮긴 뒤에도 잘리지 않는다`, options, async () => {
    await b.open({ workH: 720 })
    await show('attach', 'all')
    await b.drag((await measure()).title, to)
    for (const [tab, filter] of STATES) {
      await show(tab, filter)
      const m = await measure()
      assert.deepEqual(problems(m, 720), [], `${tab}/${filter ?? ''}`)
      assert.ok(m.box.bottom <= 720 && m.box.left >= 0 && m.box.right <= 1024)
    }
  })
}

test('옮겨 둔 창은 화면이 낮아져도 안으로 들어온다', options, async () => {
  await b.open({ workH: 1040 })
  await show('attach', 'allow')
  await b.drag((await measure()).title, { x: 700, y: 600 })
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false })
  await b.run(() => window.__on.ScreenArea({ w: 1024, h: 768, work: { x: 0, y: 0, w: 1024, h: 720 } }))
  const m = await measure()
  assert.deepEqual(problems(m, 720), [])
})

test('높이가 넉넉하면 예전처럼 창 목록만 따로 스크롤된다', options, async () => {
  await b.open({ workH: 1300, width: 1920 })
  await show('attach', 'allow')
  const m = await measure()
  assert.deepEqual(m.scrollers.map((s) => s.cls), ['sp-winlist'])
  assert.equal(m.box.top, 70)
})

test('높이가 넉넉하면 스크롤 칸이 없던 때와 모든 요소의 자리·크기가 같다', options, async () => {
  for (const lang of LANGS) {
    await b.open({ workH: 1300, width: 1920, lang })
    for (const [tab, filter] of STATES) {
      await show(tab, filter)
      const moved = await b.run(() => {
        const panel = document.querySelector('#settings-panel')
        const body = panel.querySelector('.sp-body')
        const all = [panel, ...panel.querySelectorAll('*')].filter((e) => e !== body)
        const rects = () => all.map((e) => { const r = e.getBoundingClientRect(); return [e.className || e.tagName, r.x, r.y, r.width, r.height].join() })
        const now = rects()
        const kids = [...body.childNodes]
        body.replaceWith(...kids)      // 스크롤 칸을 벗겨 예전 구조로 재어 본 뒤
        const before = rects()
        kids[0].before(body)           // 되돌린다
        body.append(...kids)
        return now.filter((r, i) => r !== before[i])
      })
      assert.deepEqual(moved, [], `${lang}/${tab}/${filter ?? ''}`)
    }
  }
})

test('정보 창은 낮은 화면에서도 전부 보인다', options, async () => {
  await b.open({ workH: 600 })
  await show('attach', 'allow')
  const r = await b.run(() => {
    document.querySelector('#sp-contact').click()
    return document.querySelector('.am-box').getBoundingClientRect().toJSON()
  })
  assert.ok(r.top >= 0 && r.bottom <= 600, `${r.top}..${r.bottom}`)
})
