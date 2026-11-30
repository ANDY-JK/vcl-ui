// 移动端布局不变形 —— 在真实浏览器窄视口下逐页证明三件事：
//
//   M1 没有「被 overflow:hidden 静默裁掉」的内容（横向）
//   M2 没有「被压成竖条」的文字（块级容器窄到每行只放得下 1~2 个字）
//   M3 可点元素的有效热区 ≥ 24px（WCAG 2.2 AA 最小目标）
//
// 为什么不做「文档级横向滚动」断言：demo 站 src/demos/site.css:38-43 有
// `overflow-x: hidden` 硬裁，documentElement.scrollWidth 会被夹住，
// 测出来永远是 0 —— 那是「掩盖溢出」不是「没有溢出」。
// 用户真正看到的是内容被裁掉/被压扁，所以 M1/M2 直接量这两个。
//
// 视口在 spec 内切换（不用新增 playwright project）：这样它跑在现有
// chromium 项目里，不增加 CI 浏览器下载与运行时长。
// 跨浏览器（WebKit/Safari）复跑见 playwright.responsive.config.ts。
import { test, expect, type Page } from '@playwright/test'

const BASE = process.env.E2E_BASE || 'http://localhost:3721'

/** WCAG 2.2 AA 最小目标尺寸 */
const MIN_TARGET = 24

/** 代表性路由：覆盖表单/数据/导航/反馈/弹层/低代码/登录七大类 */
const ROUTES = [
  'button',
  'input',
  'select',
  'segmented-control',
  'input-otp',
  'upload',
  'card',
  'carousel',
  'data-table',
  'tree',
  'toggle-list',
  'toast',
  'popover',
  'notification-center',
  'drawer',
  'confirm-modal',
  'chart',
  'tabs',
  'steps',
  'pagination',
  'menu',
  'modal',
  'login',
  'form-designer',
  'route-planner',
]

/** 窄屏档位：360(小安卓) / 414(大安卓) / 768(iPad 竖屏) */
const WIDTHS = [360, 414, 768]

/**
 * 页内探针。三件事一起量，共用一次 evaluate（逐页 evaluate 多次太慢）。
 */
/**
 * PROBE 会被序列化到浏览器里执行，**看不到模块作用域** ——
 * 所以阈值必须当参数传进去（`page.evaluate(PROBE, MIN_TARGET)`），不能在函数体里引用外部常量。
 */
