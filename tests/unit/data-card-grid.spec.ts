// @vitest-environment happy-dom
/**
 * Card · grid 模式：长标题换行 + 卡片不得靠裁切「解决」溢出（2026-11-29）
 *
 * 为什么在 card-modes 之外单开：那支锁的是两种模式的行为契约，这里锁两条
 * **只能在 CSS 源码层验证**的布局决定（happy-dom 不做真实排版）：
 *   ① 标题按用户决定**换行**：`.grid-title` 必须 `min-width:0` + `overflow-wrap:anywhere`，
 *      且不得出现 nowrap / 省略号（截断会把标题变成不可读的「…」）
 *   ② `.grid-body` 保持普通流：不允许改成 overflow 滚动/裁切容器——
 *      卡片默认 `overflow:hidden` 只用于角标折角，插槽里的非传送浮层必须能盖在卡片之上
 *
 * happy-dom 能给的证据只有「DOM 里文本完整」与「源码声明在不在」，真实换行效果由 e2e/目检负责。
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

describe('Card · 标题换行（源码契约）', () => {
  it('.grid-title 必须允许收缩 + 任意字符断行', () => {
    const body = declarations('.grid-title')
    expect(body, 'flex 子项默认 min-width:auto 会按最长标题撑开头部').toMatch(/min-width:\s*0\b/)
    expect(body, '无空格长串（URL / 连续字符）需要 anywhere 才能断行').toMatch(/overflow-wrap:\s*anywhere/)
  })

  it('.grid-title 不得用 nowrap / 省略号截断（用户决定走换行）', () => {
    const body = declarations('.grid-title')
    expect(body, '标题被 nowrap 截断后用户看不到全称').not.toMatch(/white-space:\s*nowrap/)
    expect(body, '标题不允许省略号截断').not.toMatch(/text-overflow:\s*ellipsis/)
    expect(body, '标题不允许行数钳制').not.toMatch(/line-clamp/)
  })
})

describe('Card · 长标题挂载（DOM 文本完整）', () => {
  it('无空格超长标题原样渲染，不靠 title 属性补全', () => {
    const long = 'A'.repeat(160)
    const w = mount(Card, { props: { title: long } })
    const title = w.find('.grid-title')
    expect(title.exists()).toBe(true)
    expect(title.text()).toBe(long)
    expect(title.attributes('title'), '换行显示不需要 tooltip 兜底').toBeUndefined()
    w.unmount()
  })
})

describe('Card · .grid-body 不是滚动/裁切容器（浮层要能盖在卡片上）', () => {
  it('.grid-body 不得声明任何 overflow', () => {
    const body = declarations('.grid-body')
    // 只挡 overflow / overflow-x / overflow-y；overflow-wrap 属于文字断行，不在此列
    expect(body, '.grid-body 变成滚动/裁切容器后，插槽内的非传送浮层会被关在卡片里').not.toMatch(
      /(^|[;\s])overflow(?:-x|-y)?\s*:/,
    )
  })

  it('.grid-body 保持 flex:1 的普通内容区（不接管滚动）', () => {
    expect(declarations('.grid-body')).toMatch(/flex:\s*1\b/)
  })

  it('溢出开关只改 .grid-card--overflow-visible，默认 .grid-card 仍裁切角标', () => {
    expect(declarations('.grid-card')).toMatch(/overflow:\s*hidden/)
    expect(declarations('.grid-card--overflow-visible')).toMatch(/overflow:\s*visible/)
  })
})
