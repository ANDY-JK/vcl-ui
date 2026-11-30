// 样式统一契约的回归锁（令牌层）—— 纯文件断言，锁 tokens.css / type-scale.css 的 L3 结构不回退。
//
// 判据 = docs/样式统一契约.md §2（间距）/ §3（字号）/ §3.2（行高）/ §4（圆角/边框/动效）/
//        §5（密度）/ §9（改名）。
//
// 为什么先剥注释再匹配：tokens.css 的注释里有大量「示例写法」（比如成组说明里提到
// 令牌名），子串碰巧命中注释等于假绿。maskComments 把注释换成等长空格，偏移不变。
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const SRC = resolve(import.meta.dirname, '../../src')
const COMPONENTS = join(SRC, 'components')
const TOKENS = readFileSync(join(COMPONENTS, 'tokens.css'), 'utf8')

/** 剥注释（等长填空格，偏移不变） */
function maskComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
}

/** 取某个令牌的第一条声明值（剥注释后匹配，避免读到注释里的示例） */
function tokenValue(css: string, name: string): string | null {
  const masked = maskComments(css)
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(`(^|[;{\\s])${escaped}\\s*:\\s*([^;{}]+)`).exec(masked)
  return m ? m[2].trim() : null
}

/** 最内层规则块：selector + body（@media 内的内层规则单独成块） */
function ruleBodies(css: string): Array<{ selector: string; body: string }> {
  const masked = maskComments(css)
  const out: Array<{ selector: string; body: string }> = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(masked)) !== null) out.push({ selector: m[1].trim(), body: m[2] })
  return out
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(css|vue|ts|mjs|js)$/.test(name)) out.push(p)
  }
  return out
}

describe('字号标尺（§3）', () => {
  it('--vcl-font-11..28 每条都乘 --vcl-font-scale', () => {
    for (const n of [11, 12, 13, 14, 15, 16, 18, 20, 22, 28]) {
      const v = tokenValue(TOKENS, `--vcl-font-${n}`)
      expect(v, `--vcl-font-${n} 未声明`).not.toBeNull()
      expect(v, `--vcl-font-${n} 没有走 --vcl-font-scale`).toContain('var(--vcl-font-scale)')
    }
  })

  it('--vcl-font-9 / --vcl-font-10 是可读性下限，恒定不缩', () => {
    for (const n of [9, 10]) {
      const v = tokenValue(TOKENS, `--vcl-font-${n}`)
      expect(v, `--vcl-font-${n} 未声明`).not.toBeNull()
      expect(v, `--vcl-font-${n} 不应包含任何 scale`).not.toContain('scale')
    }
  })

  it('文字只有一个旋钮：--vcl-font-scale 直接指回 --vcl-scale', () => {
    expect(tokenValue(TOKENS, '--vcl-font-scale')).toBe('var(--vcl-scale)')
  })

  it('复合角色的 -line 乘 --vcl-font-scale，不再乘 --vcl-scale', () => {
    for (const role of ['caption', 'label', 'body', 'control', 'heading', 'subtitle', 'title']) {
      const v = tokenValue(TOKENS, `--vcl-text-${role}-line`)
      expect(v, `--vcl-text-${role}-line 未声明`).not.toBeNull()
      expect(v).toContain('var(--vcl-font-scale)')
      expect(v, `--vcl-text-${role}-line 仍在乘 --vcl-scale`).not.toContain('var(--vcl-scale)')
    }
  })
})

describe('间距标尺（§2）', () => {
  it('8px 及以上每条间距同时乘 scale 与 density，且 scale 在 density 之前', () => {
    for (const n of [8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 64]) {
      const v = tokenValue(TOKENS, `--vcl-space-${n}px`)
      expect(v, `--vcl-space-${n}px 未声明`).not.toBeNull()
      expect(v, `--vcl-space-${n}px 缺少 --vcl-scale`).toContain('var(--vcl-scale)')
      expect(v, `--vcl-space-${n}px 缺少 --vcl-density`).toContain('var(--vcl-density)')
      expect(
        v!.indexOf('var(--vcl-scale)'),
        `--vcl-space-${n}px 的乘因子顺序必须是 scale 在 density 之前`,
      ).toBeLessThan(v!.indexOf('var(--vcl-density)'))
    }
  })

  it('4 / 6px 只乘 scale，不乘密度（微观节奏在紧凑档不消失）', () => {
    for (const n of [4, 6]) {
      const v = tokenValue(TOKENS, `--vcl-space-${n}px`)
      expect(v).toContain('var(--vcl-scale)')
      expect(v).not.toContain('var(--vcl-density)')
    }
  })

  it('1 / 2px 恒定不缩', () => {
    for (const n of [1, 2]) {
      expect(tokenValue(TOKENS, `--vcl-space-${n}px`)).toBe(`${n}px`)
    }
  })
})

