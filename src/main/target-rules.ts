// 스크롤 대상 창 판정(순수 함수).

// 창 필터: all=모두 / allow=목록만 / block=목록만 제외. 목록이 비면 전체 허용.
// exe를 알 수 없으면('') 허용 방식은 막고 차단 방식은 통과시킨다.
export function isFilterPass(mode: 'all' | 'allow' | 'block', list: string[], exe: string): boolean {
  if (mode === 'all' || list.length === 0) return true
  return list.includes(exe) === (mode === 'allow')
}

// 작업 표시줄(숨겨진 아이콘 창 포함)·바탕화면. 스크롤하거나 버튼을 붙일 대상이 아니다.
const SHELL_CLASSES = new Set([
  'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'NotifyIconOverflowWindow',
  'TopLevelWindowForOverflowXamlIsland', 'Progman', 'WorkerW'
])
export function isShellClass(className: string): boolean {
  return SHELL_CLASSES.has(className)
}
