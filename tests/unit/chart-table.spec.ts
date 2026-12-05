/* eslint-disable vue/one-component-per-file -- 测试夹具:Chart/DataTable 两个桩组件按用例组装(本仓既有约定,见 chart-table-layout.spec.ts) */
/**
 * ChartTable · 纵向堆叠的尺寸契约（CSS + DOM 类接线）
 *
 * 纵向堆叠（JS 的 `.ct-body.vertical`，以及无 JS 时 `@container chart-table (max-width:640px)` 的兜底）
 * 把图表与表格上下分。这条链上有三层高度下限，任何一层不清都会在矮容器里互相遮挡：
 *   ① `.ct-chart` / `.ct-table` 基础 `min-height: calc(200px * var(--vcl-scale))`
 *   ② Chart.vue 内层 `.chart-canvas-area` 的 `min-height: calc(120px * var(--vcl-scale))`
 *   ③ 图例自身（`.cl-root` 有 max-height 40% + overflow，能自己收）
 * ①② 必须由堆叠态接管（`:deep` 覆盖内层）。
 *
 * 同时堆叠样式只在**表格在场**时生效（`.ct-body.has-table`）：表格开关关掉后单栏仍按 50%
 * 分上下的话，图表只剩半高、下半截空白。
 *
 * 说明：VTU/happy-dom 不注入 SFC 样式也不做布局计算，所以 CSS 契约直接读源码断言；
 * 类接线用真实组件挂载断言（浏览器像素级的重叠验证不在单测能力内，靠 e2e 执行）。
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'

// ── ChartTable 挂载桩：Chart 拽 echarts，DataTable 是动态 import 的大家伙 ──
vi.mock('@/components/chart/Chart.vue', async () => {
  const { defineComponent } = await import('vue')
  const stub = defineComponent({
    name: 'ChartStub',
    emits: ['click', 'chart-click', 'chart-ready'],
    template: '<div class="chart-stub" />',
  })
  return { default: stub, __esModule: true }
})
vi.mock('@/components/data/DataTable.vue', async () => {
  const { defineComponent } = await import('vue')
  const stub = defineComponent({
    name: 'DataTableStub',
    template: '<div class="table-stub" />',
  })
  return { default: stub, __esModule: true }
})

const ChartTable = (await import('@/components/chart/ChartTable.vue')).default

const CSS_PATH = 'src/components/chart/chart-table-scoped.css'
// 注释里也会出现 `min-height:200px` 字样，先剥注释再解析，避免把说明文字当成声明
const css = readFileSync(resolve(process.cwd(), CSS_PATH), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** 取出某个 at-rule（含嵌套块）的内部文本；找不到返回 null */
function atRuleBody(source: string, header: string): string | null {
  const start = source.indexOf(header)
  if (start === -1) return null
  const open = source.indexOf('{', start)
  if (open === -1) return null
  let depth = 0
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}') {
      depth--
      if (depth === 0) return source.slice(open + 1, i)
    }
  }
  return null
}

/** 取 `source` 里选择器独占一行的规则的声明块 */
function declarations(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = source.match(new RegExp(`^[ \\t]*${escaped}[ \\t]*\\{([^}]*)\\}`, 'm'))
  expect(m, `缺少规则：${selector}`).not.toBeNull()
  return m![1]!
}

/** 同上，但不抛错 —— 用于「两种实现任选其一」的判定 */
function declarationsOrNull(source: string, selector: string): string | null {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = source.match(new RegExp(`^[ \\t]*${escaped}[ \\t]*\\{([^}]*)\\}`, 'm'))
  return m ? m[1]! : null
}

/** 声明块里的 min-height 值；没有该声明返回 null */
function minHeightOf(block: string): string | null {
  const m = block.match(/min-height\s*:\s*([^;]+);/)
  return m ? m[1]!.trim() : null
}

const container = atRuleBody(css, '@container chart-table (max-width: 640px)')

