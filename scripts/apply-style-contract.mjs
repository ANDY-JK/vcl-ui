#!/usr/bin/env node
/**
 * apply-style-contract —— 《样式统一契约》的幂等迁移器（令牌层）
 *
 * 用法：
 *   node scripts/apply-style-contract.mjs            # 干跑（默认 --check）：只统计不落盘
 *   node scripts/apply-style-contract.mjs --check    # 同上
 *   node scripts/apply-style-contract.mjs --write    # 落盘
 *
 * 覆盖范围（严格按契约范围）：
 *   - src/components 下的 .css 与 .vue 的 <style> 段：执行全部 11 条
 *   - src/demos 下的 .css 与 .vue 的 <style> 段：**只做第 (1) 条改名**，不做值替换
 *   - src/components/tokens.css 与 src/components/type-scale.css：正源，完全跳过
 *
 * 11 条规则（判据 = docs/样式统一契约.md §2/§3/§3.2/§4/§5）：
 *   (1) 旧名改名：旧序号间距名 9 个 + 旧字号名 12 个（单遍 old→new，长度降序 alternation）
 *   (2) 间距：间距属性的 calc(Npx * var(--vcl-scale)) → var(--vcl-space-Npx)
 *   (3) 字号：font-size 的 calc(Npx * var(--vcl-scale)) → var(--vcl-font-N)
 *   (4) 行高配对：有 font-size: var(--vcl-font-N) 无 line-height 且无固定高 → 插角色行高
 *   (5) 圆角：4/8/12/16px 的 calc → --vcl-radius-xs/md/lg/xl；999px / 50% → pill / circle
 *   (6) 边框宽：border* / border-width 里的 1px / 1.5px / 2px → --vcl-border-w*
 *   (7) 动效时长：transition/animation 的 150ms/200ms/300ms（0.15s/0.2s/0.3s）→ --vcl-duration-*
 *   (8) 行高比例：裸 1.2/1.4/1.5/1.6/1.7 → --vcl-leading-*；1.25/1.3/1.35/1.55 记 offGrid
 *   (9) 去失效 fallback：首个 :root 块里声明过的 --vcl-* 令牌，var(--x, 字面值) → var(--x)
 *   (10) transition: all → 按本块实际声明的属性展开成属性清单
 *   (11) 裸 #fff/#ffffff/white：background* → surface；color → text-inverse；border* 记 manual
 *
 * 幂等：第二遍 --check 的可自动修复命中数为 0；manual / offGrid 是「刻意不动」的信息项，
 * 不参与退出码判定。不生成任何临时文件。
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

const WRITE = process.argv.includes('--write')
const COMPONENT_ROOT = 'src/components'
const DEMO_ROOT = 'src/demos'
/** 正源：令牌定义手工维护，迁移器绝不触碰 */
const TOKEN_SOURCE_FILES = new Set(['tokens.css', 'type-scale.css'])

/** (1) 改名表 —— 新名与任何旧名都不重合，所以重复应用是幂等的 */
const RENAMES = {
  // 旧序号式间距名（§9.2）：数字是序号不是像素值，改名后并入像素值命名
  '--vcl-space-1': '--vcl-space-4px',
  '--vcl-space-2': '--vcl-space-8px',
  '--vcl-space-3': '--vcl-space-12px',
  '--vcl-space-4': '--vcl-space-16px',
  '--vcl-space-5': '--vcl-space-20px',
  '--vcl-space-6': '--vcl-space-20px', // 与 5 同值，合并到同一档
  '--vcl-space-8': '--vcl-space-24px',
  '--vcl-space-10': '--vcl-space-32px',
  '--vcl-space-12': '--vcl-space-40px',
  // 旧字号名（§9.1）
  '--vcl-fs-9': '--vcl-font-9',
  '--vcl-fs-10': '--vcl-font-10',
  '--vcl-fs-11': '--vcl-font-11',
  '--vcl-fs-12': '--vcl-font-12',
  '--vcl-fs-13': '--vcl-font-13',
  '--vcl-fs-14': '--vcl-font-14',
  '--vcl-fs-15': '--vcl-font-15',
  '--vcl-fs-16': '--vcl-font-16',
  '--vcl-fs-18': '--vcl-font-18',
  '--vcl-fs-20': '--vcl-font-20',
  '--vcl-fs-22': '--vcl-font-22',
  '--vcl-fs-28': '--vcl-font-28',
}

/** 长度降序 alternation + 右侧边界：--vcl-space-1 不会吃掉 --vcl-space-12 / --vcl-space-1px */
const RENAME_RE = new RegExp(
  `(${Object.keys(RENAMES)
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})(?![\\w-])`,
  'g',
)

