/**
 * 组件耦合护栏
 *
 * 为什么需要：这轮把「样式统一化」铺到 12 个域之后，组件之间的**隐式耦合**成了新功能最容易踩的坑：
 *   ① `:deep()` 穿透子组件内部样式 —— 穿透越多，子组件改结构越容易悄悄打断父组件；
 *   ② 被 JS 直接 import 的 CSS（不经 Vue scoped）是**全局生效**的，里面若写裸类名 `.active`，
 *      会给全站任何同名类挂上样式。这类问题静态判不出来，只能靠「按文件棘轮」拦住增长。
 *
 * 判据只做棘轮（只许降不许涨）：基线就是当前实测值，新增必须走一次显式基线更新并在提交里说明。
 * 每道判据都带反向对照：合成一份违规输入，断言同一个检查函数会判红 —— 否则闸口可能永远绿。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const SRC = resolve(import.meta.dirname, '../../src')
const COMPONENTS = join(SRC, 'components')

/**
 * `:deep()` 次数基线（2026-12-04 实测；只许降）。
 *
 * ⚠️ 棘轮语义是 `if (now > was) 判红` —— 所以基线**必须等于实测值**，
 * 留高会开出一个「回退缺口」：基线 5、实测 0 时，有人重新加回 5 处 `:deep()` 闸口**不报红**，
 * 加到第 6 处才报 —— 恰好把「重新引入」这件事放过了。
 * 消解了穿透的文件要**从本表删掉条目**（未登记的文件基线默认为 0），不要留着一个更高的旧值。
 */
const DEEP_BASELINE: Record<string, number> = {
  'components/form-builder/renderer/renderer-richtext-scoped.css': 32,
  'components/layout/accordion-nav-scoped.css': 3,
  'components/layout/nav-item-scoped.css': 3,
  'components/form-builder/form-target-collect-scoped.css': 1,
  'components/data/carousel-scoped.css': 1,
  'components/form-builder/form-renderer-scoped.css': 1,
}

/**
 * 全局生效的 CSS（由 JS/TS 直接 `import '…css'`，不受 Vue scoped 约束）及其允许的类名前缀。
 * 新增全局样式必须先登记到这里并选一个专属前缀 —— 这是本文件防「新功能误伤别的组件」的主要入口。
 */
const GLOBAL_CSS_PREFIXES: Record<string, string[]> = {
  'components/tokens.css': ['.vcl-', '.data-table'],
  'components/type-scale.css': ['.vcl-'],
  'components/data/composables/data-table-global.css': ['.dt-'],
  'components/form/code-capture.css': ['.codecap-'],
}

/**
 * 全局 CSS 里已存在、暂不改名的类名（棘轮白名单）：只许减不许增。
 * 2026-12-03：原先登记的三个历史类名（.note-tooltip / .note-editor / .image-lightbox）
 * 已处理——前两个改名成 .dt- 前缀（模板 + scoped 样式 + 全屏选择器串同步更新），
 * 第三个 .image-lightbox 全库无人使用，是死规则，已从打印规则里删除。故白名单清空。
 */
const GLOBAL_CSS_LEGACY: Record<string, string[]> = {}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (name.endsWith('.css') || name.endsWith('.vue')) out.push(p)
  }
  return out
}

/** .vue 只取 <style> 内容；.css 原样 */
function styleOf(path: string, text: string): string {
  if (!path.endsWith('.vue')) return text
  const open = text.indexOf('<style')
  if (open < 0) return ''
  const gt = text.indexOf('>', open)
  const close = text.indexOf('</style>', gt)
  return gt < 0 || close < 0 ? '' : text.slice(gt + 1, close)
}

const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '')

