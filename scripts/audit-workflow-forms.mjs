// 表单弹层深度布局审查 — 只用 Playwright(channel:'chrome') 实际截图 + DOM 量测
// 输出目录：reports/mobile-audit/workflow-forms/
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://127.0.0.1:3721'
const OUT = path.resolve('reports/mobile-audit/workflow-forms')
fs.mkdirSync(OUT, { recursive: true })

const VIEWPORTS = [
  { key: '360', width: 360, height: 800, coarse: false },
  { key: '768', width: 768, height: 900, coarse: false },
  { key: '1440', width: 1440, height: 900, coarse: false },
  // 真实手机场景：pointer:coarse 才把 --vcl-touch-target 提到 44px（tokens.css:392）
  { key: '360-touch', width: 360, height: 800, coarse: true },
]


async function measure(page, fn) {
  return page.evaluate(fn)
}

const results = []

async function auditInput(page, vp) {
  await page.goto(`${BASE}/#/input`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.fl-wrap input', { timeout: 15000 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, `${vp.key}-input-idle.png`) })

  const idle = await measure(page, () => {
    const q = (s, root = document) => root.querySelector(s)
    const qa = (s, root = document) => Array.from(root.querySelectorAll(s))
    const rr = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      const rd = (n) => Math.round(n * 10) / 10
      return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
    }
    const wraps = qa('.fl-wrap')
    const first = wraps[0]
    const label = first?.querySelector('.fl-label')
    const input = first?.querySelector('input')
    const stepperWrap = q('.stepper-wrap')
    const taWrap = q('.fl-wrap.is-textarea')
    return {
      viewport: { w: innerWidth, h: innerHeight },
      coarse: matchMedia('(pointer: coarse)').matches,
      scale: getComputedStyle(document.documentElement).getPropertyValue('--vcl-scale').trim(),
      touchTarget: getComputedStyle(document.documentElement).getPropertyValue('--vcl-touch-target').trim(),
      wrapCount: wraps.length,
      firstWrap: rr(first),
      firstLabel: rr(label),
      firstInput: rr(input),
      firstLabelText: label?.textContent?.trim(),
      firstLabelFont: label ? getComputedStyle(label).fontSize : null,
      firstLabelTop: label ? getComputedStyle(label).top : null,
      firstLabelTransform: label ? getComputedStyle(label).transform : null,
      firstLabelRaised: label?.classList.contains('raised') ?? null,
      firstInputPlaceholder: input?.getAttribute('placeholder'),
      stepperWrap: rr(stepperWrap),
      stepperInput: rr(q('.step-input')),
      stepperBtns: qa('.step-btn').slice(0, 2).map((b) => ({
        box: rr(b),
        minW: getComputedStyle(b).minWidth,
        minH: getComputedStyle(b).minHeight,
        after: { w: getComputedStyle(b, '::after').width, h: getComputedStyle(b, '::after').height },
      })),
      textareaWrap: rr(taWrap),
      textareaLabel: rr(taWrap?.querySelector('.fl-label')),
      textarea: rr(q('.f-textarea')),
      // 各控件视觉高度对比（"控件大小不一"）
      heights: {
        fInput: rr(q('.f-input'))?.h,
        stepInput: rr(q('.step-input'))?.h,
        fTextarea: rr(q('.f-textarea'))?.h,
        fColor: rr(q('.f-color'))?.h,
      },
    }
  })

  // 聚焦第一个输入框：标签应上浮、占位符应出现
  await page.locator('.fl-wrap input').first().focus()
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(OUT, `${vp.key}-input-focused.png`) })
  const focused = await measure(page, () => {
    const q = (s) => document.querySelector(s)
    const rr = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      const rd = (n) => Math.round(n * 10) / 10
      return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
    }
    const wrap = q('.fl-wrap')
    const label = wrap?.querySelector('.fl-label')
    const input = wrap?.querySelector('input')
    return {
      wrap: rr(wrap),
      label: rr(label),
      input: rr(input),
      raised: label?.classList.contains('raised') ?? null,
      labelFont: label ? getComputedStyle(label).fontSize : null,
      labelTop: label ? getComputedStyle(label).top : null,
      labelTransform: label ? getComputedStyle(label).transform : null,
      labelBg: label ? getComputedStyle(label).backgroundColor : null,
      placeholder: input?.getAttribute('placeholder'),
      // 标签下沿越过边框顶端多少（正数=压进输入框内，负数=整条在边框上方）
      labelCrossIntoBox: rr(label) && rr(wrap) ? r2(rr(label).bottom - rr(wrap).y) : null,
    }
    function r2(n) {
      return Math.round(n * 10) / 10
    }
  })
  return { page: 'input', viewport: vp.key, idle, focused }
}

