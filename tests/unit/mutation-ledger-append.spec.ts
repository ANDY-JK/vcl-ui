// @vitest-environment node
/**
 * 变异登记表的**并发安全**自测（追加式实现）。
 *
 * ## 为什么是「追加式」而不是「单文件 + 锁」
 *
 * 单文件方案要保护「读整表 → 改 → 写整表」，而文件锁在 Windows 上有一堆竞态：
 * 「检查归属」与「删除」之间无法原子化、owner 内容非原子写、
 * 接管时的删除可能误删刚建好的新主人…
 * 实测 40 轮里 40 轮都丢条目，越修越复杂（2026-12-05）。
 *
 * 追加式：**每条登记一个独立文件**，目录里的文件就是全部登记。
 * 没有共享状态 → **不需要锁** → 那堆竞态从根上消失。
 *
 * 这组用例守的正是「追加式」的三条性质：
 *   ① N 个进程并发登记 → **一条都不能丢**；
 *   ② 刷新心跳**不碰任何共享状态**（否则会被别人的操作阻塞）；
 *   ③ 清除只删**自己那一条**（不会误删别人的）。
 */
import { describe, it, expect } from 'vitest'
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  ledgerDir,
  readAllEntries,
  readEntry,
  registerPending,
  touchPending,
  clearPending,
  isLiveOwner,
} from '../../scripts/mutation-ledger.mjs'

function makeLedger(): { dir: string; ledger: string } {
  const dir = mkdtempSync(join(tmpdir(), 'mutledger-append-'))
  return { dir, ledger: join(dir, 'ledger.json') }
}

/**
 * 子进程辅助脚本。
 *
 * 为什么要写成文件而不是 `node -e`：
 * `-e` 里用 `import()` 加载本地模块需要 file:// URL，Windows 下的路径还得单独转义 ——
 * 一次写错就变成「测试失败」与「被测逻辑坏了」分不清。写成 .mjs 文件最省事。
 */
function writeHelper(dir: string): string {
  const helper = join(dir, 'helper.mjs')
  writeFileSync(
    helper,
    `
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { registerPending, readAllEntries, ledgerDir } from ${JSON.stringify(
      pathToFileURL(join(process.cwd(), 'scripts', 'mutation-ledger.mjs')).href,
    )}
const ledger = process.argv[2]
const file = process.argv[3]
const backup = process.argv[4]
registerPending(ledger, file, backup, 'aaa', 'bbb')
const after = readAllEntries(ledger)
console.log('COUNT ' + file + ' ' + after.length + ' MINE=' + (after.some((e) => e.file === file)))
`,
  )
  return helper
}

