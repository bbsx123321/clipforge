import { app, BrowserWindow, ipcMain, screen } from 'electron'
import type { IpcMainEvent } from 'electron'
import log from 'electron-log/main'
import type { RegionRect } from '../../shared/types'
import { resolveViewRoute, type RendererView } from '../../shared/routes'
import { IPC } from '../../shared/ipc-channels'
import {
  closeCountdownWindow,
  closeOverlay,
  closeRegionFrameWindow,
  createCountdownWindow,
  createOverlayWindow,
  createRegionFrameWindow,
  getControlWindow
} from '../windows'

const sleep = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** 轮询等待条件成立；超过 timeoutMs 返回最后一次判定结果（条件可为异步探测） */
const waitUntil = async (predicate: () => boolean | Promise<boolean>, timeoutMs: number): Promise<boolean> => {
  const deadline: number = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await predicate()) {
      return true
    }
    await sleep(150)
  }
  return predicate()
}

/** 页面内「React 已完成首次挂载」的判定脚本（#root 下出现子节点） */
const MOUNTED_SCRIPT: string = "document.readyState === 'complete' && (document.getElementById('root')?.childElementCount ?? 0) > 0"

/**
 * 在窗口页面里执行脚本并等待结果。
 * 窗口可能在脚本执行期间被主进程关闭（选区上报即关窗），此时结果永不回传，
 * 故用超时兜底：超时或执行失败均返回 undefined，调用方按「无结果」处理。
 */
const runPageScript = async (win: BrowserWindow, script: string, timeoutMs: number): Promise<unknown> =>
  new Promise<unknown>((resolve) => {
    const timer: NodeJS.Timeout = setTimeout(() => resolve(undefined), timeoutMs)
    const settle = (value: unknown): void => {
      clearTimeout(timer)
      resolve(value)
    }
    win.webContents.executeJavaScript(script).then(settle, () => settle(undefined))
  })

/** 等窗口页面加载完成且 React 已首次挂载（dev 下模块按需编译，固定延时不可靠） */
const waitWindowReady = async (win: BrowserWindow): Promise<void> => {
  await waitUntil(async () => (await runPageScript(win, MOUNTED_SCRIPT, 3000)) === true, 15000)
}

/** 覆盖层视图探针：当前地址的 hash、真实挂载的视图（根元素 data-view；控制条无此属性）、#root 子节点数 */
type ViewProbe = {
  readonly hash: string
  readonly view: string
  readonly rootChildCount: number
}

const probeView = async (win: BrowserWindow): Promise<ViewProbe> => {
  const raw: unknown = await runPageScript(
    win,
    "JSON.stringify({ hash: location.hash, view: document.querySelector('[data-view]')?.getAttribute('data-view') ?? '', rootChildCount: document.getElementById('root')?.childElementCount ?? -1 })",
    5000
  )
  return JSON.parse(String(raw ?? '{"hash":"","view":"","rootChildCount":-1}')) as ViewProbe
}

/** 页面空白（React 未挂载）时的诊断：已加载的脚本清单，以及重新导入入口模块时的真实报错 */
const diagnoseBlankPage = async (win: BrowserWindow): Promise<string> => {
  const raw: unknown = await runPageScript(
    win,
    `(async () => {
      const scripts = [...document.scripts].map((script) => script.src || '(inline)')
      const entry = scripts.filter((src) => src !== '(inline)').pop()
      let entryError = '(无入口脚本)'
      if (entry !== undefined) {
        try { await import(entry); entryError = '入口模块导入成功' }
        catch (error) { entryError = '入口模块导入失败：' + String(error) }
      }
      return JSON.stringify({ scripts, entryError })
    })()`,
    8000
  )
  return String(raw ?? '(诊断脚本无结果)')
}

/** 模拟拖拽的起止点（逻辑像素，相对覆盖层窗口 = 主显示器工作区） */
const DRAG = { startX: 200, startY: 150, endX: 700, endY: 550 } as const

/** 在选区根元素上派发一个冒泡鼠标事件的脚本片段 */
const fireScript = (type: string, x: number, y: number): string =>
  `root.dispatchEvent(new MouseEvent('${type}', { bubbles: true, button: 0, clientX: ${String(x)}, clientY: ${String(y)} }))`

/** 「按下 + 拖动」：两步之间让出事件循环，确保 React 完成重渲染后再进入下一步 */
const DRAG_PRESS_MOVE_SCRIPT: string = `(async () => {
  const root = document.querySelector('[data-view="overlay-region"]')
  if (root === null) { return false }
  ${fireScript('mousedown', DRAG.startX, DRAG.startY)}
  await new Promise((resolve) => setTimeout(resolve, 150))
  ${fireScript('mousemove', DRAG.endX, DRAG.endY)}
  await new Promise((resolve) => setTimeout(resolve, 150))
  return true
})()`

/** 「松开」：单独一步执行——它触发选区上报，主进程随即关闭本窗口，结果不会回传，调用方不等待它 */
const DRAG_RELEASE_SCRIPT: string = `(() => {
  const root = document.querySelector('[data-view="overlay-region"]')
  if (root === null) { return false }
  ${fireScript('mouseup', DRAG.endX, DRAG.endY)}
  return true
})()`

/** 拖拽对应的期望选区（物理像素 = 逻辑像素 × 主显示器缩放比，与 OverlayPicker 的换算一致） */
const expectedDragRegion = (): RegionRect => {
  const scaleFactor: number = screen.getPrimaryDisplay().scaleFactor
  return {
    x: Math.round(DRAG.startX * scaleFactor),
    y: Math.round(DRAG.startY * scaleFactor),
    width: Math.round((DRAG.endX - DRAG.startX) * scaleFactor),
    height: Math.round((DRAG.endY - DRAG.startY) * scaleFactor)
  }
}

