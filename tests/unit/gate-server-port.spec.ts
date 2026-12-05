// @vitest-environment node
/**
 * 闸口的「端口与服务形态」护栏（2026-12-05）。
 *
 * ## 为什么要有这组断言
 *
 * 三个闸口（`check:rtl` / `check:rtl-semantics` / `test:e2e` 产物形态）都自己起服务，
 * 都**假设端口是空的**、都**假设端口上那个服务是自己起的**。
 * 这两个假设在干净 CI 上永远成立，在**长期用同一台机器开发**时会失效。
 *
 * 而失效方式有两种，**坏的那种不报错**：
 *   · 好的那种：端口被占 → 服务起不来 → 崩（至少会报错）；
 *   · 坏的那种：端口上恰好有个 `vite preview` → Playwright 探到 200 就**复用** →
 *     e2e 测的是**旧产物**，不是刚构建出来的 `dist-demo` → **测绿了也不知道测的是哪一版**。
 *
 * 这组断言守的就是「**别退回那种失效方式**」。
 * 全部是静态断言（读源码）—— 毫秒级、零浏览器、零端口占用，
 * 所以能进 `test:unit`（不像真起服务的用例那样会拖慢整链）。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const RTL = readFileSync('scripts/check-rtl.mjs', 'utf8')
const RTL_SEM = readFileSync('scripts/check-rtl-semantics.mjs', 'utf8')
const SERVE = readFileSync('scripts/serve-demo-dist.mjs', 'utf8')
const E2E_PROD = readFileSync('scripts/e2e-prod.mjs', 'utf8')
const DEMO_CFG = readFileSync('playwright.demo.config.ts', 'utf8')

describe('闸口 · 端口退让', () => {
  it('vite 端口被占时会自动退让 → 脚本必须读它打印的**实际端口**', () => {
    // 退化写法：只探写死的端口 → vite 起来了（换了端口）但脚本探不到 → 等满 60 秒报「未就绪」
    for (const [name, src] of [
      ['check-rtl.mjs', RTL],
      ['check-rtl-semantics.mjs', RTL_SEM],
    ] as const) {
      expect(src, `${name} 必须在 vite 的 stdout 里找实际端口`).toMatch(/Local:\\s\*\(https/)
      // 剥 ANSI：必须**真的用**了那个正则去 replace，而不是只声明一个变量
      expect(
        src,
        `${name} 必须用 ANSI 正则去剥颜色码（只声明变量不算）`,
      ).toMatch(/viteLog\.replace\(ANSI,\s*''\)/)
      // ⚠️ ANSI 正则必须包含 **ESC 字符**（\x1b）——
      //    只写 /\[[0-9;]*m/g 会把 `[32m` 吃掉却留下前面的 ESC，
      //    剥完变成「ESC + Local:」→ 正则匹配不到 → 探不出实际端口。
      //    （2026-12-05 实测踩到：端口真被占时才发现；端口空着时这条路径根本不触发，
      //      所以「手动跑一次通过」并不能证明它对。）
      expect(
        src,
        `${name} 的 ANSI 正则必须含 ESC —— 少了它剥不干净，端口探不出来`,
      ).toMatch(/ANSI = new RegExp\(/)
      expect(
        src,
        `${name} 的 ANSI 正则必须真的用 ESC（String.fromCharCode(27)）—— ` +
          `eslint 的 no-control-regex 不允许字面量写 ESC，所以是动态构造的`,
      ).toMatch(/String\.fromCharCode\(27\)/)
      // 地址必须是可变的（探测后会改写），写死就退化了
      expect(src, `${name} 的地址必须是 let（探测后会改写）`).toMatch(/let base =/)
      expect(src, `${name} 不能再有写死的 BASE 常量`).not.toMatch(/const BASE = /)
      // 探测结果必须真的赋给 base
      expect(src, `${name} 必须把探测到的端口赋给 base`).toMatch(/base = m\[1\]/)
    }
  })

  it('端口占用必须用 **socket 直连**判断，不能用 HTTP 请求', () => {
    // 实测：半死的 vite preview 僵尸 —— socket 还在监听、HTTP 层已不响应（UND_ERR_SOCKET）。
    // 用 HTTP 探会把它判成「端口空闲」→ 选它 → EADDRINUSE 崩。
    expect(E2E_PROD, 'e2e-prod 必须导入 createConnection').toMatch(
      /import \{ createConnection \} from 'node:net'/,
    )
    expect(E2E_PROD, '端口占用判断必须真的用 socket 连接').toMatch(
      /createConnection\(\{ port, host: '127\.0\.0\.1'/,
    )
    expect(E2E_PROD, 'socket 连上才算端口被占').toMatch(/sock\.on\('connect', \(\) => done\(true\)\)/)
  })
})

describe('闸口 · 服务形态不能搞错', () => {
  it('serve-demo-dist 必须提供**身份标记**路径', () => {
    expect(SERVE, '必须有一个身份标记路径，供复用方确认服务是自己起的').toContain(
      '/__serve-demo-dist',
    )
    expect(SERVE, '身份标记必须返回可识别的 server 名').toContain("server: 'serve-demo-dist'")
  })

  it('复用方必须先确认「服务是自己起的」再复用', () => {
    // check-rtl：vite dev 的 HTML 里有 /@vite/client；preview（产物）没有
    expect(RTL, 'check-rtl 复用前必须确认是 dev server 而不是 preview').toMatch(
      /html\.includes\('\/@vite\/client'\)/,
    )
    expect(RTL, 'check-rtl 的复用判断必须基于这个标记').toMatch(/isDevServer/)
    // 且这个判断必须真的被用上（不能只定义不用）
    expect(RTL, 'isDevServer 必须真的参与复用判断').toMatch(/if \(await isDevServer\(base\)\)/)

    // check-rtl-semantics：同样要看标记，且必须真的参与复用判断
    expect(
      RTL_SEM,
      'check-rtl-semantics 复用前必须确认是 dev server 而不是 preview',
    ).toMatch(/includes\('\/@vite\/client'\)/)
  })

  it('e2e 产物模式的复用必须靠身份标记，不能只看 200', () => {
    expect(E2E_PROD, 'e2e-prod 必须用身份标记确认服务是自己起的').toContain(
      '/__serve-demo-dist',
    )
    expect(E2E_PROD, '身份判断必须比对 server 名').toContain("body.server === 'serve-demo-dist'")
  })
})

describe('闸口 · 配置加载不能有副作用', () => {
  it('Playwright 配置**不得**做端口探测（它会被加载多次）', () => {
    // Playwright 会多次加载配置（主进程 + 每个 worker 各一次）。
    // 配置里探测端口 → 每次重新扫 → worker 与 webServer 拿到不同端口 → 集体连接被拒。
    expect(DEMO_CFG, '配置里不得出现端口探测').not.toMatch(/createConnection/)
    expect(DEMO_CFG, '配置里不得有顶层 await 探测').not.toMatch(/await findFreePort/)
    expect(DEMO_CFG, '配置只能读 E2E_DEMO_PORT').toContain('process.env.E2E_DEMO_PORT')
  })

  it('探测只能在**只跑一次的入口**做，且结果要传给配置', () => {
    expect(E2E_PROD, '入口必须探测端口').toMatch(/findFreePort/)
    expect(E2E_PROD, '探测结果必须通过 E2E_DEMO_PORT 传给配置').toMatch(
      /E2E_DEMO_PORT:\s*String\(PORT\)/,
    )
  })
})

describe('闸口 · 端口被占时要说人话', () => {
  it('serve-demo-dist 的端口占用错误必须给出可操作提示', () => {
    expect(SERVE, '必须处理 EADDRINUSE').toContain('EADDRINUSE')
    expect(SERVE, '必须告诉人怎么查占用者').toMatch(/netstat|findstr/)
    expect(SERVE, '必须告诉人怎么换端口').toContain('E2E_DEMO_PORT')
  })
})