describe('ChartTable · 纵向堆叠清掉外层 min-height', () => {
  it('基础规则仍保留 min-height 保底（横排时两栏才不会被压扁）', () => {
    // 反向对照：确认「归零」只发生在堆叠态，而不是把基础规则一起删了
    expect(minHeightOf(declarations(css, '.ct-chart')), '.ct-chart 基础规则').not.toBeNull()
    expect(minHeightOf(declarations(css, '.ct-table')), '.ct-table 基础规则').not.toBeNull()
  })

  it('.ct-body.vertical 下 .ct-chart / .ct-table 的 min-height 都是 0', () => {
    const chart = declarations(css, '.ct-body.vertical .ct-chart')
    const table = declarations(css, '.ct-body.vertical .ct-table')
    expect(minHeightOf(chart), '图表区：矮容器里 200px 保底会顶出容器').toBe('0')
    expect(minHeightOf(table), '表格区：矮容器里 200px 保底会顶出容器').toBe('0')
    // 不能残留 calc(...) 之类的非零保底
    expect(chart).not.toMatch(/min-height\s*:\s*calc/)
    expect(table).not.toMatch(/min-height\s*:\s*calc/)
  })

  it('内层画布 .chart-canvas-area 的 120px 保底也要在堆叠态归零（否则画布/图例压到表格上）', () => {
    // 行为契约：**堆叠态下内层画布的 min-height 必须归零**。
    // 实现方式有两种，都算数：
    //   ① 直接穿透改 min-height（旧的 :deep 写法）
    //   ② 覆盖 Chart.vue 的 L4 旋钮 --vcl-chart-canvas-min-h（2026-12-04 起采用）
    //      —— Chart.vue 在 .chart-canvas-area **自身**声明了该旋钮，祖先覆盖覆盖不到，
    //         所以必须用结构选择器把旋钮落到消费元素自己身上：.ct-chart > * > *。
    // 这里断言「行为成立」，不锁死实现 —— 实现换了，契约不能跟着悄悄消失。
    const zeroed = (block: string | null): boolean => {
      if (block === null) return false
      const minH = minHeightOf(block)
      const knob = block.match(/--vcl-chart-canvas-min-h\s*:\s*([^;]+);/)
      if (minH === '0') return true
      if (knob === null) return false
      // 值必须是 0（允许带 !important）
      return knob[1]!.trim().replace(/\s*!important\s*$/, '') === '0'
    }

    const verticalDeep = declarationsOrNull(css, '.ct-body.vertical .ct-chart :deep(.chart-canvas-area)')
    const verticalKnob = declarationsOrNull(css, '.ct-body.vertical .ct-chart > * > *')
    expect(
      zeroed(verticalDeep) || zeroed(verticalKnob),
      '堆叠态下内层画布的 120px 保底必须归零：要么直接设 min-height:0，要么覆盖 --vcl-chart-canvas-min-h: 0',
    ).toBe(true)

    expect(container, '缺少 @container chart-table (max-width: 640px) 兜底块').not.toBeNull()
    const narrowDeep = declarationsOrNull(container!, '.ct-body.has-table .ct-chart :deep(.chart-canvas-area)')
    const narrowKnob = declarationsOrNull(container!, '.ct-body.has-table .ct-chart > * > *')
    expect(
      zeroed(narrowDeep) || zeroed(narrowKnob),
      '窄容器兜底块里内层画布的 120px 保底同样必须归零',
    ).toBe(true)
  })

  it('旋钮覆盖必须带 !important（否则宿主能覆盖它、堆叠态契约被破）', () => {
    // 为什么：--vcl-chart-canvas-min-h 是 theming.md 列出的**公开可覆盖**旋钮，
    // 宿主写 `.chart-canvas-area { --vcl-chart-canvas-min-h: 250px !important }`
    // 就能把 120px 保底塞回堆叠态 —— 而堆叠态的「归零」是布局硬约束
    // （画布会顶进表格区）。实测（Chromium）：加 !important 前宿主覆盖后
    // computed min-height 变 250px（契约被破），加后仍为 0px。
    // 若将来改回「直接穿透改 min-height」，这条自动失效（那时不存在旋钮可被夺）。
    const knobBlocks = [
      declarationsOrNull(css, '.ct-body.vertical .ct-chart > * > *'),
      declarationsOrNull(container ?? '', '.ct-body.has-table .ct-chart > * > *'),
    ].filter((b): b is string => b !== null)

    expect(knobBlocks.length, '没找到用旋钮覆盖的规则（若已改回 :deep 写法，本条自动跳过）').toBeGreaterThan(0)
    for (const block of knobBlocks) {
      expect(
        /--vcl-chart-canvas-min-h\s*:[^;]*!important\s*;/.test(block),
        '旋钮覆盖必须带 !important —— 否则宿主可覆盖它并打破堆叠态布局契约：\n' + block,
      ).toBe(true)
    }
  })

  it('vertical 规则的选择器特异性高于基础规则（否则 min-height:0 覆盖不掉）', () => {
    const classCount = (selector: string) =>
      selector.split(/\s+/).reduce((n, part) => n + (part.match(/\./g) ?? []).length, 0)
    expect(classCount('.ct-body.vertical .ct-chart')).toBeGreaterThan(classCount('.ct-chart'))
    expect(classCount('.ct-body.vertical .ct-table')).toBeGreaterThan(classCount('.ct-table'))
  })

  it('反向对照：堆叠态不再归零时必须判红（证明上一条不是空转）', () => {
    // 造一份「两种实现都没有」的输入，走同一条判定
    const zeroed = (block: string | null): boolean => {
      if (block === null) return false
      const minH = minHeightOf(block)
      const knob = block.match(/--vcl-chart-canvas-min-h\s*:\s*([^;]+);/)
      if (minH === '0') return true
      if (knob === null) return false
      return knob[1]!.trim().replace(/\s*!important\s*$/, '') === '0'
    }
    // 规则还在，但没归零（保留 120px 保底）→ 必须判红
    expect(zeroed('.ct-body.vertical .ct-chart > * > * { --vcl-chart-canvas-min-h: calc(120px * var(--vcl-scale)); }')).toBe(false)
    // 规则彻底消失 → 也必须判红
    expect(zeroed(null)).toBe(false)
    // 归零了 → 判绿
    expect(zeroed('.ct-body.vertical .ct-chart > * > * { --vcl-chart-canvas-min-h: 0; }')).toBe(true)
  })
})

