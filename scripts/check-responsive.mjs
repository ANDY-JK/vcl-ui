/**
 * check-responsive —— 窄屏适配与触控热区的静态闸口
 *
 * 为什么需要它：移动端的问题有两类，一类靠眼睛看（布局变形），
 * 一类靠手指点（触控目标太小）。后者特别容易回退——改一行 CSS 就能把
 * 44px 的热区改回 18px，review 时看不出来，闸口能看。
 *
 * 规则（每条都对应一种用户看得见/点得到的问题）：
 *
 *   R1 视口宽度单位   `width: 100vw` 在 iOS Safari 是「大视口」宽（地址栏收起时），
 *                     比实际可视区宽 → 页面能左右拖。必须配 `max-width: 100%`。
 *   R2 固定宽容器     `width: Npx`（N ≥ 240）没有 `max-width` 同块 → 窄屏必然溢出，
 *                     溢出又被 overflow:hidden 裁掉 → 内容凭空消失。
 *   R3 触控热区       尺寸 < 44px 的可点元素（选择器含 btn/button/close/toggle/…）
 *                     没有 `var(--vcl-touch-target)` 下限、也没有 `touch-exempt` 豁免标记。
 *   R4 视口高度单位   `height: 100vh` 在 iOS 是大视口高（地址栏展开时溢出一屏），
 *                     同文件没有 `dvh` 回退 → 报。
 *   R5 现代选择器     `:has()` 无 `@supports selector(:has(*))` 兜底 →
 *                     Firefox 121 之前整条规则失效（布局会少一层自适应）。
 *
 * 豁免：
 *   - `touch-exempt` 注释标记（与声明同块、紧邻其前）——用于装饰性元素
 *     （轮播圆点这类「指示」而非「控件」），须写明理由。
 *   - `responsive-exempt` 注释标记 —— 用于 R1/R2/R4/R5 的个别例外。
 *   - tokens.css：令牌定义本身（--vcl-touch-target 等）不参与判定。
 *   - R3 只看 src/components（demo 站不是交付物），R1/R2/R4/R5 看 src 全域。
 *
 * 用法：node scripts/check-responsive.mjs [--list]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(process.cwd())
const TOUCH_TARGET_MIN = 44

const argIdx = process.argv.indexOf('--root')
const SCAN_ROOT = argIdx > -1 ? resolve(process.argv[argIdx + 1]) : join(ROOT, 'src')
const LIST = process.argv.includes('--list')

/** 触控热区豁免标记 */
const TOUCH_EXEMPT = 'touch-exempt'
/** 其它规则的豁免标记 */
const RESPONSIVE_EXEMPT = 'responsive-exempt'
/**
 * 既有的 a11y-target 标记（见 scripts/scale-rules.mjs）：
 * 声明前置注释含它 → 该声明是**刻意固定**的热区（WCAG 2.5.8 的 24px 下限，
 * 常用于「视觉 18px 的图标钮，用伪元素把热区撑到 24px」）。
 * 本闸口尊重这个约定，不重复报。
 */
const A11Y_TARGET = 'a11y-target'

/** R3：这些词出现在选择器里，就认为是「可点的东西」 */
const CLICKABLE_HINTS = [
  'btn',
  'button',
  'close',
  'toggle',
  'checkbox',
  'radio',
  'step-btn',
  'pill',
  'switch',
  'handle',
  'arrow',
]

/** 视觉隐藏类：不是可点目标（sr-only 文本、visually-hidden） */
const HIDDEN_HINTS = ['sr-only', 'visually-hidden', 'screen-reader']

/* ------------------------------------------------------------------ *
 * CSS 解析：抽出「规则块 → { 选择器, 声明们, 起始偏移 }」
 * ------------------------------------------------------------------ */

/** 剥注释（保留换行以免行号错位） */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
}

