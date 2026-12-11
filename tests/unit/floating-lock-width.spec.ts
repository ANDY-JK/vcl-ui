/**
 * useFloating · 面板宽度锁定（2026-12-11 用户复判）
 *
 * ## 为什么补
 *
 * Select 下拉面板此前把「跟随触发器宽度」封顶在 480px（防宽表单里摊成大片空白），
 * 结果触发器 600/1000px 时面板明显比输入框窄 —— 用户直接指出这是错的。
 * 现在 `maxMatchWidth` 的语义是**锁宽**：minWidth = maxWidth = 触发器宽度（仅受视口兜底）。
 *
 * 这条契约靠 CSS 肉眼看很容易回归（改回去只需一个 Math.min），所以用单测钉住：
 *   1. 宽触发器（1000px）→ 面板 min/max 都是 1000px，不再被 480 截断；
 *   2. 触发器宽过视口 → 锁到 视口 − 16px，面板不溢出；
 *   3. 不带 maxMatchWidth 的宿主（Popover 等）→ 仍只锁 minWidth，允许按内容变宽。
 */
import { describe, it, expect, afterAll, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, onMounted } from 'vue'
import { useFloating } from '@/components/_internal/useFloating'

const mounted: VueWrapper[] = []
afterEach(() => {
  mounted.splice(0).forEach((w) => w.unmount())
})

const origW = Object.getOwnPropertyDescriptor(window, 'innerWidth')
afterAll(() => {
  if (origW) Object.defineProperty(window, 'innerWidth', origW)
})
function setViewport(w: number) {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true, writable: true })
}

/** 造一个视口内的触发器 rect（happy-dom 无布局引擎，必须手动给） */
function triggerRect(width: number): DOMRect {
  return {
    top: 100,
    bottom: 132,
    left: 10,
    right: 10 + width,
    width,
    height: 32,
    x: 10,
    y: 100,
    toJSON: () => ({}),
  } as DOMRect
}

function makeHost(triggerWidth: number, maxMatchWidth: boolean) {
  const Host = defineComponent({
    name: 'FloatingLockWidthHost',
    setup() {
      const { triggerRef, floatingRef, floatingStyle, updatePosition } = useFloating({
        defaultDirection: 'down',
        offset: 4,
        minSize: 100,
        matchWidth: true,
        maxMatchWidth,
      })
      onMounted(() => {
        triggerRef.value!.getBoundingClientRect = () => triggerRect(triggerWidth)
        updatePosition()
      })
      return () =>
        h('div', [
          h('button', { ref: triggerRef, class: 'trg' }, 'T'),
          h('div', { ref: floatingRef, class: 'flo', style: floatingStyle.value }, 'F'),
        ])
    },
  })
  const w = mount(Host, { attachTo: document.body })
  mounted.push(w)
  return w
}

describe('useFloating · 面板宽度锁定', () => {
  it('宽触发器（1000px）→ min/max 都锁到 1000px，不被 480 截断', () => {
    setViewport(1400)
    const w = makeHost(1000, true)
    const flo = w.find('.flo').element as HTMLElement
    expect(flo.style.minWidth).toBe('1000px')
    expect(flo.style.maxWidth).toBe('1000px')
  })

  it('触发器宽过视口 → 锁到 视口 − 16px，面板不溢出', () => {
    setViewport(900)
    const w = makeHost(1200, true)
    const flo = w.find('.flo').element as HTMLElement
    expect(flo.style.minWidth).toBe('884px')
    expect(flo.style.maxWidth).toBe('884px')
  })

  it('不带 maxMatchWidth → 只锁最小宽，最大宽仍按视口放宽（Popover 等）', () => {
    setViewport(1400)
    const w = makeHost(1000, false)
    const flo = w.find('.flo').element as HTMLElement
    expect(flo.style.minWidth).toBe('1000px')
    expect(flo.style.maxWidth).toBe('1384px')
  })
})