const PROBE = (MIN_TARGET: number) => {
  const clipped: Array<{ at: string; cut: number }> = []
  const vertical: Array<{ at: string; w: number; fs: number; text: string }> = []
  const small: Array<{ at: string; w: number; h: number }> = []

  const clsOf = (el: Element) => {
    const raw = typeof el.className === 'string' ? el.className : (el.getAttribute?.('class') ?? '')
    return raw.trim().split(/\s+/).slice(0, 3).join('.')
  }
  const desc = (el: Element) => `${el.tagName.toLowerCase()}${clsOf(el) ? '.' + clsOf(el) : ''}`.slice(0, 60)

  const isHidden = (el: Element) => {
    const raw = typeof el.className === 'string' ? el.className : ''
    return raw.split(/\s+/).includes('sr-only')
  }
  /** 在一个「刻意横向滚动」的容器里 → 越界是设计使然，不报 */
  const inScroller = (el: Element) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX
      if (ox === 'auto' || ox === 'scroll') return true
    }
    return false
  }

  const range = document.createRange()
  /**
   * 卡片右上/左上角的「折角丝带」(.grid-corner) 是刻意骑在卡片边缘上、被 overflow:hidden
   * 切出三角形的装饰（CSS 注释里写明的 "折角丝带"）。它把卡片的 scrollWidth 撑大，
   * 但用户看到的就是设计样子 —— 所以要从裁切量里扣掉它的贡献，否则卡片永远被判裁切。
   */
  const cornerOverOf = (el) => {
    if (!/grid-card/.test(typeof el.className === 'string' ? el.className : '')) return 0
    // 取所有角标里最靠右的那个：querySelector 会先命中 0 尺寸的外层锚点 .grid-corner，
    // 量到的右缘正好压在卡片边上（贡献 0），真正伸出去的是内层 .grid-corner-mark。
    let max = 0
    const limit = el.getBoundingClientRect().left + el.clientWidth
    for (const c of el.querySelectorAll('[class*="grid-corner"]')) {
      max = Math.max(max, c.getBoundingClientRect().right - limit)
    }
    return Math.max(0, Math.round(max))
  }

  const BLOCKISH = new Set([
    'block',
    'table-cell',
    'table-row',
    'flex',
    'grid',
    'list-item',
    'flow-root',
    'grid-cell',
    'flex-item',
  ])

  for (const el of Array.from(document.querySelectorAll('body *'))) {
    if (isHidden(el)) continue
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') continue
    if (cs.pointerEvents === 'none') continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) continue

    // ---- M1 横向静默裁切 ----
    if (/hidden|clip/.test(cs.overflowX) && el.clientWidth > 0) {
      const over = el.scrollWidth - el.clientWidth - cornerOverOf(el)
      // 省略号截断是刻意行为（text-overflow: ellipsis）→ 不报
      const intentional = cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap'
      if (over > 2 && !intentional && !inScroller(el)) {
        clipped.push({ at: desc(el), cut: over })
      }
    }

    // ---- M2 竖排文字 ----
    const txt = (el.textContent ?? '').trim()
    if (BLOCKISH.has(cs.display) && el.children.length === 0 && txt.length >= 4 && r.width > 0 && !inScroller(el)) {
      const fs = parseFloat(cs.fontSize)
      const lh = parseFloat(cs.lineHeight) || fs * 1.5
      // 用 Range 量**文字自身**的盒子（元素盒高度会被同行最高的单元格撑大 → 假阳性）
      let box = r
      try {
        range.selectNodeContents(el)
        const tr = range.getBoundingClientRect()
        if (tr.height > 0) box = tr
      } catch {
        /* 忽略：退回元素盒 */
      }
      const lines = Math.round(box.height / lh)
      if (fs > 0 && lines >= 2 && box.width / fs < 3) {
        vertical.push({ at: desc(el), w: Math.round(box.width), fs: Math.round(fs), text: txt.slice(0, 16) })
      }
    }
  }

  // ---- M3 触控热区 ----
  for (const el of Array.from(document.querySelectorAll('button, a[href], [role=button], input, select, textarea'))) {
    if (isHidden(el)) continue
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') continue
    if (cs.pointerEvents === 'none') continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) continue
    // 视觉隐藏的原生控件（≤2px）不算热区 —— 可点的是旁边画的那个
    if (r.width <= 2 && r.height <= 2) continue
    // 有效热区 = 自身，或包裹它的 label / 可点祖先，或 ::after/::before 扩出的伪元素热区
    // （图标钮如密码显隐 .f-toggle-pwd 视觉盒只有 22×22，但伪元素热区 24/44px —— 别误判）
    const label = el.closest('label')
    const clickable = el.closest('button, a[href], [role=button], [role=option], [role=menuitem]')
    const target = (label && label !== el ? label : null) ?? (clickable && clickable !== el ? clickable : null)
    const tr = target ? target.getBoundingClientRect() : r
    let w = Math.max(r.width, tr.width)
    let h = Math.max(r.height, tr.height)
    for (const pseudo of ['::after', '::before']) {
      const pcs = getComputedStyle(el, pseudo)
      if (pcs.content === 'none' || pcs.display === 'none') continue
      const pw = parseFloat(pcs.width)
      const ph = parseFloat(pcs.height)
      if (Number.isFinite(pw) && Number.isFinite(ph)) {
        w = Math.max(w, pw)
        h = Math.max(h, ph)
      }
    }
    if (w < MIN_TARGET || h < MIN_TARGET) {
      small.push({ at: desc(el), w: Math.round(w), h: Math.round(h) })
    }
  }

  return { clipped, vertical, small }
}

test.describe('移动端布局不变形', () => {
  test.setTimeout(240_000)

  for (const width of WIDTHS) {
    for (const route of ROUTES) {
      test(`${width}px · ${route} 无裁切 / 无竖排 / 触控目标达标`, async ({ page }) => {
        await page.setViewportSize({ width, height: 820 })
        await page.goto(`${BASE}/#/${route}`, { waitUntil: 'domcontentloaded', timeout: 25_000 })
        await page.waitForTimeout(width <= 768 ? 700 : 400)

        const r = await page.evaluate(PROBE, MIN_TARGET)

        const problems: string[] = []
        for (const c of r.clipped.slice(0, 5)) problems.push(`  横向裁切 ${c.cut}px：${c.at}`)
        for (const v of r.vertical.slice(0, 5))
          problems.push(`  竖排文字 宽${v.w}px 字号${v.fs}px：${v.at} 「${v.text}」`)
        for (const s of r.small.slice(0, 8)) problems.push(`  触控目标 ${s.w}×${s.h}px < ${MIN_TARGET}px：${s.at}`)

        expect(problems.join('\n'), `${width}px · ${route} 存在移动端布局问题`).toBe('')
      })
    }
  }
})

