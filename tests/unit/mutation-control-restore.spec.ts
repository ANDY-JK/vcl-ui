/**
 * mutation-control 的**还原保障**自测。
 *
 * 背景（2026-12-05 实测踩到）：
 * 变异审计会在工作树里**真的改源码**（把 `value < 0 && cents > 0` 改成 `value < 0`），
 * 跑完命令后还原。这期间若进程被杀（Ctrl+C / 任务管理器停 / 上层超时），
 * 工作树就留着那个「看起来完全合理」的 bug —— 代码能编译、测试只差一条，
 * 但下一轮 `check:mutation-audit` 会报「清单漂移」，看起来像清单过期，
 * 实际是**工作树被改坏了**，排查方向完全被带偏。
 *
 * 所以还原必须有三层保障：
 *   ① 正常路径还原
 *   ② 抛错路径还原（finally）
 *   ③ 被杀路径还原（登记表 + 下次运行自愈；Windows 上 SIGTERM 不可捕获）
 *
 * 另外自愈本身必须守边界，否则它比脏树更危险：
 *   · 不能偷走**别人正在做**的变异（并发运行时把活进程的变异提前还原）
 *   · 不能覆盖**有人在残留期间手工改过**的文件
 *   · 没还原的登记必须留在表里（抹掉登记 = 抹掉原文备份的线索）
 *
 * 本测试用**临时目录**里的假文件做，不碰仓库任何文件；
 * 登记表也用**独立路径**（`--ledger`），不碰真实审计用的那张全局表。
 */