describe('变异登记表 · 追加式并发安全', () => {
  it('N 个真并发进程各登记一条 → 一条都不能丢', async () => {
    // ⚠️ 这条是**竞态回归哨兵**：单轮可能撞不上，所以跑多轮。
    // 旧实现（单文件 + 锁）在这条上实测 40/40 轮必丢（8 条只剩 4~7 条）。
    const ROUNDS = 6
    for (let round = 0; round < ROUNDS; round++) {
      const { dir, ledger } = makeLedger()
      try {
        const N = 8
        const helper = writeHelper(dir)
        const children: Promise<number>[] = []
        for (let i = 0; i < N; i++) {
          const file = join(dir, `target-${i}.txt`)
          writeFileSync(file, `original-${i}`)
          // ⚠️ 必须用异步 spawn —— spawnSync 是**串行**的，那样测不到并发。
          children.push(
            new Promise<number>((resolve, reject) => {
              const child = spawn(
                process.execPath,
                [helper, ledger, file, join(dir, `backup-${i}`)],
                { stdio: ['ignore', 'pipe', 'pipe'] },
              )
              let err = ''
              child.stderr.on('data', (d) => (err += d.toString()))
              child.on('error', reject)
              child.on('close', (code) => {
                if (code !== 0) {
                  reject(
                    new Error(`第 ${round} 轮：登记进程 ${i} 失败（退出码 ${code}）：\n${err}`),
                  )
                  return
                }
                resolve(code ?? 1)
              })
            }),
          )
        }
        const codes = await Promise.all(children)
        expect(codes.every((c) => c === 0), `第 ${round} 轮：有登记进程失败：${codes.join(',')}`).toBe(
          true,
        )

        const entries = readAllEntries(ledger)
        expect(
          entries.length,
          `第 ${round} 轮：并发登记后只剩 ${entries.length} 条（应为 ${N}）—— ` +
            `追加式实现里每条登记是独立文件，不该丢。` +
            `实际有的：${entries.map((e) => e.file).join(', ')}；登记表目录：${ledgerDir(ledger)}`,
        ).toBe(N)
        for (let i = 0; i < N; i++) {
          expect(
            readEntry(ledger, join(dir, `target-${i}.txt`)),
            `第 ${round} 轮：第 ${i} 条登记丢了`,
          ).toBeDefined()
        }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }
  })

  it('刷新心跳**不碰任何共享状态**（不会被别人阻塞）', () => {
    // 旧设计里心跳要写回登记表主表 → 得拿锁 → 锁被别人占着时心跳刷不上 →
    // 心跳看起来旧了 → 登记被误判为「主人已死」而清掉 → 那条变异再也还原不了。
    // 追加式里心跳是**自己的独立文件** → 写它不会碰任何别人的东西。
    const { dir, ledger } = makeLedger()
    try {
      const file = join(dir, 'target.txt')
      writeFileSync(file, 'original')
      registerPending(ledger, file, join(dir, 'backup'), 'aaa', 'bbb')

      const t0 = Date.now()
      touchPending(ledger, file)
      const elapsed = Date.now() - t0
      expect(elapsed, `刷新心跳耗时 ${elapsed}ms —— 它在等某个共享锁`).toBeLessThan(1500)

      // 心跳文件必须真的存在（否则自愈会误判主人已死）
      const entry = readEntry(ledger, file)
      expect(entry).toBeDefined()
      expect(entry?.beatFile && existsSync(entry.beatFile), '心跳文件不存在').toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('刷新心跳**不得刷新别人的**（否则死主人的心跳被续命，残留永不清理）', () => {
    // 旧设计里心跳写回登记表主表，天然会碰到别人的条目。
    // 追加式里心跳是**自己的独立文件** → 刷新自己的不该动别人的。
    //
    // 具体危害：某个持有者已经死了（心跳该停），却被别人刷新 →
    // 自愈一直判它「活着」→ 它的残留变异永远不被清理 → 脏树留着。
    const { dir, ledger } = makeLedger()
    try {
      const mine = join(dir, 'mine.txt')
      const dead = join(dir, 'dead.txt')
      writeFileSync(mine, 'a')
      writeFileSync(dead, 'b')
      registerPending(ledger, mine, join(dir, 'b1'), 'aaa', 'bbb')
      registerPending(ledger, dead, join(dir, 'b2'), 'aaa', 'bbb')

      // 把「死主人」的心跳文件内容改成一个明显更旧的时间戳
      const deadEntry = readEntry(ledger, dead)
      expect(deadEntry?.beatFile).toBeDefined()
      const oldBeat = String(Date.now() - 60_000)
      writeFileSync(deadEntry!.beatFile, oldBeat)

      // 刷新**我的**心跳
      touchPending(ledger, mine)

      const afterBeat = readFileSync(deadEntry!.beatFile, 'utf8')
      expect(
        afterBeat,
        `刷新自己的心跳时把**别人**（已死主人）的心跳也刷新了（${oldBeat} → ${afterBeat}）—— ` +
          `它的残留变异会永远不被自愈`,
      ).toBe(oldBeat)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('清除只删**自己那一条**（不会误删别人的）', () => {
    const { dir, ledger } = makeLedger()
    try {
      const mine = join(dir, 'mine.txt')
      const other = join(dir, 'other.txt')
      writeFileSync(mine, 'a')
      writeFileSync(other, 'b')
      registerPending(ledger, mine, join(dir, 'b1'), 'aaa', 'bbb')
      registerPending(ledger, other, join(dir, 'b2'), 'aaa', 'bbb')

      clearPending(ledger, mine)

      expect(readEntry(ledger, mine), '清除后自己的条目还在').toBeNull()
      expect(readEntry(ledger, other), '清除自己的条目时把**别人**的也删了').toBeDefined()
      expect(readAllEntries(ledger).length, '清除后别人的条目数不对').toBe(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('同一目标被两个进程同时登记 → 保留一条，不报错也不覆盖', () => {
    // 追加式的唯一并发点：同一目标 → 文件名相同 → 独占创建只允许一个成功。
    // 第二个必须**安静地**返回（它意味着「已经有人登记过了」）。
    const { dir, ledger } = makeLedger()
    try {
      const file = join(dir, 'same.txt')
      writeFileSync(file, 'original')
      expect(() => registerPending(ledger, file, join(dir, 'b1'), 'aaa', 'bbb')).not.toThrow()
      expect(() => registerPending(ledger, file, join(dir, 'b2'), 'ccc', 'ddd')).not.toThrow()

      const entries = readAllEntries(ledger)
      expect(entries.length, '同一目标被登记了两次 —— 追加式下应只有一条').toBe(1)
      // 先登记的那条不能被覆盖
      expect(entries[0].originalSha, '后登记的覆盖了先登记的').toBe('aaa')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('心跳旧了就必须判死（哪怕 pid 还在）—— 否则被杀后脏树要等很久才被清', () => {
    // 场景：持有者进程刚被杀，pid 还没从系统里消失（Windows 上实测约 100ms 延迟），
    // 但它**不会再刷新心跳**了。此时若只看 pid → 判成「活着」→ 自愈跳过 → 脏树留着。
    //
    // 判据必须是：**心跳是主判据**，pid 只是辅助。
    const { dir } = makeLedger()
    try {
      const old = Date.now() - 60_000
      expect(
        isLiveOwner({ pid: process.pid, beat: old, at: new Date(old).toISOString() } as never),
        '心跳已停 60 秒却仍被判为「活着」→ 被杀后的脏树要等 STALE_MS 才被清理',
      ).toBe(false)

      // 反向对照：心跳新鲜 + pid 在 → 活着
      expect(
        isLiveOwner({ pid: process.pid, beat: Date.now(), at: new Date().toISOString() } as never),
        '心跳新鲜的活进程被判成死了 → 会偷走别人正在做的变异',
      ).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('ledger 路径传相对名时，登记目录必须落在**绝对路径**下（不得冒到当前目录）', () => {
    // 2026-12-05 实测踩到：开发期用 `--ledger register`（相对名）跑过一轮 →
    // 登记目录 `register.d/` 直接落在**仓库根**，里面 8 条登记的 pid 几乎全死、
    // 备份文件已被删 —— 纯僵尸，还会污染 `git status`、让人以为「有活人在跑变异」。
    //
    // 修法：绝对化做在 ledgerDir() 里，不靠调用方自觉。
    const { dir } = makeLedger()
    try {
      const cwdBefore = process.cwd()
      // 切到一个临时目录当 cwd，模拟「在仓库根跑测试时传了个相对名」
      process.chdir(dir)
      try {
        const relative = ledgerDir('register')
        expect(
          isAbsolute(relative),
          `相对 ledger 路径生成的登记目录不是绝对路径（${relative}）→ 它会落在当前工作目录里`,
        ).toBe(true)
        expect(
          relative.startsWith(dir),
          `登记目录跑到 ${relative} 了 —— 不在调用方给的基准目录下`,
        ).toBe(true)
      } finally {
        process.chdir(cwdBefore)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
