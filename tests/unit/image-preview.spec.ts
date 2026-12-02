// ImagePreview 行为锁定测试（巨型组件 1468 行的核心行为）
// 覆盖：src 归一化（字符串/对象/数组）、currentIndex 钳制、缩略图切换、导航、
//       窄屏/触屏视口契约（顶栏容得下关闭钮热区、缩略图标签可见、工具栏两端可达）
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { mount } from '@vue/test-utils'
import ImagePreview from '@/components/data/ImagePreview.vue'

// happy-dom 无真实图片加载，用 data URL 避免网络请求
const IMG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const CSS = readFileSync('src/components/data/image-preview.css', 'utf8')

/** 取某个选择器所有规则体（按 `.sel {` … `}` 切；本文件的规则体无嵌套花括号） */
function ruleBodies(css: string, selector: string): string[] {
  const bodies: string[] = []
  let from = 0
  for (;;) {
    const idx = css.indexOf(selector + ' {', from)
    if (idx < 0) break
    const open = css.indexOf('{', idx)
    const close = css.indexOf('}', open)
    bodies.push(css.slice(open + 1, close))
    from = close + 1
  }
  return bodies
}

describe('ImagePreview 行为锁定', () => {
  it('src 为单个字符串时归一化为单图', () => {
    const wrapper = mount(ImagePreview, { props: { src: IMG } })
    // 单图：无缩略图面板
    expect(wrapper.find('.ip-thumbs').exists()).toBe(false)
    expect(wrapper.find('.ip-img').exists()).toBe(true)
  })

  it('src 为数组时进入多图模式（显示缩略图/计数）', () => {
    const wrapper = mount(ImagePreview, { props: { src: [IMG, IMG] } })
    expect(wrapper.find('.ip-thumbs').exists()).toBe(true)
    expect(wrapper.find('.ip-counter-header').exists()).toBe(true)
    // 显示 1 / 2
    expect(wrapper.find('.ip-counter-header').text()).toContain('1')
    expect(wrapper.find('.ip-counter-header').text()).toContain('2')
  })

  it('initialIndex 超出范围时钳制到合法区间', () => {
    const wrapper = mount(ImagePreview, { props: { src: [IMG, IMG], initialIndex: 99 } })
    // 钳制到最后一图（2/2）
    expect(wrapper.find('.ip-counter-header').text()).toContain('2')
  })

  it('多图时上一张/下一张按钮可导航', async () => {
    const wrapper = mount(ImagePreview, { props: { src: [IMG, IMG] } })
    // 从第 1 张 → 下一张
    await wrapper.find('.ip-arrow-right').trigger('click')
    expect(wrapper.find('.ip-counter-header').text()).toContain('2')
    // 上一张 → 回第 1 张
    await wrapper.find('.ip-arrow-left').trigger('click')
    expect(wrapper.find('.ip-counter-header').text()).toContain('1')
  })

  it('首图时上一张按钮禁用', () => {
    const wrapper = mount(ImagePreview, { props: { src: [IMG, IMG] } })
    expect(wrapper.find('.ip-arrow-left').attributes('disabled')).toBeDefined()
  })

  it('缩略图点击跳转到对应图', async () => {
    const wrapper = mount(ImagePreview, { props: { src: [IMG, IMG, IMG] } })
    const thumbs = wrapper.findAll('.ip-thumb')
    await thumbs[2].trigger('click')
    expect(wrapper.find('.ip-counter-header').text()).toContain('3')
  })

  it('关闭按钮触发 close 事件', async () => {
    const wrapper = mount(ImagePreview, { props: { src: IMG } })
    await wrapper.find('.ip-close').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

/* ═══════════ 窄屏 / 触屏视口契约（CSS） ═══════════
 * 2026-11-29 窄屏审查三条：
 * ① 顶栏固定高度小于关闭钮 44px 热区 → 按钮上下被 .ip-overlay 裁掉；
 *    coarse 换成 flex-wrap 后关闭钮更会掉到第三行左侧（DOM 顺序 title→工具→关闭组，
 *    flex 换行不会回填第一行）→ coarse 必须用 grid 明确分区。
 * ② 缩略图条固定高度小于「图 + 名称」→ 名称整条不可见；
 * ③ 工具栏普通 center 居中溢出内容 → 两端按钮滚不到；safe center 超出库支持面
 *    （Chrome 115 / Safari 17.6 才生效），改用首尾 auto margin。
 * 纯 CSS 修复不产生 DOM 结构，故按契约读源码锁定（先例：safe-area-contract.spec.ts）；
 * 真实布局断言在 tests/e2e/mobile-layout.spec.ts「图像预览 · 窄屏视口」。
 */
describe('窄屏 / 触屏视口契约', () => {
  it('顶栏高度不锁死，coarse 用 grid 保证关闭钮留在第一行右端', () => {
    const headers = ruleBodies(CSS, '.ip-header')
    // 基础 / 窄屏容器查询 / coarse 三处
    expect(headers.length).toBeGreaterThanOrEqual(3)

    // 基础档：min-height 收敛到旋钮 --vcl-ipreview-header-height（旋钮内含触控热区下限）
    const base = headers[0]
    expect(base, '顶栏不能再锁定固定高度').toMatch(/height:\s*auto/)
    expect(base, 'min-height 必须指向旋钮').toContain('min-height: var(--vcl-ipreview-header-height)')
    const knob = ruleBodies(CSS, '.ip-backdrop')[0]
    expect(knob, '旋钮必须以关闭钮热区为下限').toContain(
      '--vcl-ipreview-header-height: max(var(--vcl-ctrl-height), var(--vcl-touch-target))'
    )

    // 窄屏 / coarse：仍用显式 max(，触控热区字面量作为下限保留
    for (const body of headers.slice(1)) {
      expect(body, '顶栏不能再锁定固定高度').toMatch(/height:\s*auto/)
      expect(body, 'min-height 必须以关闭钮热区为下限').toMatch(/min-height:\s*max\(/)
      expect(body).toContain('--vcl-touch-target')
    }

    const coarse = headers.find((b) => b.includes('grid-template-areas'))
    expect(coarse, 'coarse 顶栏必须用 grid 分区').toBeTruthy()
    expect(coarse).toContain('display: grid')
    expect(coarse).toContain("'title right'")
    expect(coarse).toContain("'tools tools'")
    expect(coarse, 'flex-wrap 会让关闭组掉到第三行，不能再出现').not.toContain('flex-wrap: wrap')

    const right = ruleBodies(CSS, '.ip-header-right').find((b) => b.includes('grid-area: right'))
    expect(right, '关闭组必须落在 grid 的第一行右列').toBeTruthy()
    expect(right).toContain('justify-self: end')
    expect(ruleBodies(CSS, '.ip-title').some((b) => b.includes('grid-area: title'))).toBe(true)
    expect(ruleBodies(CSS, '.ip-anno-tools').some((b) => b.includes('grid-area: tools'))).toBe(true)

    const close = ruleBodies(CSS, '.ip-close').join('\n')
    expect(close, '关闭钮热区不许为了塞进顶栏而缩小').toContain('min-height: var(--vcl-touch-target)')
    expect(close).toContain('min-width: var(--vcl-touch-target)')
  })

  it('coarse 色点保持 14–16px 视觉，24px 热区由透明伪元素承担', () => {
    const dotRules = ruleBodies(CSS, '.ip-color-dot')
    expect(dotRules[0], '色点视觉尺寸仍走 clamp（14–16px），不放大').toContain('clamp(14px * var(--vcl-scale)')
    const coarseDot = dotRules.find((b) => b.includes('position: relative'))
    expect(coarseDot, 'coarse 应给色点加定位以承载伪元素热区').toBeTruthy()
    expect(coarseDot, '不能再把 min-* 设成 24px（那会把视觉圆一起放大）').not.toMatch(/min-(width|height):\s*24px/)

    const hot = ruleBodies(CSS, '.ip-color-dot::after').join('\n')
    expect(hot, '热区伪元素必须绝对定位').toContain('position: absolute')
    expect(hot, '热区固定 24px，不随 --vcl-scale 缩水').toContain('width: 24px')
    expect(hot).toContain('height: 24px')
    expect(hot, 'a11y-target 标记：静态闸口据此豁免裸 24px').toContain('a11y-target')
  })

  it('窄屏缩略图条高度随「图 + 名称」撑开，名称不被裁', () => {
    const row = ruleBodies(CSS, '.ip-thumbs').find((b) => b.includes('flex-direction: row'))
    expect(row, '应有窄屏横排缩略图规则').toBeTruthy()
    expect(row!, '面板高度改为随内容').toMatch(/height:\s*auto/)
    expect(row!).toContain('min-height: clamp(')
    // 去掉 min-height 后不得再有写死的 height（否则内容高于面板仍会被 overflow-y:hidden 裁）
    expect(row!.replace(/min-height:[^;]*;/g, '')).not.toMatch(/\bheight:\s*(clamp|calc|var)\b/)
    expect(ruleBodies(CSS, '.ip-thumb-label').join('\n'), '名称行不被压缩').toContain('flex-shrink: 0')
  })

  it('工具栏溢出时两端可达：flex-start + 首尾 auto margin（全内核可用）', () => {
    const toolbars = ruleBodies(CSS, '.ip-toolbar')
    expect(toolbars.length).toBeGreaterThan(0)
    const base = toolbars[0]!
    expect(base).toContain('overflow-x: auto')
    expect(base, '不能用超出库支持面的 safe center').toContain('justify-content: flex-start')
    expect(base, '不能用超出库支持面的 safe center').not.toMatch(/justify-content:\s*safe center\s*;/)
    expect(ruleBodies(CSS, '.ip-toolbar > :first-child').join('\n')).toContain('margin-inline-start: auto')
    expect(ruleBodies(CSS, '.ip-toolbar > :last-child').join('\n')).toContain('margin-inline-end: auto')
    // 窄屏规则不得覆盖回 center（那会再次把左端推出可视/可滚范围）
    for (const body of toolbars.slice(1)) {
      expect(body).not.toContain('justify-content: center')
    }
  })

  it('窄屏 overlay 高度为 80dvh，并保留 80vh 兜底', () => {
    const narrow = ruleBodies(CSS, '.ip-overlay').find((b) => b.includes('80dvh'))
    expect(narrow, '窄视口应把 overlay 收到 80dvh').toBeTruthy()
    expect(narrow).toContain('height: 80vh')
    expect(narrow).toContain('height: 80dvh')
  })
})
