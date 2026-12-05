/**
 * e2e **产物模式**配置（只用于 site-audit 这类"全站逐页"的 spec）
 *
 * 与默认 `playwright.config.ts` 的区别只有一处：webServer 不再起 `vite`（dev），
 * 而是起「已经构建好的 dist-demo + 同一份低代码 mock」的静态服务。
 *
 * ## 为什么值得单独一份配置
 *
 * dev server 每访问一条新路由都要**现编译那页的模块图**，49 页串行导航的代价是
 * 「首访 15s 才渲染」和 `net::ERR_INSUFFICIENT_RESOURCES` 这类环境 flake
 * （机理：dev server 按路由现编译模块图）。产物模式下模块图已经打好包，
 * 这两条成本直接消失。
 *
 * ## 为什么不直接改主配置
 *
 * 默认配置服务 40 个 spec / 121 条 e2e。切到产物是**全局行为变更**，
 * 会连带影响那些依赖 dev-only 行为的 spec。这里先让 site-audit 单独跑产物，
 * 拿到实测数据再决定要不要全量切。
 *
 * 用法：
 *   npm run build:demo && npx playwright test -c playwright.demo.config.ts
 */
import { defineConfig, devices } from '@playwright/test'

/**
 * 产物模式的端口。
 *
 * ⚠️ 端口**不能在这里探测**（2026-12-05 实测踩到）：
 * Playwright 会**多次加载**这份配置（主进程 + 每个 worker 各加载一次），
 * 而探测是「有副作用」的 —— 每次加载都重新扫一遍端口。
 * 第一遍扫出 3725（此时还空着），webServer 就在 3725 上起了服务；
 * 第二遍（worker 进程里）再扫，3725 已经被自己起的服务占着 → 扫出 3726 →
 * worker 拿着 3726 去连，webServer 却在 3725 → **ERR_CONNECTION_REFUSED**，
 * 104 条用例集体连不上（2026-12-05 实测：109 passed / 104 failed）。
 *
 * 修法：**探测只在真正的入口做一次**（`scripts/e2e-prod.mjs`），
 * 结果通过环境变量 `E2E_DEMO_PORT` 传下来。这里只读，不算 ——
 * 于是所有进程看到的端口都一样。
 *
 * 为什么还需要端口退让（`e2e-prod.mjs` 里做）：
 * · 端口被占时 `serve-demo-dist.mjs` 用 Node http server，**没有退让**，
 *   直接 EADDRINUSE 崩掉（不像 vite 会自动换端口）；
 * · 更隐蔽的：Playwright 的 webServer 探到 200 就**复用**，
 *   而手动起的 `vite preview --outDir dist-demo` 也返回 200 ——
 *   于是会拿**服务旧产物**的 preview 当自己的 server，
 *   e2e 测的根本不是刚构建出来的 `dist-demo`，**测绿了也不知道测的是哪一版**。
 *   入口那边靠身份标记（`/__serve-demo-dist`）排除这种情况。
 */
const PORT = Number(process.env.E2E_DEMO_PORT || 3722)
const BASE_URL = `http://127.0.0.1:${PORT}`

// 让那些「模块顶层读 E2E_BASE，否则回落 dev 的 3721」的 spec 也能跑在产物上。
// 这是唯一需要改的地方：不用逐个去改 12 个 spec 的常量。
process.env.E2E_BASE ||= BASE_URL

export default defineConfig({
  testDir: './tests/e2e',
  // 只跑"整站逐页"这类受益最明显的 spec
  // 默认**跑全量**（134 条已验证在产物上全绿，且比 dev 快）；E2E_PROD_AUDIT_ONLY=1 时只跑 site-audit。
  // 旧的 `E2E_PROD_ALL` 开关已退役 —— 那时产物模式还不完整，需要显式开启才敢跑全量。
  testMatch: process.env.E2E_PROD_AUDIT_ONLY ? /site-audit\.spec\.ts$/ : /\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  // site-audit 要扫 51 页（自己 set 了 20 分钟）；其余用例按单条 90s 兜底
  timeout: 25 * 60 * 1000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // 不起 vite dev，而是把产物发出来（不在这里 build：构建失败要与测试失败分开看）
    command: `node scripts/serve-demo-dist.mjs --port ${PORT}`,
    url: BASE_URL,
    // ⚠️ 不复用「端口上碰巧有东西」的服务 —— 上面的端口探测已经把这种情况排除掉了：
    // 端口被占时已经换到空闲端口，所以到达这里的 3722 要么没人，要么就是本脚本上次留下的。
    // 复用时也必须是**同一个 serve-demo-dist**（靠 /__serve-demo-dist 身份标记确认）——
    // 否则会拿 vite preview（服务旧产物）当自己的 server，测的根本不是刚构建的那份。
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
