// #24(d) Loading fullscreen：补 aria-busy、无 text 时的无障碍文案（i18n common.loading）、body 滚动锁
//         不做焦点陷阱是有意的：这是非交互的加载遮罩，把键盘用户困在里面反而更糟
import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Loading from '@/components/feedback/Loading.vue'

const mounted: Array<{ unmount: () => void }> = []

function track<T extends { unmount: () => void }>(w: T): T {
  mounted.push(w)
  return w
}

afterEach(() => {
  mounted.splice(0).forEach((w) => w.unmount())
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

describe('Loading · fullscreen 无障碍与滚动锁', () => {
  it('无 text 时补无障碍文案，且容器标记 aria-busy', async () => {
    track(mount(Loading, { props: { fullscreen: true }, attachTo: document.body }))
    await nextTick()

    const overlay = document.querySelector('.loading-fullscreen')
    expect(overlay).not.toBeNull()
    expect(overlay!.getAttribute('aria-busy')).toBe('true')

    // 播报区必须在 aria-busy 子树之外：aria-busy=true 会让 AT 挂起该子树内 live region 的播报
    const live = document.querySelector('.loading-fullscreen__live') as HTMLElement | null
    expect(live).not.toBeNull()
    expect(live!.getAttribute('role')).toBe('status')
    expect(live!.textContent).toContain('加载中...')
    expect(overlay!.contains(live)).toBe(false)
  })

  it('有 text 时用调用方文案，不重复输出兜底文案', async () => {
    track(mount(Loading, { props: { fullscreen: true, text: '正在保存' }, attachTo: document.body }))
    await nextTick()

    const live = document.querySelector('.loading-fullscreen__live')!
    expect(live.textContent).toContain('正在保存')
    expect(live.textContent).not.toContain('加载中...')
  })

  it('fullscreen 打开锁 body 滚动，卸载后恢复', async () => {
    const w = track(mount(Loading, { props: { fullscreen: true } }))
    await nextTick()
    expect(document.body.style.overflow).toBe('hidden')

    w.unmount()
    expect(document.body.style.overflow).toBe('')
  })

  it('非 fullscreen 不锁 body', async () => {
    track(mount(Loading, { props: {} }))
    await nextTick()
    expect(document.body.style.overflow).not.toBe('hidden')
  })
})

// ── 长不可断串不横向溢出（长 URL / 长英文）────────────────────────────
// fullscreen 遮罩是 fixed inset:0，面板按内容宽度 shrink-to-fit：没有封顶时，
// 一段长 URL 会把面板顶到视口之外。happy-dom 无排版引擎，故锁「渲染面 + 源码契约」。
describe('Loading · fullscreen 长串样式契约', () => {
  const CSS = readFileSync(resolve('src/components/feedback/loading-scoped.css'), 'utf8')

  /** 去掉块注释，避免注释里的字样被当成声明证据 */
  const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

  function ruleBody(css: string, selector: string): string {
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const m = new RegExp(`(?:^|\\n)[ \\t]*${esc}[ \\t]*\\{([^}]*)\\}`, 'm').exec(css)
    if (!m) throw new Error(`找不到规则 ${selector}`)
    return withoutComments(m[1]).replace(/\s+/g, ' ').trim()
  }

  const hasDecl = (body: string, prop: string, value: string) =>
    new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*${value}\\s*(?:;|$)`).test(body)

  it('长文案原样渲染进 fullscreen 面板', async () => {
    const LONG = `https://example.com/${'f'.repeat(120)}`
    track(mount(Loading, { props: { fullscreen: true, text: LONG }, attachTo: document.body }))
    await nextTick()
    const text = document.querySelector('.loading-fullscreen__content .spinner-text')
    expect(text?.textContent).toBe(LONG)
  })

  it('.loading-fullscreen__content 有 max-width:100% + overflow-wrap:anywhere', () => {
    const body = ruleBody(CSS, '.loading-fullscreen__content')
    expect(hasDecl(body, 'max-width', '100%'), `实际规则体：${body}`).toBe(true)
    expect(hasDecl(body, 'overflow-wrap', 'anywhere'), `实际规则体：${body}`).toBe(true)
  })

  it('面板是 border-box：100% 封顶要把左右 padding 算进去（库内无全局重置）', () => {
    const body = ruleBody(CSS, '.loading-fullscreen__content')
    expect(hasDecl(body, 'box-sizing', 'border-box'), `实际规则体：${body}`).toBe(true)
  })

  it('回归：遮罩定位未改动（fixed + inset:0 + flex 居中）', () => {
    const body = ruleBody(CSS, '.loading-fullscreen')
    expect(hasDecl(body, 'position', 'fixed')).toBe(true)
    expect(hasDecl(body, 'inset', '0')).toBe(true)
    expect(hasDecl(body, 'display', 'flex')).toBe(true)
    expect(hasDecl(body, 'justify-content', 'center')).toBe(true)
  })
})
