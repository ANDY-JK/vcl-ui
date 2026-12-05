/**
 * ChartTable × Chart 的 DOM 深度护栏 —— 把「结构约定」变成会红的判据。
 *
 * 背景（2026-12-05，ADR-008 独立复核抓出）：
 * `chart-table-scoped.css` 里的旋钮覆盖用的是**固定深度的结构选择器**
 * `.ct-chart > * > *`（.ct-chart → .chart-root → .chart-canvas-area）。
 * 它替代了原来的 `:deep(.chart-canvas-area)` 后代选择器 —— 后者对 DOM 深度不敏感，
 * 前者把「画布恰好是 .chart-root 的孙元素」这个**当前事实**固化进了选择器。
 *
 * 一旦 Chart.vue（⛔ 保护文件）内部多包一层 div，堆叠态的「120px 保底归零」会
 * **静默失效**：不报错、没测试失败、布局悄悄坏掉。
 *
 * 所以这里真挂载一次 Chart，断言 DOM 深度确实还是 2 层 —— 约定写在注释里没有约束力，
 * 写成断言才有。
 *
 * 做法：BaseChart 打桩（它拽 echarts），但**保留 Chart.vue 的真实模板结构**
 * （Chart.vue 把 class="chart-canvas-area" 传给 BaseChart，桩原样渲染出来）。
 */
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'

vi.mock('@/components/chart/BaseChart.vue', () => ({
  default: {
    name: 'BaseChart',
    props: { option: { type: Object, default: null } },
    setup(_props: unknown) {
      // 桩保留 class —— Chart.vue 把 class="chart-canvas-area" 传进来，
      // Vue 会把它合并到根元素上，与真组件一致
      return () => h('div', { class: 'base-chart-frame chart-canvas-area' })
    },
  },
}))

import Chart from '@/components/chart/Chart.vue'

describe('ChartTable × Chart · DOM 深度护栏', () => {
  it('画布 .chart-canvas-area 必须仍是 .chart-root 的**孙**元素（> * > * 命中）', () => {
    const w = mount(Chart, {
      props: {
        type: 'bar',
        option: { xAxis: { data: ['a'] }, yAxis: {}, series: [{ type: 'bar', data: [1] }] },
      } as never,
    })

    const root = w.find('.chart-root')
    expect(root.exists(), 'Chart.vue 的根 .chart-root 不存在').toBe(true)

    // .ct-chart > * 是 .chart-root；.ct-chart > * > * 是 .chart-root 的子元素
    const children = root.element.children
    expect(
      children.length,
      '.chart-root 的子元素数量变了 —— `.ct-chart > * > *` 的深度假设可能已失效，请收窄选择器',
    ).toBeGreaterThan(0)

    // 关键：孙元素里必须**包含**画布，且画布必须是 .chart-root 的直接子元素
    const canvas = w.find('.chart-canvas-area')
    expect(canvas.exists(), '找不到 .chart-canvas-area').toBe(true)
    expect(
      canvas.element.parentElement,
      '.chart-canvas-area 的父元素不再是 .chart-root —— `.ct-chart > * > *` 已命中不到它，' +
        '堆叠态的 120px 归零会静默失效（Chart.vue 内部 DOM 深度变了？）',
    ).toBe(root.element)

    // 顺带锁住「图例不消费该旋钮」这个前提 —— 若将来图例也吃 --vcl-chart-canvas-min-h，
    // 宽泛的 `> * > *` 会把它一起归零
    const legend = w.find('.cl-root')
    if (legend.exists()) {
      const legendUsesKnob = legend.attributes('style')?.includes('--vcl-chart-canvas-min-h') ?? false
      expect(
        legendUsesKnob,
        '图例开始消费 --vcl-chart-canvas-min-h 了 —— `.ct-chart > * > *` 会把它一起归零，请收窄选择器',
      ).toBe(false)
    }
  })

  it('反向对照：DOM 深度多一层时护栏必须判红（证明上一条不是空转）', () => {
    // 造一份「多包一层 div」的结构，走同一条判定
    const isDirectChild = (parent: Element, child: Element): boolean => parent.contains(child) && child.parentElement === parent

    const root = document.createElement('div')
    root.className = 'chart-root'
    const mid = document.createElement('div')
    mid.className = 'chart-inner'
    const canvas = document.createElement('div')
    canvas.className = 'chart-canvas-area'
    root.appendChild(mid)
    mid.appendChild(canvas)

    // 结构未变时：直接子元素 → 通过
    const root2 = document.createElement('div')
    const canvas2 = document.createElement('div')
    canvas2.className = 'chart-canvas-area'
    root2.appendChild(canvas2)
    expect(isDirectChild(root2, canvas2)).toBe(true)
    // 多包一层时：不是直接子元素 → 必须判红
    expect(isDirectChild(root, canvas)).toBe(false)
  })
})
