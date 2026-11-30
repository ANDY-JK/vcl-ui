/**
 * Collapse · 长标题不横向溢出（且不裁浮层）
 *
 * `.collapse-title` 是 `.collapse-trigger`（flex + space-between）的子项，默认
 * `min-width:auto` 会按最长不可断串撑宽触发器，超出 `.collapse` 的部分被
 * `overflow:hidden` 直接裁掉。修法是让标题可收缩 + 任意处折行，而不是给
 * `.collapse-body` 加横向滚动（用户明确要求浮层内容不被裁）。
 *
 * happy-dom 无排版引擎，故锁「渲染面 + 源码契约」两半。
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Collapse from '@/components/data/Collapse.vue'

const CSS = readFileSync(resolve('src/components/data/collapse-scoped.css'), 'utf8')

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

const LONG = `https://example.com/${'e'.repeat(120)}`

describe('Collapse · 长标题渲染面', () => {
  it('长标题原样渲染，触发器 aria 关联不断', () => {
    const w = mount(Collapse, { props: { title: LONG } })
    const title = w.find('.collapse-title')
    expect(title.text()).toBe(LONG)
    const trigger = w.find('.collapse-trigger')
    expect(trigger.attributes('aria-controls')).toBe(w.find('.collapse-content').attributes('id'))
    w.unmount()
  })

  it('展开时正文插槽正常渲染（长标题不影响内容区）', () => {
    const w = mount(Collapse, {
      props: { title: LONG, open: true },
      slots: { default: '<div class="body-stub">正文</div>' },
    })
    expect(w.find('.collapse-body .body-stub').exists()).toBe(true)
    w.unmount()
  })
})

describe('Collapse · 长标题样式契约', () => {
  it('.collapse-title 有 min-width:0（flex 子项可收缩）', () => {
    const body = ruleBody(CSS, '.collapse-title')
    expect(hasDecl(body, 'min-width', '0'), `实际规则体：${body}`).toBe(true)
  })

  it('.collapse-title 有 overflow-wrap:anywhere（长串折行而不是被裁）', () => {
    const body = ruleBody(CSS, '.collapse-title')
    expect(hasDecl(body, 'overflow-wrap', 'anywhere'), `实际规则体：${body}`).toBe(true)
  })

  it('.collapse-body 不加 overflow-x:auto（浮层内容不允许被横向滚动裁切）', () => {
    const body = ruleBody(CSS, '.collapse-body')
    expect(body, `实际规则体：${body}`).not.toMatch(/overflow-x\s*:/)
    expect(body).not.toMatch(/overflow\s*:\s*(auto|scroll|hidden)/)
  })

  it('回归：收起/展开的动画与隐藏机制未被改动', () => {
    const collapsed = ruleBody(CSS, '.collapse-content')
    expect(hasDecl(collapsed, 'overflow', 'hidden')).toBe(true)
    expect(hasDecl(collapsed, 'max-height', '0')).toBe(true)
    expect(hasDecl(collapsed, 'visibility', 'hidden')).toBe(true)
    const expanded = ruleBody(CSS, '.collapse-content.expanded')
    expect(hasDecl(expanded, 'visibility', 'visible')).toBe(true)
    expect(hasDecl(expanded, 'opacity', '1')).toBe(true)
  })
})