/** (2) 间距档位（px 值进名字；1 / 2px 恒定不缩，刻意不在表里） */
const SPACE_SET = new Set([4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 64])
/** (3) 字号档位（§3 表） */
const FONT_SET = new Set([11, 12, 13, 14, 15, 16, 18, 20, 22, 28])
/** (5) 圆角档位 */
const RADIUS_SET = new Map([
  [4, '--vcl-radius-xs'],
  [8, '--vcl-radius-md'],
  [12, '--vcl-radius-lg'],
  [16, '--vcl-radius-xl'],
])
/** (4) 字号档位 → 复合字体角色（只收有行高角色的档） */
const ROLE_BY_FONT = new Map([
  [11, 'caption'],
  [12, 'label'],
  [13, 'body'],
  [14, 'control'],
  [15, 'subtitle'],
  [18, 'title'],
  [20, 'heading'],
])
/** (8) 行高比例档位 */
const LEADING = new Map([
  ['1.2', 'tight'],
  ['1.4', 'snug'],
  ['1.5', 'normal'],
  ['1.6', 'relaxed'],
  ['1.7', 'loose'],
])
/** (8) 刻意不归一的行高比例 —— 只记录，交给域组判断 */
const LEADING_OFF_GRID = new Set(['1.25', '1.3', '1.35', '1.55'])
/** (7) 时长档位 */
const DURATION_LITERAL = new Map([
  ['150ms', 'fast'],
  ['0.15s', 'fast'],
  ['200ms', 'normal'],
  ['0.2s', 'normal'],
  ['300ms', 'slow'],
  ['0.3s', 'slow'],
])
/** (10) transition: all 的候选属性（固定输出顺序） */
const TRANSITION_CANDIDATES = [
  'color',
  'background-color',
  'border-color',
  'box-shadow',
  'opacity',
  'transform',
  'width',
  'height',
  'max-height',
  'max-width',
  'min-height',
  'inset',
  'margin',
  'padding',
  'flex-basis',
  'grid-template-columns',
  // 状态规则里真实在变的两个属性（复核实测：active 字重、hover 滤镜）。
  // 不在任务原表里，但「列出真正变化的属性」的目标要求收进来，否则由渐变变瞬变。
  'font-weight',
  'filter',
]
/** 无论本块声明与否都参与过渡的四件套 + 位移/缩放 */
const TRANSITION_ALWAYS = ['color', 'background-color', 'border-color', 'box-shadow', 'opacity', 'transform']

const CALC_SCALE_RE = /calc\(\s*([\d.]+)px\s*\*\s*var\(--vcl-scale\)\s*\)/g

/* ------------------------------------------------------------------ *
 * CSS 扫描基础：剥注释（等长填空格，偏移不变）
 * ------------------------------------------------------------------ */

function maskComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
}

/** 把 var(...) 整段（含嵌套）等长掩成空格：用于只认「裸值」的判定（§11） */
function maskVarSpans(value) {
  if (!value.includes('var(')) return value
  const chars = value.split('')
  let i = 0
  while (i < value.length) {
    const idx = value.indexOf('var(', i)
    if (idx === -1) break
    let depth = 1
    let k = idx + 4
    while (k < value.length && depth > 0) {
      if (value[k] === '(') depth++
      else if (value[k] === ')') depth--
      k++
    }
    for (let p = idx; p < k; p++) if (chars[p] !== '\n') chars[p] = ' '
    i = k
  }
  return chars.join('')
}

/**
 * 扫描声明：返回 { propStart, propEnd, valueStart, valueEnd, prop, value }。
 * 跳过注释、字符串、@规则前置；值内允许换行与括号，遇顶层 ; / } 收束。
 */
function scanDeclarations(css) {
  const masked = maskComments(css)
  const n = masked.length
  const decls = []
  let i = 0
  let atDeclStart = true
  while (i < n) {
    const ch = masked[i]
    if (ch === '{' || ch === '}' || ch === ';') {
      atDeclStart = true
      i++
      continue
    }
    if (!atDeclStart) {
      i++
      continue
    }
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (ch === '@') {
      let j = i + 1
      let str = null
      while (j < n) {
        const c = masked[j]
        if (str) {
          if (c === '\\') j++
          else if (c === str) str = null
          j++
          continue
        }
        if (c === '"' || c === "'") {
          str = c
          j++
          continue
        }
        if (c === '{' || c === ';') break
        j++
      }
      i = j < n ? j + 1 : n
      atDeclStart = true
      continue
    }
    const m = /^(-{0,2}[a-zA-Z][-a-zA-Z0-9]*)\s*:\s*/.exec(masked.slice(i))
    if (!m) {
      atDeclStart = false
      i++
      continue
    }
    const propStart = i
    const propEnd = i + m[1].length
    const valueStart = i + m[0].length
    let j = valueStart
    let paren = 0
    let str = null
    while (j < n) {
      const c = masked[j]
      if (str) {
        if (c === '\\') j += 2
        else {
          if (c === str) str = null
          j++
        }
        continue
      }
      if (c === '"' || c === "'") {
        str = c
        j++
        continue
      }
      if (c === '(') paren++
      else if (c === ')') paren--
      else if (paren === 0 && (c === ';' || c === '}')) break
      j++
    }
    decls.push({
      propStart,
      propEnd,
      valueStart,
      valueEnd: j,
      prop: m[1].toLowerCase(),
      value: css.slice(valueStart, j),
    })
    i = j
    atDeclStart = true
  }
  return decls
}