describe('ChartTable · 窄容器兜底只在表格在场时堆叠', () => {
  it('@container 里的列方向 / 50% 分配都挂在 .has-table 下（表格关掉后不该再分上下）', () => {
    expect(container, '缺少 @container chart-table (max-width: 640px) 兜底块').not.toBeNull()
    // 回归：不能再出现「无条件 .ct-body 变列」与「无条件 .ct-chart 50%」
    expect(container!).not.toMatch(/^[ \t]*\.ct-body[ \t]*\{/m)
    expect(container!).not.toMatch(/^[ \t]*\.ct-body \.ct-chart[ \t]*\{/m)
    expect(declarations(container!, '.ct-body.has-table')).toMatch(/flex-direction\s*:\s*column/)
  })

  it('@container 的 .ct-body.has-table .ct-chart / .ct-table：50% 高 + min-height 0', () => {
    const chart = declarations(container!, '.ct-body.has-table .ct-chart')
    const table = declarations(container!, '.ct-body.has-table .ct-table')
    expect(chart).toMatch(/height\s*:\s*50%/)
    expect(table).toMatch(/height\s*:\s*50%/)
    expect(minHeightOf(chart)).toBe('0')
    expect(minHeightOf(table)).toBe('0')
  })
})

// ── DOM 类接线：CSS 契约只在正确的类存在时才会命中 ──
let roCallback: (() => void) | null = null
class ROStub {
  constructor(cb: () => void) {
    roCallback = cb
  }
  observe() {}
  disconnect() {}
}
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

/** 挂载并等异步 DataTable 解析完（避免 teardown 时动态 import 才落地） */
async function mountCT(props: Record<string, unknown> = {}) {
  const w = mount(ChartTable, { props })
  await new Promise((r) => setTimeout(r, 0))
  await w.vm.$nextTick()
  return w
}

async function mountNarrow(props: Record<string, unknown> = {}) {
  const w = await mountCT(props)
  const root = w.find('.ct-root')
  // 默认无 columns → 表格最低 180，复合最低 = 200+180+20 = 400
  Object.defineProperty(root.element, 'clientWidth', { value: 300, configurable: true })
  roCallback!()
  await nextFrame()
  await w.vm.$nextTick()
  return w
}

describe('ChartTable · ct-body 的 has-table / vertical 类接线', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('默认（表格开）：有 has-table、无 vertical', async () => {
    const w = await mountCT()
    const body = w.find('.ct-body')
    expect(body.classes()).toContain('has-table')
    expect(body.classes()).not.toContain('vertical')
    w.unmount()
  })

  it('窄容器 + 表格开：has-table 与 vertical 同时在', async () => {
    vi.stubGlobal('ResizeObserver', ROStub)
    roCallback = null
    const w = await mountNarrow()
    const body = w.find('.ct-body')
    expect(body.classes()).toContain('has-table')
    expect(body.classes()).toContain('vertical')
    w.unmount()
  })

  it('**窄容器里关掉表格：has-table 与 vertical 一起消失**（否则图表残留半高、下半截空白）', async () => {
    vi.stubGlobal('ResizeObserver', ROStub)
    roCallback = null
    const w = await mountNarrow()
    expect(w.find('.ct-body').classes()).toContain('vertical')

    // 表格开关是第 2 个按钮；切到表格关
    await w.findAll('.ct-toggle')[1]!.trigger('click')
    await w.vm.$nextTick()

    const body = w.find('.ct-body')
    expect(w.find('.ct-table').exists()).toBe(false)
    expect(body.classes(), '表格关掉后不该再按 has-table 的堆叠规则分上下').not.toContain('has-table')
    expect(body.classes(), 'vertical 依赖表格，表格没了必须一起撤掉').not.toContain('vertical')
    w.unmount()
  })
})
