/**
 * Tag · 长文案不横向溢出（内联标签 + 角标两种形态）
 *
 * 内联标签：`.tag` 是 inline-flex + nowrap，长文案会按 max-content 撑宽父容器；
 * 角标：`.tag-sup` 绝对定位在内容右上角，长文案会横向顶出包裹盒。
 * 修法统一为「max-width:100% 封顶 + 省略号」；角标保留原定位，且**不**用 min-width:0
 * （角标本身有 18px 尺寸下限，压到 0 会把徽标压没）。
 *
 * happy-dom 无排版引擎，故锁「渲染面 + 源码契约」两半。
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Tag from '@/components/basic/Tag.vue'

const CSS = readFileSync(resolve('src/components/basic/tag-scoped.css'), 'utf8')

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

const LONG = `https://example.com/${'d'.repeat(120)}`

describe('Tag · 长文案渲染面', () => {
  it('内联标签：长文案原样渲染在 .tag-label 里', () => {
    const w = mount(Tag, { props: { text: LONG } })
    expect(w.find('.tag').exists()).toBe(true)
    expect(w.find('.tag-label').text()).toBe(LONG)
    w.unmount()
  })

  it('角标模式：长文案原样渲染，包裹结构与角标定位类不变', () => {
    const w = mount(Tag, {
      props: { text: LONG, sup: true },
      slots: { default: '内容' },
    })
    expect(w.find('.tag-sup-wrap').exists()).toBe(true)
    expect(w.find('.tag-sup').text()).toBe(LONG)
    w.unmount()
  })
})

describe('Tag · 内联标签样式契约', () => {
  it('.tag 有 max-width:100%（不越出父容器）', () => {
    const body = ruleBody(CSS, '.tag')
    expect(hasDecl(body, 'max-width', '100%'), `实际规则体：${body}`).toBe(true)
  })

  it('.tag 有 overflow:hidden + text-overflow:ellipsis', () => {
    const body = ruleBody(CSS, '.tag')
    expect(hasDecl(body, 'overflow', 'hidden'), `实际规则体：${body}`).toBe(true)
    expect(hasDecl(body, 'text-overflow', 'ellipsis'), `实际规则体：${body}`).toBe(true)
  })

  it('.tag-label 也有收缩 + 省略号（text 属性路径的文字在子 span 里）', () => {
    const body = ruleBody(CSS, '.tag-label')
    expect(hasDecl(body, 'min-width', '0'), `实际规则体：${body}`).toBe(true)
    expect(hasDecl(body, 'overflow', 'hidden')).toBe(true)
    expect(hasDecl(body, 'text-overflow', 'ellipsis')).toBe(true)
  })

  it('回归：标签保持 nowrap；关闭钮随缩放（20px × scale），不再撑高整枚标签', () => {
    expect(hasDecl(ruleBody(CSS, '.tag'), 'white-space', 'nowrap')).toBe(true)
    // 2026-12-10 用户复判：固定 24px 会把标签整体撑到 24 高（1100→1920 不变）
    expect(ruleBody(CSS, '.tag-close')).toContain('width: calc(20px * var(--vcl-scale))')
  })
})

describe('Tag · 角标样式契约', () => {
  it('.tag-sup 有 max-width:100% + 省略号', () => {
    const body = ruleBody(CSS, '.tag-sup')
    expect(hasDecl(body, 'max-width', '100%'), `实际规则体：${body}`).toBe(true)
    expect(hasDecl(body, 'overflow', 'hidden')).toBe(true)
    expect(hasDecl(body, 'text-overflow', 'ellipsis')).toBe(true)
  })

  it('.tag-sup 不用 min-width:0（尺寸下限要留给 18px 的徽标）', () => {
    const body = ruleBody(CSS, '.tag-sup')
    expect(hasDecl(body, 'min-width', '0'), `实际规则体：${body}`).toBe(false)
    expect(hasDecl(body, 'min-width', 'calc\\(18px \\* var\\(--vcl-scale\\)\\)')).toBe(true)
  })

  it('回归：角标定位保持原样（absolute 右上角 + 平移跨出角点）', () => {
    const body = ruleBody(CSS, '.tag-sup')
    expect(hasDecl(body, 'position', 'absolute')).toBe(true)
    expect(hasDecl(body, 'top', 'calc\\(var\\(--tag-sup-top, 0px\\) \\* var\\(--vcl-scale\\)\\)')).toBe(true)
    expect(hasDecl(body, 'right', 'calc\\(var\\(--tag-sup-right, 0px\\) \\* var\\(--vcl-scale\\)\\)')).toBe(true)
    expect(hasDecl(body, 'transform', 'translate\\(50%, -50%\\)')).toBe(true)
  })

  it('回归：红点模式仍是 10px 圆点', () => {
    const body = ruleBody(CSS, '.tag-sup.tag-dot')
    expect(hasDecl(body, 'width', 'calc\\(10px \\* var\\(--vcl-scale\\)\\)')).toBe(true)
    expect(hasDecl(body, 'border-radius', 'var\\(--vcl-radius-circle\\)')).toBe(true)
  })
})
