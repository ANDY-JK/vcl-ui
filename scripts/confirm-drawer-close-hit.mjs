// 独立复现：Drawer 关闭按钮触屏热区缺失（channel:'chrome', 360×800 hasTouch/isMobile + 1440）
// 截图输出：reports/mobile-audit/confirm/
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://127.0.0.1:3721'
const OUT = path.resolve('reports/mobile-audit/confirm')
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const results = []
try {
  for (const vp of [
    { key: '360-touch', width: 360, height: 800, coarse: true },
    { key: '1440', width: 1440, height: 900, coarse: false },
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      hasTouch: vp.coarse,
      isMobile: vp.coarse,
    })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/#/drawer`, { waitUntil: 'networkidle' })
    await page.waitForSelector('button', { timeout: 15000 })
    await page.getByRole('button', { name: '打开右侧抽屉' }).click()
    await page.waitForSelector('.drawer-panel', { timeout: 10000 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: path.join(OUT, `${vp.key}-drawer-open.png`) })

    const drawer = await page.evaluate(() => {
      const rd = (n) => Math.round(n * 10) / 10
      const box = (el) => {
        if (!el) return null
        const b = el.getBoundingClientRect()
        return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
      }
      const close = document.querySelector('.drawer-close')
      const before = close ? getComputedStyle(close, '::before') : null
      const b = close?.getBoundingClientRect()
      const cx = b ? b.x + b.width / 2 : 0
      const cy = b ? b.y + b.height / 2 : 0
      const tag = (el) => (el ? el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '') : null)
      const hit = (x, y) => tag(document.elementFromPoint(x, y))
      return {
        coarse: matchMedia('(pointer: coarse)').matches,
        viewport: { w: innerWidth, h: innerHeight },
        scale: getComputedStyle(document.documentElement).getPropertyValue('--vcl-scale').trim(),
        touchTarget: getComputedStyle(document.documentElement).getPropertyValue('--vcl-touch-target').trim(),
        closeBox: box(close),
        closeBefore: before ? { content: before.content, w: before.width, h: before.height, position: before.position } : null,
        header: box(document.querySelector('.drawer-header')),
        hits: b
          ? {
              center: hit(cx, cy),
              above8: hit(cx, b.y - 8),
              below8: hit(cx, b.bottom + 8),
              left8: hit(b.x - 8, cy),
              right8: hit(b.right + 8, cy),
            }
          : null,
      }
    })

    // 同场景 Modal 关闭钮 ::before 对照
    await page.keyboard.press('Escape')
    await page.waitForTimeout(450)
    await page.goto(`${BASE}/#/modal`, { waitUntil: 'networkidle' })
    await page.waitForSelector('button', { timeout: 15000 })
    await page.getByRole('button', { name: '默认弹窗' }).click()
    await page.waitForSelector('.modal-box', { timeout: 10000 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: path.join(OUT, `${vp.key}-modal-default.png`) })
    const modal = await page.evaluate(() => {
      const rd = (n) => Math.round(n * 10) / 10
      const box = (el) => {
        if (!el) return null
        const b = el.getBoundingClientRect()
        return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
      }
      const close = document.querySelector('.modal-close')
      const before = close ? getComputedStyle(close, '::before') : null
      return {
        closeBox: box(close),
        closeBefore: before ? { content: before.content, w: before.width, h: before.height, position: before.position } : null,
      }
    })
    results.push({ viewport: vp.key, drawer, modal })
    await ctx.close()
  }
  fs.writeFileSync(path.join(OUT, 'measurements.json'), JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results, null, 2))
} finally {
  await browser.close()
}
