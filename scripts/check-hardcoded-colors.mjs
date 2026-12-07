#!/usr/bin/env node
/**
 * 深色面硬编码颜色闸口 — 拦「非 tokens.css 的样式里逐处写死 rgba/十六进制色」。
 *
 * ## 为什么需要（2026-12-07 审查发现）
 *
 * `check:css-tokens` 只查「var() 引用了未声明的令牌」，反过来「根本没用令牌、
 * 直接把 rgba(255,255,255,0.08) 写进规则」它看不见。实测全库 162 处，集中在
 * 恒深色的顶栏 / 扫码页 / 图片预览浮层 —— 这些区域改一档透明度要改十几处，
 * 而且亮暗主题切换时它们本来就不该跟着变（恒深色），恰恰最该收进 L4 私有令牌。
 *
 * ## 判据（零误报设计）
 *
 * 扫 `src/components/**\/*.css`（不含 tokens.css 本身）：
 *   ① 跳过**变量声明行**（`--x: ...`）—— 那里出现字面量是定义，不是违规；
 *   ② 跳过注释块；
 *   ③ 跳过 `mask-image` / `mask` 行 —— `#000` 是遮罩蒙版，不是可见颜色；
 *   ④ 其余行出现 `#rgb/#rrggbb` 或 `rgb()/rgba()/hsl()/hsla()` 且以数字开头
 *      → 记为违规。
 *
 * ## 为什么用棘轮而不是一把清零
 *
 * 一次性清零 90 处会把「互不相同的一次性叠加态」也抽成令牌，制造一堆只被引用
 * 一次的令牌（过度抽象）。故用棘轮：记基线，只许减不许增；新代码写死立刻红。
 *
 * 用法：
 *   node scripts/check-hardcoded-colors.mjs            # 校验（超基线即红）
 *   node scripts/check-hardcoded-colors.mjs --update    # 基线更新（只在减少后跑）
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const COMPONENTS = path.join(ROOT, 'src/components')
const BASELINE = path.join(ROOT, 'hardcoded-colors-baseline.json')

/** 颜色字面量：十六进制、rgb(a)、hsl(a)。刻意不匹配 CSS 命名色（red/blue），
 *  那些在库里只出现在 mask 与测试夹具里，且改名风险高于收益。 */
const COLOR_RE = /(#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d[^)]*\)|hsla?\(\s*\d[^)]*\))/g
/** 遮罩蒙版行：`#000` 在这里是 alpha 通道，不是可见颜色 */
const MASK_RE = /\b(mask-image|mask)\s*:/

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    if (fs.statSync(p).isDirectory()) walk(p, out)
    else if (name.endsWith('.css')) out.push(p)
  }
  return out
}

/** 剥注释：块注释整段去掉；行注释只在行首或前面是空白/分号时去掉（避免误伤 url(https://…)） */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;])```/g, '$1')
}

/** 统计单个文件里的违规颜色数 */
function countViolations(file) {
  const raw = fs.readFileSync(file, 'utf8')
  if (path.basename(file) === 'tokens.css') return { count: 0, lines: [] }
  const lines = stripComments(raw).split('\n')
  const hits = []
  lines.forEach((line, i) => {
    const trimmed = line.trim()
    if (!trimmed) return
    // ① 变量声明行：定义字面量，合法
    if (/^\s*--[a-zA-Z][\w-]*\s*:/.test(line)) return
    // ③ 遮罩蒙版行
    if (MASK_RE.test(line)) return
    // ② 单行多声明（`.a { --x: #fff; color: #000 }`）：
    //    逐个声明段判定，变量声明段里的字面量是定义，不算违规。
    //    之前的实现按整行判，单行写法会把变量定义误报成硬编码（夹具实测踩到）。
    const segs = trimmed.split(';')
    const counted = []
    for (const seg of segs) {
      if (!seg.trim()) continue
      // 变量定义段：段首可能带选择器与左花括号（`.b { --local: ...`），
      // 故用 `(^|[{])\s*--name:` 而不是 `^\s*--name:`。
      if (/(^|[{])\s*--[a-zA-Z][\w-]*\s*:/.test(seg)) continue
      const m = [...seg.matchAll(COLOR_RE)]
      counted.push(...m.map((x) => x[0]))
    }
    if (counted.length) hits.push({ line: i + 1, colors: counted, text: trimmed.slice(0, 100) })
  })
  return { count: hits.reduce((a, b) => a + b.colors.length, 0), lines: hits }
}

function collect() {
  const files = walk(COMPONENTS)
  const byFile = {}
  let total = 0
  for (const f of files) {
    const rel = f
      .split(path.sep)
      .join('/')
      .replace(ROOT.split(path.sep).join('/') + '/', '')
    const { count } = countViolations(f)
    if (count > 0) {
      byFile[rel] = count
      total += count
    }
  }
  return { total, byFile }
}

const isUpdate = process.argv.includes('--update')
const now = collect()

if (isUpdate) {
  fs.writeFileSync(
    BASELINE,
    JSON.stringify(
      {
        _comment:
          '深色面硬编码颜色棘轮基线。只许减不许增：改小后跑 --update 固化；新增文件或增加数量即判红。见 docs/样式统一契约.md §7.1。',
        updatedAt: new Date().toISOString().slice(0, 10),
        total: now.total,
        byFile: now.byFile,
      },
      null,
      2,
    ) + '\n',
  )
  console.log(`✅ 基线已更新：${now.total} 处 / ${Object.keys(now.byFile).length} 个文件`)
  process.exit(0)
}

if (!fs.existsSync(BASELINE)) {
  console.error('❌ 缺基线文件 hardcoded-colors-baseline.json。首次接入先跑 --update。')
  process.exit(1)
}

const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8'))
const problems = []

// ① 总量不得增加
if (now.total > base.total) {
  problems.push(`总量 ${now.total} > 基线 ${base.total}（+${now.total - base.total}）`)
}

// ② 单文件不得增加，且不得出现基线里没有的文件
for (const [file, count] of Object.entries(now.byFile)) {
  const allowed = base.byFile[file] ?? 0
  if (count > allowed) {
    problems.push(`${file}: ${count} > 基线 ${allowed}（+${count - allowed}）`)
  }
}

if (problems.length) {
  console.error('❌ check:hardcoded-colors 未通过：')
  for (const p of problems) console.error('   · ' + p)
  console.error('\n修法：把这些颜色收进组件根的 L4 私有令牌（契约 §7.1），然后重跑。')
  console.error('若确认是合理的一次性叠加态，可在同文件加注释说明后跑 --update 固化基线。')
  // 打印具体位置帮助定位
  for (const [file, count] of Object.entries(now.byFile)) {
    const allowed = base.byFile[file] ?? 0
    if (count <= allowed) continue
    const { lines } = countViolations(path.join(ROOT, file))
    console.error(`\n${file}（超出 ${count - allowed} 处）`)
    for (const h of lines.slice(0, 8)) console.error(`   L${h.line}: ${h.text}`)
  }
  process.exit(1)
}

const improved = base.total - now.total
console.log(
  `✅ check:hardcoded-colors 通过 — 全库 ${now.total} 处（基线 ${base.total}${improved > 0 ? `，已减 ${improved}，可跑 --update 固化` : ''}）`,
)
