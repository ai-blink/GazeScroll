// 설정 패널 숫자 칸 해석(순수 함수).

// 입력 중: 범위 안의 값만 반영한다. 덜 친 값(예: 900을 치는 중의 9)을 최솟값으로 바꿔치지 않는다.
export function liveNumber(text: string, min: number, max: number): number | null {
  const v = text.trim() === '' ? NaN : Number(text)
  return v >= min && v <= max ? v : null
}

// 입력을 마쳤을 때: 범위 밖은 가장 가까운 값으로 맞춘다. 비었거나 숫자가 아니면 null(이전 값 유지).
export function finalNumber(text: string, min: number, max: number): number | null {
  const v = text.trim() === '' ? NaN : Number(text)
  return Number.isNaN(v) ? null : Math.min(max, Math.max(min, v))
}
