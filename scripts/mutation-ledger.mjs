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
  readdirSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'

export const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 12)

/** 持有者多久打一次心跳（毫秒） */
export const HEARTBEAT_MS = Number(process.env.VCL_MUTATION_HEARTBEAT_MS ?? 1000)
/**
 * 心跳多久不更新就认为持有者已经失联（毫秒）。
 *
 * 取 **3 倍心跳间隔**：既能容忍磁盘/CPU 忙时的偶发延迟（漏掉一次心跳），
 * 又能让自愈在几秒内生效 —— 30 秒太长，脏树会在这段时间里被看到、
 * 甚至被提交（2026-12-05 实测踩到：快链里自愈跳过 → 脏树留着）。
 */
export const STALE_MS = Number(process.env.VCL_MUTATION_STALE_MS ?? HEARTBEAT_MS * 3)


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


/* ── 登记表：每条登记一个独立文件（追加式，无需锁） ──

   ## 为什么不用「单文件 + 锁」

   单文件方案要保护「读整表 → 改 → 写整表」，而文件锁在 Windows 上有一堆竞态：
   「检查归属」与「删除」之间无法原子化、owner 内容非原子写、
   接管时的删除可能误删刚建好的新主人…
   实测 40 轮里 40 轮都丢条目，越修越复杂（2026-12-05）。

   ## 追加式：没有共享状态，就没有锁的必要

   · **登记** = 写一个独立文件（文件名含目标路径的 hash）→ 不碰别人的条目
   · **自愈** = 扫目录，逐个处理 → 也不需要互斥
   · **清除** = 删一个文件 → 删的是自己那一条，不会误删别人的
   · 唯一的并发点：两个进程给**同一个目标**登记 → 文件名相同 →
     用独占创建（flag:'wx'）保证只有一个成功；另一个视为「已经登记过了」

   心跳也各占一个文件（放在同一目录下，名字带 hash），
   刷新心跳 = 写自己的心跳文件 → 不碰任何共享状态。

   ## 目录布局

   <ledger>.d/
     entry-<hash>.json     一条登记（目标文件路径在内容里）
     beat-<hash>.txt       该条登记的心跳（毫秒时间戳）
 */

/**
 * 登记表目录：`<ledger>.d/`。
 *
 * ⚠️ **必须用绝对路径**（2026-12-05 实测踩到）：
 * 若调用方传相对名（如 `--ledger register`），目录会落在**当前工作目录**下 ——
 * 跑测试时 cwd 是仓库根 → 仓库根凭空多出一个 `register.d/`，里面是
 * 一堆 pid 已死、备份文件已被删的僵尸登记。
 * 既污染工作树（`git status` 里冒出来），又让人以为「有活人在跑变异」。
 *
 * 绝对化在这里做，而不是要求每个调用方自觉 ——
 * 靠自觉的约定迟早会有人忘（这一条就是这么漏出来的）。
 */
export function ledgerDir(ledgerPath) {
  return `${resolve(ledgerPath)}.d`
}

function entryFileName(file) {
  return `entry-${createHash('sha256').update(file).digest('hex').slice(0, 24)}.json`
}

function beatFileName(file) {
  return `beat-${createHash('sha256').update(file).digest('hex').slice(0, 24)}.txt`
}

function entryPathOf(ledgerPath, file) {
  return join(ledgerDir(ledgerPath), entryFileName(file))
}

function beatPathOf(ledgerPath, file) {
  return join(ledgerDir(ledgerPath), beatFileName(file))
}