async function auditSelect(page, vp) {
  await page.goto(`${BASE}/#/select`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.trigger-wrapper', { timeout: 15000 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, `${vp.key}-select-idle.png`) })

  const idle = await measure(page, () => {
    const qa = (s) => Array.from(document.querySelectorAll(s))
    const rr = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      const rd = (n) => Math.round(n * 10) / 10
      return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
    }
    const trig = qa('.trigger-wrapper')[0]
    const label = trig?.querySelector('.fl-label')
    const input = trig?.querySelector('.trigger-input')
    return {
      triggerCount: qa('.trigger-wrapper').length,
      trigger: rr(trig),
      label: rr(label),
      input: rr(input),
      raised: label?.classList.contains('raised') ?? null,
      labelFont: label ? getComputedStyle(label).fontSize : null,
      labelTop: label ? getComputedStyle(label).top : null,
      labelTransform: label ? getComputedStyle(label).transform : null,
      placeholder: input?.getAttribute('placeholder'),
      arrow: rr(trig?.querySelector('.trigger-arrow')),
    }
  })

  // 打开第一个下拉，量面板与触发器的位置关系
  await page.locator('.trigger-wrapper').first().click()
  await page.waitForSelector('.dropdown-panel', { timeout: 10000 })
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(OUT, `${vp.key}-select-open.png`) })
  const open = await measure(page, () => {
    const q = (s) => document.querySelector(s)
    const rr = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      const rd = (n) => Math.round(n * 10) / 10
      return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
    }
    const trig = q('.trigger-wrapper')
    const panel = q('.dropdown-panel')
    const items = Array.from(panel?.querySelectorAll('.panel-item') || [])
    const firstItem = items[0]
    return {
      trigger: rr(trig),
      panel: rr(panel),
      panelFlipClass: panel?.className,
      panelStyle: panel ? { top: panel.style.top, left: panel.style.left, minWidth: panel.style.minWidth, maxWidth: panel.style.maxWidth, position: panel.style.position } : null,
      panelZ: panel ? getComputedStyle(panel).zIndex : null,
      viewport: { w: innerWidth, h: innerHeight },
      overflowRight: rr(panel) ? Math.round((rr(panel).right - innerWidth) * 10) / 10 : null,
      overflowBottom: rr(panel) ? Math.round((rr(panel).bottom - innerHeight) * 10) / 10 : null,
      gapToTrigger: rr(panel) && rr(trig) ? Math.round((rr(panel).y - rr(trig).bottom) * 10) / 10 : null,
      itemCount: items.length,
      firstItem: rr(firstItem),
      firstItemH: rr(firstItem)?.h,
      labelRaisedWhenOpen: q('.trigger-wrapper .fl-label')?.classList.contains('raised') ?? null,
    }
  })
  await page.keyboard.press('Escape')
  return { page: 'select', viewport: vp.key, idle, open }
}

async function auditDrawer(page, vp) {
  await page.goto(`${BASE}/#/drawer`, { waitUntil: 'networkidle' })
  await page.waitForSelector('button', { timeout: 15000 })
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: '打开右侧抽屉' }).click()
  await page.waitForSelector('.drawer-panel', { timeout: 10000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(OUT, `${vp.key}-drawer-open.png`) })
  const open = await measure(page, () => {
    const q = (s) => document.querySelector(s)
    const rr = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      const rd = (n) => Math.round(n * 10) / 10
      return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
    }
    const panel = q('.drawer-panel')
    const close = q('.drawer-close')
    const header = q('.drawer-header')
    const title = q('.drawer-title')
    const footerBtns = Array.from(document.querySelectorAll('.drawer-footer button'))
    return {
      viewport: { w: innerWidth, h: innerHeight },
      panel: rr(panel),
      header: rr(header),
      title: rr(title),
      titleFont: title ? getComputedStyle(title).fontSize : null,
      close: rr(close),
      closePadding: close ? getComputedStyle(close).padding : null,
      closeBefore: close ? { w: getComputedStyle(close, '::before').width, h: getComputedStyle(close, '::before').height, content: getComputedStyle(close, '::before').content } : null,
      footerBtns: footerBtns.map((b) => rr(b)),
      body: rr(q('.drawer-body')),
      panelBg: panel ? getComputedStyle(panel).backgroundColor : null,
    }
  })
  // 打开顶部抽屉（安全区/贴边）
  await page.keyboard.press('Escape')
  await page.waitForTimeout(450)
  await page.getByRole('button', { name: '顶部抽屉' }).click()
  await page.waitForSelector('.drawer-top', { timeout: 10000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(OUT, `${vp.key}-drawer-top.png`) })
  const topPanel = await measure(page, () => {
    const el = document.querySelector('.drawer-top')
    if (!el) return null
    const b = el.getBoundingClientRect()
    const rd = (n) => Math.round(n * 10) / 10
    return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
  })
  return { page: 'drawer', viewport: vp.key, open, topPanel }
}