/** 最内层规则块（不含嵌套花括号）→ { start, end, selector }，start/end 为块体边界 */
function findBlocks(css) {
  const masked = maskComments(css)
  const blocks = []
  const stack = []
  for (let i = 0; i < masked.length; i++) {
    const ch = masked[i]
    if (ch === '{') {
      stack.push(i)
      continue
    }
    if (ch !== '}') continue
    const start = stack.pop()
    if (start == null) continue
    if (masked.slice(start + 1, i).includes('{')) continue
    let selStart = start - 1
    while (selStart >= 0 && masked[selStart] !== '}' && masked[selStart] !== '{') selStart--
    blocks.push({ start: start + 1, end: i, selector: masked.slice(selStart + 1, start).trim() })
  }
  return blocks
}

function applyEdits(text, edits) {
  if (edits.length === 0) return text
  const sorted = [...edits].sort((a, b) => b.start - a.start)
  let out = text
  for (const e of sorted) out = out.slice(0, e.start) + e.text + out.slice(e.end)
  return out
}

function lineOf(text, index) {
  let line = 1
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === '\n') line++
  return line
}

/* ------------------------------------------------------------------ *
 * 单条声明层面的值变换
 * ------------------------------------------------------------------ */

function isSpacingProp(prop) {
  if (['gap', 'row-gap', 'column-gap', 'inset', 'top', 'right', 'bottom', 'left'].includes(prop)) return true
  return /^(padding|margin|inset|scroll-margin|scroll-padding)(-|$)/.test(prop)
}

function isBorderWidthProp(prop) {
  if (prop === 'border' || prop === 'border-width') return true
  return /^border-(top|right|bottom|left|inline|block)(-|$)/.test(prop)
}

function isRadiusProp(prop) {
  if (prop === 'border-radius') return true
  if (/^border-(top|bottom)-(left|right)-radius$/.test(prop)) return true
  return /^border-(start|end)-(start|end)-radius$/.test(prop)
}

function isDurationProp(prop) {
  return /^(transition|animation)(-duration)?$/.test(prop)
}

function isBackgroundProp(prop) {
  return prop === 'background' || prop === 'background-color'
}

function isBorderColorishProp(prop) {
  return prop === 'border-color' || prop === 'border' || /^border-(top|right|bottom|left|inline|block)(-|$)/.test(prop)
}

/**
 * (9) 去掉已声明令牌的失效 fallback：var(--vcl-x, 字面值) → var(--vcl-x)。
 * 只处理 tokens.css 首个 :root 块里声明过的令牌；未声明 / 主题块才声明的保留。
 */
function stripDeclaredFallbacks(value, declaredTokens, onHit) {
  if (!value.includes('var(')) return value
  let out = ''
  let i = 0
  while (i < value.length) {
    const idx = value.indexOf('var(', i)
    if (idx === -1) {
      out += value.slice(i)
      break
    }
    out += value.slice(i, idx)
    let depth = 1
    let k = idx + 4
    while (k < value.length && depth > 0) {
      if (value[k] === '(') depth++
      else if (value[k] === ')') depth--
      k++
    }
    if (depth !== 0) {
      out += value.slice(idx)
      break
    }
    const inner = value.slice(idx + 4, k - 1)
    let comma = -1
    let d = 0
    for (let p = 0; p < inner.length; p++) {
      if (inner[p] === '(') d++
      else if (inner[p] === ')') d--
      else if (inner[p] === ',' && d === 0) {
        comma = p
        break
      }
    }
    if (comma === -1) {
      out += value.slice(idx, k)
    } else {
      const name = inner.slice(0, comma).trim()
      if (declaredTokens.has(name)) {
        out += `var(${name})`
        onHit()
      } else {
        out += value.slice(idx, k)
      }
    }
    i = k
  }
  return out
}