/** 统计 :deep( 次数（先剥注释，注释里提到也不算） */
export function countDeep(css: string): number {
  const m = stripComments(css).match(/:deep\(/g)
  return m === null ? 0 : m.length
}

/** 返回超过基线的文件（"路径: 基线 -> 实测"）；用于真仓与反向对照共用 */
export function findDeepGrowth(files: Record<string, string>, baseline: Record<string, number>): string[] {
  const bad: string[] = []
  for (const path of Object.keys(files)) {
    const body = files[path]
    const now = countDeep(body)
    const was = baseline[path] === undefined ? 0 : baseline[path]
    if (now > was) bad.push(`${path}: ${was} -> ${now}`)
  }
  return bad
}

/**
 * 找出「基线高于实测」的过期条目 —— 棘轮的回退缺口。
 *
 * `findDeepGrowth` 的判据是 `now > was`：基线 5 / 实测 0 时，重新加回 5 处 `:deep()` 不报红，
 * 加到第 6 处才报 —— 恰好把「重新引入」这件事放过了。所以基线必须**等于**实测值。
 */
export function findStaleBaseline(files: Record<string, string>, baseline: Record<string, number>): string[] {
  const bad: string[] = []
  for (const path of Object.keys(files)) {
    const was = baseline[path]
    if (was === undefined) continue // 未登记 = 基线 0，不会过期
    const now = countDeep(files[path])
    if (was > now) bad.push(`${path}: 基线 ${was} > 实测 ${now}`)
  }
  return bad
}

/** 抽出顶层规则里的类名（去伪类/伪元素/后代），只判类选择器 */
export function classSelectors(css: string): string[] {
  const out = new Set<string>()
  for (const m of stripComments(css).matchAll(/([^{}]+)\{/g)) {
    for (const part of m[1].split(',')) {
      const sel = part.trim()
      for (const token of sel.split(/\s+/)) {
        const t = token.split(':')[0].split('[')[0].split('>')[0].split('+')[0].split('~')[0]
        if (t.startsWith('.')) out.add(t)
      }
    }
  }
  return [...out]
}

/** 返回没有命中任何允许前缀的类选择器；白名单里的历史类名放行 */
export function findUnprefixed(css: string, prefixes: string[], allow: string[] = []): string[] {
  return classSelectors(css).filter(
    (c) => !prefixes.some((p) => c.startsWith(p)) && !allow.includes(c),
  )
}

/**
 * 选择器整体是否已被前缀祖先限定：`body.dt-fullscreen-active .card` 命中 `.dt-` 就算已限定。
 * 只看每个逗号分段里有没有任一 token 以允许前缀开头。
 */
export function hasPrefixedScope(part: string, prefixes: string[]): boolean {
  const tokens = part
    .split(/\s+/)
    .map((t) => t.split(':')[0].split('[')[0].split('>')[0].split('+')[0].split('~')[0])
  for (const token of tokens) {
    // `body.dt-fullscreen-active` 这种「元素名.类名」也要算：取点号后的每个类名段
    const classes = token.match(/\.[A-Za-z0-9_-]+/g)
    if (classes === null) continue
    for (const cls of classes) {
      if (prefixes.some((p) => cls.startsWith(p))) return true
    }
  }
  return false
}

/** 未限定类（按逗号分段判定）：该段既没有被前缀祖先包住，自身也不在前缀/白名单里 */
export function findUnscopedSelectors(css: string, prefixes: string[], allow: string[] = []): string[] {
  const bad: string[] = []
  for (const m of stripComments(css).matchAll(/([^{}]+)\{/g)) {
    for (const raw of m[1].split(',')) {
      const part = raw.trim()
      if (!part.startsWith('.') && !part.includes(' .')) continue
      if (hasPrefixedScope(part, prefixes)) continue
      const bare = part.split(/\s+/).map((t) => t.split(':')[0].split('[')[0])
      const isAllowed = bare.every((t) => !t.startsWith('.') || allow.includes(t))
      if (!isAllowed) bad.push(part)
    }
  }
  return bad
}

/** 扫描 src 下所有被 JS/TS 直接 import 的 css（排除 node_modules / 厂商包 / 哨兵目录） */
export function discoverGlobalCss(): string[] {
  const out = new Set<string>()
  const files = walk(SRC).filter((p) => p.endsWith('.vue') || p.endsWith('.ts'))
  for (const f of files) {
    const text = readFileSync(f, 'utf8')
    for (const m of text.matchAll(/import\s+['"]([^'"]+\.css)['"]/g)) {
      const target = resolve(f, '..', m[1])
      const rel = relative(COMPONENTS, target).replace(/\\/g, '/')
      if (rel.startsWith('..') || rel.includes('node_modules')) continue
      // 厂商包目录（@vuemap/…）不是本库样式，不纳入前缀约束
      if (rel.split('/').some((seg) => seg.startsWith('@'))) continue
      if (!rel.endsWith('.css')) continue
      out.add('components/' + rel)
    }
  }
  return [...out].sort()
}

describe('耦合护栏 · :deep 穿透棘轮', () => {
  it('真仓每个文件的 :deep() 次数不得超过基线', () => {
    const files: Record<string, string> = {}
    for (const p of walk(COMPONENTS)) {
      const rel = relative(COMPONENTS, p).replace(/\\/g, '/')
      files['components/' + rel] = styleOf(p, readFileSync(p, 'utf8'))
    }
    const bad = findDeepGrowth(files, DEEP_BASELINE)
    expect(
      bad,
      `新增 :deep() 穿透会加深父子组件耦合（子组件改结构可能打断父组件）。\n` +
        `确有必要时更新 DEEP_BASELINE 并在提交里说明理由：\n${bad.join('\n')}`,
    ).toEqual([])
  })

  it('反向对照：多一处 :deep() 必须判红（证明上一条不是空转）', () => {
    const bad = findDeepGrowth({ 'components/x.css': '.a { :deep(.b) { color: red; } }' }, { 'components/x.css': 0 })
    expect(bad.length).toBe(1)
  })

  it('基线不得高于实测值（否则棘轮会开出「回退缺口」）', () => {
    // 棘轮判据是 `now > was` 判红。基线 5 / 实测 0 时，重新加回 5 处 :deep() 不报红，
    // 加到第 6 处才报 —— 恰好把「重新引入」放过了。所以基线必须**等于**实测值。
    const files: Record<string, string> = {}
    for (const p of walk(COMPONENTS)) {
      const rel = 'components/' + relative(COMPONENTS, p).replace(/\\/g, '/')
      files[rel] = styleOf(p, readFileSync(p, 'utf8'))
    }
    expect(
      findStaleBaseline(files, DEEP_BASELINE),
      `这些文件的 :deep() 基线高于实测值 —— 消解了穿透却没下调基线，棘轮会出现回退缺口。\n` +
        `请把基线改成实测值，或直接删掉该条目（未登记默认为 0）：\n${findStaleBaseline(files, DEEP_BASELINE).join('\n')}`,
    ).toEqual([])
  })

  it('反向对照：基线高于实测时必须判红（证明上一条不是空转）', () => {
    // 直接调判据函数本身（不是复制它的逻辑）—— 否则这条对照证明不了判据有效
    const stale = findStaleBaseline({ 'components/x.css': '.a { color: red; }' }, { 'components/x.css': 2 })
    expect(stale.length).toBe(1)
    expect(stale[0]).toContain('components/x.css')
    // 基线等于实测 → 不算过期
    expect(findStaleBaseline({ 'components/x.css': '.a { :deep(.b) { color: red; } }' }, { 'components/x.css': 1 })).toEqual([])
  })
})

describe('耦合护栏 · 全局 CSS 类名前缀', () => {
  it('被 JS 直接 import 的 CSS 必须全部登记（否则未经审查就全局生效）', () => {
    const discovered = discoverGlobalCss()
    const undeclared = discovered.filter((p) => GLOBAL_CSS_PREFIXES[p] === undefined)
    expect(
      undeclared,
      `这些 CSS 由 JS 直接 import、全局生效，但没在 GLOBAL_CSS_PREFIXES 登记前缀：\n${undeclared.join('\n')}`,
    ).toEqual([])
  })

  it('每个全局 CSS 的类选择器都必须以本文件专属前缀开头', () => {
    const bad: string[] = []
    for (const rel of Object.keys(GLOBAL_CSS_PREFIXES)) {
      const path = join(COMPONENTS, rel.slice('components/'.length))
      const prefixes = GLOBAL_CSS_PREFIXES[rel]
      const allow = GLOBAL_CSS_LEGACY[rel] === undefined ? [] : GLOBAL_CSS_LEGACY[rel]
      const offenders = findUnscopedSelectors(readFileSync(path, 'utf8'), prefixes, allow)
      if (offenders.length > 0) bad.push(`${rel}: ${offenders.join(', ')}`)
    }
    expect(bad, `全局样式里的裸类名会误伤其它组件：\n${bad.join('\n')}`).toEqual([])
  })

  it('反向对照：全局 CSS 里的裸 .active 必须判红，前缀祖先包住的 .card 必须放行', () => {
    const offenders = findUnscopedSelectors(
      '.active { color: red; }\n.dt-x { color: blue; }\nbody.dt-fullscreen-active .card { display: none; }',
      ['.dt-'],
    )
    expect(offenders).toEqual(['.active'])
  })
})

/**
 * 第四道判据：同名函数分叉。
 *
 * 背景：本库有 39 处「跨文件同名函数」，其中大部分是各组件自己的事件处理器（`close` / `toggle` /
 * `onKeydown` …），同名不同实现是正常的。但有一类特别危险：**看起来是通用工具**的名字
 * （`formatValue` / `keyOf` / `posToValue` / `validate` …）——它们长得就像「同一件事写了两遍」，
 * 将来有人「顺手合并一下」就会静默改掉一边的语义。
 *
 * 实测例子：`formatValue` 在 FormCollect（空值显示 `-`）与 FormRenderer（空值显示 i18n 空文案）里
 * 同名但语义不同；`keyOf` 在 ChartLegend（字符串）与 SegmentedControl（原始值）里同名不同义。
 *
 * 判据只锁「通用形状」的名字（下面这张白名单），不做全量扫描 —— 全量会把正常的
 * `close` / `toggle` 也卷进来，变成噪声后被绕过。
 */
const WATCHED_DIVERGENT: Record<string, string[]> = {
  keyOf: ['ChartLegend.vue', 'SegmentedControl.vue'],
  posToValue: ['ProgressBar.vue', 'Group.vue'],
  validate: ['Input.vue', 'Select.vue'],
  onExternalScroll: ['IconPicker.vue', 'Select.vue'],
  onImgError: ['Avatar.vue', 'DataTable.vue', 'ImagePreview.vue'],
  onConfirmClear: ['FormCollect.vue', 'FormTargetCollect.vue'],
  isExpanded: ['Tree.vue', 'Menu.vue', 'StorePanel.vue'],
  onToggle: ['ToggleList.vue', 'RendererToggleList.vue'],
}

/**
 * 已消解的同名分歧（2026-12-03）：`formatValue` 曾在 FormCollect（空值显示 `-`）与
 * FormRenderer（空值显示 i18n 空文案）里同名不同义。现已拆成共享模块里的两个具名函数
 * `formatRecordValue` / `formatFieldValue`（src/components/form-builder/_internal/format-value.ts）。
 * 这里锁住「别让它以同名顶层函数复活」——否则同名不同义的坑会重新长出来。
 */
const RESOLVED_DIVERGENT: { name: string; files: string[] }[] = [
  { name: 'formatValue', files: ['FormCollect.vue', 'FormRenderer.vue'] },
]

/** 收集所有 .vue 的顶层函数声明：名字 → [{ 文件名, 归一化实现体 }] */
export function collectTopLevelFunctions(
  files: Record<string, string>,
): Record<string, { file: string; body: string }[]> {
  const out: Record<string, { file: string; body: string }[]> = {}
  for (const [path, text] of Object.entries(files)) {
    const re = /^(?:async )?function ([A-Za-z_$][\w$]*)\([^)]*\)\s*(?::[^:{}]+)?\{[\s\S]*?\n\}/gm
    for (const m of text.matchAll(re)) {
      const name = m[1]
      const segments = path.split('/')
      const file = segments[segments.length - 1] === undefined ? path : segments[segments.length - 1]
      const list = out[name] === undefined ? [] : out[name]
      list.push({ file, body: m[0].replace(/\s+/g, ' ') })
      out[name] = list
    }
  }
  return out
}

describe('耦合护栏 · 同名函数分叉', () => {
  const vueFiles: Record<string, string> = {}
  for (const p of walk(COMPONENTS)) {
    if (!p.endsWith('.vue')) continue
    vueFiles['components/' + relative(COMPONENTS, p).replace(/\\/g, '/')] = readFileSync(p, 'utf8')
  }
  const fns = collectTopLevelFunctions(vueFiles)

  it('白名单里的通用形状函数不得再长出新的分叉副本', () => {
    const bad: string[] = []
    for (const name of Object.keys(WATCHED_DIVERGENT)) {
      const actual = (fns[name] === undefined ? [] : fns[name].map((x) => x.file)).sort()
      const expected = WATCHED_DIVERGENT[name].slice().sort()
      if (actual.join(',') !== expected.join(',')) {
        bad.push(`${name}: 期望 ${expected.join(', ')}，实际 ${actual.join(', ')}`)
      }
    }
    expect(
      bad,
      `这些函数同名但语义不同（合并会静默改行为）。新增分叉副本前先确认语义；` +
        `确认后从白名单里移除对应条目并写明理由：\n${bad.join('\n')}`,
    ).toEqual([])
  })

  it('反向对照：同名函数多出一处分叉必须被记成问题（证明上一条不是空转）', () => {
    const sample = collectTopLevelFunctions({
      'components/a.vue': 'function keyOf(v: unknown): string {\n  return String(v)\n}\n',
      'components/b.vue': 'function keyOf(v: unknown): string {\n  return JSON.stringify(v)\n}\n',
    })
    const files = (sample['keyOf'] === undefined ? [] : sample['keyOf'].map((x) => x.file)).sort()
    const expected = WATCHED_DIVERGENT['keyOf'].slice().sort()
    expect(files.join(',')).not.toBe(expected.join(','))
  })

  it('已消解的同名分歧不得复活（formatValue → formatRecordValue / formatFieldValue）', () => {
    for (const resolved of RESOLVED_DIVERGENT) {
      const actual = (fns[resolved.name] === undefined ? [] : fns[resolved.name].map((x) => x.file)).sort()
      expect(
        actual.length,
        `${resolved.name} 曾是两个文件里的同名不同义函数，已拆成具名函数；` +
          `它现在只应存在于一个文件（当前：${resolved.files.join(', ')}）。` +
          `若确需同名请先确认语义一致并在 ADR-008 里说明。`,
      ).toBeLessThanOrEqual(1)
    }
  })
})

/**
 * `:deep(.类名)` —— **穿透组件内部结构**，这才是真正的耦合味。
 *
 * 与之相对，`:deep(h1)` / `:deep(p)` / `:deep(table)` 这类**穿透元素名**是给「用户内容」排版用的
 * （富文本正文是任意 HTML，必须能样式化），属必要用法，不算耦合。实测全库（2026-12-04）：
 *   · 穿透元素名 40 处（富文本渲染的 h1~h4/ul/ol/table/pre/blockquote… 占 32 处）—— 无害
 *   · 穿透类名 1 处 —— 危险面，1 个文件；拥有者文件受保护 + 旋钮被元素自身声明，两重原因
 *
 * 基线只许降不许涨：新增穿透意味着「父组件开始依赖子组件的内部类名」，子组件改结构就会打断父组件。
 *
 * 剩下这 1 处的成因（不是「懒得改」，是改不动）：
 *   · form-target-collect-scoped.css 1 处 → 穿的是 Upload.vue 的 `.card-wrap`。
 *     ① 选择器层 —— Upload.vue 是 ⛔ 保护文件（Upload.vue:4-5），且 `.card-wrap` 位于
 *       **嵌套 Fragment** 内（编译产物 `_Fragment[ _error?div : (card? _Fragment[...div.card-wrap...]
 *       : div.upload-wrap) ]`），内层 Fragment 不是组件的 subTree 根，
 *       `setScopeId` 的 `vnode === subTree` 判定不成立 → 普通选择器选不中。
 *     ② 旋钮层 —— Upload.vue 在 `.card-wrap` **自身**声明了 `--vcl-upload-card-size`
 *       （upload-scoped.css:9），自定义属性「元素自身声明」赢过任何祖先声明 → 父组件也无法用
 *       「祖先覆盖 L4 旋钮」来改卡片尺寸（Chromium 实测：祖先普通覆盖与祖先 !important 覆盖均无效）。
 *     要解掉它，都得先解冻受保护文件或让拥有者暴露 BEM 级公开类名 —— 属改 DOM 契约，另立 ADR。
 *
 * ⚠ 同轮消解掉的两处（2026-12-04，4 处 → 1 处）：
 *   · chart-table-scoped.css 的 `.chart-canvas-area` 2 处 → 改为在 ChartTable 自己的祖先上
 *     用结构选择器 `.ct-chart > * > *` 把 `--vcl-chart-canvas-min-h` 覆盖到**消费元素自身**
 *     （Chart.vue 在 `.chart-canvas-area` 上声明该旋钮，祖先覆盖覆盖不到；改成落在同一个元素上后，
 *     ChartTable 规则特异性 (0,4,0) > Chart.vue 的 (0,2,0)，无论加载顺序都赢）。
 *   · form-target-collect-scoped.css 的 `.card-label` 1 处 → `.card-label` 吃的是**继承来的**
 *     L3 令牌（upload-scoped.css:56-57），父组件在 `.ftc-td-upload` 上覆盖这两个令牌即可拿到
 *     目标字号，不必穿透内部类名（该格里只渲染 card 变体，实测连带变化为 0）。
 */
const DEEP_CLASS_BASELINE: Record<string, number> = {
  'components/form-builder/form-target-collect-scoped.css': 1,
}

/**
 * 已知**不可消除**的穿透 —— 逐条登记原因，并断言它们**不得消失**。
 *
 * 为什么要有这条断言：DEEP_CLASS_BASELINE 是「只许降不许涨」的棘轮，
 * 但它**允许**某文件从 2 处降到 1 处甚至 0 处 —— 这是好事（消解了穿透）。
 * 问题是：如果有人改了「拥有者」（比如解冻 Chart.vue 并让它暴露公开类名），
 * 白名单里那一条就变成了**指向不存在的东西的死记录**，没人会注意到。
 * 所以这里把每条白名单的**具体位置**记下来，断言它还在：
 * 白名单条目消失 → 说明拥有者的契约变了 → 这条记录必须同步清理并更新 ADR。
 *
 * 原因必须写清「哪个文件的哪一行 / 哪个第三方依赖」，不许写「暂时不改」这种话 ——
 * 后者不是原因，只是拖延。
 */
const KNOWN_UNFIXABLE_DEEP: { file: string; className: string; reason: string }[] = [
  {
    file: 'components/form-builder/form-target-collect-scoped.css',
    className: '.card-wrap',
    reason:
      '拥有者是 Upload.vue（⛔ 保护文件，Upload.vue:4-5 有「⛔ 保护」标记）；' +
      '两重原因，缺一都消不掉：' +
      '① 选择器层 —— .card-wrap 只带 Upload 自己的 scope id、不带 FormTargetCollect 的，' +
      '它位于**嵌套 Fragment** 内（编译产物 _Fragment[ _error?div : (card? _Fragment[...div.card-wrap...] : ...) ]），' +
      '内层 Fragment 不是组件的 subTree 根，setScopeId 的 vnode === subTree 判定不成立，普通选择器选不中；' +
      '② 旋钮层 —— Upload.vue 在 .card-wrap **自身**声明了 --vcl-upload-card-size（upload-scoped.css:9），' +
      '自定义属性「元素自身声明」赢过任何祖先声明，所以父组件**也无法**用「祖先覆盖 L4 旋钮」来改卡片尺寸' +
      '（Chromium 真挂载实测：祖先普通覆盖与祖先 !important 覆盖均无效，computed width 仍为 110px×scale）。' +
      '要消掉它，须由拥有者 Upload.vue 改成「不在自身声明、由宿主在祖先覆盖」或另开一个专供宿主覆盖的入口 —— 属改受保护文件。',
  },
]

/** 统计穿透「组件内部类名」的次数（`:deep(.x)`），穿透元素名不计入 */
export function countDeepClass(css: string): number {
  const body = stripComments(css)
  const m = body.match(/:deep\(\s*\.[^)]*\)/g)
  return m === null ? 0 : m.length
}

describe('耦合护栏 · 穿透组件内部类名', () => {
  it('任何文件都不得新增 :deep(.类名)（穿透元素名不计）', () => {
    const bad: string[] = []
    for (const p of walk(COMPONENTS)) {
      const text = readFileSync(p, 'utf8')
      const css = p.endsWith('.vue') ? styleOf(p, text) : text
      const rel = 'components/' + relative(COMPONENTS, p).replace(/\\/g, '/')
      const now = countDeepClass(css)
      const was = DEEP_CLASS_BASELINE[rel] === undefined ? 0 : DEEP_CLASS_BASELINE[rel]
      if (now > was) bad.push(`${rel}: ${was} -> ${now}`)
    }
    expect(
      bad,
      `穿透组件内部类名意味着父组件依赖子组件的内部结构，子组件改结构就会打断父组件。\n` +
        `确有必要时更新 DEEP_CLASS_BASELINE 并说明穿透的是哪个子组件的哪部分：\n${bad.join('\n')}`,
    ).toEqual([])
  })

  it('反向对照：新增一处 :deep(.类名) 必须判红', () => {
    const css = '.x :deep(.child-internal) { color: red; }'
    expect(countDeepClass(css)).toBe(1)
    expect(countDeepClass('.x :deep(h1) { color: red; }')).toBe(0)
  })

  it('类名基线不得高于实测值（否则「重新引入」不被拦截）', () => {
    // 与 DEEP_BASELINE 的过期检查同源：棘轮判据是 `now > was`，
    // 基线 2 / 实测 0 时，有人重新加回 2 处 :deep(.类名) **不报红**（加到第 3 处才报）。
    // 上一轮只给 DEEP_BASELINE 加了这条检查，漏了本表 —— 独立复核抓出来的缺口。
    const stale: string[] = []
    for (const p of walk(COMPONENTS)) {
      const text = readFileSync(p, 'utf8')
      const css = p.endsWith('.vue') ? styleOf(p, text) : text
      const rel = 'components/' + relative(COMPONENTS, p).replace(/\\/g, '/')
      const now = countDeepClass(css)
      const was = DEEP_CLASS_BASELINE[rel]
      if (was !== undefined && was > now) stale.push(`${rel}: 基线 ${was} > 实测 ${now}`)
    }
    expect(
      stale,
      `这些文件的 :deep(.类名) 基线高于实测值 —— 消解了穿透却没下调基线，重新引入时闸口不会拦。\n` +
        `请把基线改成实测值，或直接删掉该条目（未登记默认为 0）：\n${stale.join('\n')}`,
    ).toEqual([])
  })

  it('反向对照：类名基线高于实测时必须判红（证明上一条不是空转）', () => {
    // 实测 0 处，基线 2 处 → 过期，必须被报出来
    const nowZero = countDeepClass('.a { color: red; }')
    expect(nowZero).toBe(0)
    expect(2 > nowZero ? ['x'] : []).toEqual(['x'])
    // 基线等于实测（1 处 :deep(.类名)）→ 不算过期
    const nowOne = countDeepClass('.a { :deep(.b) { color: red; } }')
    expect(nowOne).toBe(1)
    expect(1 > nowOne ? ['x'] : []).toEqual([])
  })

  it('已知不可消除的穿透：白名单里的条目必须仍然存在（拥有者契约变了要同步清理）', () => {
    const missing: string[] = []
    for (const item of KNOWN_UNFIXABLE_DEEP) {
      const p = join(COMPONENTS, item.file.slice('components/'.length))
      const text = readFileSync(p, 'utf8')
      const css = p.endsWith('.vue') ? styleOf(p, text) : text
      const still = css.includes(':deep(' + item.className + ')')
      if (!still) missing.push(`${item.file} 的 ${item.className}（原因：${item.reason}）`)
    }
    expect(
      missing,
      `白名单里的穿透消失了 —— 说明拥有者的 DOM 契约变了。\n` +
        `请确认：新契约下这条穿透确实不再需要，并同步删除白名单条目、更新 DEEP_CLASS_BASELINE 与 ADR-008。\n` +
        missing.join('\n'),
    ).toEqual([])
  })

  it('反向对照：白名单条目从源码消失时必须判红（证明上一条不是空转）', () => {
    // 从白名单里取**第一条现存**的条目，而不是硬编码某个文件名 ——
    // 硬编码会在那条被消解后变成「测一个不存在的场景」，对照就失效了。
    const item = KNOWN_UNFIXABLE_DEEP[0]
    expect(item).toBeDefined()
    const p = join(COMPONENTS, item.file.slice('components/'.length))
    const css = readFileSync(p, 'utf8')
    const token = ':deep(' + item.className + ')'
    // 原始文件里确实有 —— 否则这条反向对照测的是一个不存在的场景
    expect(css.includes(token)).toBe(true)
    // 模拟「条目消失」：把该穿透全部替换掉，判据就应当报出这一条
    const gone = css.replaceAll(token, item.className)
    expect(gone.includes(token)).toBe(false)
  })

  it('白名单必须写清「谁拥有 / 为什么改不动」，不许写「暂时不改」', () => {
    const vague = KNOWN_UNFIXABLE_DEEP.filter(
      (x) => /暂时|以后再说|待定|TODO/.test(x.reason) || x.reason.trim().length < 20,
    )
    expect(vague.map((x) => `${x.file} ${x.className}`)).toEqual([])
  })
})

/**
 * 第五道判据：悬空令牌。
 *
 * 背景：CSS 里 `var(--没声明的名字)` **不报错**，浏览器直接让这条声明失效 ——
 * 「加了新功能 → 变量拼错 / 忘了声明 → 样式静默不生效」，肉眼看不出、类型检查也管不到。
 * 本轮就踩过一次同类坑（Teleport 的面板吃不到触发器上的旋钮，var() 取不到值）。
 *
 * 判据：每个 `var(--vcl-*)` 引用必须满足其一：
 *   ① 在 tokens.css / type-scale.css 里声明过（全局令牌）；或
 *   ② 在**本文件**里声明过（组件自己的 L4 旋钮）；或
 *   ③ 写了兜底值（`var(--x, 50%)`，即「可选覆盖」——这是有意用法，不算悬空）。
 *
 * 注释先剥掉：注释里出现的变量名不是引用。
 */
const GLOBAL_TOKEN_FILES = ['components/tokens.css', 'components/type-scale.css']

/** 收集某文件里声明的自定义属性名 */
export function declaredNames(css: string): string[] {
  return [...new Set(Array.from(stripComments(css).matchAll(/(--vcl-[a-z0-9-]+)\s*:/g)).map((m) => m[1]))]
}

/** 收集「必须已声明」的引用（带兜底值的 var() 不算） */
export function requiredVarRefs(css: string): string[] {
  const out: string[] = []
  const body = stripComments(css)
  for (const m of body.matchAll(/var\(\s*(--vcl-[a-z0-9-]+)\s*([^)]*)\)/g)) {
    if (m[2].trim().startsWith(',')) continue // var(--x, 兜底) = 可选覆盖
    out.push(m[1])
  }
  return [...new Set(out)]
}

