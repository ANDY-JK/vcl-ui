#!/usr/bin/env node
/**
 * 负向对照执行器 —— 让"变异到底有没有生效"不再靠肉眼（TD-87 / #295）
 *
 * ## 为什么需要它
 *
 * 负向对照（mutation control）是判断"用例到底有没有守住某行代码"的唯一可靠手段：
 * 删掉被测逻辑 → 用例必须红。但这件事有两个反复踩中的陷阱，两次都是**假绿**：
 *
 *   ① **变异静默没落地**：用 `String.replace` 替换时，目标文件是 CRLF 而脚本里写的是
 *      LF，`replace` 一声不响地什么都没换 → 测试全绿 → 得出"这条断言没被测到"的
 *      **相反结论**（第 55 轮 #291 实测）。
 *   ② **变异把代码改坏**：挪动模板行导致标签不配对，vitest 报 `no tests` —— 退出码非 0、
 *      看起来"红了"，但红的原因不是断言失败，而是**根本没跑起来**（第 58 轮 #294 实测）。
 *
 * 本脚本把三件事合成一条命令，并且**在跑测试前后都做断言**：
 *   1. 变异前：目标片段必须**恰好出现一次**（0 次 / 多次都报错，并提示行尾符不一致）；
 *   2. 变异后：**文件哈希必须变化**（否则说明写入没生效）；
 *   3. 跑命令后：输出里出现 `no tests` / 语法错误 → 判 **INVALID**（不是红，是无效对照）；
 *   4. 还原后：哈希必须回到原值。
 *
 * ## 用法
 *
 *   node scripts/mutation-control.mjs \
 *     --file src/components/x.ts \
 *     --find "return true" \
 *     --replace "return false" \
 *     --cmd "npx vitest run tests/unit/x.spec.ts --no-coverage" \
 *     --expect red
 *
 * `--expect red|green|invalid` 缺省为 red。分类与期望不符时退出码 1。
 * `--find` / `--replace` 支持 `\n` 转义（会被还原成换行）。
 * `--ledger <path>` 指定登记表路径（缺省 `%TMP%/vcl-mutation-ledger.json`）。
 *
 * ## 还原保障（2026-12-05 加固）
 *
 * 变异期间工作树里躺着一个「看起来完全合理的 bug」（例如把
 * `value < 0 && cents > 0` 改成 `value < 0`：能编译、测试只差一条）。
 * 进程若在还原前被杀，这个 bug 会一直留在工作树里，下一轮审计报「清单漂移」，
 * 排查方向完全被带偏。
 *
 * 三层保障：
 *   ① 正常路径还原
 *   ② 抛错路径还原（finally）
 *   ③ 被杀路径：**登记表 + 下次运行自愈**（Windows 上 SIGTERM 不可捕获，
 *      Node 直接以 143 退出、handler 从不跑 —— 2026-12-05 实测确认）
 *
 * 自愈必须守住的 4 条边界（每条都有对应用例）：
 *   · 只还原**主人已死**的登记 —— 否则并发运行时会把别人正在做的变异偷走、提前还原；
 *   · 只还原**仍处于变异态**的文件 —— 有人在残留期间手工改过就只报告、绝不覆盖；
 *   · 没还原的登记**必须保留** —— 抹掉登记等于抹掉原文备份的线索；
 *   · 登记表的读-改-写要加锁 —— 否则并发丢条目。
 */
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync, existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  sha,
  HEARTBEAT_MS,
  readAllEntries,
  registerPending,
  touchPending,
  clearPending,
  healPending,
} from './mutation-ledger.mjs'

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback
}


const LEDGER_DEFAULT = join(tmpdir(), 'vcl-mutation-ledger.json')
/** 登记表路径。测试用 `--ledger` 指到自己的临时文件，避免与真实审计互相干扰。 */
const ledger = arg('ledger', LEDGER_DEFAULT)


/* ════════════════════════════════════════
 * --self-test：用临时夹具把三种分类各跑一遍（整链第 9 步用，约 1s）
 * 目的不是"测业务"，而是**证明这把尺子本身还准** —— 尺子坏了，
 * 之前所有"负向对照通过"的结论都要重来。
 * ════════════════════════════════════════ */
