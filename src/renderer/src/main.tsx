import { StrictMode } from 'react'
import type { JSX } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import { resolveViewRoute, type RendererView } from '../../shared/routes'
import { App } from './App'
import { I18nProvider } from './i18n'
import { CountdownOverlay } from './components/CountdownOverlay'
import { OverlayPicker } from './components/OverlayPicker'
import { RegionFrameOverlay } from './components/RegionFrameOverlay'
import { WindowPickerOverlay } from './components/WindowPickerOverlay'

const container = document.getElementById('root')
if (container === null) {
  throw new Error('缺少 #root 挂载点')
}

// 同一页面承载五种视图，由 hash 路由决定（契约见 shared/routes.ts）：
// 悬浮条控制窗口（默认）、区域选区覆盖层、倒计时覆盖层、录制区域红色描边、窗口捕获选择
const VIEW_COMPONENTS: Record<RendererView, () => JSX.Element> = {
  control: App,
  'overlay-region': OverlayPicker,
  countdown: CountdownOverlay,
  'region-frame': RegionFrameOverlay,
  'overlay-window': WindowPickerOverlay
}
const View: () => JSX.Element = VIEW_COMPONENTS[resolveViewRoute(window.location.hash)]

// 语言提供者包裹全部视图（覆盖层文案同样跟随语言切换）
createRoot(container).render(
  <StrictMode>
    <I18nProvider>
      <View />
    </I18nProvider>
  </StrictMode>
)
