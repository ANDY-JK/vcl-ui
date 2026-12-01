/**
 * Button · 长文案不横向溢出（省略号收尾）
 *
 * 按钮整体保持 `white-space: nowrap`（不折行、不改高度），超长文案由内层 `.btn-text`
 * 收缩并打省略号。修法只动文字承载盒，不动字号 / 高度 / 内边距。
 *
 * happy-dom 无排版引擎，故锁「渲染面 + 源码契约」两半。
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Button from '@/components/basic/Button.vue'

const CSS = readFileSync(resolve('src/components/basic/button-scoped.css'), 'utf8')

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

const LONG = `https://example.com/${'c'.repeat(140)}`

describe('Button · 长文案渲染面', () => {
  it('长文案原样渲染在 .btn-text 里，按钮结构与变体类不变', () => {
    const w = mount(Button, { props: { text: LONG, variant: 'primary', size: 'md' } })
    const btn = w.find('button')
    expect(btn.classes()).toContain('base-btn')
    expect(btn.classes()).toContain('btn-primary')
    expect(btn.classes()).toContain('btn-md')
    expect(w.find('.btn-text').text()).toBe(LONG)
    w.unmount()
  })

  it('block 模式与 loading 态不受影响（同一按钮结构）', () => {
    const w = mount(Button, { props: { text: LONG, block: true, loading: true } })
    expect(w.find('button').classes()).toContain('block')
    expect(w.find('.btn-spinner').exists()).toBe(true)
    expect(w.find('.btn-text').text()).toBe(LONG)
    w.unmount()
  })
})

describe('Button · 长文案样式契约', () => {
  it('.btn-text 有 overflow:hidden（越界部分裁掉，不撑破按钮）', () => {
    const body = ruleBody(CSS, '.btn-text')
    expect(hasDecl(body, 'overflow', 'hidden'), `实际规则体：${body}`).toBe(true)
  })

  it('.btn-text 有 text-overflow:ellipsis（收尾是省略号，不是硬切）', () => {
    const body = ruleBody(CSS, '.btn-text')
    expect(hasDecl(body, 'text-overflow', 'ellipsis'), `实际规则体：${body}`).toBe(true)
  })

  it('回归：按钮整体仍是 nowrap（不折行），且 .btn-text 没有引入高度/字号', () => {
    expect(hasDecl(ruleBody(CSS, '.base-btn'), 'white-space', 'nowrap')).toBe(true)
    const text = ruleBody(CSS, '.btn-text')
    expect(hasDecl(text, 'height', '[^;]+'), `实际规则体：${text}`).toBe(false)
    expect(hasDecl(text, 'font-size', '[^;]+')).toBe(false)
  })

  it('回归：三档尺寸高度未被改动（本轮不改按钮高度；值由 style-contract 锁在令牌层）', () => {
    // 三档高度改由 L4 旋钮承载（契约 §6），旋钮默认值与原字面量逐像素一致，
    // 「旋钮默认值 = 原值」由 style-contract.spec.ts 锁住。
    expect(ruleBody(CSS, '.btn-sm')).toContain('height: var(--vcl-btn-height-sm)')
    expect(ruleBody(CSS, '.btn-md')).toContain('height: var(--vcl-btn-height-md)')
    expect(ruleBody(CSS, '.btn-lg')).toContain('height: var(--vcl-btn-height-lg)')
  })
})