describe('圆角 / 边框 / 动效（§4）', () => {
  it('边框宽四档与药丸/圆形圆角令牌都存在', () => {
    for (const n of [
      '--vcl-border-w',
      '--vcl-border-w-control',
      '--vcl-border-w-strong',
      '--vcl-border-w-focus',
      '--vcl-radius-pill',
      '--vcl-radius-circle',
    ]) {
      expect(tokenValue(TOKENS, n), `${n} 未声明`).not.toBeNull()
    }
  })

  it('圆角只有七档，且药丸/圆形是 999px / 50%', () => {
    expect(tokenValue(TOKENS, '--vcl-radius-pill')).toBe('999px')
    expect(tokenValue(TOKENS, '--vcl-radius-circle')).toBe('50%')
    for (const n of ['xs', 'sm', 'md', 'lg', 'xl']) {
      expect(tokenValue(TOKENS, `--vcl-radius-${n}`)).toContain('var(--vcl-scale)')
    }
  })

  it('动效时长三档，--vcl-transition-* 收敛为 时长 + ease', () => {
    expect(tokenValue(TOKENS, '--vcl-duration-fast')).toBe('150ms')
    expect(tokenValue(TOKENS, '--vcl-duration-normal')).toBe('200ms')
    expect(tokenValue(TOKENS, '--vcl-duration-slow')).toBe('300ms')
    for (const n of ['fast', 'normal', 'slow']) {
      const v = tokenValue(TOKENS, `--vcl-transition-${n}`)
      expect(v).toBe(`var(--vcl-duration-${n}) ease`)
    }
  })
})

