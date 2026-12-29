// 클릭 모드 누름 판정(순수 상태 기계). 50ms 폴링 값을 받아 무엇을 발동·정지할지 돌려준다.
//  - clicked: 지난 폴링 뒤 눌린 적이 있음 → 폴링 사이에 끝난 짧은 클릭(드웰 클릭 도구)도 잡는다.
//  - 버튼 위에서 '새로' 누른 경우만 발동한다. 누른 채 끌고 들어온 것은 무시한다.

export interface PressResult { fire: string | null; hold: string | null; stop: string | null }

export class PressTracker {
  private primed = false
  private prevDown = false
  private held: string | null = null

  update(id: string | null, down: boolean, clicked: boolean): PressResult {
    if (!this.primed) {
      // 편집모드 종료·다시 표시 직후 첫 값은 그 전의 클릭일 수 있어 기준으로만 쓴다.
      this.primed = true
      this.prevDown = down
      return { fire: null, hold: null, stop: null }
    }
    const newPress = clicked || (down && !this.prevDown)
    this.prevDown = down
    let stop: string | null = null
    if (this.held && (!down || newPress || id !== this.held)) {
      stop = this.held
      this.held = null
    }
    const fire = newPress ? id : null
    if (fire && down) this.held = fire
    return { fire, hold: this.held, stop }
  }

  // 멈춰야 할 버튼 id를 돌려주고 처음 상태로 되돌린다.
  reset(): string | null {
    const stop = this.held
    this.held = null
    this.primed = false
    return stop
  }
}
