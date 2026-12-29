// 버튼 배치 계산(순수 함수). 좌표는 모두 오버레이(=주 모니터) 기준 CSS px.

export interface Point { x: number; y: number }
export interface Area { x: number; y: number; w: number; h: number }
// w·h = 주 모니터 전체, work = 작업 표시줄을 뺀 영역
export interface ScreenArea { w: number; h: number; work: Area }
export type Anchor = 'tl' | 't' | 'tr' | 'l' | 'r' | 'bl' | 'b' | 'br'

const GAP = 12

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, Math.max(min, max)))

// 기본 배치: 작업 영역 가로 중앙, 아래쪽에 세로로 쌓는다(마지막 버튼이 맨 아래).
export function defaultStack(count: number, size: number, work: Area): Point[] {
  const x = Math.round(work.x + work.w * 0.5)
  const bottom = work.y + work.h - GAP - size
  return Array.from({ length: count }, (_, i) => ({
    x,
    y: Math.max(work.y, Math.round(bottom - (count - 1 - i) * (size + GAP)))
  }))
}

// 화면 안에 온전히 있으면 그대로(사용자가 고른 자리 존중), 벗어났으면 작업 영역 안으로 당긴다.
export function fitPoint(p: Point, size: number, s: ScreenArea): Point {
  if (p.x >= 0 && p.y >= 0 && p.x + size <= s.w && p.y + size <= s.h) return { x: p.x, y: p.y }
  return {
    x: clamp(p.x, s.work.x, s.work.x + s.work.w - size),
    y: clamp(p.y, s.work.y, s.work.y + s.work.h - size)
  }
}

// 당긴 결과 버튼끼리 겹치면 하나를 누를 수 없으므로 기본 배치로 다시 쌓는다.
export function fitButtons(points: Point[], size: number, s: ScreenArea): Point[] {
  const fitted = points.map((p) => fitPoint(p, size, s))
  const moved = fitted.some((p, i) => p.x !== points[i].x || p.y !== points[i].y)
  const overlap = fitted.some((a, i) => fitted.some((b, j) =>
    j > i && Math.abs(a.x - b.x) < size && Math.abs(a.y - b.y) < size))
  return moved && overlap ? defaultStack(points.length, size, s.work) : fitted
}

// 붙이기: 대상 창 안쪽에 세로로 쌓되, 묶음 전체가 주 모니터 밖으로 나가지 않게 한다.
export function attachStack(target: Area, anchor: Anchor, count: number, size: number, s: ScreenArea): Point[] {
  const inset = 24
  const totalH = count * size + (count - 1) * GAP
  const x = anchor.endsWith('l') ? target.x + inset
    : anchor.endsWith('r') ? target.x + target.w - size - inset
      : target.x + target.w / 2 - size / 2
  const y = anchor.startsWith('t') ? target.y + inset
    : anchor.startsWith('b') ? target.y + target.h - totalH - inset
      : target.y + target.h / 2 - totalH / 2
  const left = clamp(Math.round(x), 0, s.w - size)
  const top = clamp(Math.round(y), 0, s.h - totalH)
  return Array.from({ length: count }, (_, i) => ({ x: left, y: top + i * (size + GAP) }))
}
