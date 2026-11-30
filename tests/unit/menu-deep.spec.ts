/**
 * Menu 子菜单浮层：Teleport 到 body + fixed 定位（视口翻转 / 8px 夹取）
 *
 * ## 缺陷（改前）
 *
 * `.menu-submenu--overlay` 是 `position: absolute`，挂在 `.menu-item-wrap` 里。
 * 只要祖先有 `overflow: hidden`（卡片、表格、弹窗、滚动容器），浮层就被裁掉；
 * 页面底部/右缘展开时还会顶出视口，看不到也点不到。
 *
 * ## 判据
 *
 * · 浮层节点挂在 `document.body` 下（脱离祖先裁剪），不在组件根子树里
 * · 下方空间不足 → 向上翻；左右越界 → 夹回视口内并留 8px 边距
 * · 上下都放不下 → 限高（max-height），浮层内部滚动而不是溢出视口
 * · 折叠侧栏向右展开：右侧不够翻到左侧；垂直方向夹取
 * · 滚动时跟随触发项重算
 * · 传送后 aria-expanded / role / dark 主题 / 选中回传不变
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import Menu from '@/components/nav/Menu.vue'

const VIEWPORT_W = 1024
const VIEWPORT_H = 768
const MARGIN = 8

const items = [
  {
    key: 'sys',
    label: '系统管理',
    children: [
      { key: 'user', label: '用户管理' },
      { key: 'role', label: '角色管理' },
    ],
  },
  { key: 'about', label: '关于' },
]

/** 给元素打一个假的 getBoundingClientRect（happy-dom 里全是 0） */
function stubRect(el: Element, rect: { top: number; left: number; width: number; height: number }): void {
  const full = {
    ...rect,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    x: rect.left,
    y: rect.top,
    toJSON: () => full,
  } as DOMRect
  Object.defineProperty(el, 'getBoundingClientRect', { value: () => full, configurable: true })
}

/** 给浮层打假尺寸（happy-dom 的 offsetWidth/offsetHeight 恒为 0） */
function stubSize(el: HTMLElement, w: number, h: number): void {
  Object.defineProperty(el, 'offsetWidth', { value: w, configurable: true })
  Object.defineProperty(el, 'offsetHeight', { value: h, configurable: true })
}

const mountMenu = (props: Record<string, unknown> = {}) =>
  mount(Menu, { props: { items, ...props } as never, attachTo: document.body })

/** 顶层「系统管理」的 li.menu-item-wrap —— 浮层以它为锚点 */
function wrapOf(w: VueWrapper): HTMLElement {
  const wraps = w.findAll('.menu-item-wrap')
  return wraps.find((el) => el.find('.menu-item-label').text() === '系统管理')!.element as HTMLElement
}

function rowOf(w: VueWrapper, label: string) {
  return w.findAll('.menu-item').find((el) => el.find('.menu-item-label').text() === label)!
}

/** body 下最后追加的浮层（Teleport 是 append；同文件前面用例的节点排在更前） */
function overlayInBody(): HTMLElement {
  const list = document.body.querySelectorAll<HTMLElement>('.menu-submenu--overlay')
  return list[list.length - 1]!
}

/** 悬停展开（150ms 节流 + 两次 nextTick：定位 watcher → 重渲染） */
async function openOverlay(w: VueWrapper): Promise<HTMLElement> {
  wrapOf(w).dispatchEvent(new MouseEvent('mouseenter'))
  vi.advanceTimersByTime(200)
  await nextTick()
  await nextTick()
  return overlayInBody()
}

const px = (el: HTMLElement, prop: 'top' | 'left' | 'maxHeight') => parseFloat(el.style[prop])