test('列设置面板：窄屏下 −/+ 微调按钮不被压扁（让位给输入框）', async ({ page }) => {
  // 2026-11-29 实测：360px 下宽度轨只有 57.6px，内容需 63.4px —— 不加 flex 约束时
  // −/+ 会被挤到 11.5px（字形糊成一团）。约定：按钮 flex:0 0 auto 不缩，输入框承担压缩。
  for (const width of [360, 414, 768]) {
    await page.setViewportSize({ width, height: 820 })
    await page.goto(`${BASE}/#/data-table`, { waitUntil: 'domcontentloaded', timeout: 25_000 })
    // 同 URL 的 goto 不会触发导航（hash 路由），面板状态会留到下一档 → 那一下点击反而把它关掉。
    // 强制 reload 拿到干净页面。
    await page.reload({ waitUntil: 'domcontentloaded' })
    // 第一个表格所在区域可能不在首屏，滚到它并点开
    const trigger = page.locator('.col-settings-btn').first()
    await trigger.waitFor({ state: 'visible', timeout: 15_000 })
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()
    // demo 页有 30 个表格，每个都有自己的面板（未打开的是 display:none）——
    // 必须按「可见」筛，否则 querySelector 抓到的是别的表的面板
    const panel = page.locator('.dt-col-settings:visible').first()
    await panel.locator('.dt-col-item').first().waitFor({ timeout: 10_000 })

    const r = await panel.evaluate((el) => {
      const item = el.querySelector('.dt-col-item')!
      const wrap = item.querySelector('.dt-col-width')!
      const [minus, input, plus] = [...wrap.children] as HTMLElement[]
      // 保留小数：取整会把 13.8 抹成 14，反向验证时恰好压线通过（实测过）
      const w = (node: Element) => +node.getBoundingClientRect().width.toFixed(1)
      const move = item.querySelector('.dt-col-move')!.getBoundingClientRect()
      // 视觉盒 spec = 16px × 当前 --vcl-scale。曲线会随视口变（2026-11-30 起是连续值），
      // 不能把 0.9 写死，否则改曲线时这条断言会假红/假绿。借隐藏探针量真值。
      const probe = document.createElement('div')
      probe.style.cssText = 'position:absolute;visibility:hidden;width:calc(100px * var(--vcl-scale));'
      document.body.appendChild(probe)
      const scale = probe.getBoundingClientRect().width / 100
      probe.remove()
      return {
        minus: w(minus),
        plus: w(plus),
        input: w(input),
        spec: +(16 * scale).toFixed(1),
        // 输入框要放得下三位数：字号也随 scale 缩，阈值必须跟着缩（22px 是 0.9 档的实测值）
        inputSpec: +((22 * scale) / 0.9).toFixed(1),
        // 宽度格不能压到「顺序」格上（负数=留白，正数=重叠）
        overlap: +(wrap.getBoundingClientRect().right - move.left).toFixed(1),
        minusTouchesInput: +(minus.getBoundingClientRect().right - input.getBoundingClientRect().left).toFixed(1),
        inputTouchesPlus: +(input.getBoundingClientRect().right - plus.getBoundingClientRect().left).toFixed(1),
      }
    })

    const problems: string[] = []
    // 阈值 = 视觉盒 spec − 0.2px：去掉 flex 约束实测会被挤 0.6px，
    // 卡 0.2 的余量才能抓住「肉眼几乎看不出但字形已糊」的挤压。
    if (r.minus < r.spec - 0.2) problems.push(`− 被压到 ${r.minus}px（应 ≥${r.spec - 0.2}，spec ${r.spec}）`)
    if (r.plus < r.spec - 0.2) problems.push(`+ 被压到 ${r.plus}px（应 ≥${r.spec - 0.2}，spec ${r.spec}）`)
    if (r.input < r.inputSpec) problems.push(`输入框只剩 ${r.input}px（应 ≥${r.inputSpec}，三位数放不下）`)
    if (r.overlap > 1) problems.push(`宽度格压到顺序格 ${r.overlap}px`)
    if (r.minusTouchesInput > 1) problems.push(`− 与输入框重叠 ${r.minusTouchesInput}px`)
    if (r.inputTouchesPlus > 1) problems.push(`输入框与 + 重叠 ${r.inputTouchesPlus}px`)

    expect(problems.join('\n'), `${width}px 下列宽微调按钮被挤压：${JSON.stringify(r)}`).toBe('')
  }
})