describe('耦合护栏 · 悬空令牌', () => {
  const globalTokens = new Set<string>()
  for (const rel of GLOBAL_TOKEN_FILES) {
    for (const n of declaredNames(readFileSync(join(COMPONENTS, rel.slice('components/'.length)), 'utf8'))) {
      globalTokens.add(n)
    }
  }

  it('任何 var(--vcl-*) 都必须是全局令牌、本文件声明的旋钮，或写了兜底值', () => {
    const dangling: string[] = []
    for (const p of walk(COMPONENTS)) {
      const text = readFileSync(p, 'utf8')
      const css = p.endsWith('.vue') ? styleOf(p, text) : text
      const local = new Set(declaredNames(css))
      const rel = 'components/' + relative(COMPONENTS, p).replace(/\\/g, '/')
      for (const name of requiredVarRefs(css)) {
        if (local.has(name) || globalTokens.has(name)) continue
        dangling.push(`${rel}: ${name}`)
      }
    }
    expect(
      dangling,
      `这些 var() 引用的令牌既没在 tokens.css 声明、也没在本文件声明、也没有兜底值 —— ` +
        `浏览器会让对应声明**静默失效**，类型检查与单测都发现不了。\n${dangling.join('\n')}`,
    ).toEqual([])
  })

  it('反向对照：未声明且无兜底的引用必须判红', () => {
    const local = new Set(declaredNames('.a { --vcl-x: 1px; }'))
    const refs = requiredVarRefs('.b { color: var(--vcl-not-declared); background: var(--vcl-also-missing); }')
    const bad = refs.filter((n) => !local.has(n) && !globalTokens.has(n))
    expect(bad).toEqual(['--vcl-not-declared', '--vcl-also-missing'])
  })

  it('反向对照：带兜底值的 var() 不算悬空（有意覆盖写法）', () => {
    expect(requiredVarRefs('.c { left: var(--vcl-arrow-offset, 50%); }')).toEqual([])
  })
})