/** 单条声明的值变换；返回 { value, changed, hits } */
function transformValue(prop, value, ctx) {
  const hits = { spacing: 0, fontSize: 0, radius: 0, border: 0, duration: 0, leading: 0, fallback: 0, white: 0 }
  let v = value

  // (9) fallback 收敛（所有属性通用）
  v = stripDeclaredFallbacks(v, ctx.declaredTokens, () => hits.fallback++)

  // (2) 间距
  if (isSpacingProp(prop)) {
    v = v.replace(CALC_SCALE_RE, (m, raw) => {
      const n = Number(raw)
      if (!Number.isInteger(n) || !SPACE_SET.has(n)) return m
      hits.spacing++
      return `var(--vcl-space-${n}px)`
    })
  }

  // (3) 字号 —— 只换「整值就是一个 calc(...)」的声明；max(12px, calc(...)) 这类
  //     保留原式：裸 px 是可读性下限，拆开后 check:css-scale 会判裸值
  if (prop === 'font-size') {
    const m = /^\s*calc\(\s*([\d.]+)px\s*\*\s*var\(--vcl-scale\)\s*\)\s*(?:!important\s*)?$/.exec(v)
    if (m) {
      const n = Number(m[1])
      if (Number.isInteger(n) && FONT_SET.has(n)) {
        hits.fontSize++
        v = `var(--vcl-font-${n})${/!important/.test(m[0]) ? ' !important' : ''}`
      }
    }
  }

  // (5) 圆角
  if (isRadiusProp(prop)) {
    v = v.replace(CALC_SCALE_RE, (m, raw) => {
      const n = Number(raw)
      if (!Number.isInteger(n) || !RADIUS_SET.has(n)) return m
      hits.radius++
      return `var(${RADIUS_SET.get(n)})`
    })
    v = v.replace(/(?<![\w.])999px(?![\w.])/g, () => {
      hits.radius++
      return 'var(--vcl-radius-pill)'
    })
    v = v.replace(/(?<![\w.])50%(?![\w.%])/g, () => {
      hits.radius++
      return 'var(--vcl-radius-circle)'
    })
  }

  // (6) 边框宽（注意 border-radius 不参与）
  if (isBorderWidthProp(prop)) {
    v = v.replace(/(?<![\w.])1\.5px(?![\w.])/g, () => {
      hits.border++
      return 'var(--vcl-border-w-control)'
    })
    v = v.replace(/(?<![\w.])2px(?![\w.])/g, () => {
      hits.border++
      return 'var(--vcl-border-w-strong)'
    })
    v = v.replace(/(?<![\w.])1px(?![\w.])/g, () => {
      hits.border++
      return 'var(--vcl-border-w)'
    })
  }

  // (7) 动效时长
  if (isDurationProp(prop)) {
    v = v.replace(/(?<![\w.])(150ms|0\.15s|200ms|0\.2s|300ms|0\.3s)(?![\w])/g, (m) => {
      hits.duration++
      return `var(--vcl-duration-${DURATION_LITERAL.get(m)})`
    })
  }

  // (8) 行高比例（只认整值；1.25/1.3/1.35/1.55 记 offGrid 不动）
  if (prop === 'line-height') {
    const m = /^(\s*)([\d.]+)(\s*!important\s*)?$/.exec(v)
    if (m) {
      const ratio = m[2]
      if (LEADING.has(ratio)) {
        hits.leading++
        v = `${m[1]}var(--vcl-leading-${LEADING.get(ratio)})${m[3] ?? ''}`
      } else if (LEADING_OFF_GRID.has(ratio)) {
        ctx.offGrid.push({ prop, value: value.trim() })
      }
    }
  }

  // (11) 裸白：只认 var() 之外的裸值（fallback 里的 hex 不是裸值，不参与）
  if (isBackgroundProp(prop) || prop === 'color' || isBorderColorishProp(prop)) {
    const maskedV = maskVarSpans(v)
    const bare = []
    for (const m of maskedV.matchAll(/#fff(?:fff)?(?![\da-f])/gi)) bare.push({ start: m.index, end: m.index + m[0].length })
    for (const m of maskedV.matchAll(/(?<![\w-])white(?![\w-])/gi)) {
      bare.push({ start: m.index, end: m.index + m[0].length })
    }
    if (bare.length > 0) {
      if (isBackgroundProp(prop) || prop === 'color') {
        const replacement = isBackgroundProp(prop) ? 'var(--vcl-color-surface)' : 'var(--vcl-color-text-inverse)'
        for (const b of bare.sort((a, b) => b.start - a.start)) {
          v = v.slice(0, b.start) + replacement + v.slice(b.end)
          hits.white++
        }
      } else {
        // border* 上的白：契约要求「保持不动并计入 manual」
        ctx.manual.push({ prop, value: value.trim(), kind: '裸白在 border*' })
      }
    }
  }

  // (11) 其它裸 hex —— 一律不动，只在报告里列（var() fallback 里的 hex 不算裸值）
  const restHexes = new Set()
  for (const m of maskVarSpans(v).matchAll(/#[0-9a-f]{3,8}\b/gi)) {
    const raw = m[0].toLowerCase()
    if (raw === '#fff' || raw === '#ffffff') continue
    restHexes.add(raw)
  }
  if (restHexes.size > 0) {
    ctx.otherHex.push({ prop, value: value.trim(), hex: [...restHexes].join(' ') })
  }

  return { value: v, changed: v !== value, hits }
}

/* ------------------------------------------------------------------ *
 * (4) 行高配对
 * ------------------------------------------------------------------ */

const KEYFRAME_SELECTOR_RE = /^(from|to|\d+(?:\.\d+)?%)$/

function insertLineHeights(css, ctx) {
  const blocks = findBlocks(css)
  const edits = []
  for (const b of blocks) {
    if (KEYFRAME_SELECTOR_RE.test(b.selector) || b.selector.startsWith('@')) continue
    const body = css.slice(b.start, b.end)
    const decls = scanDeclarations(body)
    if (decls.length === 0) continue
    if (decls.some((d) => d.prop === 'line-height')) continue
    const fs = decls.find((d) => d.prop === 'font-size')
    if (!fs) continue
    const m = /^\s*var\(--vcl-font-(\d+)\)\s*(?:!important\s*)?$/.exec(fs.value)
    if (!m) continue
    const role = ROLE_BY_FONT.get(Number(m[1]))
    if (!role) continue
    if (decls.some((d) => d.prop === 'height' || d.prop === 'min-height' || d.prop === 'max-height')) {
      ctx.lineHeightSkipped.push({ prop: 'font-size', value: fs.value.trim() })
      continue
    }
    const lineStart = body.lastIndexOf('\n', fs.propStart) + 1
    const indent = body.slice(lineStart, fs.propStart)
    const absEnd = b.start + fs.valueEnd
    const tail = css[absEnd]
    if (tail === ';') {
      edits.push({ start: absEnd + 1, end: absEnd + 1, text: `\n${indent}line-height: var(--vcl-text-${role}-line);` })
    } else {
      edits.push({ start: absEnd, end: absEnd, text: `;\n${indent}line-height: var(--vcl-text-${role}-line)` })
    }
    ctx.lineHeight++
  }
  return applyEdits(css, edits)
}

/* ------------------------------------------------------------------ *
 * (10) transition: all → 属性清单
 * ------------------------------------------------------------------ */

function detectDurationToken(value) {
  const m = /var\(--vcl-(?:transition|duration)-(fast|normal|slow)\)/.exec(value)
  if (m) return m[1]
  for (const [lit, tier] of DURATION_LITERAL) {
    const re = new RegExp(`(?<![\\w.])${lit.replace('.', '\\.')}(?![\\w])`)
    if (re.test(value)) return tier
  }
  return null
}

function detectEasing(value) {
  const m = /cubic-bezier\([^)]*\)|ease-in-out|ease-out|ease-in|\blinear\b|\bease\b/.exec(value)
  return m ? m[0] : 'ease'
}

function transitionPropsFor(declared) {
  const picked = new Set(TRANSITION_ALWAYS)
  const names = [...declared]
  if (declared.has('width') || declared.has('inline-size')) picked.add('width')
  if (declared.has('height') || declared.has('block-size')) picked.add('height')
  if (declared.has('max-height')) picked.add('max-height')
  if (declared.has('max-width')) picked.add('max-width')
  if (declared.has('min-height')) picked.add('min-height')
  if (names.some((p) => p === 'inset' || p.startsWith('inset-') || ['top', 'right', 'bottom', 'left'].includes(p))) {
    picked.add('inset')
  }
  if (names.some((p) => p === 'margin' || p.startsWith('margin-'))) picked.add('margin')
  if (names.some((p) => p === 'padding' || p.startsWith('padding-'))) picked.add('padding')
  if (declared.has('flex-basis')) picked.add('flex-basis')
  if (declared.has('grid-template-columns')) picked.add('grid-template-columns')
  if (declared.has('font-weight')) picked.add('font-weight')
  if (declared.has('filter')) picked.add('filter')
  return TRANSITION_CANDIDATES.filter((p) => picked.has(p))
}

/** 选择器 a 是否是 b 的「状态变体」（b = a + :hover / .active / [attr] 等修饰）。
 *  用于 transition: all 展开时把兄弟状态规则真正在变的属性也收进来
 *  （合成用例：`.tab{transition:all .15s}` + `.tab.active{font-weight:600}` → 必须含 font-weight）。 */
function isStateOf(base, sel) {
  const bases = base.split(',').map((s) => s.trim()).filter(Boolean)
  const sels = sel.split(',').map((s) => s.trim()).filter(Boolean)
  for (const bs of bases) {
    for (const ss of sels) {
      if (ss === bs || !ss.startsWith(bs)) continue
      const next = ss[bs.length]
      if (next && !/[\w-]/.test(next)) return true
    }
  }
  return false
}

function rewriteTransitionAll(css, ctx) {
  const blocks = findBlocks(css)
  const edits = []
  for (const b of blocks) {
    const body = css.slice(b.start, b.end)
    const decls = scanDeclarations(body)
    const decl = decls.find((d) => d.prop === 'transition' && /^\s*all(?:\s|$)/i.test(d.value))
    if (!decl) continue
    const raw = decl.value
    if (raw.includes(',')) {
      ctx.transitionSkipped.push({ prop: 'transition', value: raw.trim() })
      continue
    }
    const duration = detectDurationToken(raw)
    if (!duration) {
      ctx.transitionSkipped.push({ prop: 'transition', value: raw.trim() })
      continue
    }
    const easing = detectEasing(raw)
    const declared = new Set(decls.map((d) => d.prop))
    // 兄弟状态规则（.x:hover / .x.active / .x[attr]）真正在变的属性也收进来
    for (const other of blocks) {
      if (other === b) continue
      if (!isStateOf(b.selector, other.selector)) continue
      for (const d of scanDeclarations(css.slice(other.start, other.end))) declared.add(d.prop)
    }
    const props = transitionPropsFor(declared)
    const next = props.map((p) => `${p} var(--vcl-duration-${duration}) ${easing}`).join(', ')
    edits.push({ start: b.start + decl.valueStart, end: b.start + decl.valueEnd, text: next })
    ctx.transitionAll++
  }
  return applyEdits(css, edits)
}

/* ------------------------------------------------------------------ *
 * 单个样式片段迁移
 * ------------------------------------------------------------------ */

/** (1) 改名 —— 对整份文件生效（旧名可能出现在 <style>、内联 style 属性或 script 默认值里；
 *  按契约 §9「全库一次性替换」。纯改名不改变任何值，也不动模板结构。） */
function renameOnly(text, ctx) {
  return text.replace(RENAME_RE, (m) => {
    ctx.rename++
    ctx.renamedFiles.add(m)
    return RENAMES[m]
  })
}

/** (2)(3)(5)(6)(7)(8)(9)(11) 声明层 + (4) 行高配对 + (10) transition: all */
function applyValueRules(css, ctx) {
  // 声明层
  const decls = scanDeclarations(css)
  const edits = []
  for (const d of decls) {
    const beforeManual = ctx.manual.length
    const beforeOffGrid = ctx.offGrid.length
    const beforeHex = ctx.otherHex.length
    const r = transformValue(d.prop, css.slice(d.valueStart, d.valueEnd), ctx)
    // 行号按声明在**本文本**里的位置算（插入行高发生在后面）
    const line = lineOf(css, d.propStart)
    for (let k = beforeManual; k < ctx.manual.length; k++) ctx.manual[k].line = line
    for (let k = beforeOffGrid; k < ctx.offGrid.length; k++) ctx.offGrid[k].line = line
    for (let k = beforeHex; k < ctx.otherHex.length; k++) ctx.otherHex[k].line = line
    if (r.changed) {
      edits.push({ start: d.valueStart, end: d.valueEnd, text: r.value })
      ctx.spacing += r.hits.spacing
      ctx.fontSize += r.hits.fontSize
      ctx.radius += r.hits.radius
      ctx.border += r.hits.border
      ctx.duration += r.hits.duration
      ctx.leading += r.hits.leading
      ctx.fallback += r.hits.fallback
      ctx.white += r.hits.white
    }
  }
  let text = applyEdits(css, edits)

  // (4) 行高配对
  text = insertLineHeights(text, ctx)

  // (10) transition: all
  text = rewriteTransitionAll(text, ctx)

  return text
}

/* ------------------------------------------------------------------ *
 * 文件遍历与主流程
 * ------------------------------------------------------------------ */

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) {
      walk(p, out)
      continue
    }
    if (/\.(css|vue)$/.test(name)) out.push(p.replaceAll('\\', '/'))
  }
  return out
}

