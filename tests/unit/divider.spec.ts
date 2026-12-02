/**
 * Divider · 带文字分割线的长串收敛
 *
 * `.divider-text` 是 `.divider-h` 的 flex 子项，且 `white-space: nowrap` 保持不变。
 * 长文案（URL / 长英文）原先按 max-content 撑宽，前后两条伪元素线被挤到极限、
 * 整条分割线横向溢出后被裁。修法不是让它折行，而是允许收缩 + 省略号收尾。
 *
 * happy-dom 无排版引擎，故锁「渲染面 + 源码契约」两半。
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Divider from '@/components/data/Divider.vue'

const SOURCE = readFileSync(resolve('src/components/data/Divider.vue'), 'utf8')

function styleBlock(src: string): string {
  const m = /<style[^>]*>([\s\S]*?)<\/style>/.exec(src)
  if (!m) throw new Error('Divider 缺少 <style> 块')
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
const LONG = `https://example.com/${'b'.repeat(120)}`

describe('Divider · 长串渲染面', () => {
  it('长文案原样渲染，仍走 with-text 分支', () => {
    const w = mount(Divider, { props: { text: LONG } })
    expect(w.find('.divider-h').classes()).toContain('with-text')
    expect(w.find('.divider-text').text()).toBe(LONG)
    w.unmount()
  })

  it('vertical 模式不受影响（本来就没有文字节点）', () => {
    const w = mount(Divider, { props: { direction: 'vertical', text: LONG } })
    expect(w.find('.divider-v').exists()).toBe(true)
    expect(w.find('.divider-text').exists()).toBe(false)
    w.unmount()
  })
})

describe('Divider · 长串样式契约', () => {
  it('.divider-text 保持单行（white-space:nowrap）', () => {
    const body = ruleBody(CSS, '.divider-text')
    expect(hasDecl(body, 'white-space', 'nowrap'), `实际规则体：${body}`).toBe(true)
  })

  it.each([
    ['min-width', '0'],
    ['max-width', '100%'],
    ['overflow', 'hidden'],
    ['text-overflow', 'ellipsis'],
  ])('.divider-text 有 %s:%s（可收敛 + 省略号）', (prop, value) => {
    const body = ruleBody(CSS, '.divider-text')
    expect(hasDecl(body, prop, value), `实际规则体：${body}`).toBe(true)
  })

  it('回归：with-text 的前后两条线仍是 flex:1，padding 与字号走统一标尺', () => {
    // 选择器分两行书写（::before, 换行 ::after），ruleBody 的整行匹配不适用，直接取首个规则体
    const lineRule = /\.divider-h\.with-text::before[\s\S]*?\{([^}]*)\}/.exec(CSS)
    expect(lineRule, '找不到 with-text 的伪元素规则').not.toBeNull()
    const line = withoutComments(lineRule![1]).replace(/\s+/g, ' ').trim()
    expect(hasDecl(line, 'flex', '1'), `实际规则体：${line}`).toBe(true)
    const body = ruleBody(CSS, '.divider-text')
    // 值收敛到组件旋钮（不再把 16px / 15px 字面量写死进 .divider-text）
    expect(hasDecl(body, 'padding', '0 var\\(--vcl-divider-text-pad-x\\)'), `实际规则体：${body}`).toBe(true)
    expect(hasDecl(body, 'font-size', 'var\\(--vcl-divider-text-font-size\\)'), `实际规则体：${body}`).toBe(true)
    // 旋钮默认值仍指向统一标尺，才叫「走统一标尺」
    const knob = ruleBody(CSS, '.divider-h')
    expect(hasDecl(knob, '--vcl-divider-text-pad-x', 'var\\(--vcl-space-16px\\)'), `实际规则体：${knob}`).toBe(true)
    expect(hasDecl(knob, '--vcl-divider-text-font-size', 'var\\(--vcl-font-15\\)'), `实际规则体：${knob}`).toBe(true)
  })
})