describe('密度档（§5）', () => {
  it('compact / comfortable 两档只设置 --vcl-density', () => {
    const densityBlocks = ruleBodies(TOKENS).filter((b) =>
      /--vcl-density\s*:\s*(0\.875|1\.125)/.test(b.body),
    )
    expect(densityBlocks.length, '缺少 compact / comfortable 密度块').toBeGreaterThanOrEqual(2)
    for (const b of densityBlocks) {
      const decls = (b.body.match(/--[a-z0-9-]+\s*:/g) ?? []).map((d) => d.replace(/\s*:$/, ''))
      expect(decls, `密度块 ${b.selector} 只能声明 --vcl-density`).toEqual(['--vcl-density'])
      expect(b.body, '密度块不得重定义 --vcl-font-scale').not.toContain('--vcl-font-scale')
      expect(b.body, '密度块不得重定义 --vcl-touch-target').not.toContain('--vcl-touch-target')
    }
    expect(densityBlocks.some((b) => b.body.includes('0.875'))).toBe(true)
    expect(densityBlocks.some((b) => b.body.includes('1.125'))).toBe(true)
    const compact = densityBlocks.find((b) => b.body.includes('0.875'))!
    expect(compact.selector).toContain(":root[data-vcl-density='compact']")
    expect(compact.selector).toContain("[data-vcl-density='compact']")
  })

  it('间距 / 控件令牌声明在 :root, [data-vcl-density] 选择器组里（根级与子树都能重算）', () => {
    const group = ruleBodies(TOKENS).find((b) => /^:root,\s*\[data-vcl-density\]$/.test(b.selector))
    expect(group, '缺少 ":root, [data-vcl-density]" 令牌组').toBeTruthy()
    for (const n of [4, 6, 8, 16, 64]) expect(group!.body).toContain(`--vcl-space-${n}px:`)
    expect(group!.body).toContain('--vcl-ctrl-height:')
    expect(group!.body).toContain('--vcl-ctrl-padding-x:')
    expect(group!.body).toContain('--vcl-ctrl-gap:')
  })

  it('控件三档的 md 指回 --vcl-ctrl-*，不复制值', () => {
    expect(tokenValue(TOKENS, '--vcl-control-h-md')).toBe('var(--vcl-ctrl-height)')
    expect(tokenValue(TOKENS, '--vcl-control-px-md')).toBe('var(--vcl-ctrl-padding-x)')
    expect(tokenValue(TOKENS, '--vcl-control-font-md')).toBe('var(--vcl-ctrl-font-size)')
  })

  it('控件盒高 / 横向内距乘 density，字号与圆角不乘', () => {
    for (const n of [
      '--vcl-ctrl-height',
      '--vcl-ctrl-padding-x',
      '--vcl-control-h-sm',
      '--vcl-control-h-lg',
      '--vcl-control-px-sm',
      '--vcl-control-px-lg',
      '--vcl-ctrl-gap',
    ]) {
      const v = tokenValue(TOKENS, n)
      expect(v, `${n} 未声明`).not.toBeNull()
      expect(v, `${n} 没有乘 density`).toContain('var(--vcl-density)')
    }
    expect(tokenValue(TOKENS, '--vcl-ctrl-font-size')).not.toContain('--vcl-density')
    expect(tokenValue(TOKENS, '--vcl-ctrl-radius')).not.toContain('--vcl-density')
    expect(tokenValue(TOKENS, '--vcl-font-14')).not.toContain('--vcl-density')
  })

  it('触控热区不乘 density：桌面 24px、触屏 44px', () => {
    expect(tokenValue(TOKENS, '--vcl-touch-target')).toBe('24px')
    const coarse = TOKENS.slice(TOKENS.indexOf('@media (pointer: coarse)'))
    expect(coarse).toContain('--vcl-touch-target: 44px')
  })

  it('减弱动效块在 :root 之外（嵌套进 :root 会被编译成 :root :root[...]，永不命中）', () => {
    const masked = maskComments(TOKENS)
    const m = /(?:^|\n)\s*:root\s*\{/.exec(masked)
    expect(m, '缺少 :root 规则').toBeTruthy()
    const open = masked.indexOf('{', m!.index)
    let depth = 1
    let i = open + 1
    while (i < masked.length && depth > 0) {
      if (masked[i] === '{') depth++
      else if (masked[i] === '}') depth--
      i++
    }
    const rootBody = masked.slice(open + 1, i - 1)
    expect(rootBody, ':root 内不得嵌套 :root[data-vcl-motion] 规则').not.toContain(':root[data-vcl-motion')
    expect(rootBody, ':root 内不得嵌套 prefers-reduced-motion 媒体块').not.toContain('prefers-reduced-motion')
    expect(TOKENS).toContain(":root[data-vcl-motion='reduced']")
    expect(TOKENS).toContain('@media (prefers-reduced-motion: reduce)')
  })

  it('控件字号与角色行高同源：都走 --vcl-font-scale', () => {
    expect(tokenValue(TOKENS, '--vcl-ctrl-font-size')).toContain('var(--vcl-font-scale)')
  })
})

describe('旧名清零（§9）', () => {
  /** 旧序号式间距名 + 旧字号名。负向 lookahead 防止 --vcl-space-1 命中 --vcl-space-1px */
  const OLD_NAMES = [
    '--vcl-space-1',
    '--vcl-space-2',
    '--vcl-space-3',
    '--vcl-space-4',
    '--vcl-space-5',
    '--vcl-space-6',
    '--vcl-space-8',
    '--vcl-space-10',
    '--vcl-space-12',
    '--vcl-fs-9',
    '--vcl-fs-10',
    '--vcl-fs-11',
    '--vcl-fs-12',
    '--vcl-fs-13',
    '--vcl-fs-14',
    '--vcl-fs-15',
    '--vcl-fs-16',
    '--vcl-fs-18',
    '--vcl-fs-20',
    '--vcl-fs-22',
    '--vcl-fs-28',
  ]

  it('src/components 与 src/demos 内 0 处旧令牌名（注释也算）', () => {
    const offenders: string[] = []
    const files = [...walk(COMPONENTS), ...walk(join(SRC, 'demos'))]
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      for (const name of OLD_NAMES) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const re = new RegExp(`${escaped}(?![\\w-])`, 'g')
        for (const m of text.matchAll(re)) {
          const line = text.slice(0, m.index).split('\n').length
          offenders.push(`${relative(SRC, file).replaceAll('\\', '/')}:${line}  ${name}`)
        }
      }
    }
    expect(offenders, `仍残留旧令牌名（应改用 §9 的新名）：\n  ${offenders.join('\n  ')}`).toEqual([])
  })
})