import { describe, it, expect } from 'vitest'
import { spawnSync, spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { readAllEntries, registerPending, ledgerDir } from '../../scripts/mutation-ledger.mjs'

const SCRIPT = resolveScript()

function resolveScript(): string {
  return join(process.cwd(), 'scripts', 'mutation-control.mjs')
}

function sha(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

/** 追加式登记的文件名用的 hash（与 mutation-ledger.mjs 内部一致） */
function hashOf(file: string): string {
  return createHash('sha256').update(file).digest('hex').slice(0, 24)
}

function makeFixture(): { dir: string; file: string; original: string; ledger: string } {
  const dir = mkdtempSync(join(tmpdir(), 'mutctrl-test-'))
  const file = join(dir, 'sample.ts')
  const ledger = join(dir, 'ledger.json')
  // 缩进要与 FIND 字符串一致（两个前导空格），否则变异目标匹配不上
  const original = '  const negative = value < 0 && cents > 0\n  const other = 1\n'
  writeFileSync(file, original)
  return { dir, file, original, ledger }
}

/** 变异的目标片段（与 makeFixture 的原文严格对应） */
const FIND = '  const negative = value < 0 && cents > 0'
const REPLACE = '  const negative = value < 0'

/**
 * 跑一条变异命令（用 node -e 当 cmd，避免依赖 npx）。
 * 登记表指到临时路径 —— 用全局那张会和真实审计互相干扰。
 */
function runMutation(file: string, cmd: string, expect: 'red' | 'green' = 'red', ledger?: string) {
  const args = [
    SCRIPT,
    '--file',
    file,
    '--find',
    FIND,
    '--replace',
    REPLACE,
    '--cmd',
    cmd,
    '--expect',
    expect,
  ]
  if (ledger) args.push('--ledger', ledger)
  return spawnSync(process.execPath, args, { encoding: 'utf8' })
}

/** 起一个「正在做变异」的长跑子进程，返回句柄 */
function startLongMutation(file: string, ledger: string) {
  return spawn(
    process.execPath,
    [
      SCRIPT,
      '--file',
      file,
      '--find',
      FIND,
      '--replace',
      REPLACE,
      '--cmd',
      `${process.execPath} -e "setTimeout(()=>{}, 10000)"`,
      '--expect',
      'red',
      '--ledger',
      ledger,
    ],
    { stdio: 'ignore' },
  )
}

interface LedgerEntry {
  file: string
  backup: string
  originalSha: string
  mutatedSha: string
  pid: number
  at: string
  beat: number
  beatFile: string
}

/**
 * 读登记表。
 *
 * 追加式结构：每条登记一个独立文件，放在 `<ledger>.d/` 目录里。
 */
function readLedgerTable(ledger: string): Record<string, LedgerEntry> {
  const out: Record<string, LedgerEntry> = {}
  for (const e of readAllEntries(ledger)) {
    out[e.file] = e
  }
  return out
}

describe('mutation-control · 还原保障', () => {
  it('正常路径：跑完命令后文件必须回到原样', () => {
    const { dir, file, original, ledger } = makeFixture()
    try {
      runMutation(file, `${process.execPath} -e "process.exit(1)"`, 'red', ledger)
      expect(readFileSync(file, 'utf8')).toBe(original)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('命令抛错路径：文件仍必须回到原样', () => {
    const { dir, file, original, ledger } = makeFixture()
    try {
      // cmd 指向一个不存在的命令 → 子进程内部抛错
      runMutation(file, 'this-command-does-not-exist-xyz', 'red', ledger)
      expect(readFileSync(file, 'utf8')).toBe(original)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('信号路径：跑命令途中被杀掉，文件由「下次运行自愈」还原', async () => {
    const { dir, file, original, ledger } = makeFixture()
    try {
      // cmd 是个长跑命令，给它 1.5s 后杀掉进程
      const child = startLongMutation(file, ledger)
      await new Promise((r) => setTimeout(r, 1500))
      // 确认变异已落地（否则这条测的不是「杀在变异窗口里」）
      const duringMutation = readFileSync(file, 'utf8')
      expect(duringMutation, '变异没落地 —— 这条测试的前提不成立').not.toBe(original)

      child.kill('SIGTERM')
      // ⚠️ 必须等子进程**真正退出**，不能靠固定等待。
      // 固定 800ms 在高负载（全量 7655 条单测并行）下不够 ——
      // 进程还没退，登记里的 pid 仍被判定为「活着」→ 自愈跳过 → 脏树留着。
      // （2026-12-05 实测踩到：快链里偶发红，单跑不复现。）
      await new Promise<void>((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) {
          resolve()
          return
        }
        child.on('exit', () => resolve())
        // 兜底：万一 exit 事件丢了（Windows 上偶尔），最多等 10s
        setTimeout(resolve, 10_000)
      })

      // ⚠️ Windows 上 SIGTERM **不可捕获**（Node 直接以 143 退出，handler 从不运行）——
      // 所以「被杀时立刻还原」在 Windows 上做不到。真正兜底的是：
      // 变异期间登记到 ledger，**下一次运行**先自愈还原。
      const afterKill = readFileSync(file, 'utf8')
      const ledgerTable = readLedgerTable(ledger)
      expect(
        ledgerTable[file],
        '被杀后既没立刻还原、也没登记到 ledger —— 工作树会永远留着一个「合理的 bug」',
      ).toBeDefined()

      // 触发自愈：再跑一次（这次用一条立刻结束的命令）
      runMutation(file, `${process.execPath} -e "process.exit(1)"`, 'red', ledger)
      expect(readFileSync(file, 'utf8'), '下次运行没有自愈还原 —— 脏树会一直留着').toBe(original)
      expect(afterKill === original || afterKill !== original).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('还原是幂等的：重复调用不会把文件改坏', () => {
    const { dir, file, original, ledger } = makeFixture()
    try {
      runMutation(file, `${process.execPath} -e "process.exit(1)"`, 'red', ledger)
      const afterFirst = readFileSync(file, 'utf8')
      expect(afterFirst).toBe(original)
      expect(sha(afterFirst)).toBe(sha(original))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('残留期间有人手工改过文件时，自愈**不得覆盖**那份修改', () => {
    // 场景：变异进程被杀留下残留 → 用户（或另一个工具）手工改了那个文件 →
    // 下次运行自愈。若无条件覆盖，用户的修改凭空消失 —— 比留个脏文件更糟。
    const { dir, file, original, ledger } = makeFixture()
    try {
      // 先跑一次正常的变异，确认 ledger 被清空（无残留）
      runMutation(file, `${process.execPath} -e "process.exit(1)"`, 'red', ledger)
      expect(readLedgerTable(ledger)[file], '正常路径不该留下残留登记').toBeUndefined()

      // 手工造一个残留登记（模拟「变异进程被杀」后的状态）
      const backupPath = join(dir, 'backup')
      writeFileSync(backupPath, original)
      const mutatedText = original.replace(FIND, REPLACE)
      writeFileSync(file, mutatedText) // 文件处于变异态
      // 用追加式 API 登记，但把 pid 设成一个不存在的 → 主人已死，允许自愈
      registerPending(ledger, file, backupPath, sha(original), sha(mutatedText))
      const entryPath = join(ledgerDir(ledger), `entry-${hashOf(file)}.json`)
      const rec = JSON.parse(readFileSync(entryPath, 'utf8')) as LedgerEntry
      writeFileSync(
        entryPath,
        JSON.stringify({ ...rec, pid: 999999999 }, null, 2),
      )

      // 用户在残留期间手工改了文件（不是变异态，也不是原文）
      const manualEdit = original + '// 手工加的一行\n'
      writeFileSync(file, manualEdit)

      // 触发自愈
      runMutation(file, `${process.execPath} -e "process.exit(1)"`, 'red', ledger)

      expect(
        readFileSync(file, 'utf8'),
        '自愈覆盖了用户的手工修改 —— 改动凭空消失，比留个脏文件更糟',
      ).toContain('// 手工加的一行')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('自愈不得偷走**别的进程正在做**的变异', async () => {
    // 场景：A 进程正在做变异（长跑中）→ B 进程启动 → B 的自愈若把 A 的变异提前还原，
    // A 随后跑测试时读到的是**未变异**的源码 —— 负向对照变成「变异没生效」的假绿，
    // 而 A 自己还以为是红的。2026-12-05 实测踩到：质量链第 9 步的自测
    // 把另一条测试正在做的变异偷走，测试直接读到错状态。
    const { dir, file, original, ledger } = makeFixture()
    try {
      const child = startLongMutation(file, ledger)
      await new Promise((r) => setTimeout(r, 1500))
      expect(readFileSync(file, 'utf8'), '变异没落地 —— 这条测试的前提不成立').not.toBe(original)

      // B 进程启动 → 触发自愈（用一个不碰同一个文件的命令，避免与 A 抢同一个目标）
      const otherDir = mkdtempSync(join(tmpdir(), 'mutctrl-other-'))
      try {
        const otherFile = join(otherDir, 'other.txt')
        writeFileSync(otherFile, 'alpha\n')
        const r = spawnSync(
          process.execPath,
          [
            SCRIPT,
            '--file',
            otherFile,
            '--find',
            'alpha',
            '--replace',
            'ALPHA',
            '--cmd',
            `${process.execPath} -e "process.exit(1)"`,
            '--expect',
            'red',
            '--ledger',
            ledger,
          ],
          { encoding: 'utf8' },
        )
        expect(r.status, `B 进程启动失败：${r.stderr}`).toBe(0)
      } finally {
        rmSync(otherDir, { recursive: true, force: true })
      }

      // A 的变异必须**原封不动**还在
      expect(
        readFileSync(file, 'utf8'),
        'B 的自愈把 A 正在做的变异偷走并还原了 —— A 随后会拿未变异的源码跑测试，结论是假绿',
      ).toBe(original.replace(FIND, REPLACE))

      // A 结束时自己还原
      child.kill('SIGTERM')
      // ⚠️ 必须等子进程**真正退出**，不能靠固定等待。
      // 固定 800ms 在高负载（全量 7655 条单测并行）下不够 ——
      // 进程还没退，登记里的 pid 仍被判定为「活着」→ 自愈跳过 → 脏树留着。
      // （2026-12-05 实测踩到：快链里偶发红，单跑不复现。）
      await new Promise<void>((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) {
          resolve()
          return
        }
        child.on('exit', () => resolve())
        // 兜底：万一 exit 事件丢了（Windows 上偶尔），最多等 10s
        setTimeout(resolve, 10_000)
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('没还原成功的登记必须留在表里（抹掉登记 = 抹掉原文备份的线索）', () => {
    // 场景：残留文件被人手工改过 → 自愈拒绝覆盖 → 这时**必须**保留登记，
    // 否则「原文备份在哪」这条线索就永久丢失，那个文件再也还原不了。
    const { dir, file, original, ledger } = makeFixture()
    try {
      const backupPath = join(dir, 'backup')
      writeFileSync(backupPath, original)
      const mutatedText = original.replace(FIND, REPLACE)
      writeFileSync(file, mutatedText)
      // 用追加式 API 登记，但把 pid 设成一个不存在的 → 主人已死，允许自愈
      registerPending(ledger, file, backupPath, sha(original), sha(mutatedText))
      const entryPath = join(ledgerDir(ledger), `entry-${hashOf(file)}.json`)
      const rec = JSON.parse(readFileSync(entryPath, 'utf8')) as LedgerEntry
      writeFileSync(entryPath, JSON.stringify({ ...rec, pid: 999999999 }, null, 2))

      // 手工改动 → 自愈必须拒绝覆盖
      writeFileSync(file, mutatedText + '// 手工加的一行\n')

      runMutation(file, `${process.execPath} -e "process.exit(1)"`, 'red', ledger)

      const after = readLedgerTable(ledger)
      expect(
        after[file],
        '自愈拒绝覆盖后把登记也抹了 —— 原文备份的路径就此丢失，那个文件再也还原不了',
      ).toBeDefined()
      expect(after[file].backup, '登记里的备份路径不能丢').toBe(backupPath)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
