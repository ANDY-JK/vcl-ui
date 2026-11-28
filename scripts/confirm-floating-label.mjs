import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://127.0.0.1:3721'
const OUT = path.resolve('reports/mobile-audit/confirm')
fs.mkdirSync(OUT, { recursive: true })


const VIEWPORTS = [
  { key: '360', width: 360, height: 800, coarse: false },
  { key: '768', width: 768, height: 900, coarse: false },
  { key: '1440', width: 1440, height: 900, coarse: false },
  { key: '360-touch', width: 360, height: 800, coarse: true },
]

const results = []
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
    await page.goto(`${BASE}/#/input`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.fl-wrap input', { timeout: 15000 })
    await page.waitForTimeout(400)
    await page.locator('.fl-wrap input').first().focus()
    await page.waitForTimeout(350)
    const shot = path.join(OUT, `floating-label-${vp.key}-focused.png`)
    await page.screenshot({ path: shot })

    const m = await page.evaluate(() => {
      const q = (s) => document.querySelector(s)
      const rd = (n) => Math.round(n * 10) / 10
      const rr = (el) => {
        if (!el) return null
        const b = el.getBoundingClientRect()
        return { x: rd(b.x), y: rd(b.y), w: rd(b.width), h: rd(b.height), right: rd(b.right), bottom: rd(b.bottom) }
      }
      const wrap = q('.fl-wrap')
      const label = wrap?.querySelector('.fl-label')
      const input = wrap?.querySelector('input')
      const cs = label ? getComputedStyle(label) : null
      const lb = rr(label), ib = rr(input), wb = rr(wrap)
      const inputTextCenter = ib ? rd(ib.y + ib.h / 2) : null
      const labelCenter = lb ? rd(lb.y + lb.h / 2) : null
      return {
        viewport: { w: innerWidth, h: innerHeight },
        coarse: matchMedia('(pointer: coarse)').matches,
        scale: getComputedStyle(document.documentElement).getPropertyValue('--vcl-scale').trim(),
        raised: label?.classList.contains('raised') ?? null,
        labelFont: cs?.fontSize ?? null,
        inputFont: input ? getComputedStyle(input).fontSize : null,
        labelBg: cs?.backgroundColor ?? null,
        labelTop: cs?.top ?? null,
        labelTransform: cs?.transform ?? null,
        labelLineHeight: cs?.lineHeight ?? null,
        label: lb,
        input: ib,
        wrap: wb,
        labelH: lb?.h ?? null,
        labelPortionInsideInput: lb && ib ? rd(lb.bottom - ib.y) : null,
        labelPortionOutsideInput: lb && ib ? rd(ib.y - lb.y) : null,
        labelCrossIntoWrap: lb && wb ? rd(lb.bottom - wb.y) : null,
        inputTextCenter,
        labelCenter,
        centerDelta: inputTextCenter != null && labelCenter != null ? rd(labelCenter - inputTextCenter) : null,
      }
    })
    const row = { viewport: vp.key, screenshot: path.relative(process.cwd(), shot).replace(/\\/g, '/'), ...m }
    results.push(row)
    console.log(JSON.stringify(row))
    await ctx.close()
  }
  fs.writeFileSync(path.join(OUT, 'floating-label-measurements.json'), JSON.stringify(results, null, 2))
  console.log('WROTE', path.join(OUT, 'floating-label-measurements.json'))
} finally {
  await browser.close()
}