test('窄屏下侧栏抽屉可开可关（汉堡按钮 → 抽屉出现）', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 820 })
  await page.goto(`${BASE}/#/button`, { waitUntil: 'domcontentloaded' })
  const hamburger = page.locator('.vcl-topbar-hamburger')
  await expect(hamburger).toBeVisible()
  await hamburger.click()
  const sidebar = page.locator('aside.sidebar')
  await expect(sidebar).toHaveClass(/open/)
  // 抽屉必须落在视口内（不能整块跑到屏幕外）。
  // 用 expect.poll 而不是直接量：侧栏是 transform + transition 滑出来的，
  // 类名一挂上就开始动，立刻量到的还是旧位置（实测 -241，正好是 100% 位移）。
  await expect
    .poll(async () => {
      const b = await sidebar.boundingBox()
      return b ? Math.round(b.x) : null
    })
    .toBeGreaterThanOrEqual(-1)
  await expect
    .poll(async () => {
      const b = await sidebar.boundingBox()
      return b ? Math.round(b.x + b.width) : null
    })
    .toBeLessThanOrEqual(391)
})

/* ══════════════ 图像预览：窄屏/触屏视口回归 ══════════════
 * 纯 CSS 修复（grid 顶栏 / auto 缩略图条 / 首尾 auto margin）在单测里只能读源码字符串，
 * 测不到真实布局。2026-11-29 窄屏审查实测暴露过：
 *   · flex-wrap 把 .ip-header-right 冲到第三行左侧（关闭钮跑到左下）；
 *   · 缩略图条固定高度把名称压成 7px；
 *   · 工具栏 center 居中让溢出内容两端不可达。
 * 这里用移动端上下文（isMobile + hasTouch → pointer:coarse）在真实布局上钉住这三点。
 */