/** 读一条登记（不存在返回 null） */
export function readEntry(ledgerPath, file) {
  try {
    const raw = readFileSync(entryPathOf(ledgerPath, file), 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/** 列出全部登记 */
export function readAllEntries(ledgerPath) {
  const dir = ledgerDir(ledgerPath)
  let names
  try {
    names = readdirSync(dir)
  } catch {
    return []
  }
  const out = []
  for (const name of names) {
    if (!name.startsWith('entry-') || !name.endsWith('.json')) continue
    try {
      const parsed = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      if (parsed && typeof parsed.file === 'string') out.push(parsed)
    } catch {
      /* 写了一半的条目 → 当它不存在（登记方会重试） */
    }
  }
  return out
}

/**
 * 持有者是否**还活着**。
 *
 * ⚠️ 判据的次序很重要（2026-12-05 实测踩到）：
 * **心跳是主判据，pid 只是辅助**。
 *
 * 反过来的写法（先看 pid 还在不在）有个漏洞：进程被杀后到**真正退出**之间，
 * 那段时间里 pid 仍然存在（Windows 上实测 kill 后约 100ms 内仍能探测到），
 * 于是被判成「活着」→ 自愈跳过 → 脏树留着。
 * 而那次被杀恰恰发生在「进程最可能马上死」的时刻 —— 下一条命令紧接着跑，
 * 正好落在那个窗口里。
 *
 * 心跳不会骗人：持有者每 HEARTBEAT_MS 刷新一次，**死了就不会再刷新**。
 * 所以心跳一旧（超过 STALE_MS）就是失联，不管 pid 还在不在。
 * pid 探活只用来把「pid 还在但心跳旧」的情况**提前**判死（不必等满 STALE_MS）。
 */
export function isLiveOwner(rec) {
  if (!rec || typeof rec.pid !== 'number') return false
  const beat = readBeat(rec)
  if (beat === null) return false
  // 心跳是主判据：超过 STALE_MS 没人刷新 → 持有者已经死了
  if (Date.now() - beat >= STALE_MS) return false
  // 心跳还新鲜，但 pid 已经不在 → 进程正在退出/已死（不用等满 STALE_MS）
  if (!isProcessAlive(rec.pid)) return false
  return true
}

/**
 * 读心跳。
 *
 * 心跳存在**独立的 per-file 文件**里，不在登记表主表里 ——
 * 因为刷新心跳若也要拿登记表锁，就会和「别的进程正在登记」互相阻塞：
 * 锁被占着 → 心跳刷不上 → 心跳看起来旧了 → 被判成「主人已死」→
 * 登记被清掉 → 那条变异再也还原不了。
 * （2026-12-05 实测踩到：8 进程并发登记只剩 7 条。）
 */
function readBeat(rec) {
  if (typeof rec.beatFile === 'string') {
    try {
      const raw = readFileSync(rec.beatFile, 'utf8')
      const n = Number(raw.trim())
      if (Number.isFinite(n) && n > 0) return n
    } catch {
      /* 心跳文件读不到 → 退回登记里的 beat */
    }
  }
  const beat = typeof rec.beat === 'number' ? rec.beat : Date.parse(rec.at ?? '')
  return Number.isFinite(beat) ? beat : null
}


/** 登记一条「未还原的变异」 */
export function registerPending(ledgerPath, file, backup, originalSha, mutatedSha) {
  const dir = ledgerDir(ledgerPath)
  mkdirSync(dir, { recursive: true })
  const beatFile = beatPathOf(ledgerPath, file)
  const entryPath = entryPathOf(ledgerPath, file)
  const entry = {
    file,
    backup,
    originalSha,
    mutatedSha,
    pid: process.pid,
    at: new Date().toISOString(),
    beat: Date.now(),
    beatFile,
  }
  try {
    writeFileSync(beatFile, String(Date.now()))
  } catch {
    /* 心跳文件写不了 → 退回登记内嵌的 beat */
  }
  try {
    // 独占创建：同一目标被两个进程同时登记时，只有一个能建成 ——
    // 另一个视为「已经登记过了」，不覆盖、不报错。
    writeFileSync(entryPath, JSON.stringify(entry, null, 2), { flag: 'wx' })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
    return
  }
  // 写完立刻回读校验：自己的条目必须还在（否则等于没登记）
  if (readEntry(ledgerPath, file) === null) {
    throw new Error(`登记写入校验失败：${file} 写完后读不到`)
  }
}

/**
 * 刷新心跳（持有者还在跑）。
 *
 * ⚠️ **故意不拿锁**：心跳文件是 per-file 的，写它不会影响别人的登记。
 * 拿锁反而会造成死结（见 readBeat 的说明）。
 */
export function touchPending(ledgerPath, file) {
  // 写自己的心跳文件 → 不碰任何共享状态 → 不会被别人的操作阻塞。
  // ⚠️ 这里**不能**去读登记表主表再写回去（旧设计）：那要拿锁，
  //    锁被占着时心跳就刷不上 → 心跳看起来旧了 → 登记被误判为死亡。
  try {
    writeFileSync(beatPathOf(ledgerPath, file), String(Date.now()))
  } catch {
    /* 写不了就算了，下一轮会退回内嵌 beat */
  }
}

/** 从登记表移除一条（已还原） */
export function clearPending(ledgerPath, file) {
  // 删的是**自己那一条**的独立文件 → 不会误删别人的
  try {
    rmSync(entryPathOf(ledgerPath, file), { force: true })
  } catch {
    /* 删不掉不影响正确性 */
  }
  try {
    rmSync(beatPathOf(ledgerPath, file), { force: true })
  } catch {
    /* 心跳文件删不掉不影响正确性 */
  }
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
/**
 * 自愈：把**主人已死**的残留变异还原掉。返回还原了几条。
 *
 * ⚠️ 两条不能省的边界：
 *   · **主人还活着就跳过** —— 否则并发运行时会把别人正在做的变异偷走、
 *     提前还原，变异被中途撤销（2026-12-05 实测踩到：质量链第 9 步的自测
 *     把另一条测试正在做的变异还原了，测试读到错状态直接失败）。
 *   · **没还原成功的登记必须留在表里** —— 抹掉登记等于抹掉原文备份的线索，
 *     那个「有人手工改过、只报告不覆盖」的条目就再也还原不了了。
 *
 * 追加式结构下，**不需要锁**：每条登记是独立文件，处理一条不影响别的。
 */
export function healPending(ledgerPath) {
  const entries = readAllEntries(ledgerPath)
  if (entries.length === 0) return 0
  let healed = 0
  for (const rec of entries) {
    const file = rec.file

    if (isLiveOwner(rec)) {
      // 别人正在做这个变异 → 碰不得
      console.error(
        `⏭️ 自愈跳过 ${file}：登记的变异还有活着的主人（pid ${rec.pid}）`,
      )
      continue
    }

    if (!existsSync(file)) {
      console.error(`⚠️ 残留变异无法还原：${file} 已不存在（登记保留）`)
      continue
    }

    if (!existsSync(rec.backup)) {
      // 备份没了（临时目录被清）→ 无法还原，只能报告
      console.error(`⚠️ 残留变异无法还原：${file} 的备份已不存在（${rec.backup}）`)
      console.error(`   期望哈希 ${rec.originalSha} —— 请手工确认该文件是否被改坏。`)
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
      clearPending(ledgerPath, file)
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
      continue
    }

    copyFileSync(rec.backup, file)
    const now = sha(readFileSync(file))
    if (now !== rec.originalSha) {
      console.error(`⚠️ 还原后哈希不符：${file} 现在是 ${now}，期望 ${rec.originalSha} —— 请手工检查。`)
      continue
    }
    healed += 1
    console.error(`↩️ 自愈：还原了上次未完成的变异 ${file}（${rec.at}）`)
    try {
      rmSync(rec.backup, { force: true })
    } catch {
      /* 备份删不掉不影响正确性 */
    }
    clearPending(ledgerPath, file)
  }
  return healed
}
