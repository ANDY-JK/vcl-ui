/**
 * 变异登记表的读写与自愈（2026-12-05 从 mutation-control.mjs 抽出）。
 *
 * ## 为什么要有这张表
 *
 * 变异审计会在工作树里**真的改源码**（把 `value < 0 && cents > 0` 改成 `value < 0`），
 * 跑完命令后还原。这期间若进程被杀（Ctrl+C / 任务管理器停 / 上层超时），
 * 工作树就留着那个「看起来完全合理」的 bug —— 代码能编译、测试只差一条，
 * 但下一轮 `check:mutation-audit` 会报「清单漂移」，看起来像清单过期，
 * 实际是**工作树被改坏了**，排查方向完全被带偏。
 *
 * Windows 上 **SIGTERM 不可捕获** —— Node 收到它会直接以 143 退出，
 * `process.on('SIGTERM')` 的 handler 从来不跑（2026-12-05 实测确认）。
 * 所以「被杀时还原」在 Windows 上走不通，只能靠「下次运行先自愈」。
 *
 * ## 自愈必须守住的 4 条边界（每条都有对应用例）
 *
 *   ① 只还原**主人已死**的登记 —— 否则并发运行时会把别人正在做的变异偷走、提前还原，
 *      那个进程随后拿**未变异**的源码跑测试，负向对照变成假绿。
 *   ② 只还原**仍处于变异态**的文件 —— 有人在残留期间手工改过就只报告、绝不覆盖；
 *      改动凭空消失比留个脏文件更糟。
 *   ③ 没还原的登记**必须保留** —— 抹掉登记等于抹掉原文备份的线索。
 *   ④ 读-改-写要加锁 —— 否则并发丢条目，登记凭空消失。
 *
 * ①②③ 在 tests/unit/mutation-control-restore.spec.ts 里；
 * ④ 在 tests/unit/mutation-ledger-lock.spec.ts 里（确定性测法：持锁时另开进程必须被挡住）。
 */
import {
  readFileSync,
  writeFileSync,
  copyFileSync,
  existsSync,
  rmSync,
  mkdirSync,
  renameSync,
  statSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

export const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 12)

/** 持有者多久打一次心跳（毫秒） */
export const HEARTBEAT_MS = Number(process.env.VCL_MUTATION_HEARTBEAT_MS ?? 1000)
/** 心跳多久不更新就认为持有者已经失联（毫秒） */
export const STALE_MS = Number(process.env.VCL_MUTATION_STALE_MS ?? 30000)

/** 同步睡一会儿（Node 没有同步 sleep；Atomics.wait 是标准做法） */
function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4)
  Atomics.wait(new Int32Array(sab), 0, 0, ms)
}

/**
 * 判断进程是否还活着。
 *
 * 用 `process.kill(pid, 0)` 做**存在性检查**。Node 文档对 Windows 的措辞是
 * 「信号参数被忽略、进程被强杀」，但实测（2026-12-05，Node v24.22.3 / Windows）
 * signal=0 是纯检查：被检查的子进程在调用后仍在运行；不存在的 pid 抛 ESRCH。
 * 换环境若不保险，只需替换本函数。
 */
export function isProcessAlive(pid) {
  if (typeof pid !== 'number' || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    // EPERM = 进程存在但当前用户无权发信号 → 它还活着
    return e.code === 'EPERM'
  }
}