function scopedCssSegments(text, isVue) {
  if (!isVue) return [{ text, offset: 0 }]
  const segs = []
  for (const m of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) {
    segs.push({ text: m[1], offset: m.index + m[0].indexOf('>') + 1 })
  }
  return segs
}

/**
 * 从 tokens.css 提取「基准令牌」集合（(9) 的判据白名单）：
 *   ① 首个 `:root` 块；② `:root, [data-vcl-density]` 密度组（间距/控件令牌就在这里声明）。
 * 两处的令牌都随 tokens.css 一起加载，fallback 都是死值；主题块/媒体块才声明的令牌不在内
 * （那里 fallback 仍可能是降级通道）。
 */
function declaredBaseTokens(cssText) {
  const names = new Set()
  for (const b of findBlocks(cssText)) {
    const sel = b.selector.replace(/\s+/g, ' ').trim()
    if (sel !== ':root' && sel !== ':root, [data-vcl-density]') continue
    for (const d of scanDeclarations(cssText.slice(b.start, b.end))) {
      if (d.prop.startsWith('--')) names.add(d.prop)
    }
  }
  return names
}

function newStats() {
  return {
    filesScanned: 0,
    filesChanged: 0,
    rename: 0,
    spacing: 0,
    fontSize: 0,
    lineHeight: 0,
    radius: 0,
    border: 0,
    duration: 0,
    leading: 0,
    fallback: 0,
    transitionAll: 0,
    white: 0,
    renamedFiles: new Set(),
    lineHeightSkipped: [],
    transitionSkipped: [],
    manual: [],
    offGrid: [],
    otherHex: [],
    changedFiles: [],
  }
}

