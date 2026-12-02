// chart 域 option 构建器测试 —— 21 种图表 builder + common 智能默认值
// 背景：审计发现 chart 域 21 个 builder 为纯函数但 0 测试（回归风险最高、最易补测）
// 锁定目标：buildChartOption 对每种类型产出正确 series.type 与关键配置；common 智能默认行为
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { nextTick, defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { buildChartOption } from '@/components/chart/options'
import {
  buildCommonChrome,
  autoLabelRotate,
  autoDataZoom,
  smartLegend,
  buildMarkLine,
  buildMarkArea,
} from '@/components/chart/options/common'
import type { BuildParams, ChartType } from '@/components/chart/utils/types'
import type { ChartOption } from '@/components/_internal/api-any'

/** 构造最小 BuildParams */
function baseParams(type: ChartType, over: Partial<BuildParams> = {}): BuildParams {
  return {
    type,
    categories: ['A', 'B', 'C'],
    series: [{ name: '系列1', data: [1, 2, 3] }],
    data: {},
    title: '',
    showLegend: true,
    showTooltip: true,
    smooth: true,
    showSymbol: true,
    colors: [],
    darkMode: false,
    ...over,
  }
}

/** 从 option 中取首个 series（兼容 timeline compound） */
function firstSeries(opt: ChartOption): ChartOption {
  if (opt.baseOption) return (opt.baseOption as ChartOption).series?.[0] ?? {}
  return opt.series?.[0] ?? {}
}

describe('buildChartOption · 21 种图表类型', () => {
  const cases: { type: ChartType; seriesType: string; data?: ChartOption; series?: ChartOption[] }[] = [
    { type: 'line', seriesType: 'line' },
    { type: 'bar', seriesType: 'bar' },
    { type: 'area', seriesType: 'line' }, // area 内部是 line + areaStyle
    { type: 'scatter', seriesType: 'scatter' },
    {
      type: 'mixed',
      seriesType: 'mixed',
      series: [
        { name: 's1', type: 'line', data: [1, 2, 3] },
        { name: 's2', type: 'bar', data: [1, 2, 3] },
      ],
    },
    { type: 'radar', seriesType: 'radar', data: { radarIndicators: [{ name: '指标', max: 100 }] } },
    { type: 'gauge', seriesType: 'gauge', data: { gaugeData: [{ value: 50, name: '表' }] } },
    { type: 'funnel', seriesType: 'funnel' },
    {
      type: 'heatmap',
      seriesType: 'heatmap',
      data: { heatmapData: [[0, 0, 1]], heatmapXCategories: ['x1'], heatmapYCategories: ['y1'] },
    },
    { type: 'treemap', seriesType: 'treemap', data: { treeData: [{ name: '根', children: [] }] } },
    { type: 'candlestick', seriesType: 'candlestick', data: { candlestickData: [[1, 2, 3, 4]] } },
    { type: 'sankey', seriesType: 'sankey', data: { sankeyNodes: [{ name: 'a' }], sankeyLinks: [] } },
    { type: 'sunburst', seriesType: 'sunburst', data: { treeData: [{ name: '根', children: [] }] } },
    { type: 'graph', seriesType: 'graph', data: { graphNodes: [{ name: 'n' }], graphLinks: [] } },
    { type: 'boxplot', seriesType: 'boxplot', data: { boxplotData: [[1, 2, 3, 4, 5]] } },
    { type: 'waterfall', seriesType: 'bar' }, // 瀑布用 bar 模拟
    { type: 'pictorialBar', seriesType: 'pictorialBar' },
    { type: 'tree', seriesType: 'tree', data: { treeData: [{ name: '根', children: [] }] } },
    {
      type: 'timeline',
      seriesType: 'bar',
      data: { timelineData: [{ time: '2026', categories: ['a'], series: [{ name: 's', data: [1] }] }] },
    },
    { type: 'wordCloud', seriesType: 'wordCloud' },
    { type: 'pie', seriesType: 'pie', data: { pieData: [{ name: 'x', value: 1 }] } },
  ]

  it.each(cases)('$type → series.type 正确', ({ type, seriesType, data, series }) => {
    const opt = buildChartOption(type, baseParams(type, { data: data ?? {}, ...(series ? { series } : {}) })) as ChartOption
    if (type === 'mixed') {
      // mixed：series 数组同时含 line 与 bar（首个按实现为 bar）
      const types = (opt.series as ChartOption[]).map((s) => s.type)
      expect(types).toContain('line')
      expect(types).toContain('bar')
      return
    }
    const s = firstSeries(opt)
    // 部分 builder 的 series[0] 可能是占位/结构不同，均应有 type
    expect(s.type).toBe(seriesType)
  })

  it('未知类型回退为柱状图（不抛错）', () => {
    const opt = buildChartOption('not-a-type' as ChartType, baseParams('bar'))
    expect((opt as ChartOption).series[0].type).toBe('bar')
  })
})

describe('buildCommonChrome · 公共底座', () => {
  it('title 存在时置顶，无 title 时 grid 顶部收窄', () => {
    const withTitle = buildCommonChrome(baseParams('bar', { title: '标题' }))
    const withoutTitle = buildCommonChrome(baseParams('bar', { title: '' }))
    expect(withTitle.title).toBeTruthy()
    expect(withTitle.grid.top).toBeGreaterThan(withoutTitle.grid.top)
  })

  it('darkMode 切换坐标轴文字颜色', () => {
    const light = buildChartOption('bar', baseParams('bar')) as ChartOption
    const dark = buildChartOption('bar', baseParams('bar', { darkMode: true })) as ChartOption
    // darkMode 影响 axisLabel 文字色（mutedColor），不影响色板
    expect(light.xAxis.axisLabel.color).not.toEqual(dark.xAxis.axisLabel.color)
    expect(dark.xAxis.axisLabel.color).toBe('#888')
  })

  it('图例内置关闭（legend.show=false，由 ChartLegend 接管）', () => {
    const opt = buildCommonChrome(baseParams('bar'))
    expect(opt.legend).toMatchObject({ show: false })
  })

  it('色板：自定义 colors 优先于预设', () => {
    const custom = buildCommonChrome(baseParams('bar', { colors: ['#111111'] }))
    expect(custom.color).toEqual(['#111111'])
    const preset = buildCommonChrome(baseParams('bar', { palette: 'ocean' }))
    expect(preset.color).toContain('#0077B6')
  })
})

describe('common 智能默认', () => {
  it('autoLabelRotate：>4 字分类名自动旋转 45°', () => {
    expect(autoLabelRotate(['短', '名'])).toBe(0)
    expect(autoLabelRotate(['很长的分类名', 'b'])).toBe(45)
  })

  it('autoDataZoom：>50 个数据点自动开滑动条，否则无', () => {
    const many = Array.from({ length: 60 }, (_, i) => `c${i}`)
    const few = ['a', 'b']
    expect(autoDataZoom(many, false)).toBeTruthy()
    expect(autoDataZoom(few, false)).toBeUndefined()
  })

  it('smartLegend：单系列自动隐藏', () => {
    expect(smartLegend(true, 1)).toBe(false)
    expect(smartLegend(true, 2)).toBe(true)
    expect(smartLegend(false, 2)).toBe(false)
  })

  it('buildMarkLine：type 模式与数值模式', () => {
    const ml = buildMarkLine([
      { type: 'average', label: '均值' },
      { value: 10, label: '线' },
    ])
    expect(ml?.data).toHaveLength(2)
    expect(ml?.data[0]).toMatchObject({ type: 'average', name: '均值' })
    expect(ml?.data[1]).toMatchObject({ yAxis: 10, name: '线' })
  })

  it('buildMarkArea：from/to 区间', () => {
    const ma = buildMarkArea({ from: 10, to: 20, color: '#f00' })
    expect(ma?.data).toHaveLength(1)
    expect(ma?.data[0][0]).toMatchObject({ yAxis: 10 })
    expect(ma?.data[0][1]).toMatchObject({ yAxis: 20 })
  })
})

describe('bar/line 高级控制', () => {
  it('horizontal + stacked100：x/y 互换且 y 轴 0-100', () => {
    const opt = buildChartOption('bar', baseParams('bar', { horizontal: true, stacked100: true })) as ChartOption
    expect(opt.xAxis.type).toBe('value')
    expect(opt.yAxis.type).toBe('category')
    expect(opt.series[0].stack).toBe('total')
  })

  it('line smooth 与 showSymbol 透传', () => {
    const opt = buildChartOption('line', baseParams('line', { smooth: true, showSymbol: false })) as ChartOption
    expect(opt.series[0].smooth).toBe(true)
    expect(opt.series[0].showSymbol).toBe(false)
  })
})

/* ----------------------------------------------------------------
   窄屏/长标题/触屏回归（本轮修复）
   ---------------------------------------------------------------- */

const LEGEND_CSS = 'src/components/chart/chart-legend-scoped.css'

/** 取出某个选择器的规则体（按 `{`…`}` 粗切，与 safe-area-contract 同款） */
function ruleBody(css: string, selector: string): string {
  const idx = css.indexOf(selector + ' {')
  expect(idx, `CSS 里应有 ${selector} 规则`).toBeGreaterThanOrEqual(0)
  const open = css.indexOf('{', idx)
  const close = css.indexOf('}', open)
  return css.slice(open + 1, close)
}

describe('ChartLegend · 图例区可收缩 + 窄屏滚动的 CSS 契约', () => {
  // 去掉注释再断言：说明文字里会提到旧值（flex-shrink:0 / 140px），不能当成规则
  const css = readFileSync(LEGEND_CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const root = ruleBody(css, '.cl-root')
  const text = ruleBody(css, '.cl-text')

  it('图例可收缩：不再是 flex-shrink:0，并解除 min-height:auto 的内容撑高', () => {
    expect(root).not.toMatch(/flex-shrink:\s*0/)
    expect(root).toMatch(/flex-shrink:\s*1/)
    expect(root).toMatch(/min-height:\s*0/)
  })

  it('图例区限高 + 内部滚动，避免把画布压到 58px', () => {
    // 绝对上限（不用 min(40%, …)：父高不定时 min() 会整条失效，2026-11-29 复核实测）
    // 上限值收进 L4 旋钮（默认 200px 由 style-contract.spec.ts 锁定），这里锁「用旋钮」+ 旋钮值
    expect(root).toMatch(/--vcl-legend-max-h:\s*calc\(200px \* var\(--vcl-scale\)\)/)
    expect(root).toMatch(/max-height:\s*var\(--vcl-legend-max-h\)/)
    expect(root).not.toMatch(/min\(40%/)
    expect(root).toMatch(/overflow-y:\s*auto/)
    // 宿主无全局 box-sizing 重置时，padding/border 不能算在 max-height 之外
    expect(root).toMatch(/box-sizing:\s*border-box/)
    // 桌面滚轮停在图例上时仍能续滚页面（不设 overscroll-behavior: contain）
    expect(root).not.toMatch(/overscroll-behavior/)
  })

  it('长名称 max-width 放宽（220px × scale / 60cqw），触屏允许两行', () => {
    // 宽度上限收进旋钮 --vcl-legend-text-max-w（默认 220px 由 style-contract 锁），这里锁旋钮值 + 60cqw 组合
    expect(root).toMatch(/--vcl-legend-text-max-w:\s*calc\(220px \* var\(--vcl-scale\)\)/)
    expect(text).toMatch(/max-width:\s*min\(var\(--vcl-legend-text-max-w\),\s*60cqw\)/)
    expect(text).not.toMatch(/140px/)
    // 60cqw 需要图例自身作为容器查询基准，否则会退回视口宽度
    expect(root).toMatch(/container-type:\s*inline-size/)
    expect(css).toMatch(/@media \(hover: none\), \(pointer: coarse\)/)
    expect(css).toMatch(/-webkit-line-clamp:\s*2/)
    expect(css).toMatch(/white-space:\s*normal/)
  })

  it('打印时取消限高/滚动，滚动区外的图例项不会丢', () => {
    expect(css).toMatch(/@media print/)
    expect(css).toMatch(/max-height:\s*none/)
    expect(css).toMatch(/overflow:\s*visible/)
  })
})

describe('buildCommonChrome · 标题按容器宽度截断', () => {
  /** 注入 Chart.vue 传入的容器实测宽度（非 BuildParams 正式字段） */
  function withContainerWidth(width: number) {
    return Object.assign(baseParams('bar', { title: '一个足够长的标题用来验证截断配置' }), {
      containerWidth: width,
    })
  }

  function titleWidthOf(opt: ReturnType<typeof buildCommonChrome>): number | undefined {
    return (opt.title as { textStyle: { width?: number } }).textStyle.width
  }

  it('宽画布（800px）按容器放宽到 480，不再被固定 240 误截', () => {
    const opt = buildCommonChrome(withContainerWidth(800))
    expect(titleWidthOf(opt)).toBe(480)
    const style = (opt.title as { textStyle: { overflow?: string } }).textStyle
    expect(style.overflow).toBe('truncate')
  })

  it('窄画布（260px）按容器收紧为 228（两侧各留 16px）', () => {
    expect(titleWidthOf(buildCommonChrome(withContainerWidth(260)))).toBe(228)
  })

  it('超宽画布仍有 480px 上限', () => {
    expect(titleWidthOf(buildCommonChrome(withContainerWidth(1600)))).toBe(480)
  })

  it('未注入实测宽度（SSR/首帧）时退回保守上限 240', () => {
    const opt = buildCommonChrome(baseParams('bar', { title: '一个足够长的标题用来验证截断配置' }))
    expect(titleWidthOf(opt)).toBe(240)
    expect((opt.title as { textStyle: { overflow?: string } }).textStyle.overflow).toBe('truncate')
  })

  it('Chart.vue 测量容器宽并注入（800px → 480），宽画布标题不被误截', async () => {
    const proto = window.HTMLElement.prototype
    const orig = Object.getOwnPropertyDescriptor(proto, 'clientWidth')
    // happy-dom 无布局：给所有元素一个 800px 的实测宽
    Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => 800 })
    try {
      const Chart = (await import('@/components/chart/Chart.vue')).default
      const w = mount(Chart, {
        props: {
          type: 'bar',
          categories: ['A', 'B'],
          series: [{ name: 's', data: [1, 2] }],
          title: '一个足够长的标题用来验证截断配置',
        },
        global: {
          stubs: {
            BaseChart: defineComponent({
              name: 'BaseChart',
              props: { option: { type: Object, default: null } },
              template: '<div />',
            }),
          },
        },
      })
      await nextTick()
      await nextTick()
      const passed = w.findComponent({ name: 'BaseChart' }).props('option') as {
        title: { textStyle: { width?: number } }
      }
      expect(passed.title.textStyle.width, 'Chart 应把实测容器宽传给 buildCommonChrome').toBe(480)
      w.unmount()
    } finally {
      if (orig) Object.defineProperty(proto, 'clientWidth', orig)
      else Reflect.deleteProperty(proto, 'clientWidth')
    }
  })

  it('无 title 时不产生 title 配置', () => {
    const opt = buildCommonChrome(baseParams('bar', { title: '' }))
    expect(opt.title).toBeUndefined()
  })
})

describe('autoDataZoom · 滑条高度', () => {
  const many = Array.from({ length: 60 }, (_, i) => `c${i}`)

  it('滑条 height=24（WCAG 2.5.8 下限），桌面同样生效', () => {
    const dz = autoDataZoom(many, false) as { height?: number; bottom?: number }[]
    expect(dz[0].height).toBe(24)
    expect(dz[0].bottom).toBe(0)
  })

  it('grid 间距属受保护面：滑条加高后 gridBottom 仍为 50（余 26px 给 x 轴文字）', () => {
    const chrome = buildCommonChrome(baseParams('bar', { categories: many }))
    expect(chrome.grid.bottom).toBe(50)
    // 无 dataZoom 时留白不变
    const plain = buildCommonChrome(baseParams('bar'))
    expect(plain.grid.bottom).toBe(30)
  })
})
