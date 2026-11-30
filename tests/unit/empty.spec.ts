/**
 * Empty · 长不可断串不横向溢出
 *
 * 空状态常用来展示「搜索无结果，关键词 xxx」——关键词可能是 URL / 长英文 / 长数字。
 * `.empty` 是 `align-items:center` 的纵向 flex，标题与描述默认按 max-content 撑开，
 * 长串会把整块内容顶出容器宽度。
 *
 * happy-dom 无排版引擎，故用「渲染面 + 源码契约」两半锁住：
 *   ① 长串原样渲染；
 *   ② `.empty-title` / `.empty-description` 同时具备 max-width:100% 与 overflow-wrap:anywhere。
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Empty from '@/components/data/Empty.vue'

const SOURCE = readFileSync(resolve('src/components/data/Empty.vue'), 'utf8')

function styleBlock(src: string): string {
  const m = /<style[^>]*>([\s\S]*?)<\/style>/.exec(src)
  if (!m) throw new Error('Empty 缺少 <style> 块')
  return m[1]
}

/** 去掉块注释，避免注释里的字样被当成声明证据 */
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

function ruleBody(css: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(`(?:^|\\n)[ \\t]*${esc}[ \\t]*\\{([^}]*)\\}`, 'm').exec(css)
  if (!m) throw new Error(`找不到规则 ${selector}`)
  return withoutComments(m[1]).replace(/\s+/g, ' ').trim()
}

function hasDecl(body: string, prop: string, value: string): boolean {
  return new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*${value}\\s*(?:;|$)`).test(body)
}

const CSS = styleBlock(SOURCE)
const LONG = `https://example.com/search?q=${'x'.repeat(120)}`

describe('Empty · 长串渲染面', () => {
  it('长标题与长描述原样渲染，角色与结构不变', () => {
    const w = mount(Empty, { props: { title: LONG, description: LONG } })
    expect(w.find('[role="status"]').exists()).toBe(true)
    expect(w.find('.empty-title').text()).toBe(LONG)
    expect(w.find('.empty-description').text()).toBe(LONG)
    w.unmount()
  })
})

describe('Empty · 长串样式契约', () => {
  it.each([['.empty-title'], ['.empty-description']])('%s 有 max-width:100%（不越出容器）', (selector) => {
    const body = ruleBody(CSS, selector)
    expect(hasDecl(body, 'max-width', '100%'), `实际规则体：${body}`).toBe(true)
  })

  it.each([['.empty-title'], ['.empty-description']])('%s 有 overflow-wrap:anywhere（任意字符处可折）', (selector) => {
    const body = ruleBody(CSS, selector)
    expect(hasDecl(body, 'overflow-wrap', 'anywhere'), `实际规则体：${body}`).toBe(true)
  })

  it('回归：根容器仍是纵向居中布局，标题字号未被本轮改动', () => {
    const root = ruleBody(CSS, '.empty')
    expect(hasDecl(root, 'flex-direction', 'column')).toBe(true)
    expect(hasDecl(root, 'align-items', 'center')).toBe(true)
    expect(hasDecl(ruleBody(CSS, '.empty-title'), 'font-size', 'calc\\(36px \\* var\\(--vcl-scale\\)\\)')).toBe(true)
  })
})