/** 读登记表（不存在则返回空表） */
export function readLedger(ledgerPath) {
  try {
    if (!existsSync(ledgerPath)) return {}
    const parsed = JSON.parse(readFileSync(ledgerPath, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (e) {
    // 登记表坏了就**别装作没事** —— 里面的备份路径是唯一的还原线索
    console.error(`⚠️ 登记表读不出来（${ledgerPath}）：${e.message}`)
    console.error('   若里面有未还原的变异，请先人工处理（备份路径就写在那个文件里）。')
    return {}
  }
}

/**
 * 原子写登记表：先写临时文件再改名 —— 避免被写一半的 JSON。
 *
 * ⚠️ Windows 上 `rename` 到**已存在**的目标并不总是成功：
 * 目标正被别的进程持有句柄时会抛 EPERM / EBUSY（2026-12-05 实测踩到：
 * 8 个并发登记时有一个进程直接死在 `binding.rename` 上，那条登记凭空消失）。
 *
 * 所以这里必须**重试**。POSIX 上 rename 原子覆盖，这层重试只是保险；
 * Windows 上它是必需品 —— 不重试就等于「并发下随机丢登记」。
 */
export function writeLedger(ledgerPath, table, attempts = 20) {
  const tmp = `${ledgerPath}.tmp-${process.pid}-${Date.now()}`
  const payload = JSON.stringify(table, null, 2)
  for (let i = 0; i < attempts; i++) {
    try {
      writeFileSync(tmp, payload)
      renameSync(tmp, ledgerPath)
      return
    } catch (e) {
      // 目标被占用是 Windows 上的常态（别的进程刚读完还没关句柄）→ 退避重试
      try {
        rmSync(tmp, { force: true })
      } catch {
        /* 临时文件删不掉不影响下次重试（名字带 pid+时间戳，不会撞） */
      }
      if (i === attempts - 1) {
        // 抛错必须带 cause —— 否则原始错误（EPERM/EBUSY）就丢了，
        // 排查时只剩一句「写入失败」，看不出到底是被占用还是路径不对
        throw new Error(
          `登记表写入失败（重试 ${attempts} 次）：${ledgerPath} —— ${e.code ?? ''} ${e.message}`,
          { cause: e },
        )
      }
      sleepSync(Math.min(20 + i * 20, 200))
    }
  }
}

/* ── 登记表锁 ──
   登记/清除/自愈都是「读整表 → 改 → 写整表」，并发时必须串行。

   锁的模型：**owner.json 本身就是锁**。
   用 `writeFileSync(..., { flag: 'wx' })` 独占创建 —— 已存在就抛 EEXIST，
   底层是 O_EXCL / CREATE_NEW，是原子的（2026-12-05 实测：Windows 上 mkdir
   与 rename 都有各自的坑，只有独占创建是稳的）。

   为什么不用「目录即锁」：释放时要删目录，而并发下 A 释放时 B 可能已经抢到锁
   并重建了目录 —— A 的递归删会把 B 的 owner.json 一起删掉，B 的锁就变成
   「主人不明」，下一个进程可能把它判成陈旧抢走 → 两个进程同时在临界区。
   「owner.json 即锁」没有这个问题：释放只删自己那个文件，且只在自己还是主人时才删。 */

export function ledgerLockDir(ledgerPath) {
  return `${ledgerPath}.lock`
}

function ownerPathOf(lockDir) {
  return join(lockDir, 'owner.json')
}

/** 锁的当前主人（读不出来返回 null） */
function readLockOwner(lockDir) {
  try {
    const raw = readFileSync(ownerPathOf(lockDir), 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/** 锁是否已经陈旧（主人已死，或主人不明且放了很久） */
function lockIsStale(lockDir) {
  const owner = readLockOwner(lockDir)
  if (owner && typeof owner.pid === 'number') {
    return !isProcessAlive(owner.pid)
  }
  // 主人不明（owner.json 被写坏或正在写）→ 看年龄
  try {
    const age = Date.now() - statSync(ownerPathOf(lockDir)).mtimeMs
    return age > STALE_MS
  } catch {
    // owner.json 根本不存在 → 这个锁没人持有（目录是空壳）→ 视为陈旧，可接管
    return true
  }
}

export function acquireLedgerLock(ledgerPath, timeoutMs = 15000) {
  const lockDir = ledgerLockDir(ledgerPath)
  const ownerPath = ownerPathOf(lockDir)
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try {
      mkdirSync(lockDir, { recursive: true })
    } catch {
      /* 目录已存在 —— 无妨，锁本身在 owner.json 上 */
    }
    try {
      // 独占创建：已存在就抛 EEXIST —— 这一步是原子的
      writeFileSync(
        ownerPath,
        JSON.stringify({ pid: process.pid, at: new Date().toISOString() }),
        { flag: 'wx' },
      )
      return lockDir
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      // 锁已被占
      if (lockIsStale(lockDir)) {
        // 主人已死 → 清掉它的 owner.json 再抢
        try {
          rmSync(ownerPath, { force: true })
        } catch {
          /* 删不掉就再等一轮 */
        }
        continue
      }
      if (Date.now() > deadline) {
        // 带上 cause —— 锁等待超时的根因是上一次那个 EEXIST（锁被别人占着），
        // 不带 cause 就只剩一句「超时」，看不出到底是谁占着
        throw new Error(`登记表锁等待超时：${lockDir}`, { cause: e })
      }
      sleepSync(20)
    }
  }
}

/**
 * 释放锁。
 *
 * ⚠️ 只删**自己**那份 owner.json —— 且要先确认主人还是自己。
 * 否则并发下会误删别人的锁：B 抢到锁后，A 的释放把 B 的 owner.json 删了 →
 * B 的临界区形同无锁 → 第三个进程直接进来 → 登记表互相覆盖。
 */
export function releaseLedgerLock(lockDir) {
  try {
    const owner = readLockOwner(lockDir)
    if (owner?.pid !== process.pid) return // 已经不是自己的了 → 绝不能动
    rmSync(ownerPathOf(lockDir), { force: true })
  } catch {
    /* owner.json 已经不在了 → 锁已被回收，不需要处理 */
  }
}

export function withLedgerLock(ledgerPath, fn) {
  const lockDir = acquireLedgerLock(ledgerPath)
  try {
    return fn()
  } finally {
    releaseLedgerLock(lockDir)
  }
}

/**
 * 持有者是否**还活着**。
 *
 * 判据两条同时成立才算活着：进程还在 + 心跳是新的。
 * 心跳的作用是防「pid 被系统回收后复用给别的进程」—— 被复用的进程不会替我们打心跳，
 * 所以心跳一旧就判定失联，自愈照常进行。
 */
export function isLiveOwner(rec) {
  if (!rec || typeof rec.pid !== 'number') return false
  if (!isProcessAlive(rec.pid)) return false
  const beat = typeof rec.beat === 'number' ? rec.beat : Date.parse(rec.at ?? '')
  if (!Number.isFinite(beat)) return false
  return Date.now() - beat < STALE_MS
}

/** 登记一条「未还原的变异」 */
export function registerPending(ledgerPath, file, backup, originalSha, mutatedSha) {
  withLedgerLock(ledgerPath, () => {
    const table = readLedger(ledgerPath)
    table[file] = {
      backup,
      originalSha,
      mutatedSha,
      pid: process.pid,
      at: new Date().toISOString(),
      beat: Date.now(),
    }
    writeLedger(ledgerPath, table)
  })
}

/** 刷新心跳（持有者还在跑） */
export function touchPending(ledgerPath, file) {
  withLedgerLock(ledgerPath, () => {
    const table = readLedger(ledgerPath)
    if (table[file] === undefined) return
    table[file].beat = Date.now()
    writeLedger(ledgerPath, table)
  })
}

/** 从登记表移除一条（已还原） */
export function clearPending(ledgerPath, file) {
  withLedgerLock(ledgerPath, () => {
    const table = readLedger(ledgerPath)
    if (table[file] === undefined) return
    delete table[file]
    writeLedger(ledgerPath, table)
  })
}

/**
 * 自愈：把登记表里所有「主人已死」的残留变异还原掉。
 * 返回还原了几条。
 *
 * ⚠️ 两条不能省的边界：
 *   · **主人还活着就跳过** —— 否则并发运行时会把别人正在做的变异偷走、
 *     提前还原，变异被中途撤销（2026-12-05 实测踩到：质量链第 9 步的自测
 *     把另一条测试正在做的变异还原了，测试读到错状态直接失败）。
 *   · **没还原的登记必须留在表里** —— 抹掉登记等于抹掉原文备份的线索，
 *     那个「有人手工改过、只报告不覆盖」的条目就再也还原不了了。
 */
export function healPending(ledgerPath) {
  return withLedgerLock(ledgerPath, () => {
    const table = readLedger(ledgerPath)
    const files = Object.keys(table)
    if (files.length === 0) return 0
    let healed = 0
    const remaining = {}
    for (const file of files) {
      const rec = table[file]

      if (isLiveOwner(rec)) {
        // 别人正在做这个变异 → 碰不得
        remaining[file] = rec
        continue
      }

      if (!existsSync(file)) {
        console.error(`⚠️ 残留变异无法还原：${file} 已不存在（登记保留）`)
        remaining[file] = rec
        continue
      }

      if (!existsSync(rec.backup)) {
        // 备份没了（临时目录被清）→ 无法还原，只能报告
        console.error(`⚠️ 残留变异无法还原：${file} 的备份已不存在（${rec.backup}）`)
        console.error(`   期望哈希 ${rec.originalSha} —— 请手工确认该文件是否被改坏。`)
        remaining[file] = rec
        continue
      }

      const currentSha = sha(readFileSync(file))

      if (currentSha === rec.originalSha) {
        // 已经是原文了（可能已被别的进程还原过）→ 只需清掉登记
        healed += 1
        try {
          rmSync(rec.backup, { force: true })
        } catch {
          /* 备份删不掉不影响正确性 */
        }
        continue
      }

      // ⚠️ 只有当文件**仍处于被变异的状态**时才还原。
      // 否则会覆盖掉「用户在变异残留期间做的手工修改」——改动凭空消失，
      // 比留着一个脏文件更糟。当前内容既不是原文、也不是变异态 → 说明有人动过它，
      // 此时只报告、绝不覆盖。
      if (rec.mutatedSha !== undefined && currentSha !== rec.mutatedSha) {
        console.error(`⚠️ 残留变异**未自动还原**：${file} 的当前内容（${currentSha}）`)
        console.error(
          `   既不是原文（${rec.originalSha}）也不是变异态（${rec.mutatedSha}）—— 说明有人在残留期间改过它。`,
        )
        console.error(`   原文备份在 ${rec.backup}，请手工比对后再决定要不要还原。`)
        remaining[file] = rec
        continue
      }

      copyFileSync(rec.backup, file)
      const now = sha(readFileSync(file))
      if (now !== rec.originalSha) {
        console.error(`⚠️ 还原后哈希不符：${file} 现在是 ${now}，期望 ${rec.originalSha} —— 请手工检查。`)
        remaining[file] = rec
        continue
      }
      healed += 1
      console.error(`↩️ 自愈：还原了上次未完成的变异 ${file}（${rec.at}）`)
      try {
        rmSync(rec.backup, { force: true })
      } catch {
        /* 备份删不掉不影响正确性 */
      }
    }
    writeLedger(ledgerPath, remaining)
    return healed
  })
}
