// useDesignerPanels · 首开默认宽
//
// [2026-11-25 缩放取消后的口径]面板首开宽**不再随视口收放**：
// 此前它跟着 tokens.css 的 --vcl-scale 曲线走（min(max(100vw/1536px, 0.75), 1)），
// 1024 视口下按 0.75 缩到 165/150/218。现在 --vcl-scale 恒为 1
// （见 ADR-007 D1：窄端地板 0.75 被实测推翻 —— 手机上正文只剩 9.75px），
// 所以任何视口下面板都按设计尺寸给：220 / 190 / 290（拖拽下限 PANEL_MIN_W=150 仍然兜底）。
//
// 面板不缩、画布也不缩，窄屏靠设计器自己的 @container 收起面板来适配 ——
// 这与 ADR-003「布局跟容器走」一致。
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ref, defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { useDesignerPanels } from '@/components/form-builder/designer/useDesignerPanels'

/** 与 useDesignerPanels 的 PANEL_STORE_KEY 一致 */
const STORE_KEY = 'vcl-designer-panels'

/** 挂载宿主组件提供 setup 上下文（composable 里有 onUnmounted / watch） */
function mountPanels(): ReturnType<typeof useDesignerPanels> {
  const capture: Record<string, unknown> = {}
  const Host = defineComponent({
    setup() {
      Object.assign(capture, useDesignerPanels(ref<HTMLElement | null>(null)))
      return () => h('div')
    },
  })
  mount(Host)
  return capture as ReturnType<typeof useDesignerPanels>
}

/** happy-dom 的 innerWidth 可能是原型 getter：用可配置自有属性覆盖，测完还原 */
const realDescriptor = Object.getOwnPropertyDescriptor(window, 'innerWidth')
function stubInnerWidth(w: number): void {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true, writable: true })
}

beforeEach(() => {
  localStorage.removeItem(STORE_KEY)
  stubInnerWidth(1536)
})

afterEach(() => {
  if (realDescriptor) Object.defineProperty(window, 'innerWidth', realDescriptor)
})

describe('useDesignerPanels · 首开默认宽不再随视口缩放', () => {
  it('1536 视口（设计基准）：220/190/290', () => {
    const api = mountPanels()
    expect(api.paletteW.value).toBe(220)
    expect(api.outlineW.value).toBe(190)
    expect(api.propsW.value).toBe(290)
  })

  it('1024 视口：与基准同尺寸（scale 恒 1，不再按 0.75 缩到 165/150/218）', () => {
    stubInnerWidth(1024)
    const api = mountPanels()
    expect(api.paletteW.value).toBe(220)
    expect(api.outlineW.value).toBe(190)
    expect(api.propsW.value).toBe(290)
  })

  it('768 视口：与基准同尺寸（此前按地板 0.75 缩放）', () => {
    stubInnerWidth(768)
    const api = mountPanels()
    expect(api.paletteW.value).toBe(220)
    expect(api.outlineW.value).toBe(190)
    expect(api.propsW.value).toBe(290)
  })

  it('1366 视口（常见小笔记本）：与基准同尺寸（此前按 88.9% 等比收到 196/169/258）', () => {
    stubInnerWidth(1366)
    const api = mountPanels()
    expect(api.paletteW.value).toBe(220)
    expect(api.outlineW.value).toBe(190)
    expect(api.propsW.value).toBe(290)
  })

  it('>1536 视口：同样不放大（scale 封顶 1.0，1912 与 1536 同档）', () => {
    stubInnerWidth(1920)
    const api = mountPanels()
    expect(api.paletteW.value).toBe(220)
    expect(api.outlineW.value).toBe(190)
    expect(api.propsW.value).toBe(290)

    stubInnerWidth(1912)
    const api2 = mountPanels()
    expect(api2.paletteW.value).toBe(220)
    expect(api2.outlineW.value).toBe(190)
    expect(api2.propsW.value).toBe(290)
  })

  it('存过布局：用户值优先，视口变化不覆盖', () => {
    localStorage.setItem(STORE_KEY, JSON.stringify({ paletteW: 300, propsW: 180 }))
    const api = mountPanels()
    expect(api.paletteW.value).toBe(300)
    expect(api.propsW.value).toBe(180)
  })

  it('存档损坏：回落设计尺寸默认（220/190/290）', () => {
    localStorage.setItem(STORE_KEY, '{broken json')
    const api = mountPanels()
    expect(api.paletteW.value).toBe(220)
    expect(api.outlineW.value).toBe(190)
    expect(api.propsW.value).toBe(290)
  })
})
