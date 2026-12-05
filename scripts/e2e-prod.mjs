#!/usr/bin/env node
/**
 * 产物模式跑 e2e（默认全量；`--audit-only` 只跑 site-audit）
 *
 * 为什么不直接在 npm script 里写 `VAR=1 playwright …`：
 * Windows 的 npm script 走 cmd，`VAR=1 cmd` 这种前缀写法不通用。用 Node 起进程最稳。
 *
 * ## 端口在这里定，不在 Playwright 配置里定（2026-12-05 实测踩到）
 *
 * Playwright 会**多次加载**配置（主进程 + 每个 worker 各一次）。若配置里做端口探测，
 * 每次加载都会重新扫一遍：第一遍扫出 3725（此时还空着），webServer 就在 3725 起了服务；
 * 第二遍（worker 进程里）再扫，3725 已被自己起的服务占着 → 扫出 3726 →
 * worker 拿 3726 去连，webServer 却在 3725 → **ERR_CONNECTION_REFUSED**，
 * 104 条用例集体连不上（实测：109 passed / 104 failed）。
 *
 * 所以：**探测只在这里做一次**，结果通过 `E2E_DEMO_PORT` 传给配置。
 * 配置只读不算 → 所有进程看到的端口一致。
 *
 * 用法：
 *   node scripts/e2e-prod.mjs                 # 全量（134 条）
 *   node scripts/e2e-prod.mjs --audit-only    # 只跑 site-audit（51 页逐页审计，约 4 分钟）
 *
 * 注意：**不在这里构建**。构建失败与测试失败要分开看（构建属于 step 失败，不该伪装成用例红）。
 * 调用方先跑 `node scripts/build-demo.mjs`。
 */
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { createConnection } from 'node:net'

const ROOT = resolve(import.meta.dirname, '..')
const auditOnly = process.argv.includes('--audit-only')

/**
 * 端口是否被占 —— 用 **socket 直连**判断，不能用 HTTP 请求。
 *
 * ⚠️ 关键细节（2026-12-05 实测）：本机那个 `vite preview` 僵尸进程
 * **socket 还在监听、但 HTTP 层已经不响应了**（fetch 报 `UND_ERR_SOCKET`）。
 * 用 HTTP 探测会把这种「占着但半死」的状态判成「端口空闲」→
 * 于是选了它 → 服务起不来（EADDRINUSE）→ 整条 e2e 失败。
 * socket 直连才看得到真实的端口占用情况。
 */
function isPortTaken(port) {
  return new Promise((resolve) => {
    const sock = createConnection({ port, host: '127.0.0.1', timeout: 1200 })
    const done = (taken) => {
      sock.destroy()
      resolve(taken)
    }
    sock.on('connect', () => done(true))
    sock.on('timeout', () => done(false))
    sock.on('error', () => done(false))
  })
}

/** 这个地址上的是不是本脚本起的服务（不是别人的 vite preview） */
async function isMine(url) {
  try {
    const id = await fetch(`${url}/__serve-demo-dist`, { signal: AbortSignal.timeout(1200) })
    if (!id.ok) return false
    const body = await id.json()
    return body.server === 'serve-demo-dist'
  } catch {
    return false
  }
}

/** 从 startPort 起找一个没被占的端口 */
async function findFreePort(startPort, span = 30) {
  for (let p = startPort; p < startPort + span; p++) {
    if (!(await isPortTaken(p))) return p
  }
  return startPort
}

const START_PORT = Number(process.env.E2E_DEMO_PORT || 3722)
const PORT = await findFreePort(START_PORT)
const BASE = `http://127.0.0.1:${PORT}`

if (PORT !== START_PORT) {
  console.warn(
    `[e2e-prod] 端口 ${START_PORT} 已被占用，改用 ${PORT}。\n` +
      `  占用者多半是手动开的 vite preview 僵尸（服务的是旧产物）——\n` +
      `  留着它也能跑（我们换端口了），但要测「刚构建的 dist-demo」就必须是新起的那个。\n` +
      `  想固定端口：先关掉占用者，或设 E2E_DEMO_PORT=<空闲端口>。`,
  )
} else if (await isMine(BASE)) {
  console.warn(`[e2e-prod] 端口 ${PORT} 上已有本脚本上次留下的服务，复用它。`)
}

const env = { ...process.env, E2E_DEMO_PORT: String(PORT) }
if (auditOnly) env.E2E_PROD_AUDIT_ONLY = '1'

// 用 `node <playwright cli>` 而不是 `npx`：Windows 上 spawnSync('npx.cmd') 会直接 EINVAL
// （Node 24 起 .cmd 必须带 shell:true，而 shell:true 又要处理引号注入）。走 node + CLI 路径最稳。
const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')

const res = spawnSync(process.execPath, [cli, 'test', '-c', 'playwright.demo.config.ts'], {
  cwd: ROOT,
  env,
  stdio: 'inherit',
})

if (res.error) {
  // 不要静默失败：进程起不来时 status 是 null，链只会看到"无输出 + 非零"
  console.error('[e2e-prod] 启动 playwright 失败：', res.error.message)
  process.exit(1)
}

process.exit(res.status ?? 1)