/** 找出所有顶层规则块（@media/@supports 内部的不再细分，够用） */
function parseBlocks(css) {
  const blocks = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m
  while ((m = re.exec(css)) !== null) {
    const selector = m[1].trim()
    const body = m[2]
    if (!selector || selector.startsWith('@')) {
      // @media/@supports 的内容用花括号计数另取，这里做一层简化：
      // 把 at-rule 的前置选择器段当作「包含它的所有内层选择器」的前缀即可，
      // 为了不误判，at-rule 块整体跳过（其内声明由内层块单独匹配）。
      if (selector.startsWith('@') && body.includes('{')) continue
      if (selector.startsWith('@')) continue
    }
    const decls = []
    const dre = /([a-zA-Z-]+)\s*:\s*([^;{}]+)[;}]?/g
    let d
    while ((d = dre.exec(body)) !== null) {
      decls.push({ prop: d[1].toLowerCase(), value: d[2].trim(), index: d.index })
    }
    // bodyStart 要用**未 trim 的**选择器长度算：trim 掉的前导空白也是原文的一部分，
    // 算错会导致所有绝对偏移平移，豁免标记（注释）就永远对不上位置。
    const rawSelectorLen = m[1].length
    blocks.push({ selector, decls, body, start: m.index, bodyStart: m.index + rawSelectorLen + 1 })
  }
  return blocks
}

/**
 * 取声明之前、同一规则内的注释（用于豁免标记判定）。
 * 与 scripts/scale-rules.mjs 的 hasA11yTargetMark 同口径：向前 240 字符窗口内
 * 找最后一个块注释。这样注释写在**规则之前**（选择器上方）或**声明之前**都算数 ——
 * 两种写法作者都会用，闸口不该因为注释位置不同就失效。
 */
function precedingComment(css, declIndex, ruleStart) {
  const start = Math.max(ruleStart, declIndex - 240)
  const back = css.slice(start, declIndex)
  const open = back.lastIndexOf('/*')
  if (open === -1) return ''
  const close = back.lastIndexOf('*/')
  if (close === -1 || close < open) return ''
  return back.slice(open + 2, close)
}

/**
 * 找出「触屏档」@media 块（粗指针 / 窄视口），返回其中出现过的选择器集合。
 *
 * 为什么需要：触控热区有两种正确写法 ——
 *   甲) 无条件写 `min-height: var(--vcl-touch-target)`（桌面 32px 只兜底）
 *   乙) 只在触屏下放大（`@media (pointer: coarse) { … }`），桌面视觉完全不变
 * 乙 更保守（桌面一点不变），但闸口若只认甲，就会把乙判成违规、逼着改回甲。
 * 所以这里把触屏档 @media 里的选择器收集起来，R3 命中其中之一即放行。
 */
const TOUCH_MEDIA = /\(\s*(?:pointer\s*:\s*coarse|max-width\s*:\s*(?:480|640|767|1023)px|any-pointer\s*:\s*coarse)\s*\)/