if (process.argv.includes('--self-test')) {
  const dir = mkdtempSync(join(tmpdir(), 'mutctl-selftest-'))
  const fixture = join(dir, 'fixture.txt')
  // ⚠️ 自测的子进程必须用**独立的登记表** —— 否则它们启动时会扫全局登记表，
  // 把真实审计正在做的变异偷走（2026-12-05 实测踩到）。
  const selfLedger = join(dir, 'ledger.json')
  // ⚠️ 这里必须用**异步** spawn（与主流程同一套）：主流程已从 execSync 换成 spawn，
  // 同步版在 Windows 上收不到 SIGTERM、且会阻塞事件循环 —— 自测与被测对象必须同源。
  const run = async (args) => {
    const r = await runAsync(`node "${process.argv[1]}" --ledger "${selfLedger}" ${args}`)
    return { code: r.code, out: r.output }
  }
  const results = []

  // A. 变异落地 + 命令失败 → red
  writeFileSync(fixture, 'alpha\nbeta\ngamma\n')
  let r = await run(`--file "${fixture}" --find "beta" --replace "BETA" --cmd "node -e process.exit(1)" --expect red`)
  results.push({ name: 'A 变异落地 → red', ok: r.code === 0 && /结论：✅ 红/.test(r.out), out: r.out })

  // B. 目标不存在 → 必须报错（不能静默当绿）
  r = await run(`--file "${fixture}" --find "不存在的片段" --replace "x" --cmd "node -e process.exit(0)"`)
  results.push({ name: 'B 目标不存在 → 报错', ok: r.code === 1 && /出现 0 次/.test(r.out), out: r.out })

  // C. 命令输出 no tests → 判 invalid（不是 red）
  r = await run(
    `--file "${fixture}" --find "beta" --replace "BETA" --cmd "node -e console.log('Tests  no tests')" --expect invalid`,
  )
  results.push({ name: 'C no tests → invalid', ok: r.code === 0 && /无效对照/.test(r.out), out: r.out })

  // D. find === replace（变异未落地）→ 必须报错
  r = await run(`--file "${fixture}" --find "beta" --replace "beta" --cmd "node -e process.exit(1)"`)
  results.push({ name: 'D 变异未落地 → 报错', ok: r.code === 1 && /哈希未变化/.test(r.out), out: r.out })

  // E. 夹具已被还原（证明不会留下脏文件）
  results.push({ name: 'E 夹具已还原', ok: readFileSync(fixture, 'utf8') === 'alpha\nbeta\ngamma\n', out: '' })

  // F. 自测全程没碰全局登记表（否则会踩到真实审计）
  results.push({
    name: 'F 未污染全局登记表',
    ok: !existsSync(LEDGER_DEFAULT) || !readAllEntries(LEDGER_DEFAULT).some((e) => e.backup?.startsWith(dir)),
    out: '',
  })

  const bad = results.filter((x) => !x.ok)
  for (const x of results) console.log(`  ${x.ok ? '✓' : '✗'} ${x.name}`)
  if (bad.length) {
    console.error(`\n✖ mutation-control 自检未通过 ${bad.length}/${results.length}`)
    for (const x of bad) console.error(`\n--- ${x.name} ---\n${x.out.split('\n').slice(-8).join('\n')}`)
    process.exit(1)
  }
  console.log(`✅ check:mutation-tool 通过 — 负向对照执行器 4 种分类 + 还原全部正确`)
  process.exit(0)
}
const file = arg('file')
const find = arg('find')
const replace = arg('replace')
const cmd = arg('cmd')
const expect = arg('expect', 'red')

if (!file || find === null || replace === null || !cmd) {
  console.error('用法: node scripts/mutation-control.mjs --file <path> --find <literal> --replace <literal> --cmd <command> [--expect red|green|invalid] [--ledger <path>]')
  process.exit(1)
}

/** 把命令行里的字面 \n 还原成换行（PowerShell 传多行参数很别扭） */
const unesc = (s) => s.replace(/\\n/g, '\n').replace(/\\t/g, '\t')
const findStr = unesc(find)
const replaceStr = unesc(replace)

/**
 * 启动即自愈：把上次未完成的变异还原掉。
 * 必须在读目标文件**之前**做 —— 否则会把「被变异后的内容」当成原文备份。
 */
healPending(ledger)

const original = readFileSync(file)
const originalSha = sha(original)
const text = original.toString('utf8')

/* ── ① 变异前：目标必须恰好出现一次 ── */
const occurrences = text.split(findStr).length - 1
if (occurrences === 0) {
  // 行尾符不一致是最容易被忽略的原因：给出可操作提示，而不是只说"没找到"
  const lf = findStr.replace(/\r\n/g, '\n')
  const hitWithLf = text.replace(/\r\n/g, '\n').includes(lf)
  console.error(`✖ 变异未生效：目标片段在 ${file} 中出现 0 次。`)
  if (hitWithLf) {
    console.error('  提示：把行尾符统一成 LF 后能匹配上 —— 文件是 CRLF，而 --find 写的是 LF。')
    console.error('  建议：改用只含单行的片段，或先 node scripts/mutation-control.mjs --file ... 前把 \\r\\n 显式写出。')
  }
  process.exit(1)
}
if (occurrences > 1) {
  console.error(`✖ 变异目标不唯一：出现 ${occurrences} 次，请给出更长的上下文片段。`)
  process.exit(1)
}

/* ── ② 写入并确认落盘 ── */
const backup = join(mkdtempSync(join(tmpdir(), 'mutctl-')), 'backup')
copyFileSync(file, backup)

const mutated = text.replace(findStr, replaceStr)
writeFileSync(file, mutated)
const mutatedSha = sha(readFileSync(file))
if (mutatedSha === originalSha) {
  console.error('✖ 写入后文件哈希未变化 —— 变异没有落地。')
  copyFileSync(backup, file)
  process.exit(1)
}