const componentFiles = walk(COMPONENT_ROOT).filter((f) => !TOKEN_SOURCE_FILES.has(f.split('/').pop()))
const demoTokens = walk(DEMO_ROOT)
const tokensSource = walk(COMPONENT_ROOT).find((f) => f.split('/').pop() === 'tokens.css')
const declaredTokens = tokensSource ? declaredBaseTokens(readFileSync(tokensSource, 'utf8')) : new Set()

const stats = newStats()

function processFile(file, { valueRules }) {
  const src = readFileSync(file, 'utf8')
  const isVue = file.endsWith('.vue')
  const ctx = { ...stats, valueRules, declaredTokens }
  ctx.lineHeightSkipped = []
  ctx.transitionSkipped = []
  ctx.manual = []
  ctx.offGrid = []
  ctx.otherHex = []
  ctx.renamedFiles = new Set()
  ctx.rename = 0
  ctx.spacing = 0
  ctx.fontSize = 0
  ctx.lineHeight = 0
  ctx.radius = 0
  ctx.border = 0
  ctx.duration = 0
  ctx.leading = 0
  ctx.fallback = 0
  ctx.transitionAll = 0
  ctx.white = 0

  // (1) 改名先落到整份文件（含内联 style 属性 / script 默认值；纯改名不动模板结构）
  let out = renameOnly(src, ctx)

  // 值替换只落在 .css 全文或 .vue 的 <style> 段
  if (valueRules) {
    if (!isVue) {
      out = applyValueRules(out, ctx)
    } else {
      const segs = scopedCssSegments(out, true)
      let rebuilt = ''
      let last = 0
      for (const seg of segs) {
        rebuilt += out.slice(last, seg.offset)
        rebuilt += applyValueRules(seg.text, ctx)
        last = seg.offset + seg.text.length
      }
      rebuilt += out.slice(last)
      out = rebuilt
    }
  }
  const changed = out !== src

  // 汇总到全局统计（行号已在迁移时按原文定位，不随插入行漂移）
  stats.filesScanned++
  stats.rename += ctx.rename
  stats.spacing += ctx.spacing
  stats.fontSize += ctx.fontSize
  stats.lineHeight += ctx.lineHeight
  stats.radius += ctx.radius
  stats.border += ctx.border
  stats.duration += ctx.duration
  stats.leading += ctx.leading
  stats.fallback += ctx.fallback
  stats.transitionAll += ctx.transitionAll
  stats.white += ctx.white
  for (const x of ctx.renamedFiles) stats.renamedFiles.add(x)
  for (const x of ctx.lineHeightSkipped) stats.lineHeightSkipped.push({ file, ...x })
  for (const x of ctx.transitionSkipped) stats.transitionSkipped.push({ file, ...x })
  for (const x of ctx.manual) stats.manual.push({ file, ...x })
  for (const x of ctx.offGrid) stats.offGrid.push({ file, ...x })
  for (const x of ctx.otherHex) stats.otherHex.push({ file, ...x })
  if (changed) {
    stats.filesChanged++
    stats.changedFiles.push(file)
    if (WRITE) writeFileSync(file, out)
  }
  return out
}