/** 选区是否与期望逐字段相等 */
const sameRegion = (a: RegionRect | undefined, b: RegionRect): boolean =>
  a !== undefined && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/**
 * 覆盖层路由冒烟（--smoke-overlay）：真实打开每一种覆盖层窗口，
 * 断言「地址解析出的视图」与「实际挂载的视图」一致，并在区域选区覆盖层里模拟拖拽、
 * 验证选区结果回到主进程。
 * 背景：--smoke-region 直接调 startRecording 跳过了选区覆盖层，曾漏掉
 * 「主进程路由名与渲染端不一致 → 覆盖层渲染成控制条」的缺陷。
 */
export const runOverlayFlow = async (): Promise<void> => {
  const checks: { readonly name: string; readonly ok: boolean }[] = []
  const check = (name: string, ok: boolean, detail: string): void => {
    checks.push({ name, ok })
    log.info(`[smoke-overlay] 检查点 ${name}：${ok ? '✓' : '✗'}（${detail}）`)
  }
  /** 单个窗口的三项断言：路由解析正确 + React 已挂载 + 对应组件真实挂载。
   *  控制条没有 data-view 根元素，它的「挂载正确」= 页面上不存在任何覆盖层组件。 */
  const checkWindow = async (win: BrowserWindow, expected: RendererView, label: string): Promise<void> => {
    await waitWindowReady(win)
    const probe: ViewProbe = await probeView(win)
    const resolved: RendererView = resolveViewRoute(probe.hash)
    const expectedMounted: string = expected === 'control' ? '' : expected
    check(`${label}-route`, resolved === expected, `hash=${probe.hash} → ${resolved}，期望 ${expected}`)
    check(`${label}-react-mounted`, probe.rootChildCount > 0, `#root 子节点数=${String(probe.rootChildCount)}`)
    check(`${label}-view-mounted`, probe.view === expectedMounted, `data-view=${probe.view || '(无)'}，期望 ${expectedMounted || '无覆盖层组件'}`)
  }

  // ① 控制条：默认视图，不应出现任何覆盖层组件
  const control: BrowserWindow | undefined = getControlWindow()
  if (control === undefined) {
    log.error('[smoke-overlay] 控制条窗口不存在')
    app.exit(1)
    return
  }
  await waitWindowReady(control)
  const controlProbe: ViewProbe = await probeView(control)
  if (controlProbe.rootChildCount <= 0) {
    log.warn(`[smoke-overlay] 控制条页面空白（React 未挂载），诊断：${await diagnoseBlankPage(control)}`)
  }
  await checkWindow(control, 'control', 'control')

  // ② 区域选区覆盖层：必须渲染成选区组件，且拖拽结果回到主进程
  let picked: RegionRect | undefined
  ipcMain.once(IPC.regionSelected, (_event: IpcMainEvent, region: RegionRect) => {
    picked = region
  })
  const regionWin: BrowserWindow = createOverlayWindow('region')
  await waitWindowReady(regionWin)
  const regionProbe: ViewProbe = await probeView(regionWin)
  check('region-route', resolveViewRoute(regionProbe.hash) === 'overlay-region', `hash=${regionProbe.hash} → ${resolveViewRoute(regionProbe.hash)}`)
  check('region-react-mounted', regionProbe.rootChildCount > 0, `#root 子节点数=${String(regionProbe.rootChildCount)}`)
  check('region-view-mounted', regionProbe.view === 'overlay-region', `data-view=${regionProbe.view || '(无)'}`)
  if (regionProbe.view === 'overlay-region') {
    await runPageScript(regionWin, DRAG_PRESS_MOVE_SCRIPT, 5000)
    await sleep(300)
    // 这一步会触发选区上报，主进程随即关闭本窗口，脚本结果通常回传不了——不等它的返回值
    void runPageScript(regionWin, DRAG_RELEASE_SCRIPT, 5000)
    const arrived: boolean = await waitUntil(() => picked !== undefined, 3000)
    const expected: RegionRect = expectedDragRegion()
    check('region-drag-delivered', arrived && sameRegion(picked, expected), `主进程收到 ${JSON.stringify(picked ?? null)}，期望 ${JSON.stringify(expected)}`)
  } else {
    check('region-drag-delivered', false, '选区组件未挂载，无法拖拽')
  }
  closeOverlay()

  // ③ 录制区域红框描边（选区上报后主进程会自动创建；这里用固定区域重建以确保存在）
  const area = screen.getPrimaryDisplay().workAreaSize
  const frameWin: BrowserWindow = createRegionFrameWindow(
    { x: DRAG.startX, y: DRAG.startY, width: DRAG.endX - DRAG.startX, height: DRAG.endY - DRAG.startY },
    { x: 0, y: 0, width: area.width, height: area.height }
  )
  await checkWindow(frameWin, 'region-frame', 'region-frame')
  closeRegionFrameWindow()

  // ④ 窗口捕获选择覆盖层
  const windowWin: BrowserWindow = createOverlayWindow('window')
  await checkWindow(windowWin, 'overlay-window', 'window')
  closeOverlay()

  // ⑤ 倒计时覆盖层
  const countdownWin: BrowserWindow = createCountdownWindow()
  await checkWindow(countdownWin, 'countdown', 'countdown')
  closeCountdownWindow()

  const failed: readonly string[] = checks.filter((item) => !item.ok).map((item) => item.name)
  const passed: boolean = failed.length === 0
  log.info(`[smoke-overlay] ${passed ? `全部 ${String(checks.length)} 个检查点通过 ✓` : `失败检查点：${failed.join(', ')}`}`)
  app.exit(passed ? 0 : 1)
}
