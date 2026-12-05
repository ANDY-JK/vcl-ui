/**
 * 变异登记表的**并发安全**自测。
 *
 * ## 为什么单独一条
 *
 * 登记表的所有写操作都是「读整表 → 改 → 写整表」。两个进程同时写，
 * 后写的会把先写的**整张表**覆盖掉 —— 登记凭空消失，登记里记着的原文备份路径也一起没了。
 *
 * 这类缺陷靠「并发跑跑看」是测不出来的：撞不撞得上全看时序，撞不上就一直绿。
 * 所以这里用**确定性**测法：
 *
 *   ① 直接验证「锁被持有时，另一个进程拿不到锁」（持锁者活着 → 锁不能被抢）；
 *   ② 直接验证「持锁者已死时，锁必须能被回收」（否则一次崩溃就把表永久锁死）；
 *   ③ 跑 N 个**真并发**进程各登记一条 → 表里必须有 N 条，一条都不能丢。
 *
 * ①② 在本进程内做（能精确控制），③ 用真并发做（丢条目是可观测的）。
 */
import { describe, it, expect } from 'vitest'
import { spawnSync, spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  acquireLedgerLock,
  releaseLedgerLock,
  ledgerLockDir,
  readLedger,
  writeLedger,
} from '../../scripts/mutation-ledger.mjs'