async function auditModal(page, vp) {
  await page.goto(`${BASE}/#/modal`, { waitUntil: 'networkidle' })
  await page.waitForSelector('button', { timeout: 15000 })
  await page.waitForTimeout(400)
  // 默认弹窗
  await page.getByRole('button', { name: '默认弹窗' }).click()
  await page.waitForSelector('.modal-box', { timeout: 10000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(OUT, `${vp.key}-modal-default.png`) })
  const def = await measure(page, () => {
    const q = (s) => document.querySelector(s)
    const rr = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      const rd = (n) => Math.round(n * 10) / 10
      return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
    }
    const box = q('.modal-box')
    const close = q('.modal-close')
    const title = q('.modal-title')
    const header = q('.modal-header')
    return {
      viewport: { w: innerWidth, h: innerHeight },
      overlay: rr(q('.modal-overlay')),
      box: rr(box),
      header: rr(header),
      title: rr(title),
      titleFont: title ? getComputedStyle(title).fontSize : null,
      close: rr(close),
      closeBefore: close ? { w: getComputedStyle(close, '::before').width, h: getComputedStyle(close, '::before').height } : null,
      body: rr(q('.modal-body')),
      footer: rr(q('.modal-footer')),
      footerBtns: Array.from(document.querySelectorAll('.modal-footer button')).map((b) => rr(b)),
    }
  })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(450)
  // 表单弹窗（内含输入控件，量弹层内控件与标签）
  await page.getByRole('button', { name: '表单弹窗' }).click()
  await page.waitForSelector('.modal-box', { timeout: 10000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(OUT, `${vp.key}-modal-form.png`) })
  const form = await measure(page, () => {
    const q = (s) => document.querySelector(s)
    const qa = (s) => Array.from(document.querySelectorAll(s))
    const rr = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      const rd = (n) => Math.round(n * 10) / 10
      return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
    }
    const box = q('.modal-box')
    return {
      box: rr(box),
      body: rr(q('.modal-body')),
      bodyScrollH: q('.modal-body')?.scrollHeight,
      bodyClientH: q('.modal-body')?.clientHeight,
      inputs: qa('.modal-body input, .modal-body textarea').slice(0, 8).map((el) => ({ box: rr(el), placeholder: el.getAttribute('placeholder'), label: el.getAttribute('aria-label') })),
      labels: qa('.modal-body label').slice(0, 8).map((el) => ({ box: rr(el), text: el.textContent?.trim(), font: getComputedStyle(el).fontSize })),
      footerBtns: qa('.modal-footer button').map((b) => rr(b)),
    }
  })
  return { page: 'modal', viewport: vp.key, def, form }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      hasTouch: vp.coarse,
      isMobile: vp.coarse,
    })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => console.error(`[pageerror ${vp.key}]`, e.message))
    for (const [name, fn] of [
      ['input', auditInput],
      ['select', auditSelect],
      ['drawer', auditDrawer],
      ['modal', auditModal],
    ]) {
      try {
        const res = await fn(page, vp)
        results.push(res)
        console.log(`OK ${vp.key} ${name}`)
      } catch (e) {
        results.push({ viewport: vp.key, page: name, error: String(e) })
        console.error(`FAIL ${vp.key} ${name}:`, e.message)
      }
    }
    await ctx.close()
  }
  fs.writeFileSync(path.join(OUT, 'measurements.json'), JSON.stringify(results, null, 2))
  console.log('WROTE', path.join(OUT, 'measurements.json'))
} finally {
  await browser.close()
}