for (const file of componentFiles) processFile(file, { valueRules: true })
for (const file of demoTokens) processFile(file, { valueRules: false })

/* ------------------------------------------------------------------ *
 * 报告
 * ------------------------------------------------------------------ */

const fixable =
  stats.rename +
  stats.spacing +
  stats.fontSize +
  stats.lineHeight +
  stats.radius +
  stats.border +
  stats.duration +
  stats.leading +
  stats.fallback +
  stats.transitionAll +
  stats.white

const mode = WRITE ? '✍️  写入' : '🔍 干跑（--check）'
console.log(`${mode} — 扫描 ${stats.filesScanned} 个文件，${stats.filesChanged} 个需要改动`)
console.log('')
console.log('各规则命中数：')
const rows = [
  ['(1) 旧名改名', stats.rename, `${stats.renamedFiles.size} 种旧名`],
  ['(2) 间距 calc → --vcl-space-*', stats.spacing, ''],
  ['(3) 字号 calc → --vcl-font-*', stats.fontSize, ''],
  ['(4) 行高配对（插入 line-height）', stats.lineHeight, ''],
  ['(5) 圆角 → --vcl-radius-*', stats.radius, ''],
  ['(6) 边框宽 → --vcl-border-w*', stats.border, ''],
  ['(7) 动效时长 → --vcl-duration-*', stats.duration, ''],
  ['(8) 行高比例 → --vcl-leading-*', stats.leading, ''],
  ['(9) 去掉失效 fallback', stats.fallback, ''],
  ['(10) transition: all 展开', stats.transitionAll, ''],
  ['(11) 裸白 → 语义色', stats.white, ''],
]
for (const [label, count, note] of rows) {
  console.log(`  ${label.padEnd(34, ' ')} ${String(count).padStart(5)}${note ? `  （${note}）` : ''}`)
}

