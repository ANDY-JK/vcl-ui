import { createApp } from 'vue'
import App from './App.vue'
import router from './demos/router'
import { installErrorGuard, autoApplyInkCentering } from '@/components'
// 组件库设计令牌（CSS 变量）
import '@/components/tokens.css'
// Demo 站点全局重置 + 工具类
import './demos/site.css'

const app = createApp(App)
app.use(router)

// 动态光学居中：量当前字体墨迹写 --vcl-ink-dy（webfont 晚加载会自动重算）
autoApplyInkCentering()

/* ===== --vcl-scale 的曲线只在 tokens.css 里定义 =====
   旧实现在这里用「物理视口驱动」算缩放因子：innerWidth × 相对设备像素比，
   目的是让浏览器 Ctrl+/- 恢复为有效的大小调节（纯 100vw 等比会把缩放数学抵消：
   缩小 50% → 同屏容纳 2× CSS 像素 → 100vw 翻倍 → 因子翻倍 → ×0.5 物理密度抵消）。

   2026-11-30 起 tokens.css 用 clamp(0.55, 0.9 × 100vw / 1920px, 0.9) 做纯等比，
   仍然只有一处正源。注意等比区间（1024~1920）与浏览器缩放相互抵消：
   Ctrl+/- 改变的是 CSS 像素视口宽，scale 跟着变，物理尺寸不变。
   两端是常数（≥1920 封顶 0.9、≤1024 地板 0.55），那两段 Ctrl+/- 正常生效。

   真正的窄屏适配在 CSS 侧做：布局单列化 + 触控热区 44px（--vcl-touch-target）。 */

/** 逃逸错误现场快照：控制台执行 __errorGuard 取最新一条（含组件链 + 堆栈），用于定位「页面加载异常」来源 */
const guardLog: Array<{ source: string; message: string; trace?: string; stack?: string; at: string }> = []
;(window as unknown as Record<string, unknown>).__errorGuard = guardLog

// 全局错误兜底：边界外的 Vue 错误 / 异步错误 / 发版后 chunk 失效（自动重载一次）
installErrorGuard(app, {
  report: (p) => {
    const err = p.error as Error | undefined
    guardLog.unshift({
      source: p.source,
      message: err?.message ?? String(p.error),
      trace: p.trace,
      stack: err?.stack,
      at: new Date().toLocaleTimeString(),
    })
    guardLog.length = Math.min(guardLog.length, 30)
  },
})
/* ===== 产物模式的运行时配置（2026-11-08）=====
   库的 runtimeEnv() 在 DEV=false 时恒返回 {} —— 产物刻意不携带凭证（env-guard 的承诺）。
   演示站要在产物里保持和 dev 一样的体验（地图可用、存储面板能显示云端提示），
   就得像宿主那样在**运行时**把自己的配置给进来。分两步，这个顺序很要紧：

   ① 开机只**取**配置并挂到 window —— 纯 JSON 请求，不触发任何外部 SDK
   ② 只有**进入 amap 相关路由时**才 setAmapKeys —— 因为 setAmapKeys 会通知订阅者，
      amap-loader 收到就立刻去 webapi.amap.com 下 SDK，于是"只是打开首页"也会产生外发请求，
      而 capture 那条 e2e 的契约正是"非 amap 页面零外发"。
   并且必须在 beforeEach 里 await（afterEach 太晚：地图页会先以无 key 初始化并报错）。 */
const AMAP_ROUTES = /(^|\/)(amap|amap-widget|route-planner)(\/|$)/

type DemoRuntimeConfig = { amapKey?: string; amapSecret?: string; s3?: Record<string, string> }

let runtimeConfig: DemoRuntimeConfig | null = null
let runtimeConfigPromise: Promise<DemoRuntimeConfig | null> | null = null

function loadRuntimeConfig(): Promise<DemoRuntimeConfig | null> {
  if (import.meta.env.DEV) return Promise.resolve(null)
  if (runtimeConfigPromise) return runtimeConfigPromise
  runtimeConfigPromise = fetch('/api/demo-config')
    .then((res) => (res.ok ? (res.json() as Promise<DemoRuntimeConfig>) : null))
    .then((cfg) => {
      runtimeConfig = cfg
      if (cfg) (window as unknown as Record<string, unknown>).__demoRuntimeConfig = cfg
      return cfg
    })
    .catch(() => null)
  return runtimeConfigPromise
}

let amapKeyApplied = false
async function ensureAmapKeys() {
  if (import.meta.env.DEV || amapKeyApplied) return
  const cfg = runtimeConfig ?? (await loadRuntimeConfig())
  if (!cfg?.amapKey) return
  amapKeyApplied = true
  const { setAmapKeys } = await import('@/components/amap')
  setAmapKeys({ jsKey: cfg.amapKey, restKey: cfg.amapKey, securityCode: cfg.amapSecret ?? '' })
}

void loadRuntimeConfig()
router.beforeEach(async (to) => {
  if (AMAP_ROUTES.test(to.path)) await ensureAmapKeys()
  return true
})

app.mount('#app')
