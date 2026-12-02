import type { SubtitleStyle } from './types'

/**
 * 字幕样式默认值（渲染端预览与主进程烧录共用）：黑底白字、底部、字号 5% 视频高、边距 8%。
 * 单独成文件且不依赖任何 Node / Electron API——渲染端会直接 import 它；
 * 若放进带文件读写的模块，会把 Node 内置模块拉进渲染端模块图（tests/renderer-boundary.test.ts 把关）。
 */
export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  fontSizePct: 5,
  position: 'bottom',
  marginPct: 8,
  textOpacity: 1,
  boxEnabled: true,
  boxOpacity: 0.6
}
