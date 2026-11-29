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
import { test, expect } from '@playwright/test'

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
    if (
      BLOCKISH.has(cs.display) &&
      el.children.length === 0 &&
      txt.length >= 4 &&
      r.width > 0 &&
      !inScroller(el)
    ) {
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
        for (const s of r.small.slice(0, 8))
          problems.push(`  触控目标 ${s.w}×${s.h}px < ${MIN_TARGET}px：${s.at}`)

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
      return {
        minus: w(minus),
        plus: w(plus),
        input: w(input),
        // 宽度格不能压到「顺序」格上（负数=留白，正数=重叠）
        overlap: +(wrap.getBoundingClientRect().right - move.left).toFixed(1),
        minusTouchesInput: +(minus.getBoundingClientRect().right - input.getBoundingClientRect().left).toFixed(1),
        inputTouchesPlus: +(input.getBoundingClientRect().right - plus.getBoundingClientRect().left).toFixed(1),
      }
    })

    const problems: string[] = []
    // 视觉盒 spec = 16px × scale(0.9) = 14.4px。去掉 flex 约束实测 13.8px（被挤 0.6px），
    // 阈值卡 14.2 才能抓住这种「肉眼几乎看不出但字形已糊」的挤压。
    if (r.minus < 14.2) problems.push(`− 被压到 ${r.minus}px（应 ≥14.2，spec 14.4）`)
    if (r.plus < 14.2) problems.push(`+ 被压到 ${r.plus}px（应 ≥14.2，spec 14.4）`)
    if (r.input < 22) problems.push(`输入框只剩 ${r.input}px（三位数放不下）`)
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
