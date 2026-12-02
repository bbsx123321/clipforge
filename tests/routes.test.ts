import { describe, expect, it } from 'vitest'
import { hashMatchesRoute, resolveViewRoute, routeQueryParam, routeScaleFactor, ROUTE } from '../src/shared/routes'

describe('渲染端路由契约', () => {
  it('各窗口的真实地址形态必须解析为对应视图（两端共用同一份常量）', () => {
    expect(resolveViewRoute(`#${ROUTE.control}`)).toBe('control')
    expect(resolveViewRoute(`#${ROUTE.overlayRegion}?scale=1.5`)).toBe('overlay-region')
    expect(resolveViewRoute(`#${ROUTE.overlayWindow}?scale=1`)).toBe('overlay-window')
    expect(resolveViewRoute(`#${ROUTE.countdown}`)).toBe('countdown')
    expect(resolveViewRoute(`#${ROUTE.regionFrame}?x=10&y=20&w=300&h=200&pw=2560&ph=1400`)).toBe('region-frame')
  })

  it('带不带查询串都匹配；前缀相近的其他路由不误判', () => {
    expect(hashMatchesRoute('#/overlay', ROUTE.overlayRegion)).toBe(true)
    expect(hashMatchesRoute('#/overlay?scale=1', ROUTE.overlayRegion)).toBe(true)
    expect(hashMatchesRoute('#/region-frame?x=1', ROUTE.regionFrame)).toBe(true)
    expect(hashMatchesRoute('#/region-frame-2', ROUTE.regionFrame)).toBe(false)
    expect(hashMatchesRoute('#/window', ROUTE.overlayRegion)).toBe(false)
  })

  it('未知路由与空地址回落控制条视图（曾经主进程写成 /region 就落到了这里）', () => {
    expect(resolveViewRoute('')).toBe('control')
    expect(resolveViewRoute('#/')).toBe('control')
    expect(resolveViewRoute('#/region?scale=1')).toBe('control')
  })
})

describe('路由查询串', () => {
  it('读取指定查询参数；缺失返回 undefined', () => {
    expect(routeQueryParam('#/overlay?scale=1.5', 'scale')).toBe('1.5')
    expect(routeQueryParam('#/region-frame?x=10&pw=2560', 'pw')).toBe('2560')
    expect(routeQueryParam('#/overlay', 'scale')).toBeUndefined()
    expect(routeQueryParam('#/overlay?scale=1', 'missing')).toBeUndefined()
  })

  it('缩放比：合法值原样解析，缺失 / 非数字 / 非正数回落 1', () => {
    expect(routeScaleFactor('#/overlay?scale=1.5')).toBe(1.5)
    expect(routeScaleFactor('#/overlay?scale=1')).toBe(1)
    expect(routeScaleFactor('#/overlay')).toBe(1)
    expect(routeScaleFactor('#/overlay?scale=abc')).toBe(1)
    expect(routeScaleFactor('#/overlay?scale=0')).toBe(1)
    expect(routeScaleFactor('#/overlay?scale=-2')).toBe(1)
  })
})
