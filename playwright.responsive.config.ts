/**
 * 跨浏览器 / 真机型 E2E 配置 —— 只跑移动端布局不变形的 spec
 *
 * 与主配置（playwright.config.ts）的分工：
 *   - 主配置：桌面 Chrome 全量 e2e（134 条），是「功能没坏」的守门人
 *   - 本配置：移动视口 × 多浏览器内核，是「窄屏没变形」的守门人
 *
 * 为什么单独一份而不是加进主配置的 projects：
 * 主配置的 projects 会让**全部** e2e 在每个 project 跑一遍（4 倍时长）。
 * 窄屏断言与桌面断言是同一套逻辑换视口，不必在桌面 project 里重复跑。
 *
 * 内核矩阵与库的浏览器支持面一致（package.json browserslist）：
 *   Chrome/Edge 105+ · Safari(WebKit) 16+ · Firefox 121+
 *   —— 依据见 vite.config.ts build.target 的注释（容器查询/:has()/dvh/color-mix 的下限最大值）
 *
 * 前置条件：npx playwright install chromium webkit
 *   （webkit 是 Apple 的 Safari 内核，是本库唯一无法用 Chromium 近似替代的 —— 
 *    iOS 的 100vw 大视口、-webkit- 前缀、safe-area 都只在它上面现形）
 *
 * 用法：
 *   npm run test:e2e:responsive
 */
import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.E2E_RESP_PORT || 3721)
const BASE_URL = `http://127.0.0.1:${PORT}`

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /mobile-layout\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  timeout: 10 * 60 * 1000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 7'] },
    },
    {
      // WebKit = Safari 内核。iOS 上 100vw 是「地址栏收起时」的宽，
      // 比可视区宽 → 页面能左右拖；这是 Chromium 复现不出来的 Safari 独有行为。
      name: 'mobile-webkit',
      use: { ...devices['iPhone 13'] },
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --host 127.0.0.1`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: { VITE_NO_HTTPS: '1' },
  },
})