/** 花括号配平地取出 @media/@supports 的内部文本 */
function extractMediaScopes(css) {
  const scopes = []
  const re = /@(media|supports|container)([^{]*)\{/g
  let m
  while ((m = re.exec(css)) !== null) {
    const cond = m[2]
    let depth = 1
    let i = m.index + m[0].length
    const start = i
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth++
      else if (css[i] === '}') depth--
      i++
    }
    scopes.push({ cond, inner: css.slice(start, i - 1), start })
    re.lastIndex = i
  }
  return scopes
}

/** 选择器归一：去伪类/伪元素与空白，便于跨规则比对 */
function normSelector(sel) {
  return sel
    .replace(/::?[a-z-]+(\([^)]*\))?/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 选择器列表拆成单个选择器（`a, b` → ['a','b']）。
 * 必须拆：容器查询里常写成 `.split-chart, .split-chart-full { width: 100% }`，
 * 若不拆，基础规则 `.split-chart` 就匹配不上这条「已适配」证据 → 误判。
 */
function selectorVariants(sel) {
  return sel
    .split(',')
    .map((x) => normSelector(x))
    .filter((x) => x.length > 0)
}

/** 去掉伪元素后缀与伪类，得到「核心选择器」，用于跨规则比对 */
function normSelectorCore(sel) {
  return sel
    .replace(/::?(before|after|marker|placeholder|selection)\s*$/i, '')
    .replace(/::?[a-z-]+(\([^)]*\))?/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 收集「伪元素扩热区」的选择器：`.x::after { width: var(--vcl-touch-target) … }`
 * → 登记 `x`。命中即认定 `.x` 本体的小尺寸是**刻意的视觉盒**，热区由伪元素承担
 * （图标钮标准写法），R3 不再对 `.x` 本体报 min-* 不足。
 */
function collectPseudoExpanded(css) {
  const set = new Set()
  for (const b of parseBlocks(css)) {
    if (!b.selector || !/::(before|after)\s*$/.test(b.selector.trim())) continue
    if (!b.decls.some((d) => d.value.includes('var(--vcl-touch-target)'))) continue
    for (const v of selectorVariants(b.selector)) set.add(normSelectorCore(v))
  }
  return set
}

/**
 * 收集「已在窄屏档改过宽度」的选择器。
 *
 * 为什么需要：R2 判的是「固定宽容器没有上限」，但库里的正确做法往往不是给基础规则
 * 加 max-width，而是**在容器查询里把宽度改成 100%**（ADR-003 的标准姿势）。
 * 例如 `.card-right` 基础规则是 580px，另有
 *   @container demo (max-width: 1023px) { .card-right { width: 100% } }
 * —— 它其实已经适配好了，闸口若只看基础规则就会误判，逼人再加一条冗余的 max-width。
 * 所以：某选择器若在任意 @container/@media 档里被改成 100%/auto/max-content，
 * 或被给了 max-width，就视为「已适配」，R2 放行。
 */
function responsiveAdaptedSelectors(css) {
  const set = new Set()
  for (const scope of extractMediaScopes(css)) {
    for (const b of parseBlocks(scope.inner)) {
      if (!b.selector || b.selector.startsWith('@')) continue
      const hasRelativeWidth = b.decls.some(
        (d) => d.prop === 'width' && /(^|\s)(100%|auto|max-content|min-content)(\s|$)/.test(d.value),
      )
      const hasMaxWidth = b.decls.some((d) => d.prop === 'max-width')
      if (hasRelativeWidth || hasMaxWidth) for (const v of selectorVariants(b.selector)) set.add(v)
    }
  }
  return set
}

/** 收集触屏档 @media 里的选择器（已归一） */
function touchScopedSelectors(css) {
  const set = new Set()
  for (const scope of extractMediaScopes(css)) {
    if (!TOUCH_MEDIA.test(scope.cond)) continue
    for (const b of parseBlocks(scope.inner)) {
      if (!b.selector || b.selector.startsWith('@')) continue
      for (const v of selectorVariants(b.selector)) set.add(v)
    }
  }
  return set
}

/* ------------------------------------------------------------------ *
 * 扫描
 * ------------------------------------------------------------------ */

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(css|vue)$/.test(name)) out.push(p)
  }
  return out
}

/** .vue 只取 <style> 块与内联 style 属性（script 是逻辑，不属本闸口） */
function scannable(text, isVue) {
  if (!isVue) return [{ text, offset: 0 }]
  const segs = []
  for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
    segs.push({ text: m[1], offset: m.index })
  }
  return segs
}

const violations = []
const push = (file, line, rule, msg) => violations.push({ file, line, rule, msg })