test.describe('图像预览 · 窄屏视口', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })

  async function openMultiPreview(page: Page) {
    await page.goto(`${BASE}/#/image`, { waitUntil: 'domcontentloaded', timeout: 25_000 })
    await page.getByRole('button', { name: '风景照 — 宽幅' }).click()
    await expect(page.locator('.ip-overlay')).toBeVisible()
  }

  for (const [width, height] of [
    [375, 812],
    [412, 915],
  ] as const) {
    test(`${width}px · 关闭钮右上 / 缩略图名称完整 / 工具栏两端可达`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await openMultiPreview(page)

      const m = await page.evaluate(() => {
        const overlay = document.querySelector('.ip-overlay') as HTMLElement
        const close = document.querySelector('.ip-close') as HTMLElement
        const thumbs = document.querySelector('.ip-thumbs') as HTMLElement
        const label = thumbs.querySelector('.ip-thumb-label') as HTMLElement | null
        const toolbar = document.querySelector('.ip-toolbar') as HTMLElement
        const buttons = Array.from(toolbar.querySelectorAll('button')) as HTMLElement[]

        const ob = overlay.getBoundingClientRect()
        const cb = close.getBoundingClientRect()
        const tb = toolbar.getBoundingClientRect()
        const maxScroll = toolbar.scrollWidth - toolbar.clientWidth
        const realScrollWidth = toolbar.scrollWidth
        // 滚到最右量末钮，再回最左量首钮（同一个 evaluate 内同步生效）
        toolbar.scrollLeft = maxScroll
        const last = buttons[buttons.length - 1]!.getBoundingClientRect()
        toolbar.scrollLeft = 0
        const first = buttons[0]!.getBoundingClientRect()

        // 压测：复制按钮把内容撑到 2 倍以上，验证真实溢出时两端都可达。
        // 旧实现 justify-content:center 会把溢出量平均分到两端，首钮落到 toolbar.left 左侧
        // 且 scrollLeft 最小只能到 0 → 左端永久不可达；flex-start + auto margin 则从起始端排。
        for (let i = 0; i < 12; i++) toolbar.appendChild(buttons[i % buttons.length]!.cloneNode(true))
        const wideMax = toolbar.scrollWidth - toolbar.clientWidth
        toolbar.scrollLeft = wideMax
        const wideLast = toolbar.lastElementChild!.getBoundingClientRect()
        toolbar.scrollLeft = 0
        const wideFirst = toolbar.firstElementChild!.getBoundingClientRect()

        return {
          overlay: { left: ob.left, top: ob.top, right: ob.right, bottom: ob.bottom, height: ob.height },
          viewportHeight: window.innerHeight,
          close: { left: cb.left, top: cb.top, right: cb.right, bottom: cb.bottom },
          thumbs: { clientHeight: thumbs.clientHeight, scrollHeight: thumbs.scrollHeight },
          label: label ? { clientHeight: label.clientHeight, scrollHeight: label.scrollHeight } : null,
          toolbar: {
            left: tb.left,
            right: tb.right,
            clientWidth: toolbar.clientWidth,
            scrollWidth: realScrollWidth,
          },
          first: { left: first.left },
          last: { right: last.right },
          wide: {
            firstLeft: wideFirst.left,
            lastRight: wideLast.right,
            scrollWidth: toolbar.scrollWidth,
            maxScroll: wideMax,
          },
        }
      })

      // P1 overlay 高度 = 80dvh（地址栏场景下由 80vh 兜底）
      expect(
        Math.abs(m.overlay.height - m.viewportHeight * 0.8),
        `overlay 高 ${m.overlay.height}px，视口 ${m.viewportHeight}px（应 ≈80dvh）`,
      ).toBeLessThanOrEqual(3)

      // P2 关闭钮：在 overlay 内、贴着第一行、位于右半区。
      // 「离 overlay 顶部 ≤24px」同时能抓住 flex-wrap 把它冲到第三行（那里离顶部 >90px）。
      expect(m.close.top, '关闭钮被 overlay 顶部裁切').toBeGreaterThanOrEqual(m.overlay.top - 0.5)
      expect(m.close.bottom, '关闭钮超出 overlay 底部').toBeLessThanOrEqual(m.overlay.bottom + 0.5)
      expect(m.close.top - m.overlay.top, '关闭钮掉行了（不在顶栏第一行）').toBeLessThanOrEqual(24)
      expect(m.close.left, '关闭钮不在右上：掉到左半区说明顶栏网格分区失效').toBeGreaterThan(
        m.overlay.left + (m.overlay.right - m.overlay.left) / 2,
      )
      expect(m.close.right, '关闭钮超出 overlay 右缘').toBeLessThanOrEqual(m.overlay.right + 0.5)

      // P3 缩略图条与名称行都不被纵向裁切（旧实现：面板 57.6px 固定、名称压到 7px）
      expect(m.thumbs.scrollHeight, '缩略图条纵向溢出 → 名称被裁').toBeLessThanOrEqual(m.thumbs.clientHeight + 1)
      expect(m.label, '缩略图名称节点缺失').toBeTruthy()
      expect(m.label!.clientHeight, '名称行被压扁').toBeGreaterThanOrEqual(m.label!.scrollHeight - 1)
      expect(m.label!.clientHeight, '名称行不可见').toBeGreaterThan(10)

      // P4 工具栏：真实布局首末都在容器内；再压测 2 倍宽内容，溢出时两端仍可达。
      // 旧 safe center 在溢出时首钮落到 toolbar.left 左侧且 scrollLeft 无法回退 → 左端永久不可达。
      expect(m.first.left, '工具栏首个按钮被推出左缘').toBeGreaterThanOrEqual(m.toolbar.left - 1)
      expect(m.last.right, '工具栏末个按钮滚不到').toBeLessThanOrEqual(m.toolbar.right + 1)
      expect(m.wide.scrollWidth, '压测前提：复制按钮后内容应明显宽于容器').toBeGreaterThan(m.toolbar.clientWidth + 100)
      expect(m.wide.firstLeft, '溢出时首个按钮被推出左缘（center 负向溢出不可达）').toBeGreaterThanOrEqual(
        m.toolbar.left - 1,
      )
      expect(m.wide.lastRight, '溢出时末个按钮滚不到').toBeLessThanOrEqual(m.toolbar.right + 1)
    })
  }
})