describe('Menu · 浮层传送与视口夹取', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // 固定视口：走 getViewportBand 的 innerWidth/innerHeight 分支，避免环境差异
    Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: VIEWPORT_W, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: VIEWPORT_H, configurable: true })
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('**浮层节点挂在 document.body 下**（脱离祖先 overflow 裁剪）', async () => {
    const w = mountMenu({ mode: 'horizontal' })
    const overlay = overlayInBody()

    expect(overlay.parentElement, '浮层必须在 body 下，否则仍会被卡片/表格的 overflow:hidden 裁掉').toBe(
      document.body,
    )
    expect(w.element.contains(overlay), '浮层不该还在组件根子树里').toBe(false)
    expect(overlay.getAttribute('role')).toBe('menu')

    // 祖先加 overflow:hidden 也裁不到它（节点根本不在那棵子树里）
    w.element.setAttribute('style', 'overflow: hidden; height: 40px')
    expect(overlay.parentElement).toBe(document.body)
    w.unmount()
  })

  it('下方空间不足 → 向上翻（浮层底边贴着触发项上沿）', async () => {
    const w = mountMenu({ mode: 'horizontal' })
    const trigger = wrapOf(w)
    stubRect(trigger, { top: 600, left: 40, width: 120, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 240, 200)

    await openOverlay(w)

    // 下方只剩 768-640-4=124 < 200 → 翻到上方：600-200-4=396
    expect(px(overlay, 'top')).toBe(396)
    expect(px(overlay, 'top') + 200, '翻上去之后不能越过触发项').toBeLessThanOrEqual(600)
    expect(overlay.classList.contains('menu-submenu--visible')).toBe(true)
    w.unmount()
  })

  it('下方空间够 → 保持向下展开', async () => {
    const w = mountMenu({ mode: 'horizontal' })
    stubRect(wrapOf(w), { top: 100, left: 40, width: 120, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 240, 200)

    await openOverlay(w)

    expect(px(overlay, 'top')).toBe(144) // 140 + gap 4
    w.unmount()
  })

  it('**右缘越界 → 夹回视口内（留 8px 边距）**', async () => {
    const w = mountMenu({ mode: 'horizontal' })
    stubRect(wrapOf(w), { top: 100, left: 900, width: 100, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 240, 200)

    await openOverlay(w)

    const left = px(overlay, 'left')
    // 原始左对齐 900 → 900+240=1140 越界；改成右对齐 1000-240=760
    expect(left).toBe(760)
    expect(left + 240, '浮层右缘不得超出视口').toBeLessThanOrEqual(VIEWPORT_W - MARGIN)
    w.unmount()
  })

  it('左缘越界 → 夹到 8px', async () => {
    const w = mountMenu({ mode: 'horizontal' })
    stubRect(wrapOf(w), { top: 100, left: 0, width: 40, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 240, 200)

    await openOverlay(w)

    expect(px(overlay, 'left')).toBe(MARGIN)
    w.unmount()
  })

  it('**上下都放不下 → 限高（浮层内部滚动），不溢出视口**', async () => {
    const w = mountMenu({ mode: 'horizontal' })
    stubRect(wrapOf(w), { top: 350, left: 40, width: 120, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 240, 700) // 比视口还高

    await openOverlay(w)

    const top = px(overlay, 'top')
    const maxHeight = px(overlay, 'maxHeight')
    expect(Number.isFinite(maxHeight), '必须给出 max-height').toBe(true)
    expect(top + maxHeight, '限高后不得超出视口下缘').toBeLessThanOrEqual(VIEWPORT_H - MARGIN)
    expect(top).toBeGreaterThanOrEqual(MARGIN)
    w.unmount()
  })

  it('**折叠侧栏：右侧不够 → 翻到左侧**', async () => {
    const w = mountMenu({ mode: 'vertical', collapsed: true })
    stubRect(wrapOf(w), { top: 300, left: 900, width: 56, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 200, 160)

    await openOverlay(w)

    // 右侧只剩 1024-956-4=64 < 200 → 翻左：900-200-4=696
    expect(px(overlay, 'left')).toBe(696)
    expect(px(overlay, 'left') + 200).toBeLessThanOrEqual(900)
    w.unmount()
  })

  it('折叠侧栏：默认向右展开、与触发项顶对齐', async () => {
    const w = mountMenu({ mode: 'vertical', collapsed: true })
    stubRect(wrapOf(w), { top: 300, left: 20, width: 56, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 200, 160)

    await openOverlay(w)

    expect(px(overlay, 'left')).toBe(80) // 76 + gap 4
    expect(px(overlay, 'top')).toBe(300) // 与触发项顶对齐（原 top:0 的手感）
    w.unmount()
  })

  it('折叠侧栏：浮层比视口还高时上下夹取', async () => {
    const w = mountMenu({ mode: 'vertical', collapsed: true })
    stubRect(wrapOf(w), { top: 700, left: 20, width: 56, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 200, 400)

    await openOverlay(w)

    const top = px(overlay, 'top')
    expect(top + 400).toBeLessThanOrEqual(VIEWPORT_H - MARGIN)
    w.unmount()
  })

  it('滚动时跟随触发项重算（不是原地不动）', async () => {
    const w = mountMenu({ mode: 'horizontal' })
    const trigger = wrapOf(w)
    stubRect(trigger, { top: 100, left: 40, width: 120, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 240, 200)

    await openOverlay(w)
    expect(px(overlay, 'top')).toBe(144)

    // 触发项跟着页面滚上去 60px（scroll 不冒泡，监听在 document 捕获阶段）
    stubRect(trigger, { top: 40, left: 40, width: 120, height: 40 })
    document.body.dispatchEvent(new Event('scroll'))
    await nextTick()

    expect(px(overlay, 'top'), '浮层必须跟着触发项走').toBe(84)
    w.unmount()
  })

  it('传送后交互与语义不变：aria-expanded / dark 主题 / 选中回传', async () => {
    const w = mountMenu({ mode: 'horizontal', theme: 'dark' })
    stubRect(wrapOf(w), { top: 100, left: 40, width: 120, height: 40 })
    const overlay = overlayInBody()
    stubSize(overlay, 240, 200)

    await openOverlay(w)

    // aria：展开态仍打在触发行上
    expect(rowOf(w, '系统管理').attributes('aria-expanded')).toBe('true')
    // dark 主题：浮层已脱离 .menu--dark 祖先，主题类必须直接落在浮层上
    expect(overlay.classList.contains('menu--dark')).toBe(true)

    // 点浮层里的子项 → 仍回传 select / update:selected-key
    const child = Array.from(overlay.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((el) =>
      el.textContent?.includes('用户管理'),
    )!
    child.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()

    expect(w.emitted('select')?.[0]?.[0]).toMatchObject({ key: 'user', label: '用户管理' })
    expect(w.emitted('update:selected-key')).toEqual([['user']])
    w.unmount()
  })

  it('卸载后不残留浮层节点（Teleport 内容随组件一起移除）', () => {
    const w = mountMenu({ mode: 'horizontal' })
    expect(document.body.querySelectorAll('.menu-submenu--overlay').length).toBe(1)
    w.unmount()
    expect(document.body.querySelectorAll('.menu-submenu--overlay').length).toBe(0)
  })
})