const skipped = stats.lineHeightSkipped.length + stats.transitionSkipped.length
console.log('')
console.log(`跳过数：${skipped}`)
for (const s of stats.lineHeightSkipped.slice(0, 10)) {
  console.log(`  ${s.file}  固定高不补行高：${s.prop}: ${s.value}`)
}
for (const s of stats.transitionSkipped.slice(0, 10)) {
  console.log(`  ${s.file}  时长不在档位/带逗号，保留：${s.prop}: ${s.value}`)
}
if (skipped > 20) console.log(`  …还有 ${skipped - 20} 处`)

console.log('')
console.log(`manual 清单（刻意不动，file:line 原文）：${stats.manual.length} 处`)
for (const m of stats.manual.slice(0, 40)) {
  console.log(`  ${m.file}:${m.line}  ${m.prop}: ${m.value}${m.kind ? `  [${m.kind}]` : ''}`)
}
if (stats.manual.length > 40) console.log(`  …还有 ${stats.manual.length - 40} 处`)

console.log('')
console.log(`offGrid 行高（1.25 / 1.3 / 1.35 / 1.55，不动，交域组判断）：${stats.offGrid.length} 处`)
for (const m of stats.offGrid.slice(0, 20)) console.log(`  ${m.file}:${m.line}  ${m.prop}: ${m.value}`)
if (stats.offGrid.length > 20) console.log(`  …还有 ${stats.offGrid.length - 20} 处`)

console.log('')
console.log(`其它 hex（未改动，仅列出）：${stats.otherHex.length} 处`)
for (const m of stats.otherHex.slice(0, 40)) {
  console.log(`  ${m.file}:${m.line}  ${m.prop}: ${m.value}  （${m.hex}）`)
}
if (stats.otherHex.length > 40) console.log(`  …还有 ${stats.otherHex.length - 40} 处`)

console.log('')
if (WRITE) {
  if (stats.changedFiles.length) {
    console.log(`已写入 ${stats.changedFiles.length} 个文件：`)
    for (const f of stats.changedFiles) console.log(`  ${f}`)
  } else {
    console.log('没有需要写入的文件（已幂等）。')
  }
  process.exit(0)
}

if (fixable > 0) {
  console.error(`✖ apply-style-contract --check 未通过：${fixable} 处可按契约自动迁移，跑 --write 落盘。`)
  process.exit(1)
}
console.log(
  `✅ apply-style-contract --check 通过 — 可自动迁移命中 0 处（manual ${stats.manual.length} / offGrid ${stats.offGrid.length} / 其它 hex ${stats.otherHex.length} 仅记录）`,
)
process.exit(0)
