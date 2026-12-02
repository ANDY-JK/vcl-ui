/**
 * ModalShell · 长不可断串不横向溢出
 *
 * 问题：标题是 `.modal-header` 的 flex 子项，默认 `min-width: auto` 会按最长不可断串
 * （URL / 长英文 / 长数字）撑开，把弹窗顶出视口；footer 里按钮多 / 文案长时同理。
 *
 * 为什么用「源码契约」而不是量布局：happy-dom 没有排版引擎，`.vue` 的 scoped 样式也不会
 * 被应用，`getComputedStyle` 拿不到这些声明，更量不出「有没有横向溢出」。所以锁两半：
 *   ① 渲染面：长串原样进入 DOM（不丢字符、footer 插槽正常渲染）；
 *   ② 样式面：收缩 / 折行 / 换行所需的声明必须存在；块注释必须成对闭合
 *      （在既有注释内部插入注释起始符，会把注释提前闭合、吞掉后面的声明）。
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ModalShell from '@/components/_internal/ModalShell.vue'

const SOURCE = readFileSync(resolve('src/components/_internal/ModalShell.vue'), 'utf8')

/** 取 SFC 的 <style> 内容（本组件样式内联在 .vue 里） */
function styleBlock(src: string): string {
  const m = /<style[^>]*>([\s\S]*?)<\/style>/.exec(src)
  if (!m) throw new Error('ModalShell 缺少 <style> 块')
  return m[1]
}

/** 去掉块注释：免得注释里出现的 `min-width: 0` 被当成「声明存在」的证据 */
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

/** 取某选择器的规则体（选择器整行匹配，避免 .modal-title 误中 .modal-title-x） */
function ruleBody(css: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(`(?:^|\\n)[ \\t]*${esc}[ \\t]*\\{([^}]*)\\}`, 'm').exec(css)
  if (!m) throw new Error(`找不到规则 ${selector}`)
  return withoutComments(m[1]).replace(/\s+/g, ' ').trim()
}

/** 规则体里是否有 `prop: value` 声明（value 需完整收尾，`0` 不会误中 `0px`） */
function hasDecl(body: string, prop: string, value: string): boolean {
  return new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*${value}\\s*(?:;|$)`).test(body)
}

/** 注释起始 / 结束符是否成对（嵌套起始符会让后面的声明被吞进注释） */
function commentsBalanced(css: string): boolean {
  let i = 0
  let depth = 0
  while (i < css.length) {
    if (css.startsWith('/*', i)) {
      depth += 1
      i += 2
      continue
    }
    if (css.startsWith('*/', i)) {
      depth -= 1
      i += 2
      continue
    }
    i += 1
  }
  return depth === 0
}

const CSS = styleBlock(SOURCE)
const LONG_URL = `https://example.com/${'a'.repeat(120)}`
const LONG_WORD = 'W'.repeat(160)

describe('ModalShell · 长串渲染面', () => {
  it('长标题原样进入 DOM（不丢字符，也不在模板层截断）', () => {
    const w = mount(ModalShell, {
      props: { visible: true, title: LONG_URL },
      global: { stubs: { teleport: true } },
    })
    expect(w.find('.modal-title').text()).toBe(LONG_URL)
    w.unmount()
  })

  it('footer 插槽照常渲染，多个按钮不会互相吞掉', () => {
    const w = mount(ModalShell, {
      props: { visible: true, title: '标题' },
      slots: { footer: '<button class="a">取消</button><button class="b">确定</button>' },
      global: { stubs: { teleport: true } },
    })
    expect(w.findAll('.modal-footer button')).toHaveLength(2)
    w.unmount()
  })
})

describe('ModalShell · 长串样式契约', () => {
  it('.modal-title 有 min-width:0（flex 子项可收缩）', () => {
    const body = ruleBody(CSS, '.modal-title')
    expect(hasDecl(body, 'min-width', '0'), `实际规则体：${body}`).toBe(true)
  })

  it('.modal-title 有 overflow-wrap:anywhere（任意字符处可折）', () => {
    const body = ruleBody(CSS, '.modal-title')
    expect(hasDecl(body, 'overflow-wrap', 'anywhere'), `实际规则体：${body}`).toBe(true)
  })

  it('.modal-footer 有 flex-wrap:wrap（按钮多时换行而不是顶宽面板）', () => {
    const body = ruleBody(CSS, '.modal-footer')
    expect(hasDecl(body, 'flex-wrap', 'wrap'), `实际规则体：${body}`).toBe(true)
  })

  it('回归：窄屏封顶 max-width:100% 仍在，且标题字号未被改动', () => {
    expect(hasDecl(ruleBody(CSS, '.modal-box'), 'max-width', '100%')).toBe(true)
    // 字号改由 L4 旋钮承载；旋钮默认值 = 原 24px（值锁在 style-contract.spec.ts）
    expect(
      hasDecl(ruleBody(CSS, '.modal-box'), '--vcl-modal-title-font-size', 'calc\\(24px \\* var\\(--vcl-scale\\)\\)'),
    ).toBe(true)
    expect(hasDecl(ruleBody(CSS, '.modal-title'), 'font-size', 'var\\(--vcl-modal-title-font-size\\)')).toBe(true)
  })

  it('样式块注释成对闭合（插入注释没有把既有注释提前闭合）', () => {
    expect(commentsBalanced(CSS), '存在未闭合的块注释：后续声明会被整段吞掉').toBe(true)
  })

  it('超长无空格单词同样有一份契约（长标题不只是 URL 场景）', () => {
    const w = mount(ModalShell, {
      props: { visible: true, title: LONG_WORD },
      global: { stubs: { teleport: true } },
    })
    expect(w.find('.modal-title').text()).toBe(LONG_WORD)
    expect(hasDecl(ruleBody(CSS, '.modal-title'), 'overflow-wrap', 'anywhere')).toBe(true)
    w.unmount()
  })

  it('关闭钮有按下态，且与 Drawer 同一套底色（桌面指针按下必须有反馈）', () => {
    const active = ruleBody(CSS, '.modal-close:active')
    expect(hasDecl(active, 'background', 'var\\(--vcl-color-border\\)')).toBe(true)
    expect(hasDecl(active, 'color', 'var\\(--vcl-color-text\\)')).toBe(true)
  })
})