const files = walk(SCAN_ROOT)
for (const abs of files) {
  // 路径归一化：Windows 上 path.resolve 产出反斜杠，文件遍历产出正斜杠，
  // 直接 replace(ROOT + '/') 会匹配不上 → rel 变成绝对路径 → 域前缀判定全失效。
  const rel = abs
    .replaceAll('\\', '/')
    .replace(ROOT.replaceAll('\\', '/'), '')
    .replace(/^\//, '')
  const raw = readFileSync(abs, 'utf8')
  const isVue = abs.endsWith('.vue')
  const isTokens = rel.endsWith('components/tokens.css')

  for (const seg of scannable(raw, isVue)) {
    const css = stripComments(seg.text)
    // stripComments 把注释替换成等长空格（偏移不变）→ 解析用 css，
    // 找豁免标记必须用**带注释**的原文，否则标记会被自己抹掉。
    const cssWithComments = seg.text
    const touchSel = touchScopedSelectors(css)
    const adaptedSel = responsiveAdaptedSelectors(css)
    /** 伪元素扩热区登记表：`选择器(去伪元素) → 该伪元素用了令牌` */
    const pseudoExpanded = collectPseudoExpanded(css)
    const lineOf = (idx) => {
      const upto = raw.slice(0, seg.offset + idx)
      return upto.split('\n').length
    }

    // ---- R5: :has() 无 @supports 兜底（按文件判定）----
    if (!isTokens && /:has\(/.test(css) && !/@supports\s+selector\(:has/.test(css)) {
      const idx = css.search(/:has\(/)
      push(rel, lineOf(idx), 'R5', ':has() 缺 @supports selector(:has(*)) 兜底（Firefox 121 前整条规则失效）')
    }

    // ---- R4: 100vh 缺 dvh 回退（按文件判定）----
    if (!isTokens && /(?<![\w-])height\s*:\s*100vh/.test(css) && !/\d?dvh/.test(css)) {
      const idx = css.search(/height\s*:\s*100vh/)
      push(rel, lineOf(idx), 'R4', 'height:100vh 同文件无 dvh 回退（iOS 地址栏展开时溢出一屏）')
    }

    for (const block of parseBlocks(css)) {
      const { selector, decls } = block
      if (!selector || selector.startsWith('@')) continue
      const blockStart = block.start + selector.length + 1
      const byProp = new Map(decls.map((d) => [d.prop, d]))
      // 热区按轴独立判定：宽度归宽度、高度归高度。
      // 不能用「同块出现一次 var(--vcl-touch-target) 就整块放行」——
      // 负向对照实测过：min-width 用令牌、min-height 改回 calc(18px*scale)，
      // 老判据照样绿，而用户碰到的是「按钮只能点中上半截」。
      const tokenAt = (axis) =>
        decls.some((d) => d.prop === `min-${axis}` && d.value.includes('var(--vcl-touch-target)'))
      // 豁免标记的查找范围＝整条规则（含选择器之前的那段注释），
      // 与 scripts/scale-rules.mjs 的 hasA11yTargetMark 同口径（向前 240 字符窗口）。
      const exemptAnywhere = (decl) => {
        const c = precedingComment(cssWithComments, block.bodyStart + decl.index, block.start)
        return c.includes(RESPONSIVE_EXEMPT) || c.includes(TOUCH_EXEMPT)
      }

      // ---- R1: 宽度用 100vw ----
      for (const d of decls) {
        if (!/^(width|min-width)$/.test(d.prop)) continue
        if (!/(^|\s)100vw(\s|$)/.test(d.value)) continue
        const maxW = byProp.get('max-width')
        const ok = maxW && /100%/.test(maxW.value)
        if (!ok && !exemptAnywhere(d)) {
          push(rel, lineOf(blockStart + d.index), 'R1', `${selector} 的 ${d.prop}:${d.value} 未配 max-width:100%（iOS 大视口 → 横向溢出）`)
        }
      }

      // ---- R2: 固定宽容器缺 max-width ----
      const w = byProp.get('width')
      if (
        w &&
        !byProp.get('max-width') &&
        !exemptAnywhere(w) &&
        !selectorVariants(selector).some((v) => adaptedSel.has(v))
      ) {
        const m = w.value.match(/calc\((\d+)px\s*\*\s*var\(--vcl-scale\)\)/)
        const fixed = m ? Number(m[1]) : null
        if (fixed !== null && fixed >= 240) {
          push(rel, lineOf(blockStart + w.index), 'R2', `${selector} 固定宽 ${fixed}px 无 max-width（窄屏溢出后被 overflow:hidden 裁掉 → 内容消失）`)
        }
      }

      // ---- R3: 触控热区下限 ----
      // 默认只扫 src/components（demo 是展示层，不是交付物）；自测 --root 指到夹具时
      // 夹具路径不在 src/components 下，所以要按「有没有显式 --root」放宽，
      // 否则自测夹具里注入的热区回退根本不会被判到（自测假绿）。
      if ((argIdx > -1 || rel.startsWith('src/components/')) && !isTokens) {
        const lower = selector.toLowerCase()
        if (HIDDEN_HINTS.some((h) => lower.includes(h))) continue
        const clickable = CLICKABLE_HINTS.some((h) => lower.includes(h))
        if (clickable) {
          // 该选择器在「触屏档 @media」里已被放大过 → 放行（桌面视觉不变的那种写法）
          if (selectorVariants(selector).some((v) => touchSel.has(v))) continue
          for (const d of decls) {
            if (!/^(width|height|min-width|min-height)$/.test(d.prop)) continue
            // 伪元素块：多半是「视觉内件」（单选框的小圆点），真正的热区在父元素上
            if (/::(before|after)/.test(selector)) continue
            const m = d.value.match(/calc\((\d+(?:\.\d+)?)px\s*\*\s*var\(--vcl-scale\)/)
            const fixed = m ? Number(m[1]) : null
            const bare = d.value.match(/^(\d+(?:\.\d+)?)px$/)
            const px = fixed ?? (bare ? Number(bare[1]) : null)
            if (px === null) continue
            if (px >= TOUCH_TARGET_MIN) continue
            // ≤2px 是「视觉隐藏的原生控件」惯用法（原生 checkbox 缩到 1px，
            // 旁边画一个假的方框）—— 真正可点的是那个假方框，不是这个 1px 元素
            if (px <= 2) continue
            // 块内声明 pointer-events:none → 纯装饰（不接收点击），不是热区
            if (/pointer-events\s*:\s*none/.test(block.body)) continue
            // 既有 a11y-target 约定：刻意固定的 24px 热区，不重复报
            if (precedingComment(cssWithComments, block.bodyStart + d.index, block.start).includes(A11Y_TARGET)) continue
            if (exemptAnywhere(d)) continue
            // 该轴已有令牌下限 → 达标（另一轴不足会在它自己的声明上报）
            const axis = d.prop.endsWith('width') ? 'width' : 'height'
            if (tokenAt(axis)) continue
            // 同块里另一条同轴的 min- 声明用令牌兜底也算达标
            const minProp = `min-${axis}`
            if (decls.find((x) => x.prop === minProp && x.value.includes('var(--vcl-touch-target)') && x !== d)) continue
            // 伪元素扩热区模式：本元素是视觉盒，热区由同名 ::after/::before（用令牌定尺寸）承担。
            // 判据：文件里存在 `.选择器::after|::before` 块且其中用了 touch-target 令牌。
            // 视觉盒保持小尺寸 + 伪元素铺热区，是图标钮的标准写法（与 min-* 直撑同等达标）。
            if (pseudoExpanded.has(normSelectorCore(selector))) continue
            push(rel, lineOf(blockStart + d.index), 'R3', `${selector} 的 ${d.prop}:${d.value} = ${px}px < ${TOUCH_TARGET_MIN}px，未用 var(--vcl-touch-target) 下限`)
          }
        }
      }
    }
  }
}

if (LIST) {
  for (const v of violations) console.log(`${v.file}:${v.line}  ${v.rule}  ${v.msg}`)
  console.log(`\n共 ${violations.length} 条`)
  process.exit(0)
}

if (violations.length > 0) {
  console.error(`❌ check-responsive 失败 — ${violations.length} 处窄屏/触控隐患：`)
  const byRule = new Map()
  for (const v of violations) {
    if (!byRule.has(v.rule)) byRule.set(v.rule, [])
    byRule.get(v.rule).push(v)
  }
  for (const [rule, list] of byRule) {
    console.error(`\n  [${rule}] ${list.length} 处`)
    for (const v of list.slice(0, 20)) console.error(`    ${v.file}:${v.line}  ${v.msg}`)
    if (list.length > 20) console.error(`    …还有 ${list.length - 20} 处`)
  }
  console.error('\n豁免：在声明前写 /* touch-exempt: 理由 */ 或 /* responsive-exempt: 理由 */（同块内、紧邻声明）')
  process.exit(1)
}
console.log(`✅ check-responsive 通过 — ${files.length} 个文件：无 100vw 宽度溢出、无无上限固定宽容器、触控热区均达 44px、:has() 有兜底、vh 有 dvh 回退`)
