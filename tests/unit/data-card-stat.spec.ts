// @vitest-environment happy-dom
/**
 * Card · stat 模式：长数值挤压回归（2026-11-29）
 *
 * 缺陷：数值/标签变长时，同一行 flex 项按默认规则收缩——
 *   · `.stat-icon` 是定尺寸 44px 的图标盒，被压成 18px 宽的竖条
 *   · `.stat-value` / `.stat-label` / `.stat-trend` 没有断行点，长数字直接溢出卡片
 * 修法（本文件锁住）：
 *   · `.stat-icon` `flex-shrink:0`（图标尺寸恒定）
 *   · `.stat-body` `min-width:0`（允许收缩到可用宽度内，文字才会换行）
 *   · 三段文案 `overflow-wrap:anywhere`（无空格长串也能断）
 *
 * 2026-11-30 补：短数字被拆行（12,847 → 12,/847）的根因是
 * `.stat-body` 用了 `flex: 1`（basis 0%）—— 换行算法看不到内容宽度。改为
 * `flex: 1 1 auto` + `.stat-card { flex-wrap: wrap }`：空间不够先把趋势换行。
 *
 * happy-dom 没有排版引擎，断言分两层：源码声明 + 挂载后文本完整。
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Card from '@/components/data/Card.vue'

const CSS_RAW = readFileSync(resolve(import.meta.dirname, '../../src/components/data/card-scoped.css'), 'utf8')
// 去掉注释再切规则：注释里出现的选择器/花括号不能参与匹配
const CSS = CSS_RAW.replace(/\/\*[\s\S]*?\*\//g, '')

interface Rule {
  selectors: string[]
  body: string
}

/** 逐条规则切出「选择器列表 + 声明块」；@media 外层被跳过，只保留其中的基础规则 */
function rules(): Rule[] {
  const out: Rule[] = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(CSS))) {
    out.push({
      selectors: m[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      body: m[2],
    })
  }
  return out
}

/** 某选择器所在全部规则块的声明文本（同选择器可分散在基础规则与合并规则里） */
function declarations(selector: string): string {
  const hits = rules().filter((r) => r.selectors.includes(selector))
  expect(hits.length, `card-scoped.css 里找不到规则 ${selector}`).toBeGreaterThan(0)
  return hits.map((r) => r.body).join('\n')
}

describe('Card · stat 长数值布局（源码契约）', () => {
  it('.stat-icon 尺寸不被压缩（长数值时不能变成竖条）', () => {
    expect(declarations('.stat-icon'), 'flex 子项默认可收缩，图标必须显式禁止').toMatch(/flex-shrink:\s*0\b/)
  })

  it('.stat-body 允许收缩到卡片可用宽度', () => {
    expect(declarations('.stat-body'), 'flex 项默认 min-width:auto 会撑破卡片').toMatch(/min-width:\s*0\b/)
  })

  it('空间不足时换行，而不是把数值拆成两行（2026-11-30）', () => {
    // flex-basis 是 0%（`flex: 1` 简写）时，换行算法只看到 0 宽，永远判定「放得下」→
    // 数值被压着在中间断开（实测 12,847 显示成「12,」/「847」）。
    // basis:auto 让换行按内容宽度判断，配合 flex-wrap 先把趋势整块挤到下一行。
    expect(declarations('.stat-body'), 'basis 必须是 auto，否则换行永远不触发').toMatch(/flex:\s*1\s+1\s+auto\b/)
    expect(declarations('.stat-card'), '允许换行才能把趋势让到下一行').toMatch(/flex-wrap:\s*wrap\b/)
  })

  it.each(['.stat-value', '.stat-label', '.stat-trend'])('%s 按任意字符断行、不截断', (selector) => {
    const body = declarations(selector)
    expect(body, '无空格长串需要 anywhere 才能断行').toMatch(/overflow-wrap:\s*anywhere/)
    expect(body).not.toMatch(/white-space:\s*nowrap/)
    expect(body).not.toMatch(/text-overflow:\s*ellipsis/)
  })
})

describe('Card · 长数值挂载（DOM 文本完整）', () => {
  it('超长数值 / 标签 / 趋势原样渲染，图标仍在', () => {
    const value = '9'.repeat(40)
    const label = 'B'.repeat(80)
    const w = mount(Card, { props: { type: 'stat', value, label, trend: '123456789%' } })

    expect(w.find('.stat-value').text()).toBe(value)
    expect(w.find('.stat-label').text()).toBe(label)
    expect(w.find('.stat-trend').text()).toContain('123456789%')
    expect(w.find('.stat-icon').exists()).toBe(true)
    w.unmount()
  })
})
