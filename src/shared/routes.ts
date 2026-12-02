/**
 * 渲染端 hash 路由契约（单一真源）：
 * 主进程开窗时按此拼地址，渲染端入口据此选视图，两端引用同一份常量。
 * 背景：两端曾各写一份字符串（主进程 '/region'、渲染端只认 '#/overlay'），漂移后
 * 区域选区覆盖层被渲染成控制条界面——故收敛于此，并用 resolveViewRoute 纯函数 + 单测锁定。
 */

/** 各视图的 hash 路径（不含 '#' 与查询串） */
export const ROUTE = {
  /** 悬浮条控制窗口（录制列表、编辑器、设置同此视图） */
  control: '/',
  /** 区域选区覆盖层（查询串 scale = 主显示器缩放比） */
  overlayRegion: '/overlay',
  /** 窗口捕获选择覆盖层（查询串 scale） */
  overlayWindow: '/window',
  /** 倒计时覆盖层 */
  countdown: '/countdown',
  /** 录制区域红色描边（查询串 x/y/w/h/pw/ph） */
  regionFrame: '/region-frame'
} as const

/** 渲染端视图种类（各覆盖层根元素的 data-view 取值与此一致，供冒烟断言） */
export type RendererView =
  | 'control'
  | 'overlay-region'
  | 'overlay-window'
  | 'countdown'
  | 'region-frame'

/** hash 是否指向给定路由：恰好等于 '#<route>'，或以带查询串的 '#<route>?' 开头 */
export const hashMatchesRoute = (hash: string, route: string): boolean =>
  hash === `#${route}` || hash.startsWith(`#${route}?`)

/** hash → 视图（纯函数；未知路由回落到控制条视图） */
export const resolveViewRoute = (hash: string): RendererView => {
  if (hashMatchesRoute(hash, ROUTE.overlayRegion)) {
    return 'overlay-region'
  }
  if (hashMatchesRoute(hash, ROUTE.countdown)) {
    return 'countdown'
  }
  if (hashMatchesRoute(hash, ROUTE.regionFrame)) {
    return 'region-frame'
  }
  if (hashMatchesRoute(hash, ROUTE.overlayWindow)) {
    return 'overlay-window'
  }
  return 'control'
}

/** 读取 hash 路由的查询参数（如 scale）；不存在返回 undefined */
export const routeQueryParam = (hash: string, key: string): string | undefined => {
  const query: string | undefined = hash.split('?')[1]
  if (query === undefined) {
    return undefined
  }
  return new URLSearchParams(query).get(key) ?? undefined
}

/** 读取查询串 scale（显示器缩放比，主进程开窗时注入）；缺失或非法回落 1 */
export const routeScaleFactor = (hash: string): number => {
  const raw: string | undefined = routeQueryParam(hash, 'scale')
  const value: number = raw === undefined ? Number.NaN : Number(raw)
  return Number.isFinite(value) && value > 0 ? value : 1
}