// 登记「未还原的变异」到固定位置，供下次启动自愈。
// 为什么需要：**Windows 上 SIGTERM 不可捕获**（Node 退出码 143，handler 从不运行），
// 所以「被杀时还原」这条路在 Windows 上走不通 —— 2026-12-05 实测确认。
// 换一条路：把备份路径与两个哈希（原文 / 变异态）记下来，
// **下一次任何一次运行**先检查有没有残留并还原。
// 这样「进程被杀 → 工作树脏」只会存在到下一次运行，不会一直留着。
registerPending(ledger, file, backup, originalSha, mutatedSha)

// 心跳：让别的进程知道「这个变异还有活人在做」，从而不会把它偷走。
// （pid 会被系统回收后复用，只看 pid 不足以判断主人是否还在。）
let heartbeat = null

/**
 * 还原函数：**幂等**，可被 finally 与信号处理器重复调用。
 *
 * 为什么必须有兜底：变异期间工作树里躺着一个「看起来完全合理的 bug」——
 * 例如把 `value < 0 && cents > 0` 改成 `value < 0`，代码能编译、测试只差一条，
 * 但若进程在还原前被杀，工作树就脏了。2026-12-05 实测踩到过：
 * 中途停掉变异审计 → formatters.ts 留在被变异的状态 → 下一轮 check:mutation-audit
 * 报「清单漂移」，看起来像清单过期，实际是工作树被改坏了。
 */
let restored = false
function restore() {
  if (restored) return
  restored = true
  if (heartbeat !== null) {
    clearInterval(heartbeat)
    heartbeat = null
  }
  // 有人在变异期间手工改过这个文件 → 不覆盖（改动凭空消失比留个脏文件更糟）
  try {
    const currentSha = sha(readFileSync(file))
    if (currentSha !== mutatedSha && currentSha !== originalSha) {
      console.error(`⚠️ 未还原 ${file}：当前内容（${currentSha}）既不是原文也不是变异态 —— 有人在期间改过它。`)
      console.error(`   原文备份在 ${backup}，请手工比对后再决定要不要还原。`)
      return
    }
  } catch {
    /* 读不到就按正常还原走 */
  }
  copyFileSync(backup, file)
  clearPending(ledger, file)
}

// 信号兜底：SIGINT（Ctrl+C）/ SIGTERM（被任务管理器停）→ 先还原再退出。
//
// ⚠️ Windows 上 **SIGTERM 不可捕获**（Node 直接以 143 退出，handler 从不运行）——
// 所以真正兜底的是上面的「登记表 + 下次运行自愈」，信号 handler 只是在
// POSIX 平台上多一层保险。
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    restore()
    process.exit(1)
  })
}

/** 异步跑命令并收集输出 —— 事件循环保持活跃，信号可被及时处理 */
function runAsync(command) {
  return new Promise((resolve) => {
    const child = spawn(command, {
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', (d) => {
      out += d.toString()
    })
    child.stderr.on('data', (d) => {
      out += d.toString()
    })
    child.on('error', (e) => resolve({ output: String(e), code: 1 }))
    child.on('close', (code) => resolve({ output: out, code: code ?? 1 }))
  })
}

let output = ''
let exitCode
let invalid
try {
  /* 心跳从跑命令前就开始打 —— 命令跑的这段时间主人是活的 */
  heartbeat = setInterval(() => {
    try {
      touchPending(ledger, file)
    } catch {
      /* 心跳失败不影响主流程 */
    }
  }, HEARTBEAT_MS)
  if (typeof heartbeat.unref === 'function') heartbeat.unref()

  /* ── ③ 跑命令并分类 ── */
  const r = await runAsync(cmd)
  output = r.output
  exitCode = r.code

  const INVALID_PATTERNS = [
    /no tests/i,
    /Failed to parse/i,
    /SyntaxError/i,
    /Unexpected token/i,
    /Transform failed/i,
    /Error: Cannot find module/i,
  ]
  invalid = INVALID_PATTERNS.some((re) => re.test(output))
} finally {
  /* ── ④ 还原并确认回到原样（无论成败都还原）── */
  restore()
}

const restoredSha = sha(readFileSync(file))
if (restoredSha !== originalSha) {
  console.error(`✖ 还原失败！${file} 的哈希是 ${restoredSha}，期望 ${originalSha}。请手工检查。`)
  process.exit(1)
}

const verdict = invalid ? 'invalid' : exitCode === 0 ? 'green' : 'red'
const label = {
  red: '✅ 红（用例守住了这段逻辑）',
  green: '⚠️ 绿（用例没守住 —— 变异后仍全过）',
  invalid: '✖ 无效对照（变异把代码改坏了，红的原因不是断言失败）',
}[verdict]

console.log(`变异：${file}  ${originalSha} → ${mutatedSha}（已还原 ${restoredSha}）`)
console.log(`命令退出码：${exitCode}`)
console.log(`结论：${label}`)
if (verdict === 'invalid') {
  console.log('\n输出摘要：')
  console.log(output.split('\n').slice(0, 12).join('\n'))
}

if (verdict !== expect) {
  console.error(`\n✖ 与期望不符：期望 ${expect}，实际 ${verdict}`)
  process.exit(1)
}