function makeLedger(): { dir: string; ledger: string } {
  const dir = mkdtempSync(join(tmpdir(), 'mutledger-lock-'))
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
import { acquireLedgerLock, releaseLedgerLock, registerPending } from ${JSON.stringify(
      pathToFileURL(join(process.cwd(), 'scripts', 'mutation-ledger.mjs')).href,
    )}
const mode = process.argv[2]
if (mode === 'probe-lock') {
  // 尝试抢锁：成功就报 GOT=1，被挡住（超时）就报 GOT=0
  const t0 = Date.now()
  let got = 0
  try {
    const lock = acquireLedgerLock(process.argv[3], Number(process.argv[4]))
    got = 1
    releaseLedgerLock(lock)
  } catch {
    got = 0
  }
  console.log('GOT=' + got + ' WAITED=' + (Date.now() - t0))
} else if (mode === 'register') {
  registerPending(process.argv[3], process.argv[4], process.argv[5], 'aaa', 'bbb')
}
`,
  )
  return helper
}

describe('变异登记表 · 并发安全', () => {
  it('锁被持有时，另一个进程必须拿不到锁（不能把活主人的登记表改坏）', () => {
    const { dir, ledger } = makeLedger()
    try {
      // 先占住锁
      const lockDir = acquireLedgerLock(ledger)
      expect(existsSync(ledgerLockDir(ledger)), '锁目录没建起来').toBe(true)

      // 另开一个进程去抢锁 —— 它必须**抢不到**（等够时间后放弃）
      const probe = spawnSync(
        process.execPath,
        [writeHelper(dir), 'probe-lock', ledger, '1200'],
        { encoding: 'utf8', timeout: 30000 },
      )
      const out = `${probe.stdout ?? ''}${probe.stderr ?? ''}`
      const got = /GOT=(\d)/.exec(out)?.[1]
      const waited = Number(/WAITED=(\d+)/.exec(out)?.[1] ?? '-1')
      expect(got, `另一个进程没报出结果：${out}`).toBe('0')
      expect(
        waited,
        `另一个进程没等就被挡住了或立刻拿到了锁 —— 互斥形同虚设：${out}`,
      ).toBeGreaterThanOrEqual(1000)

      // 持锁者放手后，必须能拿到
      releaseLedgerLock(lockDir)
      const after = spawnSync(
        process.execPath,
        [writeHelper(dir), 'probe-lock', ledger, '1200'],
        { encoding: 'utf8', timeout: 30000 },
      )
      const afterOut = `${after.stdout ?? ''}${after.stderr ?? ''}`
      expect(
        /GOT=(\d)/.exec(afterOut)?.[1],
        `持锁者放手后仍拿不到锁 —— 锁被漏释放，后续所有登记都会被卡死：${afterOut}`,
      ).toBe('1')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('持锁者已死时，锁必须能被回收（否则一次崩溃就把表永久锁死）', () => {
    const { dir, ledger } = makeLedger()
    try {
      // 造一个「主人已死」的锁：owner.json 里写一个不存在的 pid
      const lockDir = ledgerLockDir(ledger)
      mkdirSync(lockDir, { recursive: true })
      writeFileSync(
        join(lockDir, 'owner.json'),
        JSON.stringify({ pid: 999999999, at: new Date().toISOString() }),
      )

      // 必须能拿到锁（不能卡死）
      const got = acquireLedgerLock(ledger, 5000)
      expect(got, '主人已死的锁没被回收 —— 表被永久锁死').toBe(ledgerLockDir(ledger))
      // 拿到后 owner.json 必须是自己 —— 说明旧主人的标记确实被换掉了
      const owner = JSON.parse(readFileSync(join(ledgerLockDir(ledger), 'owner.json'), 'utf8'))
      expect(owner.pid, '抢到锁后 owner 还是旧主人的 —— 锁没真正被接管').toBe(process.pid)
      releaseLedgerLock(got)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('写入撞上占用时必须重试，不能让登记凭空消失', async () => {
    // 背景：Windows 上 `rename` 到**已存在**且正被别的进程持有句柄的目标会抛
    // EPERM / EBUSY（2026-12-05 实测踩到：8 进程并发登记时有一个进程直接死在
    // `binding.rename` 上，那条登记凭空消失）。POSIX 上 rename 原子覆盖，这层
    // 重试只是保险；Windows 上它是必需品。
    //
    // 这条用**确定性**测法：先让目标被占住（写入必然失败），
    // 再由**另一个进程**在重试过程中把占用解除 —— 只有**真的会重试**的实现才能写成功。
    // 单次尝试的实现会直接抛错，重试的实现会等到占用解除后写成功。
    //
    // ⚠️ 解除占用必须用子进程，不能用 setTimeout —— writeLedger 的重试是
    // `Atomics.wait` 同步阻塞的，同线程的定时器在阻塞期间根本不会触发。
    const { dir, ledger } = makeLedger()
    try {
      // 先写出一个能读的目标
      writeLedger(ledger, { seed: 1 })

      // 让目标变成一个**非空目录** —— rename 到它必然失败
      rmSync(ledger, { force: true })
      mkdirSync(ledger, { recursive: true })
      writeFileSync(join(ledger, 'blocker'), 'x')

      // 子进程：300ms 后把占用解除
      const releaser = spawn(
        process.execPath,
        [
          '-e',
          `setTimeout(() => { require('node:fs').rmSync(process.argv[1], { recursive: true, force: true }) }, 300)`,
          ledger,
        ],
        { stdio: 'ignore' },
      )

      let threw = false
      let error = ''
      try {
        writeLedger(ledger, { a: 1 })
      } catch (e) {
        threw = true
        error = String(e)
      }
      await new Promise((r) => releaser.on('exit', r))
      expect(
        threw,
        `占用已解除却仍写失败 —— writeLedger 没有重试（Windows 上 rename 撞占用是常态，` +
          `不重试就等于「并发下随机丢登记」）。错误：${error}`,
      ).toBe(false)

      // 内容必须是新表，不是旧的
      const table = readLedger(ledger)
      expect(table.a, '写成功但内容不是新表').toBe(1)
      expect(table.seed, '旧内容没被覆盖').toBeUndefined()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('占用始终不解除时，写入必须**报错**而不是假装成功', () => {
    // 另一半：重试有上限。到顶还不成功就必须抛错 ——
    // 静默吞掉失败的话，调用方以为登记写进去了，实际那张表里根本没有这条，
    // 变异残留时就没法自愈还原。
    const { dir, ledger } = makeLedger()
    try {
      rmSync(ledger, { force: true })
      mkdirSync(ledger, { recursive: true })
      writeFileSync(join(ledger, 'blocker'), 'x')

      let threw = false
      try {
        writeLedger(ledger, { a: 1 }, 3)
      } catch {
        threw = true
      }
      expect(threw, '写入失败却没报错 —— 失败被吞掉，登记根本没落盘却看起来成功了').toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('释放锁时若锁已经属于别人，绝不能把别人的 owner 删掉', () => {
    // 场景：A 拿到锁 → A 被抢占（A 的临界区还没结束，锁被判陈旧被 B 接管）→
    // A 退出临界区、调用 release。若 release 不校验主人，A 会把 **B 的 owner.json** 删掉
    // → B 正在持有的锁变成「无主」→ 第三个进程直接进来 → 登记表互相覆盖。
    //
    // 这条是确定性测法：手动把 owner.json 换成别人的 pid，再调用 release。
    const { dir, ledger } = makeLedger()
    try {
      const lockDir = acquireLedgerLock(ledger)
      const ownerPath = join(ledgerLockDir(ledger), 'owner.json')
      expect(existsSync(ownerPath), '拿到锁后没有 owner.json').toBe(true)

      // 假装锁已经被别人接管
      writeFileSync(
        ownerPath,
        JSON.stringify({ pid: process.pid + 1, at: new Date().toISOString() }),
      )

      releaseLedgerLock(lockDir)

      expect(
        existsSync(ownerPath),
        '释放锁时把别人的 owner.json 删了 —— 别人正在持有的锁变成无主，第三个进程会直接进来',
      ).toBe(true)
      const owner = JSON.parse(readFileSync(ownerPath, 'utf8'))
      expect(owner.pid, '别人的 owner 被覆盖了').toBe(process.pid + 1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('N 个真并发进程各登记一条 → 一条都不能丢', async () => {
    // ⚠️ 这条是**竞态回归哨兵**：单轮可能撞不上，所以跑多轮。
    // 2026-12-05 实测踩到的丢条目就是这么抓到的 —— 8 进程并发时有一个
    // `rename` 打在 Windows 上失败（目标正被别的进程持有句柄），
    // 那条登记凭空消失。修复是给写入加重试。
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
                [helper, 'register', ledger, file, join(dir, `backup-${i}`)],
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

        const table = readLedger(ledger)
        const keys = Object.keys(table)
        expect(
          keys.length,
          `第 ${round} 轮：并发登记后只剩 ${keys.length} 条（应为 ${N}）—— 读-改-写没有加锁，` +
            `或写入撞上 Windows 的 rename 占用失败而没重试，那条登记就凭空消失了。` +
            `实际有的 key：${keys.join(', ')}；登记表路径：${ledger}`,
        ).toBe(N)
        for (let i = 0; i < N; i++) {
          expect(table[join(dir, `target-${i}.txt`)], `第 ${round} 轮：第 ${i} 条登记丢了`).toBeDefined()
        }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }
  })
})
