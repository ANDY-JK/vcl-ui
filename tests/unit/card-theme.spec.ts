// @vitest-environment happy-dom
/**
 * Card · 主题令牌契约（2026-11-29）
 *
 * 卡片是看板/列表里出现频次最高的容器，明暗主题切换时只要有一处写死颜色就会露底。
 * 本文件锁三件事：
 *   ① 组件样式只消费 `var(--vcl-*)` 设计令牌，不写死 hex（浅色/深色主题共用同一份样式）
 *   ② 不在组件内声明 `:root` / `--vcl-scale` —— 主题与缩放由全局单一真源控制
 *   ③ grid / stat 两种卡片的底色、描边、圆角取自同一组语义令牌
 *
 * 为什么用源码断言：happy-dom 不算层叠后的计算样式，`getComputedStyle` 拿不到 `var()` 的解析结果。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CSS_RAW = readFileSync(resolve(import.meta.dirname, '../../src/components/data/card-scoped.css'), 'utf8')
// 去掉注释再切规则：注释里出现的选择器/花括号不能参与匹配
const CSS = CSS_RAW.replace(/\/\*[\s\S]*?\*\//g, '')

interface Rule {
  selectors: string[]
  body: string
}

/** 逐条规则切出「选择器列表 + 声明块」；@media 外层被跳过，只保留其中的基础规则 */
function rules(): Rule[] {
  const out: Rule[] = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(CSS))) {
    out.push({
      selectors: m[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      body: m[2],
    })
  }
  return out
}

/** 某选择器所在全部规则块的声明文本（同选择器可分散在基础规则与合并规则里） */
function declarations(selector: string): string {
  const hits = rules().filter((r) => r.selectors.includes(selector))
  expect(hits.length, `card-scoped.css 里找不到规则 ${selector}`).toBeGreaterThan(0)
  return hits.map((r) => r.body).join('\n')
}

describe('Card · 不在组件内复写全局主题 / 缩放', () => {
  it('不声明 :root（主题变量只能来自 tokens.css）', () => {
    expect(CSS, '组件内覆盖 :root 会绕过全局主题单一真源').not.toContain(':root')
  })

  it('不声明 --vcl-scale（缩放由全局开关控制）', () => {
    expect(CSS, '组件内重定义 --vcl-scale 会让全站比例失去统一口径').not.toMatch(/--vcl-scale\s*:/)
  })
})

describe('Card · 颜色只走设计令牌', () => {
  it('不写死十六进制颜色', () => {
    expect(CSS, 'hex 颜色不会随明暗主题切换').not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
  })

  it('grid / stat 卡片共用 surface / border / radius 语义令牌', () => {
    for (const card of ['.grid-card', '.stat-card']) {
      const body = declarations(card)
      expect(body, `${card} 底色应走 surface 令牌`).toContain('var(--vcl-color-surface)')
      expect(body, `${card} 描边应走 border 令牌`).toContain('var(--vcl-color-border)')
      expect(body, `${card} 圆角应走 radius 令牌`).toContain('var(--vcl-radius-lg)')
    }
  })

  it('summary / highlight / accent 状态色走语义令牌', () => {
    expect(declarations('.grid-card.summary')).toContain('var(--vcl-color-primary-light)')
    expect(declarations('.grid-card.highlight')).toContain('var(--vcl-color-primary)')

    const accentColors = {
      primary: 'var(--vcl-color-primary)',
      success: 'var(--vcl-color-success)',
      warning: 'var(--vcl-color-warning)',
      danger: 'var(--vcl-color-danger)',
      info: 'var(--vcl-color-info)',
    }
    for (const [accent, token] of Object.entries(accentColors)) {
      const body = declarations(`.grid-card--accent-${accent} .grid-title::before`)
      expect(body, `accent=${accent} 竖条应使用 ${token}`).toContain(token)
    }
  })

  it('统计标签的次要文字色走 muted 令牌', () => {
    expect(declarations('.stat-label')).toContain('var(--vcl-color-text-muted)')
  })
})
