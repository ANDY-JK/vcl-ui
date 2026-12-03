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
    const densityBlocks = ruleBodies(TOKENS).filter((b) => /--vcl-density\s*:\s*(0\.875|1\.125)/.test(b.body))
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

// ── 组件级旋钮（§6）─────────────────────────────────────────────────────────
// 组件里把字面量换成 L4 旋钮后，原字面量的「值」必须原样落在旋钮默认值上，
// 否则默认档渲染会静默偏移。这里锁的是「旋钮默认值 = 改造前的原值」。
describe('基础控件 L4 旋钮（§6）', () => {
  const BASIC = join(COMPONENTS, 'basic')
  const buttonCss = readFileSync(join(BASIC, 'button-scoped.css'), 'utf8')
  const tagCss = readFileSync(join(BASIC, 'tag-scoped.css'), 'utf8')
  const kbdCss = readFileSync(join(BASIC, 'kbd-scoped.css'), 'utf8')
  const iconVue = readFileSync(join(BASIC, 'IconSvg.vue'), 'utf8')

  /** 某条规则体内某个自定义属性的值（剥注释、去空白差异） */
  function declIn(css: string, selector: string, prop: string): string {
    const masked = maskComments(css)
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rule = new RegExp(`(?:^|\\n)[ \\t]*${esc}[ \\t]*\\{([^{}]*)\\}`, 'm').exec(masked)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    const decl = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(rule![1])
    expect(decl, `${selector} 未声明旋钮 ${prop}`).toBeTruthy()
    return decl![1].trim().replace(/\s+/g, ' ')
  }

  // 契约 §8「默认档不得漂移，本轮只改值的表达方式」：
  // 旋钮默认值 = 改造前规则里那个值。lg 盒高 42px 与 sm 内距 12px 与 §4 的 44 / 10 不同，
  // 属既有设计，不许借「对齐三档」之名改默认档。
  it('Button 三档盒高 / 横向内距旋钮 = 改造前的渲染值', () => {
    expect(declIn(buttonCss, '.base-btn', '--vcl-btn-height-sm')).toBe('var(--vcl-control-h-sm)')
    expect(declIn(buttonCss, '.base-btn', '--vcl-btn-height-md')).toBe('var(--vcl-control-h-md)')
    expect(declIn(buttonCss, '.base-btn', '--vcl-btn-height-lg')).toBe(
      'calc(var(--vcl-ctrl-height) + 6px * var(--vcl-scale))',
    )
    expect(declIn(buttonCss, '.base-btn', '--vcl-btn-pad-x-sm')).toBe('var(--vcl-space-12px)')
    expect(declIn(buttonCss, '.base-btn', '--vcl-btn-pad-x-md')).toBe('var(--vcl-control-px-md)')
    expect(declIn(buttonCss, '.base-btn', '--vcl-btn-pad-x-lg')).toBe('var(--vcl-control-px-lg)')
  })

  it('Tag 两档内距 / 字号 / 圆角旋钮 = 改造前的原值', () => {
    expect(declIn(tagCss, '.tag', '--vcl-tag-pad-sm')).toBe('var(--vcl-space-1px) var(--vcl-space-8px)')
    expect(declIn(tagCss, '.tag', '--vcl-tag-pad-md')).toBe('var(--vcl-space-4px) var(--vcl-space-10px)')
    expect(declIn(tagCss, '.tag', '--vcl-tag-font-size')).toBe('var(--vcl-font-15)')
    expect(declIn(tagCss, '.tag', '--vcl-tag-radius')).toBe('var(--vcl-radius-sm)')
  })

  it('Kbd 两档键帽尺寸旋钮 = 改造前的原值', () => {
    expect(declIn(kbdCss, '.kbd-group', '--vcl-kbd-height-sm')).toBe(
      'max(calc(18px * var(--vcl-scale)), calc(var(--vcl-font-10) + 2px))',
    )
    expect(declIn(kbdCss, '.kbd-group', '--vcl-kbd-width-sm')).toBe('calc(18px * var(--vcl-scale))')
    expect(declIn(kbdCss, '.kbd-group', '--vcl-kbd-height-md')).toBe('calc(22px * var(--vcl-scale))')
    expect(declIn(kbdCss, '.kbd-group', '--vcl-kbd-width-md')).toBe('calc(20px * var(--vcl-scale))')
    expect(declIn(kbdCss, '.kbd-group', '--vcl-kbd-pad-x-sm')).toBe('var(--vcl-space-4px)')
    expect(declIn(kbdCss, '.kbd-group', '--vcl-kbd-pad-x-md')).toBe('calc(5px * var(--vcl-scale))')
  })

  it('IconSvg 五档图标尺寸旋钮 = 改造前的 12/16/20/24/28 × scale', () => {
    for (const [key, px] of [
      ['xs', 12],
      ['sm', 16],
      ['md', 20],
      ['lg', 24],
      ['xl', 28],
    ] as const) {
      expect(declIn(iconVue, '.icon-svg', `--vcl-icon-width-${key}`)).toBe(`calc(${px}px * var(--vcl-scale))`)
    }
  })

  // 圆角是「默认档漂移」最容易被旋钮改造掩盖的一维：高度/内距都被锁了，
  // 但 .btn-sm 若被顺手改成 8px，上面几条断言全绿、界面已经变了。
  it('Button 三档圆角与改造前一致（sm 4px / md 与底座 8px）', () => {
    expect(declIn(buttonCss, '.base-btn', 'border-radius')).toBe('var(--vcl-radius-md)')
    expect(declIn(buttonCss, '.btn-sm', 'border-radius')).toBe('var(--vcl-radius-sm)')
    expect(declIn(buttonCss, '.btn-md', 'border-radius')).toBe('var(--vcl-ctrl-radius)')
  })

  it('Tag 关闭钮：悬停底色走私有旋钮（不是遮罩，故不叫 scrim）', () => {
    // 命名与 feedback/toast-scoped.css:11 的 --vcl-toast-inline-hover 同口径：
    // scrim 只给铺满视口的遮罩（drawer / loading / readonly-overlay）
    expect(declIn(tagCss, '.tag', '--vcl-tag-close-hover')).toBe('rgba(0, 0, 0, 0.08)')
    const hoverBlock = /@media \(hover: hover\) \{\s*\.tag-close:hover:not\(:disabled\) \{([^}]*)\}/.exec(
      maskComments(tagCss),
    )
    expect(hoverBlock, '找不到 .tag-close 的 hover 规则').toBeTruthy()
    expect(hoverBlock![1]).toContain('var(--vcl-tag-close-hover)')
    expect(hoverBlock![1], 'hover 底色不得再写裸 rgba').not.toMatch(/rgba?\(/)
  })

  it('Tag 关闭钮按下态「变暗」而非变亮（静止 .5 / 悬停 1 / 按下 .41）', () => {
    const activeBlock = /\.tag-close:active:not\(:disabled\) \{([^}]*)\}/.exec(maskComments(tagCss))
    expect(activeBlock, '找不到 .tag-close 的 active 规则').toBeTruthy()
    const opacity = /\.tag-close:active:not\(:disabled\) \{[^}]*opacity:\s*([\d.]+)/.exec(maskComments(tagCss))
    expect(opacity, 'active 未声明 opacity').toBeTruthy()
    // 0.5（静止）× 0.82（全库按下压暗比例）≈ 0.41；必须小于悬停的 1.0
    expect(Number(opacity![1])).toBeLessThan(1)
    expect(Number(opacity![1])).toBeCloseTo(0.41, 2)
  })

  it('Tag 关闭钮焦点环与 .nc-item 同手法（outline 令牌 + 负 offset，不被父级裁切）', () => {
    const body = declIn(tagCss, '.tag-close:focus-visible', 'outline')
    expect(body).toBe('var(--vcl-focus-ring)')
    expect(declIn(tagCss, '.tag-close:focus-visible', 'outline-offset')).toBe('calc(-2px * var(--vcl-scale))')
  })
})

// ── 反馈浮层 L4 旋钮（§6）───────────────────────────────────────────────────
// 本轮把反馈域的字面量收进组件旋钮。默认档渲染值必须与改造前逐像素一致，
// 这里逐条锁「旋钮默认值 = 改造前规则里那个字面量」；rgba 收编成私有令牌的，
// 锁私有令牌的默认值等于原 rgba。
describe('反馈浮层 L4 旋钮（§6）', () => {
  // 12px / 8px 间距令牌的实际名字从 tokens.css 现读：令牌名被改名时，
  // 锁「值」的断言不该跟着碎（令牌值本身由上方「间距标尺（§2）」用例守住）。
  const nameByValue = (value: string): string => {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const m = new RegExp(`(--[a-zA-Z][\\w-]*)\\s*:\\s*${escaped}\\s*;`).exec(maskComments(TOKENS))
    expect(m, `tokens.css 里找不到值为 ${value} 的令牌`).toBeTruthy()
    return m![1]
  }
  const SP12 = nameByValue('calc(12px * var(--vcl-scale) * var(--vcl-density))')
  const SP8 = nameByValue('calc(8px * var(--vcl-scale) * var(--vcl-density))')
  const v = (name: string) => `var(${name})`

  const FB = join(COMPONENTS, 'feedback')
  const read = (name: string) => readFileSync(join(FB, name), 'utf8')
  const toastCss = read('toast.css')
  const toastScopedCss = read('toast-scoped.css')
  const ncCss = read('notification-center-scoped.css')
  const popoverCss = read('popover.css')
  const popoverScopedCss = read('popover-scoped.css')
  const drawerCss = read('drawer-scoped.css')
  const loadingCss = read('loading-scoped.css')
  const resultVue = read('Result.vue')
  const errorBoundaryVue = read('ErrorBoundary.vue')
  const readOnlyVue = read('ReadOnlyOverlay.vue')
  const offlineVue = read('OfflineIndicator.vue')

  function knobIn(css: string, selector: string, prop: string): string {
    const masked = maskComments(css)
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rule = new RegExp(`(?:^|\\n)[ \\t]*${esc}[ \\t]*\\{([^{}]*)\\}`, 'm').exec(masked)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    const decl = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(rule![1])
    expect(decl, `${selector} 未声明旋钮 ${prop}`).toBeTruthy()
    return decl![1].trim().replace(/\s+/g, ' ')
  }

  it('Toast 弹幕旋钮 = 改造前的间距/偏移/宽度/内距/圆角/阴影', () => {
    expect(knobIn(toastCss, '.toast-container', '--vcl-toast-gap')).toBe(v(SP8))
    // 偏移必须保持「只乘 scale、不乘 density」：原式 calc(16px * var(--vcl-scale))
    // 视口偏移不是内距，不设 pad-y 旋钮（契约 §6 词表无对应度量）；top/bottom 保持原式
    expect(maskComments(toastCss)).not.toContain('--vcl-toast-pad-y')
    expect(ruleBodies(toastCss).find((b) => b.selector === '.toast-container')!.body).toContain(
      'top: calc(16px * var(--vcl-scale) + env(safe-area-inset-top))',
    )
    expect(knobIn(toastCss, '.toast-container', '--vcl-toast-max-width')).toBe('calc(480px * var(--vcl-scale))')
    expect(knobIn(toastCss, '.toast-container', '--vcl-toast-pad')).toBe(`${v(SP12)} var(--vcl-space-14px)`)
    expect(knobIn(toastCss, '.toast-container', '--vcl-toast-radius')).toBe('var(--vcl-radius-md)')
    expect(knobIn(toastCss, '.toast-container', '--vcl-toast-shadow')).toBe('var(--vcl-shadow-lg)')
  })

  it('Toast 半透明白收编：三档 rgba 原值不变', () => {
    expect(knobIn(toastCss, '.toast-container', '--vcl-toast-hairline')).toBe('rgba(255, 255, 255, 0.15)')
    expect(knobIn(toastCss, '.toast-container', '--vcl-toast-hairline-strong')).toBe('rgba(255, 255, 255, 0.3)')
    expect(knobIn(toastCss, '.toast-container', '--vcl-toast-border-hairline')).toBe('rgba(255, 255, 255, 0.5)')
  })

  it('Toast 内联条旋钮 = 改造前的内距/圆角/间距，悬停底 rgba 原值不变', () => {
    expect(knobIn(toastScopedCss, '.toast-inline', '--vcl-toast-inline-pad')).toBe(`${v(SP12)} var(--vcl-space-16px)`)
    expect(knobIn(toastScopedCss, '.toast-inline', '--vcl-toast-inline-radius')).toBe('var(--vcl-radius-md)')
    expect(knobIn(toastScopedCss, '.toast-inline', '--vcl-toast-inline-gap')).toBe(v(SP12))
    expect(knobIn(toastScopedCss, '.toast-inline', '--vcl-toast-inline-hover')).toBe('rgba(0, 0, 0, 0.06)')
  })

  it('NotificationCenter 触发器/面板旋钮 = 改造前的 32px / 340px / 圆角 lg / 行内距 7px', () => {
    expect(knobIn(ncCss, '.nc-root', '--vcl-notification-trigger-width')).toBe('calc(32px * var(--vcl-scale))')
    expect(knobIn(ncCss, '.nc-panel', '--vcl-notification-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobIn(ncCss, '.nc-panel', '--vcl-notification-width')).toBe('calc(340px * var(--vcl-scale))')
    expect(knobIn(ncCss, '.nc-panel', '--vcl-notification-pad')).toBe(`calc(7px * var(--vcl-scale)) ${v(SP12)}`)
    expect(knobIn(ncCss, '.nc-panel', '--vcl-notification-indicator-size')).toBe('calc(20px * var(--vcl-scale))')
  })

  it('NotificationCenter 文字按钮按下态：底色用 border 档，文字回 text 档（AA ≥ 4.5）', () => {
    // 12px 标签文字：主色系压 border 档只有 4.01~4.09:1，低于 AA；回 text 档是 12.65:1（亮）
    const active = ruleBodies(ncCss).find((b) => b.selector === '.nc-text-btn:not(:disabled):active')
    expect(active, '找不到 .nc-text-btn 按下态').toBeTruthy()
    expect(active!.body, '按下底色应为 border 档（与 hover 的 bg-alt 区分）').toContain(
      'background: var(--vcl-color-border)',
    )
    expect(active!.body, '按下文字必须用 --vcl-color-text，不能用主色系（对比度不足）').toContain(
      'color: var(--vcl-color-text)',
    )
    expect(active!.body, '按下文字不得用 --vcl-color-primary-active（4.01:1 < 4.5）').not.toContain(
      '--vcl-color-primary-active',
    )
  })

  it('NotificationCenter 列表行按下态：border 档底 + 副文案/时间提到 text-secondary（AA ≥ 4.5）', () => {
    const active = ruleBodies(ncCss).find((b) => b.selector === '.nc-item:not(:disabled):active')
    expect(active, '找不到 .nc-item 按下态').toBeTruthy()
    expect(active!.body).toContain('background: var(--vcl-color-border)')
    // text-muted 压 border 档只有 4.05:1（亮）/ 4.15:1（暗），必须提到 text-secondary
    const muted = ruleBodies(ncCss).find(
      (b) =>
        b.selector.replace(/\s+/g, ' ') ===
        '.nc-item:not(:disabled):active .nc-item-desc, .nc-item:not(:disabled):active .nc-item-time',
    )
    expect(muted, '按下态缺少副文案/时间的提亮规则').toBeTruthy()
    expect(muted!.body).toContain('color: var(--vcl-color-text-secondary)')
  })

  it('Popover 卡片/tooltip 旋钮 = 改造前的宽度/阴影/内距；圆角只在 .pop-skin 上声明一次', () => {
    expect(knobIn(popoverCss, '.popover-card', '--vcl-popover-max-width')).toBe('calc(380px * var(--vcl-scale))')
    expect(knobIn(popoverCss, '.popover-card', '--vcl-popover-shadow')).toBe('var(--vcl-shadow-lg)')
    expect(knobIn(popoverCss, '.popover-card', '--vcl-popover-pad')).toBe(`${v(SP12)} var(--vcl-space-14px)`)
    // 卡片恒带 .pop-skin（Popover.vue:255），同特异性且源码在后 → 圆角旋钮只在 .pop-skin 生效
    expect(knobIn(popoverCss, '.pop-skin', '--vcl-popover-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobIn(popoverCss, '.tooltip-pop', '--vcl-popover-tooltip-pad')).toBe(
      'var(--vcl-space-4px) var(--vcl-space-10px)',
    )
    expect(knobIn(popoverCss, '.tooltip-pop', '--vcl-popover-tooltip-surface')).toBe('var(--vcl-color-sidebar)')
  })

  it('Popover 触发器旋钮 = 内距/圆角/图标色；圆角与域内关闭钮同档 radius-sm', () => {
    expect(knobIn(popoverScopedCss, '.popover-host', '--vcl-popover-btn-pad')).toBe('var(--vcl-space-4px)')
    expect(knobIn(popoverScopedCss, '.popover-host', '--vcl-popover-btn-radius')).toBe('var(--vcl-radius-sm)')
    expect(knobIn(popoverScopedCss, '.popover-host', '--vcl-popover-btn-color')).toBe('var(--vcl-color-text-muted)')
    const body = ruleBodies(popoverScopedCss).find((b) => b.selector === '.popover-btn')
    expect(body, '找不到 .popover-btn 规则').toBeTruthy()
    expect(body!.body).toContain('border-radius: var(--vcl-popover-btn-radius)')
    // 关闭/图标钮族必须都有 hover：本组件此前是唯一没有的（§7 hover 必须包在 @media (hover: hover)）
    const hover = ruleBodies(popoverScopedCss).find((b) => b.selector === '.popover-btn:not(:disabled):hover')
    expect(hover, 'Popover 触发器缺少悬停态').toBeTruthy()
    expect(hover!.body).toContain('background: var(--vcl-color-bg-alt)')
    expect(maskComments(popoverScopedCss)).toMatch(/@media \(hover: hover\)/)
  })

  it('Drawer 遮罩 rgba 收编 + 面板内距/阴影旋钮 = 改造前的原值（头/底内距保留字面量）', () => {
    expect(knobIn(drawerCss, '.drawer-overlay', '--vcl-drawer-scrim')).toBe('rgba(0, 0, 0, 0.4)')
    expect(knobIn(drawerCss, '.drawer-overlay', '--vcl-drawer-shadow')).toBe('var(--vcl-shadow-lg)')
    expect(knobIn(drawerCss, '.drawer-overlay', '--vcl-drawer-pad')).toBe('var(--vcl-space-20px)')
    // 24px 无 L3 字号档，由 L4 旋钮承载原 calc 值（字号不再裸写在规则里）
    expect(knobIn(drawerCss, '.drawer-overlay', '--vcl-drawer-title-font-size')).toBe('calc(24px * var(--vcl-scale))')
    const title = ruleBodies(drawerCss).find((b) => b.selector === '.drawer-title')
    expect(title, '找不到 .drawer-title 规则').toBeTruthy()
    expect(title!.body).toContain('font-size: var(--vcl-drawer-title-font-size)')
  })

  it('Loading 遮罩 rgba 收编 + 面板内距/圆角/间距旋钮 = 改造前的原值', () => {
    expect(knobIn(loadingCss, '.loading-fullscreen', '--vcl-loading-scrim')).toBe('rgba(0, 0, 0, 0.45)')
    expect(knobIn(loadingCss, '.loading-fullscreen', '--vcl-loading-pad')).toBe(
      'var(--vcl-space-32px) var(--vcl-space-40px)',
    )
    expect(knobIn(loadingCss, '.loading-fullscreen', '--vcl-loading-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobIn(loadingCss, '.loading-fullscreen', '--vcl-loading-surface')).toBe('var(--vcl-color-surface)')
    expect(knobIn(loadingCss, '.loading-fullscreen', '--vcl-loading-shadow')).toBe('var(--vcl-shadow-lg)')
    expect(knobIn(loadingCss, '.loading-spinner', '--vcl-loading-spinner-gap')).toBe(v(SP8))
  })

  it('Result 旋钮 = 改造前的 64px 图标 / 480px 描述宽 / 64×20 内距', () => {
    expect(knobIn(resultVue, '.result', '--vcl-result-pad')).toBe('var(--vcl-space-64px) var(--vcl-space-20px)')
    expect(knobIn(resultVue, '.result', '--vcl-result-gap')).toBe(v(SP12))
    expect(knobIn(resultVue, '.result', '--vcl-result-indicator-size')).toBe('calc(64px * var(--vcl-scale))')
    expect(knobIn(resultVue, '.result', '--vcl-result-max-width')).toBe('calc(480px * var(--vcl-scale))')
    // 36px 无 L3 字号档，由 L4 旋钮承载原 calc 值
    expect(knobIn(resultVue, '.result', '--vcl-result-title-font-size')).toBe('calc(36px * var(--vcl-scale))')
    const title = ruleBodies(resultVue).find((b) => b.selector === '.result-title')
    expect(title, '找不到 .result-title 规则').toBeTruthy()
    expect(title!.body).toContain('font-size: var(--vcl-result-title-font-size)')
  })

  it('ErrorBoundary 旋钮 = 改造前的 64px 内距 / 48px 图标 / 400px 描述宽 / 按钮内距', () => {
    expect(knobIn(errorBoundaryVue, '.error-boundary-fallback', '--vcl-error-boundary-pad')).toBe(
      'var(--vcl-space-64px)',
    )
    expect(knobIn(errorBoundaryVue, '.error-boundary-fallback', '--vcl-error-boundary-indicator-size')).toBe(
      'calc(48px * var(--vcl-scale))',
    )
    expect(knobIn(errorBoundaryVue, '.error-boundary-fallback', '--vcl-error-boundary-max-width')).toBe(
      'calc(400px * var(--vcl-scale))',
    )
    // pad-y 只装纵向；横向拆到 pad-x（契约 §6 词表：pad-y = 纵向内距）
    expect(knobIn(errorBoundaryVue, '.error-boundary-fallback', '--vcl-error-boundary-pad-y')).toBe(v(SP8))
    expect(knobIn(errorBoundaryVue, '.error-boundary-fallback', '--vcl-error-boundary-pad-x')).toBe(
      'var(--vcl-space-24px)',
    )
    expect(knobIn(errorBoundaryVue, '.error-boundary-fallback', '--vcl-error-boundary-radius')).toBe(
      'var(--vcl-radius-md)',
    )
  })

  it('ReadOnlyOverlay / OfflineIndicator 各用自己的 overlay 子键（不共用短键）', () => {
    expect(knobIn(readOnlyVue, '.readonly-overlay', '--vcl-overlay-readonly-scrim')).toBe('rgba(0, 0, 0, 0.7)')
    expect(knobIn(readOnlyVue, '.readonly-overlay', '--vcl-overlay-readonly-pad')).toBe('var(--vcl-space-20px)')
    expect(knobIn(readOnlyVue, '.readonly-overlay', '--vcl-overlay-readonly-gap')).toBe(v(SP12))
    expect(knobIn(readOnlyVue, '.readonly-overlay', '--vcl-overlay-readonly-font-size')).toBe(
      'calc(36px * var(--vcl-scale))',
    )
    expect(knobIn(offlineVue, '.offline-bar', '--vcl-overlay-offline-surface')).toBe('var(--vcl-color-warning-solid)')
    expect(knobIn(offlineVue, '.offline-bar', '--vcl-overlay-offline-gap')).toBe(v(SP8))
    // 与 Toast 关闭钮同值：默认 0.15、悬停 0.3（原先离线是 0.2 恒定且无悬停）
    expect(knobIn(offlineVue, '.offline-bar', '--vcl-overlay-offline-hairline')).toBe('rgba(255, 255, 255, 0.15)')
    expect(knobIn(offlineVue, '.offline-bar', '--vcl-overlay-offline-hairline-strong')).toBe('rgba(255, 255, 255, 0.3)')
    expect(knobIn(offlineVue, '.offline-bar', '--vcl-overlay-offline-pad')).toBe(
      'calc(10px * var(--vcl-scale) + env(safe-area-inset-top)) var(--vcl-space-16px)',
    )
  })

  it('关闭钮统一：Toast / Popover / 离线横幅都有 24px 触控热区，且圆角一致', () => {
    for (const [name, css, selector] of [
      ['Toast 关闭钮', toastCss, '.toast-close'],
      ['Popover 触发器', popoverScopedCss, '.popover-btn'],
      ['离线横幅关闭钮', offlineVue, '.offline-dismiss'],
    ] as const) {
      const rule = ruleBodies(css).find((b) => b.selector === selector)
      expect(rule, `找不到 ${selector}`).toBeTruthy()
      expect(rule!.body, `${name} 缺触控热区下限`).toContain('min-width: var(--vcl-touch-target)')
      expect(rule!.body, `${name} 缺触控热区下限`).toContain('min-height: var(--vcl-touch-target)')
    }
    // 实色语义底上的两个关闭钮统一 radius-sm（原先 circle）
    for (const [css, selector] of [
      [toastCss, '.toast-close'],
      [offlineVue, '.offline-dismiss'],
    ] as const) {
      const rule = ruleBodies(css).find((b) => b.selector === selector)
      expect(rule!.body).toContain('border-radius: var(--vcl-radius-sm)')
    }
  })

  it('ErrorBoundary 重试按钮与 Button primary 同一套 solid 三档（白字 AA）', () => {
    const base = ruleBodies(errorBoundaryVue).find((b) => b.selector === '.eb-btn')
    expect(base, '找不到 .eb-btn').toBeTruthy()
    expect(base!.body).toContain('background: var(--vcl-color-primary-solid)')
    expect(base!.body).not.toContain('background: var(--vcl-color-primary)')
    const hover = ruleBodies(errorBoundaryVue).find((b) => b.selector === '.eb-btn:not(:disabled):hover')
    expect(hover, 'hover 不能用 opacity 冒充，须走 -solid-hover').toBeTruthy()
    expect(hover!.body).toContain('background: var(--vcl-color-primary-solid-hover)')
    const active = ruleBodies(errorBoundaryVue).find((b) => b.selector === '.eb-btn:not(:disabled):active')
    expect(active!.body).toContain('background: var(--vcl-color-primary-solid-active)')
  })
})

// ── 表单域 L4 旋钮（§6）─────────────────────────────────────────────────────
// 本轮把表单域的字面量收进组件旋钮。默认档渲染值必须与改造前逐像素一致，
// 这里逐条锁「旋钮默认值 = 改造前规则里那个字面量」；rgba 收编成私有令牌的，
// 锁私有令牌的默认值等于原 rgba。
describe('表单域 L4 旋钮（§6）', () => {
  const F = join(COMPONENTS, 'form')
  const read = (name: string) => readFileSync(join(F, name), 'utf8')

  const inputCss = read('input-scoped.css')
  const selectScopedCss = read('select-scoped.css')
  const selectCss = read('select.css')
  const otpCss = read('input-otp-scoped.css')
  const segCss = read('segmented-control-scoped.css')
  const groupCss = read('group-scoped.css')
  const uploadScopedCss = read('upload-scoped.css')
  const uploadCss = read('upload.css')
  const iconPickerScopedCss = read('icon-picker-scoped.css')
  const iconPickerCss = read('icon-picker.css')
  const datePanelCss = read('date-panel/date-panel-scoped.css')

  function knobIn(css: string, selector: string, prop: string): string {
    const masked = maskComments(css)
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rule = new RegExp(`(?:^|\\n)[ \\t]*${esc}[ \\t]*\\{([^{}]*)\\}`, 'm').exec(masked)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    const decl = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(rule![1])
    expect(decl, `${selector} 未声明旋钮 ${prop}`).toBeTruthy()
    return decl![1].trim().replace(/\s+/g, ' ')
  }

  it('Input 旋钮 = 改造前的控件档高度/内距/圆角/间距', () => {
    expect(knobIn(inputCss, '.input-field', '--vcl-input-height')).toBe('var(--vcl-ctrl-height)')
    expect(knobIn(inputCss, '.input-field', '--vcl-input-pad-x')).toBe('var(--vcl-ctrl-padding-x)')
    expect(knobIn(inputCss, '.input-field', '--vcl-input-radius')).toBe('var(--vcl-radius-md)')
    expect(knobIn(inputCss, '.input-field', '--vcl-input-gap')).toBe('var(--vcl-space-4px)')
    // 错误环 rgba 原值不变
    expect(knobIn(inputCss, '.input-field', '--vcl-input-error-ring')).toBe('rgba(239, 68, 68, 0.1)')
    // 消费：输入框真正用旋钮，不再裸写 ctrl-height
    expect(ruleBodies(inputCss).find((b) => b.selector === '.f-input')!.body).toContain(
      'height: var(--vcl-input-height)',
    )
  })

  it('Select 触发器/tag 旋钮 = 改造前的控件档 + 28px tag', () => {
    expect(knobIn(selectScopedCss, '.select-dropdown-root', '--vcl-select-height')).toBe('var(--vcl-ctrl-height)')
    expect(knobIn(selectScopedCss, '.select-dropdown-root', '--vcl-select-pad-x')).toBe('var(--vcl-ctrl-padding-x)')
    expect(knobIn(selectScopedCss, '.select-dropdown-root', '--vcl-select-tag-height')).toBe(
      'calc(28px * var(--vcl-scale))',
    )
    expect(knobIn(selectScopedCss, '.select-dropdown-root', '--vcl-select-tag-radius')).toBe('var(--vcl-radius-sm)')
    // tag 关闭钮悬停色收成私有令牌，值等于原 rgba(79,110,247,.15)；用主色 rgb 三元组派生
    expect(knobIn(selectScopedCss, '.select-dropdown-root', '--vcl-select-tag-hover')).toBe(
      'rgba(var(--vcl-color-primary-rgb), 0.15)',
    )
  })

  it('Select 面板旋钮 = 改造前的 220 / 280 / 圆角 md', () => {
    expect(knobIn(selectCss, '.dropdown-panel', '--vcl-select-panel-min-w')).toBe('calc(220px * var(--vcl-scale))')
    expect(knobIn(selectCss, '.dropdown-panel', '--vcl-select-panel-max-h')).toBe('calc(280px * var(--vcl-scale))')
    expect(knobIn(selectCss, '.dropdown-panel', '--vcl-select-panel-radius')).toBe('var(--vcl-radius-md)')
  })

  it('InputOTP 旋钮 = 改造前的 36×42 / 间距 8 / 圆角 md', () => {
    expect(knobIn(otpCss, '.otp-group', '--vcl-otp-cell-w')).toBe('calc(36px * var(--vcl-scale))')
    expect(knobIn(otpCss, '.otp-group', '--vcl-otp-cell-h')).toBe('calc(42px * var(--vcl-scale))')
    expect(knobIn(otpCss, '.otp-group', '--vcl-otp-gap')).toBe('var(--vcl-space-8px)')
    expect(knobIn(otpCss, '.otp-group', '--vcl-otp-radius')).toBe('var(--vcl-radius-md)')
    expect(ruleBodies(otpCss).find((b) => b.selector === '.otp-cell')!.body).toContain(
      'width: max(var(--vcl-otp-cell-w), var(--vcl-touch-target))',
    )
  })

  it('SegmentedControl 旋钮 = 改造前的 32 高 / 2 间距 / 6 圆角', () => {
    expect(knobIn(segCss, '.seg', '--vcl-seg-height')).toBe('calc(32px * var(--vcl-scale))')
    expect(knobIn(segCss, '.seg', '--vcl-seg-gap')).toBe('calc(2px * var(--vcl-scale))')
    expect(knobIn(segCss, '.seg', '--vcl-seg-radius')).toBe('var(--vcl-radius-md)')
    expect(knobIn(segCss, '.seg', '--vcl-seg-btn-radius')).toBe('calc(6px * var(--vcl-scale))')
  })

  it('Group 选项/开关/滑块旋钮 = 改造前的 18 方块 / 24 轨道 / 16 滑块', () => {
    expect(knobIn(groupCss, '.group-radio,\n.group-checkbox', '--vcl-choice-box-size')).toBe('calc(18px * var(--vcl-scale))')
    expect(knobIn(groupCss, '.group-radio,\n.group-checkbox', '--vcl-choice-gap')).toBe('var(--vcl-space-8px)')
    expect(knobIn(groupCss, '.switch', '--vcl-switch-track-h-md')).toBe('calc(24px * var(--vcl-scale))')
    expect(knobIn(groupCss, '.slider-root', '--vcl-slider-thumb-size')).toBe('calc(16px * var(--vcl-scale))')
    expect(knobIn(groupCss, '.slider-root', '--vcl-slider-track-h')).toBe('calc(6px * var(--vcl-scale))')
  })

  it('Upload 卡片/拖放区旋钮 = 改造前的 110 卡 / 36 内距 / 22 箭头', () => {
    expect(knobIn(uploadScopedCss, '.card-wrap', '--vcl-upload-card-size')).toBe('calc(110px * var(--vcl-scale))')
    expect(knobIn(uploadScopedCss, '.card-wrap', '--vcl-upload-arrow-size')).toBe('calc(22px * var(--vcl-scale))')
    expect(knobIn(uploadScopedCss, '.upload-wrap', '--vcl-upload-area-pad')).toBe('calc(36px * var(--vcl-scale))')
    // 私有色令牌原值不变
    expect(knobIn(uploadScopedCss, '.card-wrap', '--vcl-upload-arrow-surface')).toBe('rgba(0, 0, 0, 0.35)')
    expect(knobIn(uploadScopedCss, '.card-wrap', '--vcl-upload-count-surface')).toBe('rgba(0, 0, 0, 0.5)')
    expect(knobIn(uploadScopedCss, '.card-wrap', '--vcl-upload-clear-surface')).toBe('#ef4444')
    // 面板 scrim
    expect(knobIn(uploadCss, '.up-sheet-mask', '--vcl-upload-sheet-scrim')).toBe('rgba(0, 0, 0, 0.35)')
  })

  it('IconPicker 触发器/面板旋钮 = 改造前的 28 图标框 / 380 面板 / 54 格', () => {
    expect(knobIn(iconPickerScopedCss, '.picker-root', '--vcl-iconpicker-icon-size')).toBe(
      'calc(28px * var(--vcl-scale))',
    )
    expect(knobIn(iconPickerScopedCss, '.picker-root', '--vcl-iconpicker-trigger-radius')).toBe('var(--vcl-radius-md)')
    expect(knobIn(iconPickerCss, '.picker-panel', '--vcl-iconpicker-panel-w')).toBe('calc(380px * var(--vcl-scale))')
    expect(knobIn(iconPickerCss, '.picker-panel', '--vcl-iconpicker-cell-min')).toBe('calc(54px * var(--vcl-scale))')
  })

  it('DatePanel 日期格旋钮 = 改造前的 32 高 / 4 圆角 / 4 间距', () => {
    expect(knobIn(datePanelCss, '.dp-grid', '--vcl-datepanel-cell-h')).toBe('calc(32px * var(--vcl-scale))')
    expect(knobIn(datePanelCss, '.dp-grid', '--vcl-datepanel-cell-radius')).toBe('var(--vcl-radius-sm)')
    expect(knobIn(datePanelCss, '.dp-grid', '--vcl-datepanel-gap')).toBe('var(--vcl-space-4px)')
    expect(ruleBodies(datePanelCss).find((b) => b.selector === '.dp-cell')!.body).toContain(
      'height: var(--vcl-datepanel-cell-h)',
    )
  })

  it('深色取景场景的私有色令牌原值不变（camera / code-capture / fallback）', () => {
    const cameraCss = read('camera-capture-scoped.css')
    expect(knobIn(cameraCss, '.camc-mask', '--vcl-camera-bg')).toBe('#000')
    expect(knobIn(cameraCss, '.camc-mask', '--vcl-camera-scrim')).toBe('rgba(0, 0, 0, 0.45)')
    expect(knobIn(cameraCss, '.camc-mask', '--vcl-camera-shutter-size')).toBe('calc(72px * var(--vcl-scale))')
    const codeCss = read('code-capture.css')
    expect(knobIn(codeCss, '.codecap-mask', '--vcl-codecap-glass')).toBe('rgba(15, 18, 26, 0.82)')
    expect(knobIn(codeCss, '.codecap-mask', '--vcl-codecap-ok-bg')).toBe('#22c55e')
    const sheetCss = read('capture-fallback-sheet.css')
    expect(knobIn(sheetCss, '.capfb-mask', '--vcl-capfb-scrim')).toBe('rgba(0, 0, 0, 0.35)')
    expect(knobIn(sheetCss, '.capfb-mask', '--vcl-capfb-scrim-strong')).toBe('rgba(0, 0, 0, 0.45)')
  })
})

// ── 导航域 L4 旋钮（§6）─────────────────────────────────────────────────────
// 本轮把导航域的字面量收进组件旋钮。默认档渲染值必须与改造前逐像素一致，
// 这里逐条锁「旋钮默认值 = 改造前规则里那个字面量」；rgba 收编成私有令牌的，
// 锁私有令牌的默认值等于原 rgba。
describe('导航域 L4 旋钮（§6）', () => {
  const N = join(COMPONENTS, 'nav')
  const read = (name: string) => readFileSync(join(N, name), 'utf8')

  const paginationCss = read('pagination-scoped.css')
  const tabsCss = read('tabs-scoped.css')
  const stepsCss = read('steps-scoped.css')
  const menuCss = read('menu-scoped.css')
  const breadcrumbVue = read('Breadcrumb.vue')

  function knobIn(css: string, selector: string, prop: string): string {
    const masked = maskComments(css)
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rule = new RegExp(`(?:^|\\n)[ \\t]*${esc}[ \\t]*\\{([^{}]*)\\}`, 'm').exec(masked)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    const decl = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(rule![1])
    expect(decl, `${selector} 未声明旋钮 ${prop}`).toBeTruthy()
    return decl![1].trim().replace(/\s+/g, ' ')
  }

  it('Pagination 旋钮 = 改造前的 34 钮 / 56 跳页 / 圆角 sm', () => {
    expect(knobIn(paginationCss, '.pagination', '--vcl-pagination-btn-min')).toBe('calc(34px * var(--vcl-scale))')
    expect(knobIn(paginationCss, '.pagination', '--vcl-pagination-btn-h')).toBe('calc(34px * var(--vcl-scale))')
    expect(knobIn(paginationCss, '.pagination', '--vcl-pagination-radius')).toBe('var(--vcl-radius-sm)')
    expect(knobIn(paginationCss, '.pagination', '--vcl-pagination-jumper-w')).toBe('calc(56px * var(--vcl-scale))')
    expect(ruleBodies(paginationCss).find((b) => b.selector === '.page-btn')!.body).toContain(
      'min-width: max(var(--vcl-pagination-btn-min), var(--vcl-touch-target))',
    )
  })

  it('Tabs 旋钮 = 改造前的 16/8 内距 + pills/card 圆角', () => {
    expect(knobIn(tabsCss, '.tabs', '--vcl-tabs-pad-x')).toBe('var(--vcl-space-16px)')
    expect(knobIn(tabsCss, '.tabs', '--vcl-tabs-pad-y')).toBe('var(--vcl-space-8px)')
    expect(knobIn(tabsCss, '.tabs', '--vcl-tabs-radius')).toBe('var(--vcl-radius-md)')
    expect(knobIn(tabsCss, '.tabs', '--vcl-tabs-track-radius')).toBe('var(--vcl-radius-lg)')
  })

  it('Steps 旋钮 = 改造前的 28 圆点 / 10 间距 / 24 线 / 72 文字', () => {
    expect(knobIn(stepsCss, '.steps', '--vcl-steps-num-size')).toBe('calc(28px * var(--vcl-scale))')
    expect(knobIn(stepsCss, '.steps', '--vcl-steps-gap')).toBe('var(--vcl-space-10px)')
    expect(knobIn(stepsCss, '.steps', '--vcl-steps-line-min')).toBe('calc(24px * var(--vcl-scale))')
    expect(knobIn(stepsCss, '.steps', '--vcl-steps-text-min-w')).toBe('calc(72px * var(--vcl-scale))')
    expect(ruleBodies(stepsCss).find((b) => b.selector === '.step-num')!.body).toContain(
      'width: var(--vcl-steps-num-size)',
    )
  })

  it('Menu 旋钮 = 改造前的 12/8 内距 / 8 间距 / 200 浮层 / 深色私有色', () => {
    expect(knobIn(menuCss, '.menu', '--vcl-menu-item-pad-x')).toBe('var(--vcl-space-12px)')
    expect(knobIn(menuCss, '.menu', '--vcl-menu-item-pad-y')).toBe('var(--vcl-space-8px)')
    expect(knobIn(menuCss, '.menu', '--vcl-menu-item-radius')).toBe('var(--vcl-radius-md)')
    expect(knobIn(menuCss, '.menu', '--vcl-menu-submenu-min-w')).toBe('calc(200px * var(--vcl-scale))')
    expect(knobIn(menuCss, '.menu', '--vcl-menu-dark-hairline')).toBe('rgba(255, 255, 255, 0.08)')
    expect(knobIn(menuCss, '.menu', '--vcl-menu-dark-divider')).toBe('rgba(255, 255, 255, 0.06)')
  })

  it('Breadcrumb 旋钮 = 改造前的 8 间距 / 15 字号', () => {
    expect(knobIn(breadcrumbVue, '.breadcrumb', '--vcl-breadcrumb-gap')).toBe('var(--vcl-space-8px)')
    expect(knobIn(breadcrumbVue, '.breadcrumb', '--vcl-breadcrumb-font-size')).toBe('var(--vcl-font-15)')
  })

  it('导航域交互控件有按下态（pagination/menu/tabs/steps）', () => {
    expect(ruleBodies(paginationCss).some((b) => b.selector === '.page-btn:active:not(:disabled):not(.active)')).toBe(true)
    expect(ruleBodies(menuCss).some((b) => b.selector === '.menu-item:active:not(.menu-item--disabled):not(.menu-item--active)')).toBe(true)
    expect(ruleBodies(tabsCss).some((b) => b.selector === '.tabs-pills .tab-btn:not(.active):active')).toBe(true)
    expect(ruleBodies(stepsCss).some((b) => b.selector === '.step.clickable:active .step-num')).toBe(true)
  })
})

// ── 图表域 L4 旋钮（§6）─────────────────────────────────────────────────────
// 本域无 regex 依赖（避免反斜杠转义），用 ruleBodies + 字符串切分取声明值。
describe('图表域 L4 旋钮（§6）', () => {
  const C = join(COMPONENTS, 'chart')
  const read = (name: string) => readFileSync(join(C, name), 'utf8')

  const baseCss = read('base-chart-scoped.css')
  const legendCss = read('chart-legend-scoped.css')
  const tableCss = read('chart-table-scoped.css')
  const chartVue = read('Chart.vue')

  /** 取某规则体里 prop 的声明值（单行值） */
  function knobVal(css: string, selector: string, prop: string): string {
    const rule = ruleBodies(css).find((b) => b.selector === selector)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    const line = rule!.body
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(prop + ':'))
    expect(line, `${selector} 未声明旋钮 ${prop}`).toBeTruthy()
    return line!.slice(prop.length + 1).trim()
  }

  it('BaseChart 工具钮/间距/空态圆角旋钮 = 改造前原值', () => {
    expect(knobVal(baseCss, '.base-chart-frame', '--vcl-chart-tool-btn-size')).toBe('calc(28px * var(--vcl-scale))')
    expect(knobVal(baseCss, '.base-chart-frame', '--vcl-chart-toolbar-gap')).toBe('var(--vcl-space-6px)')
    expect(knobVal(baseCss, '.base-chart-frame', '--vcl-chart-empty-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(baseCss, '.chart-tool-btn', 'width')).toBe('var(--vcl-chart-tool-btn-size)')
  })

  it('图例旋钮 = 改造前的 200 高 / 10 色块 / 220 文字 / 4 圆角', () => {
    expect(knobVal(legendCss, '.cl-root', '--vcl-legend-max-h')).toBe('calc(200px * var(--vcl-scale))')
    expect(knobVal(legendCss, '.cl-root', '--vcl-legend-dot-size')).toBe('calc(10px * var(--vcl-scale))')
    expect(knobVal(legendCss, '.cl-root', '--vcl-legend-text-max-w')).toBe('calc(220px * var(--vcl-scale))')
    expect(knobVal(legendCss, '.cl-root', '--vcl-legend-radius')).toBe('var(--vcl-radius-sm)')
    expect(knobVal(legendCss, '.cl-dot', 'width')).toBe('var(--vcl-legend-dot-size)')
  })

  it('ChartTable 旋钮 = 改造前的 240 高 / 200 画布 / 180 表格 / 12 圆角', () => {
    expect(knobVal(tableCss, '.ct-root', '--vcl-ct-min-h')).toBe('calc(240px * var(--vcl-scale))')
    expect(knobVal(tableCss, '.ct-root', '--vcl-ct-chart-min')).toBe('calc(200px * var(--vcl-scale))')
    expect(knobVal(tableCss, '.ct-root', '--vcl-ct-table-min-w')).toBe('calc(180px * var(--vcl-scale))')
    expect(knobVal(tableCss, '.ct-root', '--vcl-ct-toggle-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobVal(tableCss, '.ct-toggle', 'border-radius')).toBe('var(--vcl-ct-toggle-radius)')
  })

  it('Chart 画布最小高度旋钮 = 改造前 120px', () => {
    expect(knobVal(chartVue, '.chart-canvas-area', '--vcl-chart-canvas-min-h')).toBe('calc(120px * var(--vcl-scale))')
    expect(knobVal(chartVue, '.chart-canvas-area', 'min-height')).toBe('var(--vcl-chart-canvas-min-h)')
  })

  it('图表域交互控件有按下态（工具钮/图例项/全选/切换）', () => {
    expect(ruleBodies(baseCss).some((b) => b.selector === '.chart-tool-btn:active')).toBe(true)
    expect(ruleBodies(legendCss).some((b) => b.selector === '.cl-item:active')).toBe(true)
    expect(ruleBodies(legendCss).some((b) => b.selector === '.cl-toggle-all:active')).toBe(true)
    expect(ruleBodies(tableCss).some((b) => b.selector === '.ct-toggle:active')).toBe(true)
  })
})

// ── 布局/登录/地图/存储 域 L4 旋钮（§6）───────────────────────────────────
describe('布局·登录·地图·存储 L4 旋钮（§6）', () => {
  const L = join(COMPONENTS, 'layout')
  const rl = (n: string) => readFileSync(join(L, n), 'utf8')
  const appLayoutCss = rl('app-layout.css')
  const navItemCss = rl('nav-item-scoped.css')
  const accordionCss = rl('accordion-nav-scoped.css')
  const confirmCss = rl('confirm-content-scoped.css')
  const modalBoxCss = rl('modal-box-scoped.css')

  const loginCss = ['login-scoped.css', 'forgot-password-scoped.css', 'register-scoped.css'].map((n) =>
    readFileSync(join(COMPONENTS, 'login', n), 'utf8'),
  )
  const amapVue = readFileSync(join(COMPONENTS, 'amap', 'AmapWidget.vue'), 'utf8')
  const storageVue = readFileSync(join(COMPONENTS, 'storage', 'StorageConfigPanel.vue'), 'utf8')

  function knobVal(css: string, selector: string, prop: string): string {
    const rule = ruleBodies(css).find((b) => b.selector === selector)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    const line = rule!.body
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(prop + ':'))
    expect(line, `${selector} 未声明旋钮 ${prop}`).toBeTruthy()
    return line!.slice(prop.length + 1).trim()
  }

  it('AppLayout 外壳旋钮 = 改造前的内容内距/顶栏内距/栏圆角', () => {
    expect(knobVal(appLayoutCss, '.vcl-app-layout', '--vcl-app-content-pad')).toBe('var(--vcl-space-8px)')
    expect(knobVal(appLayoutCss, '.vcl-app-layout', '--vcl-app-topbar-pad-y')).toBe('var(--vcl-space-12px)')
    expect(knobVal(appLayoutCss, '.vcl-app-layout', '--vcl-app-topbar-pad-x')).toBe('var(--vcl-space-16px)')
    expect(knobVal(appLayoutCss, '.vcl-app-layout', '--vcl-app-bar-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(appLayoutCss, '.vcl-app-layout', '--vcl-app-bottombar-pad-y')).toBe('var(--vcl-space-8px)')
    expect(knobVal(appLayoutCss, '.vcl-content', 'padding')).toBe('var(--vcl-app-content-pad)')
  })

  it('NavItem 旋钮 = 改造前的圆角/内外距/L1 私有色', () => {
    expect(knobVal(navItemCss, '.nav-level', '--vcl-navitem-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(navItemCss, '.nav-level', '--vcl-navitem-pad-x')).toBe('var(--vcl-space-12px)')
    expect(knobVal(navItemCss, '.nav-level', '--vcl-navitem-pad-y')).toBe('var(--vcl-space-8px)')
    expect(knobVal(navItemCss, '.nav-level', '--vcl-navitem-gap')).toBe('var(--vcl-space-8px)')
    expect(knobVal(navItemCss, '.nav-level', '--vcl-nav-l1-color')).toBe('#dde0e8')
  })

  it('AccordionNav / Confirm / ModalBox 旋钮 = 改造前原值', () => {
    expect(knobVal(accordionCss, '.accordion-nav-wrap', '--vcl-accordion-nav-pad-y')).toBe('var(--vcl-space-8px)')
    expect(knobVal(accordionCss, '.accordion-nav-wrap', '--vcl-accordion-search-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(accordionCss, '.accordion-nav-wrap', '--vcl-accordion-leaf-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(confirmCss, '.confirm-body', '--vcl-confirm-gap')).toBe('var(--vcl-space-12px)')
    expect(knobVal(confirmCss, '.confirm-body', '--vcl-confirm-pad')).toBe('var(--vcl-space-16px)')
    expect(knobVal(confirmCss, '.confirm-body', '--vcl-confirm-btn-pad-x')).toBe('calc(22px * var(--vcl-scale))')
    expect(knobVal(modalBoxCss, '.detail-wrap', '--vcl-modalbox-detail-pad-y')).toBe('var(--vcl-space-10px)')
    expect(knobVal(modalBoxCss, '.select-wrap', '--vcl-modalbox-select-gap')).toBe('var(--vcl-space-4px)')
    expect(knobVal(modalBoxCss, '.select-wrap', '--vcl-modalbox-select-pad-y')).toBe('var(--vcl-space-12px)')
  })

  it('布局域交互控件有按下态', () => {
    expect(ruleBodies(navItemCss).some((b) => b.selector === '.nav-level:active:not(.active)')).toBe(true)
    expect(ruleBodies(accordionCss).some((b) => b.selector === '.nav-search-clear:active')).toBe(true)
    expect(ruleBodies(accordionCss).some((b) => b.selector === '.nav-leaf-root:active:not(.active)')).toBe(true)
  })

  it('登录三页旋钮一致：渐变中末段私有色 + 卡片圆角/最大宽 + 左右内距', () => {
    loginCss.forEach((css) => {
      expect(knobVal(css, '.login-page', '--vcl-login-grad-mid')).toBe('#3b56e0')
      expect(knobVal(css, '.login-page', '--vcl-login-grad-end')).toBe('#e54545')
      expect(knobVal(css, '.login-page', '--vcl-login-card-radius')).toBe('var(--vcl-radius-xl)')
      expect(knobVal(css, '.login-page', '--vcl-login-card-max-w')).toBe('calc(960px * var(--vcl-scale))')
      expect(knobVal(css, '.login-page', '--vcl-login-left-pad-y')).toBe('var(--vcl-space-40px)')
      expect(knobVal(css, '.login-page', '--vcl-login-left-pad-x')).toBe('calc(44px * var(--vcl-scale))')
      expect(knobVal(css, '.login-page', '--vcl-login-right-pad')).toBe('var(--vcl-space-40px)')
      expect(knobVal(css, '.login-page', '--vcl-login-shape')).toBe('rgba(255, 255, 255, 0.08)')
      expect(knobVal(css, '.login-page', '--vcl-login-glass')).toBe('rgba(255, 255, 255, 0.15)')
      expect(knobVal(css, '.login-page', '--vcl-login-hairline')).toBe('rgba(255, 255, 255, 0.2)')
    })
    // 消费点：卡片最大宽 / 左栏内距真的走旋钮
    expect(ruleBodies(loginCss[0]).find((b) => b.selector === '.login-container')!.body).toContain(
      'max-width: var(--login-max-width, var(--vcl-login-card-max-w))',
    )
    expect(ruleBodies(loginCss[0]).find((b) => b.selector === '.login-left')!.body).toContain(
      'padding: var(--vcl-login-left-pad-y) var(--vcl-login-left-pad-x)',
    )
  })

  it('AmapWidget / StorageConfigPanel 旋钮 = 改造前原值', () => {
    // .vue 的 <script>/<template> 里也有花括号，ruleBodies 会串味 —— 先只取 <style> 内容
    const styleOf = (src: string): string => {
      const open = src.indexOf('<style')
      const gt = src.indexOf('>', open)
      const close = src.indexOf('</style>', gt)
      return src.slice(gt + 1, close)
    }
    const amapCss = styleOf(amapVue)
    const storageCss = styleOf(storageVue)
    expect(knobVal(amapCss, '.amap-widget', '--vcl-amap-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(amapCss, '.amap-widget', '--vcl-amap-min-h')).toBe('calc(300px * var(--vcl-scale))')
    expect(knobVal(amapCss, '.amap-widget', 'min-height')).toBe('var(--vcl-amap-min-h)')
    expect(knobVal(storageCss, '.scp-panel', '--vcl-storage-gap')).toBe('var(--vcl-space-8px)')
    expect(knobVal(storageCss, '.scp-panel', '--vcl-storage-pad')).toBe('var(--vcl-space-16px)')
    expect(knobVal(storageCss, '.scp-panel', '--vcl-storage-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(storageCss, '.scp-panel', '--vcl-storage-label-w')).toBe('calc(88px * var(--vcl-scale))')
    expect(knobVal(storageCss, '.scp-panel', '--vcl-storage-input-min-w')).toBe('calc(200px * var(--vcl-scale))')
  })
})

// ── 路线规划域 L4 旋钮（§6）─────────────────────────────────────────────────
describe('路线规划域 L4 旋钮（§6）', () => {
  const R = join(COMPONENTS, 'route-planner')
  const read = (n: string) => readFileSync(join(R, n), 'utf8')
  const routeMapCss = read('route-map-scoped.css')
  const routeResultCss = read('route-result.css')
  const storeFormCss = read('store-form-modal-scoped.css')
  const storePanelCss = read('store-panel-scoped.css')
  const importVue = read('ImportProgress.vue')

  const styleOf = (src: string): string => {
    const open = src.indexOf('<style')
    const gt = src.indexOf('>', open)
    const close = src.indexOf('</style>', gt)
    return src.slice(gt + 1, close)
  }

  function knobVal(css: string, selector: string, prop: string): string {
    const rule = ruleBodies(css).find((b) => b.selector === selector)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    const line = rule!.body
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(prop + ':'))
    expect(line, `${selector} 未声明旋钮 ${prop}`).toBeTruthy()
    return line!.slice(prop.length + 1).trim()
  }

  it('RouteMap 旋钮 = 改造前的 28 加载圈 / 220 图例 / 10 色块 / 私有遮罩色', () => {
    expect(knobVal(routeMapCss, '.route-map', '--vcl-routemap-spinner-size')).toBe('calc(28px * var(--vcl-scale))')
    expect(knobVal(routeMapCss, '.route-map', '--vcl-routemap-legend-max-w')).toBe('calc(220px * var(--vcl-scale))')
    expect(knobVal(routeMapCss, '.route-map', '--vcl-routemap-legend-dot')).toBe('calc(10px * var(--vcl-scale))')
    expect(knobVal(routeMapCss, '.route-map', '--vcl-routemap-empty-surface')).toBe('rgba(248, 250, 252, 0.9)')
    expect(knobVal(routeMapCss, '.spinner', 'width')).toBe('var(--vcl-routemap-spinner-size)')
  })

  it('RouteResult 旋钮 = 改造前的 32 加载圈 / 4 提示间距', () => {
    expect(knobVal(routeResultCss, '.route-result', '--vcl-routeresult-spinner-size')).toBe('calc(32px * var(--vcl-scale))')
    expect(knobVal(routeResultCss, '.route-result', '--vcl-routeresult-hint-gap')).toBe('var(--vcl-space-4px)')
    expect(knobVal(routeResultCss, '.spinner', 'width')).toBe('var(--vcl-routeresult-spinner-size)')
  })

  it('StoreForm / StorePanel / ImportProgress 旋钮 = 改造前原值', () => {
    expect(knobVal(storeFormCss, '.store-form', '--vcl-storeform-pad')).toBe('var(--vcl-space-20px)')
    expect(knobVal(storeFormCss, '.store-form', '--vcl-storeform-row-gap')).toBe('var(--vcl-space-12px)')
    expect(knobVal(storeFormCss, '.store-form', '--vcl-storeform-input-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(storeFormCss, '.store-form', '--vcl-storeform-btn-pad-x')).toBe('var(--vcl-space-20px)')
    expect(knobVal(storePanelCss, '.store-panel', '--vcl-storepanel-actions-pad')).toBe('var(--vcl-space-12px)')
    expect(knobVal(storePanelCss, '.store-panel', '--vcl-storepanel-add-pad-x')).toBe('var(--vcl-space-14px)')
    const importCss = styleOf(importVue)
    expect(knobVal(importCss, '.import-progress', '--vcl-import-progress-pad')).toBe('var(--vcl-space-12px)')
    expect(knobVal(importCss, '.import-progress', '--vcl-import-progress-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(importCss, '.import-progress', '--vcl-import-progress-bar-h')).toBe('calc(6px * var(--vcl-scale))')
    expect(knobVal(importCss, '.import-progress', '--vcl-import-progress-bar-radius')).toBe(
      'calc(3px * var(--vcl-scale))',
    )
    expect(knobVal(importCss, '.progress-bar', 'height')).toBe('var(--vcl-import-progress-bar-h)')
  })

  it('路线规划域交互控件有按下态', () => {
    expect(ruleBodies(routeMapCss).some((b) => b.selector === '.map-retry-btn:active')).toBe(true)
    expect(ruleBodies(storeFormCss).some((b) => b.selector === '.btn-save:active')).toBe(true)
    // 组合选择器分开断言（不用多行字符串字面量，避免转义问题）
    const panelSelectors = ruleBodies(storePanelCss).map((b) => b.selector)
    expect(panelSelectors.some((s) => s.includes('.btn-add:active'))).toBe(true)
    expect(panelSelectors.some((s) => s.includes('.btn-icon:active'))).toBe(true)
    expect(panelSelectors.some((s) => s === '.btn-batch-danger:active')).toBe(true)
  })
})

// ── 数据域 L4 旋钮（§6）─────────────────────────────────────────────────────
// 本域无 regex 依赖（避免反斜杠转义），用 ruleBodies + 字符串切分取声明值；
// .vue 先抽 <style> 再解析（script/template 的花括号会让 ruleBodies 串味）。
// 锁的是「旋钮默认值 = 改造前规则里那个字面量」，并各取一处消费点。
describe('数据域 L4 旋钮（§6）', () => {
  const D = join(COMPONENTS, 'data')
  const read = (name: string) => readFileSync(join(D, name), 'utf8')

  const styleOf = (src: string): string => {
    const open = src.indexOf('<style')
    const gt = src.indexOf('>', open)
    const close = src.indexOf('</style>', gt)
    return src.slice(gt + 1, close)
  }

  const avatarCss = styleOf(read('Avatar.vue'))
  const dividerCss = styleOf(read('Divider.vue'))
  const emptyCss = styleOf(read('Empty.vue'))
  const imageCss = styleOf(read('Image.vue'))
  const cardCss = read('card-scoped.css')
  const carouselCss = read('carousel-scoped.css')
  const collapseCss = read('collapse-scoped.css')
  const globalCss = read('composables/data-table-global.css')
  const tableCss = read('composables/data-table-scoped.css')
  const toolbarCss = read('composables/data-table-toolbar.css')
  const paginationCss = read('data-table-pagination-scoped.css')
  const previewCss = read('image-preview.css')
  const progressCss = read('progress-bar-scoped.css')
  const skeletonCss = read('skeleton-scoped.css')
  const toggleCss = read('toggle-list-scoped.css')
  const treeCss = read('tree-scoped.css')

  /** 取某规则体里 prop 的声明值（单行值） */
  function knobVal(css: string, selector: string, prop: string): string {
    const rule = ruleBodies(css).find((b) => b.selector === selector)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    const line = rule!.body
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(prop + ':'))
    expect(line, `${selector} 未声明旋钮 ${prop}`).toBeTruthy()
    return line!.slice(prop.length + 1).trim()
  }

  /** 某规则体原文（已剥注释），用于断言消费点 */
  function bodyOf(css: string, selector: string): string {
    const rule = ruleBodies(css).find((b) => b.selector === selector)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    return rule!.body
  }

  it('Avatar 尺寸/圆角旋钮 = 改造前的 40px / 圆形', () => {
    expect(knobVal(avatarCss, '.avatar', '--vcl-avatar-width')).toBe('calc(40px * var(--vcl-scale))')
    expect(knobVal(avatarCss, '.avatar', '--vcl-avatar-height')).toBe('calc(40px * var(--vcl-scale))')
    expect(knobVal(avatarCss, '.avatar', '--vcl-avatar-radius')).toBe('var(--vcl-radius-circle)')
    expect(bodyOf(avatarCss, '.avatar')).toContain('width: var(--vcl-avatar-width)')
    expect(bodyOf(avatarCss, '.avatar')).toContain('border-radius: var(--vcl-avatar-radius)')
    // 档位覆盖值仍是改造前的 32 / 56 / 72
    expect(knobVal(avatarCss, '.avatar.size-sm', '--vcl-avatar-width')).toBe('calc(32px * var(--vcl-scale))')
    expect(knobVal(avatarCss, '.avatar.size-lg', '--vcl-avatar-height')).toBe('calc(56px * var(--vcl-scale))')
    expect(knobVal(avatarCss, '.avatar.size-xl', '--vcl-avatar-width')).toBe('calc(72px * var(--vcl-scale))')
  })

  it('Divider 横向旋钮 = 改造前的 1px 线 / 16px 横距 / 15 字号', () => {
    expect(knobVal(dividerCss, '.divider-h', '--vcl-divider-border-w')).toBe('var(--vcl-border-w)')
    expect(knobVal(dividerCss, '.divider-h', '--vcl-divider-text-pad-x')).toBe('var(--vcl-space-16px)')
    expect(knobVal(dividerCss, '.divider-h', '--vcl-divider-text-font-size')).toBe('var(--vcl-font-15)')
    expect(bodyOf(dividerCss, '.divider-h')).toContain('border-top: var(--vcl-divider-border-w) solid')
    expect(bodyOf(dividerCss, '.divider-text')).toContain('padding: 0 var(--vcl-divider-text-pad-x)')
    expect(bodyOf(dividerCss, '.divider-text')).toContain('font-size: var(--vcl-divider-text-font-size)')
  })

  it('Divider 竖向旋钮 = 改造前的 16px 最小高 / 1px 宽', () => {
    expect(knobVal(dividerCss, '.divider-v', '--vcl-divider-border-w')).toBe('var(--vcl-border-w)')
    expect(knobVal(dividerCss, '.divider-v', '--vcl-divider-min-height')).toBe('calc(16px * var(--vcl-scale))')
    expect(knobVal(dividerCss, '.divider-v', '--vcl-divider-width')).toBe('1px')
    expect(bodyOf(dividerCss, '.divider-v')).toContain('width: var(--vcl-divider-width)')
    expect(bodyOf(dividerCss, '.divider-v')).toContain('min-height: var(--vcl-divider-min-height)')
  })

  it('Empty 旋钮 = 改造前的 48×24 内距 / 8 间距 / clamp 最小高', () => {
    expect(knobVal(emptyCss, '.empty', '--vcl-empty-pad')).toBe('var(--vcl-space-48px) var(--vcl-space-24px)')
    expect(knobVal(emptyCss, '.empty', '--vcl-empty-gap')).toBe('var(--vcl-space-8px)')
    expect(knobVal(emptyCss, '.empty', '--vcl-empty-min-height')).toBe(
      'clamp(120px * var(--vcl-scale), 20vh, 200px * var(--vcl-scale))',
    )
    expect(bodyOf(emptyCss, '.empty')).toContain('padding: var(--vcl-empty-pad)')
    expect(bodyOf(emptyCss, '.empty')).toContain('gap: var(--vcl-empty-gap)')
    expect(bodyOf(emptyCss, '.empty')).toContain('min-height: var(--vcl-empty-min-height)')
  })

  it('Image 旋钮 = 改造前的 4 间距 / 14 字号 / 100% 最大宽', () => {
    expect(knobVal(imageCss, '.v-image', '--vcl-image-gap')).toBe('var(--vcl-space-4px)')
    expect(knobVal(imageCss, '.v-image', '--vcl-image-font-size')).toBe('var(--vcl-font-14)')
    expect(knobVal(imageCss, '.v-image', '--vcl-image-max-width')).toBe('100%')
    expect(bodyOf(imageCss, '.v-image')).toContain('max-width: var(--vcl-image-max-width)')
    // 占位/错误态是组合选择器，用 includes 找规则，不做正则
    const placeholder = ruleBodies(imageCss).find((b) => b.selector.includes('.v-image-placeholder'))
    expect(placeholder, '找不到 .v-image-placeholder 规则').toBeTruthy()
    expect(placeholder!.body).toContain('gap: var(--vcl-image-gap)')
    expect(bodyOf(imageCss, '.v-image-text')).toContain('font-size: var(--vcl-image-font-size)')
  })

  it('Image 可点按下态存在（比悬停再压一档）', () => {
    expect(bodyOf(imageCss, '.v-image.clickable:active')).toContain('opacity: 0.8')
  })

  it('Card 统计/网格卡旋钮 = 改造前原值，统计卡有按下态', () => {
    expect(knobVal(cardCss, '.stat-card', '--vcl-statcard-gap')).toBe('var(--vcl-space-16px)')
    expect(knobVal(cardCss, '.stat-card', '--vcl-statcard-pad')).toBe('var(--vcl-space-20px)')
    expect(knobVal(cardCss, '.stat-card', '--vcl-statcard-radius')).toBe('var(--vcl-radius-lg)')
    expect(bodyOf(cardCss, '.stat-card')).toContain('gap: var(--vcl-statcard-gap)')
    expect(bodyOf(cardCss, '.stat-card')).toContain('border-radius: var(--vcl-statcard-radius)')
    expect(knobVal(cardCss, '.grid-card', '--vcl-card-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobVal(cardCss, '.grid-card', '--vcl-card-pad-x')).toBe('var(--vcl-space-16px)')
    expect(knobVal(cardCss, '.grid-card', '--vcl-card-pad-y')).toBe('var(--vcl-space-14px)')
    expect(bodyOf(cardCss, '.grid-card')).toContain('border-radius: var(--vcl-card-radius)')
    expect(bodyOf(cardCss, '.grid-header')).toContain('padding: var(--vcl-card-pad-y) var(--vcl-card-pad-x)')
    expect(ruleBodies(cardCss).some((b) => b.selector === '.stat-card:active')).toBe(true)
  })

  it('Carousel 旋钮 = 改造前的圆角 / 28 箭头 / 6 圆点，且有按下态', () => {
    expect(knobVal(carouselCss, '.carousel', '--vcl-carousel-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(carouselCss, '.carousel', '--vcl-carousel-arrow-width')).toBe('calc(28px * var(--vcl-scale))')
    expect(knobVal(carouselCss, '.carousel', '--vcl-carousel-arrow-height')).toBe('calc(28px * var(--vcl-scale))')
    expect(knobVal(carouselCss, '.carousel', '--vcl-carousel-indicator-size')).toBe('calc(6px * var(--vcl-scale))')
    expect(bodyOf(carouselCss, '.carousel')).toContain('border-radius: var(--vcl-carousel-radius)')
    expect(bodyOf(carouselCss, '.carousel-arrow')).toContain('width: var(--vcl-carousel-arrow-width)')
    expect(bodyOf(carouselCss, '.carousel-dot::before')).toContain('width: var(--vcl-carousel-indicator-size)')
    expect(ruleBodies(carouselCss).some((b) => b.selector === '.carousel-arrow:active:not(:disabled)')).toBe(true)
  })

  it('Collapse 旋钮 = 改造前的圆角 / 16×12 内距，有按下态', () => {
    expect(knobVal(collapseCss, '.collapse', '--vcl-collapse-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(collapseCss, '.collapse', '--vcl-collapse-pad-x')).toBe('var(--vcl-space-16px)')
    expect(knobVal(collapseCss, '.collapse', '--vcl-collapse-pad-y')).toBe('var(--vcl-space-12px)')
    expect(bodyOf(collapseCss, '.collapse')).toContain('border-radius: var(--vcl-collapse-radius)')
    expect(bodyOf(collapseCss, '.collapse-trigger')).toContain(
      'padding: var(--vcl-collapse-pad-y) var(--vcl-collapse-pad-x)',
    )
    expect(ruleBodies(collapseCss).some((b) => b.selector === '.collapse-trigger:active:not(:disabled)')).toBe(true)
  })

  it('DataTable 外框/单元格旋钮 = 改造前的 surface / 12 圆角 / 10·8·10 内距', () => {
    expect(knobVal(tableCss, '.table-wrap', '--vcl-dt-surface')).toBe('var(--vcl-color-surface)')
    expect(knobVal(tableCss, '.table-wrap', '--vcl-dt-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobVal(tableCss, '.table-wrap', '--vcl-dt-shadow')).toBe('var(--vcl-shadow-sm)')
    expect(knobVal(tableCss, '.table-wrap', '--vcl-dt-header-pad-y')).toBe('var(--vcl-space-10px)')
    expect(knobVal(tableCss, '.table-wrap', '--vcl-dt-cell-pad-y')).toBe('var(--vcl-space-8px)')
    expect(knobVal(tableCss, '.table-wrap', '--vcl-dt-cell-pad-x')).toBe('var(--vcl-space-10px)')
    expect(bodyOf(tableCss, '.table-wrap')).toContain('background: var(--vcl-dt-surface)')
    expect(bodyOf(tableCss, '.table-wrap')).toContain('border-radius: var(--vcl-dt-radius)')
    expect(bodyOf(tableCss, 'thead th')).toContain('padding: var(--vcl-dt-header-pad-y) var(--vcl-dt-cell-pad-x)')
    expect(bodyOf(tableCss, 'tbody td')).toContain('padding: var(--vcl-dt-cell-pad-y) var(--vcl-dt-cell-pad-x)')
  })

  it('DataTable 弹层旋钮（备注/选项下拉）= 改造前原值', () => {
    expect(knobVal(tableCss, '.dt-note-editor', '--vcl-dt-note-editor-width')).toBe(
      'min(360px * var(--vcl-scale), 90vw)',
    )
    expect(knobVal(tableCss, '.dt-note-editor', '--vcl-dt-note-editor-pad')).toBe('var(--vcl-space-16px)')
    expect(knobVal(tableCss, '.dt-note-editor', '--vcl-dt-note-editor-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(tableCss, '.dt-note-editor', '--vcl-dt-note-editor-gap')).toBe('var(--vcl-space-12px)')
    expect(bodyOf(tableCss, '.dt-note-editor')).toContain('width: var(--vcl-dt-note-editor-width)')
    expect(bodyOf(tableCss, '.dt-note-editor')).toContain('padding: var(--vcl-dt-note-editor-pad)')
    expect(knobVal(tableCss, '.opt-drop-panel', '--vcl-dt-optdrop-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(tableCss, '.opt-drop-panel', '--vcl-dt-optdrop-item-pad-y')).toBe('calc(7px * var(--vcl-scale))')
    expect(knobVal(tableCss, '.opt-drop-panel', '--vcl-dt-optdrop-item-pad-x')).toBe('var(--vcl-space-12px)')
    expect(bodyOf(tableCss, '.opt-drop-item')).toContain(
      'padding: var(--vcl-dt-optdrop-item-pad-y) var(--vcl-dt-optdrop-item-pad-x)',
    )
  })

  it('DataTable 筛选/右键/列设置旋钮 = 改造前原值，均有按下态', () => {
    expect(knobVal(globalCss, '.dt-filter-dropdown', '--vcl-dt-filter-surface')).toBe('var(--vcl-color-surface)')
    expect(knobVal(globalCss, '.dt-filter-dropdown', '--vcl-dt-filter-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(globalCss, '.dt-filter-dropdown', '--vcl-dt-filter-shadow')).toBe('var(--vcl-shadow-lg)')
    expect(bodyOf(globalCss, '.dt-filter-dropdown')).toContain('background: var(--vcl-dt-filter-surface)')
    expect(knobVal(globalCss, '.dt-context-menu', '--vcl-dt-context-min-w')).toBe('calc(120px * var(--vcl-scale))')
    expect(knobVal(globalCss, '.dt-context-menu', '--vcl-dt-context-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(globalCss, '.dt-context-menu', '--vcl-dt-context-item-pad-y')).toBe('var(--vcl-space-8px)')
    expect(knobVal(globalCss, '.dt-context-menu', '--vcl-dt-context-item-pad-x')).toBe('var(--vcl-space-16px)')
    expect(bodyOf(globalCss, '.dt-context-item')).toContain(
      'padding: var(--vcl-dt-context-item-pad-y) var(--vcl-dt-context-item-pad-x)',
    )
    expect(knobVal(globalCss, '.dt-col-settings', '--vcl-dt-colsettings-width')).toBe(
      'min(480px * var(--vcl-scale), 96vw)',
    )
    expect(knobVal(globalCss, '.dt-col-settings', '--vcl-dt-colsettings-pad')).toBe('var(--vcl-space-10px)')
    expect(knobVal(globalCss, '.dt-col-settings', '--vcl-dt-colsettings-gap')).toBe('var(--vcl-space-6px)')
    expect(knobVal(globalCss, '.dt-col-settings', '--vcl-dt-colsettings-radius')).toBe('var(--vcl-radius-md)')
    expect(bodyOf(globalCss, '.dt-col-settings')).toContain('width: var(--vcl-dt-colsettings-width)')
    const globalSelectors = ruleBodies(globalCss).map((b) => b.selector)
    expect(globalSelectors).toContain('.dt-filter-option-sort-btn:active')
    expect(globalSelectors).toContain('.dt-filter-option:active')
    expect(globalSelectors).toContain('.dt-filter-btn-apply:active')
    expect(globalSelectors).toContain('.dt-context-item:active:not(.disabled)')
    expect(globalSelectors).toContain('.dt-col-quick-actions button:active:not(:disabled)')
  })

  it('DataTable 工具栏旋钮 = 改造前的 40 高 / 12×14 内距 / 24 按钮', () => {
    expect(knobVal(toolbarCss, '.table-top-bar', '--vcl-dt-toolbar-min-h')).toBe('calc(40px * var(--vcl-scale))')
    expect(knobVal(toolbarCss, '.table-top-bar', '--vcl-dt-toolbar-pad-y')).toBe('var(--vcl-space-12px)')
    expect(knobVal(toolbarCss, '.table-top-bar', '--vcl-dt-toolbar-pad-x')).toBe('var(--vcl-space-14px)')
    expect(knobVal(toolbarCss, '.table-top-bar', '--vcl-dt-toolbar-gap')).toBe('var(--vcl-space-8px)')
    expect(knobVal(toolbarCss, '.table-top-bar', '--vcl-dt-toolbar-btn-h')).toBe('calc(24px * var(--vcl-scale))')
    expect(bodyOf(toolbarCss, '.table-toolbar')).toContain(
      'padding: var(--vcl-dt-toolbar-pad-y) var(--vcl-dt-toolbar-pad-x)',
    )
    expect(bodyOf(toolbarCss, '.table-toolbar')).toContain('min-height: var(--vcl-dt-toolbar-min-h)')
    const toolbarSelectors = ruleBodies(toolbarCss).map((b) => b.selector)
    expect(toolbarSelectors).toContain('.filter-chip-close:active')
    expect(toolbarSelectors).toContain('.toolbar-clear:active')
    expect(toolbarSelectors).toContain('.toolbar-export-btn:active:not(:disabled)')
  })

  it('DataTable 分页旋钮 = 改造前的 8×12 内距 / 28 按钮，有按下态', () => {
    expect(knobVal(paginationCss, '.table-pagination', '--vcl-dt-pagination-pad-y')).toBe('var(--vcl-space-8px)')
    expect(knobVal(paginationCss, '.table-pagination', '--vcl-dt-pagination-pad-x')).toBe('var(--vcl-space-12px)')
    expect(knobVal(paginationCss, '.table-pagination', '--vcl-dt-pagination-gap')).toBe('var(--vcl-space-4px)')
    expect(knobVal(paginationCss, '.table-pagination', '--vcl-dt-pagination-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobVal(paginationCss, '.table-pagination', '--vcl-dt-pagination-btn-h')).toBe(
      'calc(28px * var(--vcl-scale))',
    )
    expect(bodyOf(paginationCss, '.table-pagination')).toContain(
      'padding: var(--vcl-dt-pagination-pad-y) var(--vcl-dt-pagination-pad-x)',
    )
    expect(ruleBodies(paginationCss).some((b) => b.selector === '.page-btn:active:not(:disabled):not(.active)')).toBe(
      true,
    )
  })

  it('DataTable 交互控件有按下态（筛选图标/行操作/单元格展开/图片/行）', () => {
    const selectors = ruleBodies(tableCss).map((b) => b.selector)
    expect(selectors).toContain('.th-filter-icon:active')
    expect(selectors).toContain('.row-action-btn:active:not(:disabled)')
    expect(selectors).toContain('.cell-expand-icon:active')
    expect(selectors).toContain('.cell-image:active')
    expect(selectors).toContain('.opt-drop-item:active')
    expect(selectors).toContain('.data-table.hoverable tbody tr:active td:not(.cell-editing)')
  })

  it('ImagePreview 旋钮 = 改造前的 clamp 尺寸与深色私有色', () => {
    expect(knobVal(previewCss, '.ip-backdrop', '--vcl-ipreview-width')).toBe(
      'clamp(360px * var(--vcl-scale), 92cqw, 1400px)',
    )
    expect(knobVal(previewCss, '.ip-backdrop', '--vcl-ipreview-height')).toBe(
      'clamp(280px * var(--vcl-scale), 90vh, 95vh)',
    )
    expect(knobVal(previewCss, '.ip-backdrop', '--vcl-ipreview-radius')).toBe(
      'clamp(var(--vcl-radius-md), 1.2cqw, 14px * var(--vcl-scale))',
    )
    expect(knobVal(previewCss, '.ip-backdrop', '--vcl-ipreview-header-height')).toBe(
      'max(var(--vcl-ctrl-height), var(--vcl-touch-target))',
    )
    expect(knobVal(previewCss, '.ip-backdrop', '--vcl-ipreview-toolbar-height')).toBe(
      'clamp(44px * var(--vcl-scale), 7cqw, 56px * var(--vcl-scale))',
    )
    expect(knobVal(previewCss, '.ip-backdrop', '--vcl-ipreview-scrim')).toBe('rgba(0, 0, 0, 0.55)')
    expect(knobVal(previewCss, '.ip-backdrop', '--vcl-ipreview-surface')).toBe('rgba(20, 20, 22, 0.96)')
    expect(knobVal(previewCss, '.ip-backdrop', '--vcl-ipreview-hairline')).toBe('rgba(255, 255, 255, 0.06)')
    expect(bodyOf(previewCss, '.ip-overlay')).toContain('width: var(--vcl-ipreview-width)')
    expect(bodyOf(previewCss, '.ip-overlay')).toContain('border-radius: var(--vcl-ipreview-radius)')
    expect(bodyOf(previewCss, '.ip-header')).toContain('min-height: var(--vcl-ipreview-header-height)')
    expect(bodyOf(previewCss, '.ip-toolbar')).toContain('height: var(--vcl-ipreview-toolbar-height)')
  })

  it('ImagePreview 深色浮层按钮有按下态', () => {
    const selectors = ruleBodies(previewCss).map((b) => b.selector)
    expect(selectors).toContain('.ip-hdr-btn:active')
    expect(selectors).toContain('.ip-close:active')
    expect(selectors).toContain('.ip-color-dot:active')
    expect(selectors).toContain('.ip-arrow:active:not(:disabled)')
    expect(selectors).toContain('.ip-thumb:active')
    expect(selectors).toContain('.ip-toolbar > button:active')
  })

  it('ProgressBar 旋钮 = 改造前的 8 间距 / 药丸圆角 / 14 拇指', () => {
    expect(knobVal(progressCss, '.progress-wrap', '--vcl-progress-gap')).toBe('var(--vcl-space-8px)')
    expect(knobVal(progressCss, '.progress-wrap', '--vcl-progress-radius')).toBe('calc(100px * var(--vcl-scale))')
    expect(knobVal(progressCss, '.progress-wrap', '--vcl-progress-text-min-width')).toBe(
      'calc(40px * var(--vcl-scale))',
    )
    expect(bodyOf(progressCss, '.progress-track')).toContain('border-radius: var(--vcl-progress-radius)')
    expect(bodyOf(progressCss, '.progress-text')).toContain('min-width: var(--vcl-progress-text-min-width)')
    expect(knobVal(progressCss, '.progress-slider', '--vcl-progress-indicator-size')).toBe(
      'calc(14px * var(--vcl-scale))',
    )
    expect(knobVal(progressCss, '.progress-slider', '--vcl-progress-track-height')).toBe('calc(6px * var(--vcl-scale))')
    expect(knobVal(progressCss, '.progress-slider', '--vcl-progress-slider-gap')).toBe('var(--vcl-space-12px)')
    expect(bodyOf(progressCss, '.progress-slider')).toContain('--thumb-size: var(--vcl-progress-indicator-size)')
  })

  it('Skeleton 旋钮 = 改造前的 14/12 间距 / 14/16 行高 / 40 头像', () => {
    expect(knobVal(skeletonCss, '.skel', '--vcl-skel-gap')).toBe('var(--vcl-space-14px)')
    expect(knobVal(skeletonCss, '.skel', '--vcl-skel-body-gap')).toBe('var(--vcl-space-12px)')
    expect(knobVal(skeletonCss, '.skel', '--vcl-skel-line-height')).toBe('calc(14px * var(--vcl-scale))')
    expect(knobVal(skeletonCss, '.skel', '--vcl-skel-title-height')).toBe('calc(16px * var(--vcl-scale))')
    expect(knobVal(skeletonCss, '.skel', '--vcl-skel-avatar-width')).toBe('calc(40px * var(--vcl-scale))')
    expect(knobVal(skeletonCss, '.skel', '--vcl-skel-avatar-height')).toBe('calc(40px * var(--vcl-scale))')
    expect(bodyOf(skeletonCss, '.skel-line')).toContain('height: var(--vcl-skel-line-height)')
    expect(bodyOf(skeletonCss, '.skel-avatar')).toContain('width: var(--vcl-skel-avatar-width)')
    expect(knobVal(skeletonCss, '.skel-avatar-lg', '--vcl-skel-avatar-width')).toBe('calc(56px * var(--vcl-scale))')
  })

  it('ToggleList 旋钮 = 改造前的 12 圆角 / 16×12 内距 / 12 间距，有按下态', () => {
    expect(knobVal(toggleCss, '.toggle-list', '--vcl-toggle-list-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobVal(toggleCss, '.toggle-list', '--vcl-toggle-list-pad-x')).toBe('var(--vcl-space-16px)')
    expect(knobVal(toggleCss, '.toggle-list', '--vcl-toggle-list-pad-y')).toBe('var(--vcl-space-12px)')
    expect(knobVal(toggleCss, '.toggle-list', '--vcl-toggle-list-gap')).toBe('var(--vcl-space-12px)')
    expect(bodyOf(toggleCss, '.toggle-list')).toContain('border-radius: var(--vcl-toggle-list-radius)')
    expect(bodyOf(toggleCss, '.list-item')).toContain(
      'padding: var(--vcl-toggle-list-pad-y) var(--vcl-toggle-list-pad-x)',
    )
    expect(ruleBodies(toggleCss).some((b) => b.selector === '.list-item:active')).toBe(true)
    expect(ruleBodies(toggleCss).some((b) => b.selector === '.item-action-btn:active:not(:disabled)')).toBe(true)
  })

  it('Tree 节点旋钮 = 改造前的 8×4 内距 / 4 间距 / 34 行高，有按下态', () => {
    expect(knobVal(treeCss, '.tree', '--vcl-tree-node-pad-x')).toBe('var(--vcl-space-8px)')
    expect(knobVal(treeCss, '.tree', '--vcl-tree-node-pad-y')).toBe('var(--vcl-space-4px)')
    expect(knobVal(treeCss, '.tree', '--vcl-tree-node-gap')).toBe('var(--vcl-space-4px)')
    expect(knobVal(treeCss, '.tree', '--vcl-tree-node-min-height')).toBe('calc(34px * var(--vcl-scale))')
    expect(knobVal(treeCss, '.tree', '--vcl-tree-node-radius')).toBe('var(--vcl-radius-sm)')
    expect(bodyOf(treeCss, '.tree-node')).toContain(
      'padding: var(--vcl-tree-node-pad-y) var(--vcl-tree-node-pad-x)',
    )
    expect(bodyOf(treeCss, '.tree-node')).toContain('min-height: var(--vcl-tree-node-min-height)')
    expect(ruleBodies(treeCss).some((b) => b.selector === '.tree-node:active:not(.tree-node--disabled):not(.tree-node--selected)')).toBe(true)
  })
})

// ── form-builder 域 L4 旋钮（§6）───────────────────────────────────────────
// 本域无 regex 依赖（避免反斜杠转义），用 ruleBodies + 字符串切分取声明值。
describe('form-builder 域 L4 旋钮（§6）', () => {
  const FB = join(COMPONENTS, 'form-builder')
  const read = (rel: string) => readFileSync(join(FB, rel), 'utf8')

  const styleOf = (src: string): string => {
    // 跳过 <style src="..."></style> 这类外链块，取第一个含内容的 style 块
    let from = 0
    for (;;) {
      const open = src.indexOf('<style', from)
      expect(open, '找不到 <style> 块').toBeGreaterThanOrEqual(0)
      const gt = src.indexOf('>', open)
      const close = src.indexOf('</style>', gt)
      const inner = src.slice(gt + 1, close)
      if (inner.trim() !== '') return inner
      from = close + 1
    }
  }

  const fieldErrorCss = styleOf(read('FieldError.vue'))
  const builderCss = read('FormBuilder.css')
  const collectCss = read('FormCollect.css')
  const shareCss = styleOf(read('FormShareView.vue'))
  const reviewCss = styleOf(read('designer/FormReview.vue'))
  const outlineTreeCss = styleOf(read('designer/OutlineTree.vue'))
  const formsCss = read('designer/SavedFormsDrawer.css')
  const canvasCss = read('designer/designer-canvas.css')
  const containersCss = read('designer/designer-containers.css')
  const layoutCss = read('designer/designer-layout.css')
  const outlineCss = read('designer/designer-outline.css')
  const panelCss = read('designer/designer-panel.css')
  const propsCss = read('designer/designer-props.css')
  const propsExtrasCss = read('designer/designer-props-extras.css')
  const settingsCss = read('designer/designer-settings.css')
  const shellCss = read('designer/designer-shell.css')
  const stepsCss = read('designer/designer-steps.css')
  const rendererCss = read('form-renderer-scoped.css')
  const targetCss = read('form-target-collect-scoped.css')
  const navCss = read('lowcode/lowcode-nav-scoped.css')
  const richtextCss = read('renderer/renderer-richtext-scoped.css')
  const subformCss = read('renderer/renderer-subform-scoped.css')
  const rtToolbarCss = read('renderer/richtext-toolbar-scoped.css')
  const dispChartCss = styleOf(read('renderer/RendererDisplayChart.vue'))
  const dispChartTableCss = styleOf(read('renderer/RendererDisplayChartTable.vue'))
  const dispLoadingCss = styleOf(read('renderer/RendererDisplayLoading.vue'))
  const dispMapCss = styleOf(read('renderer/RendererDisplayMap.vue'))
  const dispResultCss = styleOf(read('renderer/RendererDisplayResult.vue'))
  const dispTableCss = styleOf(read('renderer/RendererDisplayTable.vue'))
  const dispToggleCss = styleOf(read('renderer/RendererToggleList.vue'))
  const addressCss = styleOf(read('renderer/RendererAddress.vue'))
  const idcardCss = styleOf(read('renderer/RendererIdcard.vue'))
  const matrixCss = styleOf(read('renderer/RendererMatrix.vue'))
  const serialCss = styleOf(read('renderer/RendererSerial.vue'))
  const signatureCss = styleOf(read('renderer/RendererSignature.vue'))

  /** 取某规则体里 prop 的声明值（单行值） */
  function knobVal(css: string, selector: string, prop: string): string {
    const rule = ruleBodies(css).find((b) => b.selector === selector)
    expect(rule, `找不到规则 ${selector}`).toBeTruthy()
    const line = rule!.body
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(prop + ':'))
    expect(line, `${selector} 未声明旋钮 ${prop}`).toBeTruthy()
    return line!.slice(prop.length + 1).trim()
  }

  /** 逗号分组/多行选择器：按片段包含找规则（精确命中优先），再取 prop 声明值 */
  function knobValIn(css: string, selectorPart: string, prop: string): string {
    const rule =
      ruleBodies(css).find((b) => b.selector === selectorPart) ??
      ruleBodies(css).find((b) => b.selector.includes(selectorPart))
    expect(rule, `找不到含 ${selectorPart} 的规则`).toBeTruthy()
    const line = rule!.body
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(prop + ':'))
    expect(line, `${selectorPart} 未声明旋钮 ${prop}`).toBeTruthy()
    return line!.slice(prop.length + 1).trim()
  }

  /** 按片段包含找规则体（精确命中优先），用于断言消费点 */
  function bodyOfIn(css: string, selectorPart: string): string {
    const rule =
      ruleBodies(css).find((b) => b.selector === selectorPart) ??
      ruleBodies(css).find((b) => b.selector.includes(selectorPart))
    expect(rule, `找不到含 ${selectorPart} 的规则`).toBeTruthy()
    return rule!.body
  }

  /** 按下态存在性（片段包含匹配，兼容逗号分组选择器） */
  function hasRule(css: string, selectorPart: string): boolean {
    return ruleBodies(css).some((b) => b.selector.includes(selectorPart))
  }

  it('FieldError 旋钮 = 改造前的 4 间距 / 0 2px 内距 / 12 字号 / 13 图标', () => {
    expect(knobVal(fieldErrorCss, '.fb-field-error', '--vcl-fielderror-gap')).toBe('var(--vcl-space-4px)')
    expect(knobVal(fieldErrorCss, '.fb-field-error', '--vcl-fielderror-pad')).toBe('0 var(--vcl-space-2px)')
    expect(knobVal(fieldErrorCss, '.fb-field-error', '--vcl-fielderror-font-size')).toBe('var(--vcl-font-12)')
    expect(knobVal(fieldErrorCss, '.fb-field-error', '--vcl-fielderror-indicator-size')).toBe(
      'calc(13px * var(--vcl-scale))',
    )
    expect(bodyOfIn(fieldErrorCss, '.fb-field-error')).toContain('gap: var(--vcl-fielderror-gap)')
    expect(bodyOfIn(fieldErrorCss, '.fb-field-error')).toContain('padding: var(--vcl-fielderror-pad)')
    expect(bodyOfIn(fieldErrorCss, '.fb-field-error')).toContain('font-size: var(--vcl-fielderror-font-size)')
    expect(bodyOfIn(fieldErrorCss, '.fb-error-icon')).toContain('width: var(--vcl-fielderror-indicator-size)')
    expect(bodyOfIn(fieldErrorCss, '.fb-error-icon')).toContain('height: var(--vcl-fielderror-indicator-size)')
  })

  it('FormBuilder 旋钮 = 改造前的 1080 上限 / 20 头部距 / 16 字段距 / 120 步骤宽 / 12 操作距', () => {
    expect(knobVal(builderCss, '.fb-builder', '--vcl-form-builder-max-width')).toBe('calc(1080px * var(--vcl-scale))')
    expect(knobVal(builderCss, '.fb-builder', '--vcl-form-builder-header-gap')).toBe('var(--vcl-space-20px)')
    expect(knobVal(builderCss, '.fb-builder', '--vcl-form-builder-gap')).toBe('var(--vcl-space-16px)')
    expect(knobVal(builderCss, '.fb-builder', '--vcl-form-builder-step-width')).toBe('calc(120px * var(--vcl-scale))')
    expect(knobVal(builderCss, '.fb-builder', '--vcl-form-builder-actions-gap')).toBe('var(--vcl-space-12px)')
    expect(knobVal(builderCss, '.fb-builder', '--vcl-form-builder-actions-pad-y')).toBe('var(--vcl-space-12px)')
    expect(bodyOfIn(builderCss, '.fb-builder')).toContain('max-width: var(--vcl-form-builder-max-width)')
    expect(bodyOfIn(builderCss, '.fb-header')).toContain('margin-bottom: var(--vcl-form-builder-header-gap)')
    expect(bodyOfIn(builderCss, '.fb-form')).toContain('gap: var(--vcl-form-builder-gap)')
    expect(bodyOfIn(builderCss, '.fb-fields')).toContain('gap: var(--vcl-form-builder-gap)')
    expect(bodyOfIn(builderCss, '.fb-step-indicator')).toContain('min-width: var(--vcl-form-builder-step-width)')
    expect(bodyOfIn(builderCss, '.fb-actions')).toContain('gap: var(--vcl-form-builder-actions-gap)')
    expect(bodyOfIn(builderCss, '.fb-actions')).toContain('padding-top: var(--vcl-form-builder-actions-pad-y)')
  })

  it('FormCollect 外框旋钮 = 改造前的 20 内距 / 12 圆角 / 1 描边，有一组按下态', () => {
    expect(knobVal(collectCss, '.ldc', '--vcl-ldc-pad')).toBe('var(--vcl-space-20px)')
    expect(knobVal(collectCss, '.ldc', '--vcl-ldc-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobVal(collectCss, '.ldc', '--vcl-ldc-border-w')).toBe('var(--vcl-border-w)')
    expect(knobVal(collectCss, '.ldc', '--vcl-ldc-border-color')).toBe('var(--vcl-color-border)')
    expect(bodyOfIn(collectCss, '.ldc')).toContain('padding: var(--vcl-ldc-pad)')
    expect(bodyOfIn(collectCss, '.ldc')).toContain('border-radius: var(--vcl-ldc-radius)')
    expect(hasRule(collectCss, '.ldc-danger-btn:active:not(:disabled)')).toBe(true)
    expect(hasRule(collectCss, '.ldc-del-btn:active:not(:disabled)')).toBe(true)
    expect(hasRule(collectCss, '.ldc-import-btn:active')).toBe(true)
    expect(hasRule(collectCss, '.ldc-page-btn:active:not(:disabled):not(.active)')).toBe(true)
  })

  it('FormShareView 旋钮 = 改造前的 1080 上限 / 24×16 内距 / 48 状态距 / 4 圆角', () => {
    expect(knobVal(shareCss, '.fsv', '--vcl-form-share-max-width')).toBe('calc(1080px * var(--vcl-scale))')
    expect(knobVal(shareCss, '.fsv', '--vcl-form-share-pad-y')).toBe('var(--vcl-space-24px)')
    expect(knobVal(shareCss, '.fsv', '--vcl-form-share-pad-x')).toBe('var(--vcl-space-16px)')
    expect(knobVal(shareCss, '.fsv', '--vcl-form-share-state-pad-y')).toBe('var(--vcl-space-48px)')
    expect(knobVal(shareCss, '.fsv', '--vcl-form-share-radius')).toBe('var(--vcl-radius-sm)')
    expect(bodyOfIn(shareCss, '.fsv')).toContain(
      'padding: var(--vcl-form-share-pad-y) var(--vcl-form-share-pad-x)',
    )
    expect(bodyOfIn(shareCss, '.fsv-state')).toContain('padding: var(--vcl-form-share-state-pad-y) 0')
    expect(bodyOfIn(shareCss, '.fsv-error')).toContain('border-radius: var(--vcl-form-share-radius)')
  })

  it('FormReview 旋钮 = 改造前的 200 最小高 / 40 状态距 / 16 字号', () => {
    expect(knobVal(reviewCss, '.frv', '--vcl-review-min-height')).toBe('calc(200px * var(--vcl-scale))')
    expect(knobVal(reviewCss, '.frv', '--vcl-review-state-pad-y')).toBe('var(--vcl-space-40px)')
    expect(knobVal(reviewCss, '.frv', '--vcl-review-font-size')).toBe('var(--vcl-font-16)')
    expect(bodyOfIn(reviewCss, '.frv')).toContain('min-height: var(--vcl-review-min-height)')
    expect(bodyOfIn(reviewCss, '.frv-state')).toContain('padding: var(--vcl-review-state-pad-y) 0')
    expect(bodyOfIn(reviewCss, '.frv-done')).toContain('font-size: var(--vcl-review-font-size)')
  })

  it('OutlineTree 展开钮有独立按下态（本域新增）', () => {
    expect(hasRule(outlineTreeCss, '.ldo-expand-toggle:active')).toBe(true)
  })

  it('SavedFormsDrawer 旋钮 = 改造前的 6 表格圆角 / 4 按钮距 / 3×10 内距 / 12 字号 / 4 圆角，有按下态', () => {
    expect(knobVal(formsCss, '.ld-forms', '--vcl-forms-table-radius')).toBe('calc(6px * var(--vcl-scale))')
    expect(knobVal(formsCss, '.ld-forms', '--vcl-forms-actions-gap')).toBe('var(--vcl-space-4px)')
    expect(knobVal(formsCss, '.ld-forms', '--vcl-forms-act-pad')).toBe(
      'calc(3px * var(--vcl-scale)) var(--vcl-space-10px)',
    )
    expect(knobVal(formsCss, '.ld-forms', '--vcl-forms-act-font-size')).toBe('var(--vcl-font-12)')
    expect(knobVal(formsCss, '.ld-forms', '--vcl-forms-act-radius')).toBe('var(--vcl-radius-xs)')
    expect(bodyOfIn(formsCss, '.ld-forms-table :deep(.dt-wrap)')).toContain(
      'border-radius: var(--vcl-forms-table-radius)',
    )
    expect(bodyOfIn(formsCss, '.ld-table-actions')).toContain('gap: var(--vcl-forms-actions-gap)')
    expect(bodyOfIn(formsCss, '.ld-table-act')).toContain('padding: var(--vcl-forms-act-pad)')
    expect(bodyOfIn(formsCss, '.ld-table-act')).toContain('border-radius: var(--vcl-forms-act-radius)')
    expect(bodyOfIn(formsCss, '.ld-table-act')).toContain('font-size: var(--vcl-forms-act-font-size)')
    expect(hasRule(formsCss, '.ld-form-link:active')).toBe(true)
    expect(hasRule(formsCss, '.ld-table-act:active')).toBe(true)
    expect(hasRule(formsCss, '.ld-share-copy:active')).toBe(true)
  })

  it('DesignerCanvas 画布旋钮 = 改造前的 24×20 内距 / 260 下限宽 / 620 字段宽', () => {
    expect(knobVal(canvasCss, '.ldc-canvas', '--vcl-canvas-pad')).toBe('var(--vcl-space-24px) var(--vcl-space-20px)')
    expect(knobVal(canvasCss, '.ldc-canvas', '--vcl-canvas-min-w')).toBe('calc(260px * var(--vcl-scale))')
    expect(knobVal(canvasCss, '.ldc-canvas', '--vcl-canvas-fields-max')).toBe('calc(620px * var(--vcl-scale))')
    expect(bodyOfIn(canvasCss, '.ldc-canvas')).toContain('min-width: var(--vcl-canvas-min-w)')
    expect(bodyOfIn(canvasCss, '.ldc-canvas')).toContain('padding: var(--vcl-canvas-pad)')
    expect(bodyOfIn(canvasCss, '.ldc-fields')).toContain('max-width: var(--vcl-canvas-fields-max)')
  })

  it('DesignerCanvas 卡片旋钮 = 改造前的 8/12/10 内距 / 40 最小高 / 30 操作钮 / 7 头距，有按下态', () => {
    expect(knobVal(canvasCss, '.ldc-card', '--vcl-dcard-body-pad')).toBe(
      'var(--vcl-space-8px) var(--vcl-space-12px) var(--vcl-space-10px)',
    )
    expect(knobVal(canvasCss, '.ldc-card', '--vcl-dcard-body-min-h')).toBe('calc(40px * var(--vcl-scale))')
    expect(knobVal(canvasCss, '.ldc-card', '--vcl-dcard-actions-size')).toBe('calc(30px * var(--vcl-scale))')
    expect(knobVal(canvasCss, '.ldc-card', '--vcl-dcard-head-gap')).toBe('calc(7px * var(--vcl-scale))')
    expect(bodyOfIn(canvasCss, '.ldc-card-head')).toContain('gap: var(--vcl-dcard-head-gap)')
    expect(bodyOfIn(canvasCss, '.ldc-card-actions button')).toContain('width: var(--vcl-dcard-actions-size)')
    expect(bodyOfIn(canvasCss, '.ldc-card-actions button')).toContain('height: var(--vcl-dcard-actions-size)')
    expect(bodyOfIn(canvasCss, '.ldc-card-body')).toContain('padding: var(--vcl-dcard-body-pad)')
    expect(bodyOfIn(canvasCss, '.ldc-card-body')).toContain('min-height: var(--vcl-dcard-body-min-h)')
    expect(hasRule(canvasCss, '.ldc-card:active:not(.selected):not(.dragging)')).toBe(true)
    expect(hasRule(canvasCss, '.ldc-card-actions button:active:not(:disabled)')).toBe(true)
    expect(hasRule(canvasCss, '.ldc-drag-handle:active')).toBe(true)
  })

  it('DesignerContainers 容器旋钮 = 改造前的 8 圆角 / 8×14 头内距 / 8 间距，有按下态', () => {
    expect(knobVal(containersCss, '.ldc-container', '--vcl-container-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(containersCss, '.ldc-container', '--vcl-container-head-pad')).toBe(
      'var(--vcl-space-8px) var(--vcl-space-14px)',
    )
    expect(knobVal(containersCss, '.ldc-container', '--vcl-container-gap')).toBe('var(--vcl-space-8px)')
    expect(bodyOfIn(containersCss, '.ldc-container-head')).toContain('gap: var(--vcl-container-gap)')
    expect(bodyOfIn(containersCss, '.ldc-container-head')).toContain('padding: var(--vcl-container-head-pad)')
    expect(bodyOfIn(containersCss, '.ldc-container-head')).toContain(
      'border-radius: var(--vcl-container-radius) var(--vcl-container-radius) 0',
    )
    expect(hasRule(containersCss, '.ldc-crumb-item:active')).toBe(true)
    expect(hasRule(containersCss, '.ldc-zoom button:active:not(:disabled)')).toBe(true)
    expect(hasRule(containersCss, '.ldc-container-actions button:active:not(:disabled)')).toBe(true)
    expect(hasRule(containersCss, '.ldc-container--card:active:not(.selected)')).toBe(true)
    expect(hasRule(containersCss, '.ldc-tab:active:not(.active)')).toBe(true)
    expect(hasRule(containersCss, '.ldc-collapse-head:active')).toBe(true)
    expect(hasRule(containersCss, '.ldc-step-btn:active:not(.active)')).toBe(true)
    expect(hasRule(containersCss, '.ldc-steps-nav button:active:not(:disabled)')).toBe(true)
  })

  it('DesignerLayout 三栏旋钮 = 改造前的 640 高 / 340 最小高', () => {
    expect(knobVal(layoutCss, '.ld-body', '--vcl-designer-body-height')).toBe('calc(640px * var(--vcl-scale))')
    expect(knobVal(layoutCss, '.ld-body', '--vcl-designer-body-min-h')).toBe('calc(340px * var(--vcl-scale))')
    expect(bodyOfIn(layoutCss, '.ld-body')).toContain('height: var(--vcl-designer-body-height)')
    expect(bodyOfIn(layoutCss, '.ld-body')).toContain('min-height: var(--vcl-designer-body-min-h)')
  })

  it('DesignerOutline 面板旋钮 = 改造前的 190 宽 / 4 圆角 / 4×8 内距 / 4 间距，有按下态', () => {
    expect(knobVal(outlineCss, '.ldo-panel', '--vcl-outline-width')).toBe('calc(190px * var(--vcl-scale))')
    expect(knobVal(outlineCss, '.ldo-panel', '--vcl-outline-radius')).toBe('var(--vcl-radius-sm)')
    expect(knobVal(outlineCss, '.ldo-panel', '--vcl-outline-row-pad-y')).toBe('var(--vcl-space-4px)')
    expect(knobVal(outlineCss, '.ldo-panel', '--vcl-outline-row-pad-x')).toBe('var(--vcl-space-8px)')
    expect(knobVal(outlineCss, '.ldo-panel', '--vcl-outline-gap')).toBe('var(--vcl-space-4px)')
    expect(bodyOfIn(outlineCss, '.ldo-panel')).toContain('width: var(--vcl-outline-width)')
    expect(bodyOfIn(outlineCss, '.ldo-node')).toContain(
      'padding: var(--vcl-outline-row-pad-y) var(--vcl-outline-row-pad-x)',
    )
    expect(bodyOfIn(outlineCss, '.ldo-node')).toContain('gap: var(--vcl-outline-gap)')
    expect(bodyOfIn(outlineCss, '.ldo-node')).toContain('border-radius: var(--vcl-outline-radius)')
    expect(hasRule(outlineCss, '.ldo-del-btn:active')).toBe(true)
  })

  it('DesignerPanel 组件面板旋钮 = 改造前的 10×8 内距 / 1 分隔线 / 7×10 项内距 / 4 圆角 / 24 图标，有按下态', () => {
    expect(knobVal(panelCss, '.ldp-panel', '--vcl-palette-pad')).toBe('var(--vcl-space-10px) var(--vcl-space-8px)')
    expect(knobVal(panelCss, '.ldp-panel', '--vcl-palette-border-w')).toBe('var(--vcl-border-w)')
    expect(knobVal(panelCss, '.ldp-panel', '--vcl-palette-item-pad')).toBe(
      'calc(7px * var(--vcl-scale)) var(--vcl-space-10px)',
    )
    expect(knobVal(panelCss, '.ldp-panel', '--vcl-palette-item-radius')).toBe('var(--vcl-radius-sm)')
    expect(knobVal(panelCss, '.ldp-panel', '--vcl-palette-icon-size')).toBe('calc(24px * var(--vcl-scale))')
    expect(bodyOfIn(panelCss, '.ldp-panel')).toContain('padding: var(--vcl-palette-pad)')
    expect(bodyOfIn(panelCss, '.ldp-panel')).toContain(
      'border-inline-end: var(--vcl-palette-border-w) solid var(--vcl-color-border-light)',
    )
    expect(bodyOfIn(panelCss, '.ldp-field-item')).toContain('padding: var(--vcl-palette-item-pad)')
    expect(bodyOfIn(panelCss, '.ldp-field-item')).toContain('border-radius: var(--vcl-palette-item-radius)')
    expect(bodyOfIn(panelCss, '.ldp-field-icon')).toContain('width: var(--vcl-palette-icon-size)')
    expect(hasRule(panelCss, '.ldp-search-clear:active')).toBe(true)
  })

  it('DesignerProps 属性面板旋钮 = 改造前的 290 宽 / 10×12 头距 / 6 头间距 / 9×14 行距 / 4 行距 / 4 控件圆角，有按下态', () => {
    expect(knobVal(propsCss, '.ldp-props', '--vcl-props-width')).toBe('calc(290px * var(--vcl-scale))')
    expect(knobVal(propsCss, '.ldp-props', '--vcl-props-header-pad')).toBe(
      'var(--vcl-space-10px) var(--vcl-space-12px)',
    )
    expect(knobVal(propsCss, '.ldp-props', '--vcl-props-header-gap')).toBe('var(--vcl-space-6px)')
    expect(knobVal(propsCss, '.ldp-props', '--vcl-props-row-pad')).toBe(
      'calc(9px * var(--vcl-scale)) var(--vcl-space-14px)',
    )
    expect(knobVal(propsCss, '.ldp-props', '--vcl-props-row-gap')).toBe('var(--vcl-space-4px)')
    expect(knobVal(propsCss, '.ldp-props', '--vcl-props-control-radius')).toBe('var(--vcl-radius-xs)')
    expect(bodyOfIn(propsCss, '.ldp-props-header')).toContain('gap: var(--vcl-props-header-gap)')
    expect(bodyOfIn(propsCss, '.ldp-props-header')).toContain('padding: var(--vcl-props-header-pad)')
    expect(bodyOfIn(propsCss, '.ldp-prop')).toContain('padding: var(--vcl-props-row-pad)')
    expect(bodyOfIn(propsCss, '.ldp-prop')).toContain('gap: var(--vcl-props-row-gap)')
    expect(bodyOfIn(propsCss, '.ldp-prop-row')).toContain('padding: var(--vcl-props-row-pad)')
    expect(bodyOfIn(propsCss, '.ldp-type-readonly')).toContain('border-radius: var(--vcl-props-control-radius)')
    expect(hasRule(propsCss, '.ldp-icon-clear:active')).toBe(true)
  })

  it('DesignerPropsExtras 事件/数据源卡旋钮 = 改造前的 12 内距 / 8 圆角 / 8×14 规则距 / 8 间距，有按下态', () => {
    expect(knobVal(propsExtrasCss, '.ldp-prop-page', '--vcl-props-card-pad')).toBe('var(--vcl-space-12px)')
    expect(knobVal(propsExtrasCss, '.ldp-prop-page', '--vcl-props-card-radius')).toBe('var(--vcl-radius-sm)')
    expect(knobVal(propsExtrasCss, '.ldp-prop-page', '--vcl-props-rule-pad')).toBe(
      'var(--vcl-space-8px) var(--vcl-space-14px)',
    )
    expect(knobVal(propsExtrasCss, '.ldp-prop-page', '--vcl-props-rule-gap')).toBe('var(--vcl-space-8px)')
    expect(bodyOfIn(propsExtrasCss, '.ldp-validation-rule')).toContain('gap: var(--vcl-props-rule-gap)')
    expect(bodyOfIn(propsExtrasCss, '.ldp-validation-rule')).toContain('padding: var(--vcl-props-rule-pad)')
    expect(bodyOfIn(propsExtrasCss, '.ldp-event-card')).toContain('padding: var(--vcl-props-card-pad)')
    expect(bodyOfIn(propsExtrasCss, '.ldp-event-card')).toContain('border-radius: var(--vcl-props-card-radius)')
    expect(bodyOfIn(propsExtrasCss, '.ldp-datasource-card')).toContain('padding: var(--vcl-props-card-pad)')
    expect(hasRule(propsExtrasCss, '.ldp-prop-tab:active')).toBe(true)
    expect(hasRule(propsExtrasCss, '.ld-data-page-btn:active:not(:disabled):not(.active)')).toBe(true)
  })

  it('FormDataSummary 汇总弹窗旋钮 = 改造前的 120 最小高 / 300 表高 / 220 单元格宽 / 26 分页钮', () => {
    expect(knobVal(propsExtrasCss, '.ld-data-summary', '--vcl-data-min-height')).toBe('calc(120px * var(--vcl-scale))')
    expect(knobVal(propsExtrasCss, '.ld-data-summary', '--vcl-data-table-max-height')).toBe(
      'calc(300px * var(--vcl-scale))',
    )
    expect(knobVal(propsExtrasCss, '.ld-data-summary', '--vcl-data-cell-max-width')).toBe(
      'calc(220px * var(--vcl-scale))',
    )
    expect(knobVal(propsExtrasCss, '.ld-data-summary', '--vcl-data-page-btn-size')).toBe(
      'calc(26px * var(--vcl-scale))',
    )
    expect(bodyOfIn(propsExtrasCss, '.ld-data-summary')).toContain('min-height: var(--vcl-data-min-height)')
    expect(bodyOfIn(propsExtrasCss, '.ld-data-table-wrap')).toContain('max-height: var(--vcl-data-table-max-height)')
    expect(bodyOfIn(propsExtrasCss, '.ld-data-table td')).toContain('max-width: var(--vcl-data-cell-max-width)')
    expect(bodyOfIn(propsExtrasCss, '.ld-data-page-btn')).toContain('min-width: var(--vcl-data-page-btn-size)')
    expect(bodyOfIn(propsExtrasCss, '.ld-data-page-btn')).toContain('height: var(--vcl-data-page-btn-size)')
  })

  it('DesignerSettings 工具栏旋钮 = 改造前的 12×18 内距 / 48 最小高 / 8 间距', () => {
    expect(knobVal(settingsCss, '.ld-toolbar', '--vcl-designer-toolbar-pad')).toBe(
      'var(--vcl-space-12px) calc(18px * var(--vcl-scale))',
    )
    expect(knobVal(settingsCss, '.ld-toolbar', '--vcl-designer-toolbar-min-h')).toBe(
      'calc(48px * var(--vcl-scale))',
    )
    expect(knobVal(settingsCss, '.ld-toolbar', '--vcl-designer-toolbar-gap')).toBe('var(--vcl-space-8px)')
    expect(bodyOfIn(settingsCss, '.ld-toolbar')).toContain('gap: var(--vcl-designer-toolbar-gap)')
    expect(bodyOfIn(settingsCss, '.ld-toolbar')).toContain('padding: var(--vcl-designer-toolbar-pad)')
    expect(bodyOfIn(settingsCss, '.ld-toolbar')).toContain('min-height: var(--vcl-designer-toolbar-min-h)')
  })

  it('DesignerSettings 工具按钮旋钮 = 改造前的 6×14 内距 / 4 圆角 / 5 间距 / 12 字号，有按下态', () => {
    expect(knobValIn(settingsCss, '.ld-btn,', '--vcl-designer-btn-pad')).toBe(
      'var(--vcl-space-6px) var(--vcl-space-14px)',
    )
    expect(knobValIn(settingsCss, '.ld-btn,', '--vcl-designer-btn-radius')).toBe('var(--vcl-radius-sm)')
    expect(knobValIn(settingsCss, '.ld-btn,', '--vcl-designer-btn-gap')).toBe('calc(5px * var(--vcl-scale))')
    expect(knobValIn(settingsCss, '.ld-btn,', '--vcl-designer-btn-font-size')).toBe('var(--vcl-font-12)')
    const btnBody = bodyOfIn(settingsCss, '.ld-btn,')
    expect(btnBody).toContain('gap: var(--vcl-designer-btn-gap)')
    expect(btnBody).toContain('padding: var(--vcl-designer-btn-pad)')
    expect(btnBody).toContain('border-radius: var(--vcl-designer-btn-radius)')
    expect(btnBody).toContain('font-size: var(--vcl-designer-btn-font-size)')
    expect(hasRule(settingsCss, '.ld-tb-btn:active:not(:disabled)')).toBe(true)
  })

  it('DesignerSettings 设置分组旋钮 = 改造前的 10×18 头距 / 6 头间距 / 14×18 设置距 / 18 行距 / 160 最小宽 / 7×10 输入距，有按下态', () => {
    expect(knobVal(settingsCss, '.ld-set-group', '--vcl-set-group-head-pad')).toBe(
      'var(--vcl-space-10px) calc(18px * var(--vcl-scale))',
    )
    expect(knobVal(settingsCss, '.ld-set-group', '--vcl-set-group-head-gap')).toBe('var(--vcl-space-6px)')
    expect(knobVal(settingsCss, '.ld-set-group', '--vcl-set-group-settings-pad')).toBe(
      'var(--vcl-space-14px) calc(18px * var(--vcl-scale))',
    )
    expect(knobVal(settingsCss, '.ld-set-group', '--vcl-set-group-settings-gap')).toBe(
      'calc(18px * var(--vcl-scale))',
    )
    expect(knobVal(settingsCss, '.ld-set-group', '--vcl-set-group-row-min-w')).toBe(
      'calc(160px * var(--vcl-scale))',
    )
    expect(knobVal(settingsCss, '.ld-set-group', '--vcl-set-group-textarea-pad')).toBe(
      'calc(7px * var(--vcl-scale)) var(--vcl-space-10px)',
    )
    expect(bodyOfIn(settingsCss, '.ld-settings')).toContain('padding: var(--vcl-set-group-settings-pad)')
    expect(bodyOfIn(settingsCss, '.ld-settings')).toContain('gap: var(--vcl-set-group-settings-gap)')
    expect(bodyOfIn(settingsCss, '.ld-settings-row')).toContain('min-width: var(--vcl-set-group-row-min-w)')
    expect(bodyOfIn(settingsCss, '.ld-settings-textarea')).toContain('padding: var(--vcl-set-group-textarea-pad)')
    expect(bodyOfIn(settingsCss, '.ld-set-group-head')).toContain('gap: var(--vcl-set-group-head-gap)')
    expect(bodyOfIn(settingsCss, '.ld-set-group-head')).toContain('padding: var(--vcl-set-group-head-pad)')
    expect(hasRule(settingsCss, '.ld-set-group-head:active')).toBe(true)
    expect(hasRule(settingsCss, '.ld-layout-thumb:active')).toBe(true)
    expect(hasRule(settingsCss, '.ld-import-file-label:active')).toBe(true)
  })

  it('DesignerShell 外壳旋钮 = 改造前的 12 圆角 / 1 描边', () => {
    expect(knobVal(shellCss, '.ld', '--vcl-designer-radius')).toBe('var(--vcl-radius-lg)')
    expect(knobVal(shellCss, '.ld', '--vcl-designer-border-w')).toBe('var(--vcl-border-w)')
    expect(bodyOfIn(shellCss, '.ld')).toContain('border: var(--vcl-designer-border-w) solid var(--vcl-color-border)')
    expect(bodyOfIn(shellCss, '.ld')).toContain('border-radius: var(--vcl-designer-radius)')
  })

  it('DesignerShell 快捷键浮层旋钮 = 改造前的 280 宽 / 10/8 纵距 / 8 圆角 / 5×14 行距 / 10 行间距', () => {
    expect(knobVal(shellCss, '.ld-shortcuts', '--vcl-sc-width')).toBe('calc(280px * var(--vcl-scale))')
    expect(knobVal(shellCss, '.ld-shortcuts', '--vcl-sc-pad-y')).toBe(
      'var(--vcl-space-10px) 0 var(--vcl-space-8px)',
    )
    expect(knobVal(shellCss, '.ld-shortcuts', '--vcl-sc-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(shellCss, '.ld-shortcuts', '--vcl-sc-row-pad')).toBe(
      'calc(5px * var(--vcl-scale)) var(--vcl-space-14px)',
    )
    expect(knobVal(shellCss, '.ld-shortcuts', '--vcl-sc-row-gap')).toBe('var(--vcl-space-10px)')
    expect(bodyOfIn(shellCss, '.ld-shortcuts')).toContain('width: var(--vcl-sc-width)')
    expect(bodyOfIn(shellCss, '.ld-shortcuts')).toContain('padding: var(--vcl-sc-pad-y)')
    expect(bodyOfIn(shellCss, '.ld-shortcuts')).toContain('border-radius: var(--vcl-sc-radius)')
    expect(bodyOfIn(shellCss, '.ld-sc-row')).toContain('gap: var(--vcl-sc-row-gap)')
    expect(bodyOfIn(shellCss, '.ld-sc-row')).toContain('padding: var(--vcl-sc-row-pad)')
  })

  it('DesignerSteps 步骤编辑器旋钮 = 改造前的 12 内距 / 8 圆角 / 10 项内距 / 4 项圆角，有按下态', () => {
    expect(knobVal(stepsCss, '.ld-settings-steps', '--vcl-steps-editor-pad')).toBe('var(--vcl-space-12px)')
    expect(knobVal(stepsCss, '.ld-settings-steps', '--vcl-steps-editor-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(stepsCss, '.ld-settings-steps', '--vcl-steps-editor-item-pad')).toBe('var(--vcl-space-10px)')
    expect(knobVal(stepsCss, '.ld-settings-steps', '--vcl-steps-editor-radius-sm')).toBe('var(--vcl-radius-sm)')
    expect(bodyOfIn(stepsCss, '.ld-settings-steps')).toContain('padding: var(--vcl-steps-editor-pad)')
    expect(bodyOfIn(stepsCss, '.ld-settings-steps')).toContain('border-radius: var(--vcl-steps-editor-radius)')
    expect(bodyOfIn(stepsCss, '.ld-step-item')).toContain('padding: var(--vcl-steps-editor-item-pad)')
    expect(bodyOfIn(stepsCss, '.ld-step-item')).toContain('border-radius: var(--vcl-steps-editor-radius-sm)')
    expect(hasRule(stepsCss, '.ld-step-field-chk:active:not(.checked)')).toBe(true)
    expect(hasRule(stepsCss, '.ld-device-btn:active:not(.active)')).toBe(true)
  })

  it('FormRenderer 高级块旋钮 = 改造前的 6 圆角 / 6 间距 / 8×12 内距 / 1 描边，有按下态', () => {
    expect(knobVal(rendererCss, '.fb-renderer', '--vcl-form-renderer-radius')).toBe('calc(6px * var(--vcl-scale))')
    expect(knobVal(rendererCss, '.fb-renderer', '--vcl-form-renderer-gap')).toBe('var(--vcl-space-6px)')
    expect(knobVal(rendererCss, '.fb-renderer', '--vcl-form-renderer-pad-y')).toBe('var(--vcl-space-8px)')
    expect(knobVal(rendererCss, '.fb-renderer', '--vcl-form-renderer-pad-x')).toBe('var(--vcl-space-12px)')
    expect(knobVal(rendererCss, '.fb-renderer', '--vcl-form-renderer-border-w')).toBe('var(--vcl-border-w)')
    expect(bodyOfIn(rendererCss, '.fb-adv-readonly')).toContain('gap: var(--vcl-form-renderer-gap)')
    expect(bodyOfIn(rendererCss, '.fb-adv-readonly')).toContain(
      'padding: var(--vcl-form-renderer-pad-y) var(--vcl-form-renderer-pad-x)',
    )
    expect(bodyOfIn(rendererCss, '.fb-adv-readonly')).toContain(
      'border: var(--vcl-form-renderer-border-w) solid var(--vcl-color-border-light)',
    )
    expect(bodyOfIn(rendererCss, '.fb-adv-readonly')).toContain('border-radius: var(--vcl-form-renderer-radius)')
    expect(bodyOfIn(rendererCss, '.fb-advanced-field')).toContain('gap: var(--vcl-form-renderer-gap)')
    expect(bodyOfIn(rendererCss, '.fb-scancode-value')).toContain(
      'border-radius: var(--fb-radius, var(--vcl-form-renderer-radius))',
    )
    expect(hasRule(rendererCss, '.fb-scancode-clear:active')).toBe(true)
    expect(hasRule(rendererCss, '.fb-relate:active')).toBe(true)
  })

  it('FormTargetCollect 旋钮 = 改造前的 16 内距 / 1200 上限 / 12 工具栏距 / 8 圆角', () => {
    expect(knobVal(targetCss, '.ftc-wrap', '--vcl-ftc-pad')).toBe('var(--vcl-space-16px)')
    expect(knobVal(targetCss, '.ftc-wrap', '--vcl-ftc-max-width')).toBe('calc(1200px * var(--vcl-scale))')
    expect(knobVal(targetCss, '.ftc-wrap', '--vcl-ftc-gap')).toBe('var(--vcl-space-12px)')
    expect(knobVal(targetCss, '.ftc-wrap', '--vcl-ftc-radius')).toBe('var(--vcl-radius-md)')
    expect(knobVal(targetCss, '.ftc-wrap', '--vcl-ftc-border-color')).toBe('var(--vcl-color-border)')
    expect(bodyOfIn(targetCss, '.ftc-wrap')).toContain('padding: var(--vcl-ftc-pad)')
    expect(bodyOfIn(targetCss, '.ftc-wrap')).toContain('max-width: var(--vcl-ftc-max-width)')
    expect(bodyOfIn(targetCss, '.ftc-toolbar')).toContain('gap: var(--vcl-ftc-gap)')
    expect(bodyOfIn(targetCss, '.ftc-toolbar')).toContain(
      'border: var(--vcl-border-w) solid var(--vcl-ftc-border-color)',
    )
    expect(bodyOfIn(targetCss, '.ftc-toolbar')).toContain('border-radius: var(--vcl-ftc-radius)')
    expect(bodyOfIn(targetCss, '.ftc-table-wrap')).toContain('border-radius: var(--vcl-ftc-radius)')
  })

  it('LowCodeNav 外壳旋钮 = 改造前的 12 间距 / 240 最小高 / 200 侧栏宽 / 6 项距 / 8 项横距 / 6 圆角，有按下态', () => {
    expect(knobVal(navCss, '.lcn', '--vcl-lcn-gap')).toBe('var(--vcl-space-12px)')
    expect(knobVal(navCss, '.lcn', '--vcl-lcn-min-height')).toBe('calc(240px * var(--vcl-scale))')
    expect(knobVal(navCss, '.lcn', '--vcl-lcn-nav-width')).toBe('calc(200px * var(--vcl-scale))')
    expect(knobVal(navCss, '.lcn', '--vcl-lcn-item-gap')).toBe('var(--vcl-space-6px)')
    expect(knobVal(navCss, '.lcn', '--vcl-lcn-item-pad-x')).toBe('var(--vcl-space-8px)')
    expect(knobVal(navCss, '.lcn', '--vcl-lcn-item-radius')).toBe('calc(6px * var(--vcl-scale))')
    expect(bodyOfIn(navCss, '.lcn')).toContain('gap: var(--vcl-lcn-gap)')
    expect(bodyOfIn(navCss, '.lcn')).toContain('min-height: var(--vcl-lcn-min-height)')
    expect(bodyOfIn(navCss, '.lcn-nav')).toContain('width: var(--vcl-lcn-nav-width)')
    expect(bodyOfIn(navCss, '.lcn-item')).toContain('gap: var(--vcl-lcn-item-gap)')
    expect(bodyOfIn(navCss, '.lcn-item')).toContain('padding: var(--vcl-space-6px) var(--vcl-lcn-item-pad-x)')
    expect(bodyOfIn(navCss, '.lcn-item')).toContain('border-radius: var(--vcl-lcn-item-radius)')
    expect(bodyOfIn(navCss, '.lcn-missing')).toContain('border-radius: var(--vcl-lcn-item-radius)')
    expect(hasRule(navCss, '.lcn-item:active:not(.active)')).toBe(true)
  })

  it('RendererAddress 旋钮 = 改造前的 6 间距 / 7×10 内距 / 6 圆角 / 13 字号', () => {
    expect(knobVal(addressCss, '.fb-address', '--vcl-address-gap')).toBe('var(--vcl-space-6px)')
    expect(knobVal(addressCss, '.fb-address', '--vcl-address-pad')).toBe(
      'calc(7px * var(--vcl-scale)) var(--vcl-space-10px)',
    )
    expect(knobVal(addressCss, '.fb-address', '--vcl-address-radius')).toBe(
      'var(--fb-radius, calc(6px * var(--vcl-scale)))',
    )
    expect(knobVal(addressCss, '.fb-address', '--vcl-address-font-size')).toBe('var(--vcl-font-13)')
    expect(bodyOfIn(addressCss, '.fb-address')).toContain('gap: var(--vcl-address-gap)')
    const selectBody = bodyOfIn(addressCss, '.fb-address-input')
    expect(selectBody).toContain('border-radius: var(--vcl-address-radius)')
    expect(selectBody).toContain('padding: var(--vcl-address-pad)')
    expect(selectBody).toContain('font-size: var(--vcl-address-font-size)')
  })

  it('RendererIdcard 旋钮 = 改造前的 6 间距 / 110 类型宽 / 7×10 内距 / 6 圆角 / 13 字号', () => {
    expect(knobVal(idcardCss, '.fb-idcard', '--vcl-idcard-gap')).toBe('var(--vcl-space-6px)')
    expect(knobVal(idcardCss, '.fb-idcard', '--vcl-idcard-type-width')).toBe('calc(110px * var(--vcl-scale))')
    expect(knobVal(idcardCss, '.fb-idcard', '--vcl-idcard-pad')).toBe(
      'calc(7px * var(--vcl-scale)) var(--vcl-space-10px)',
    )
    expect(knobVal(idcardCss, '.fb-idcard', '--vcl-idcard-radius')).toBe(
      'var(--fb-radius, calc(6px * var(--vcl-scale)))',
    )
    expect(knobVal(idcardCss, '.fb-idcard', '--vcl-idcard-font-size')).toBe('var(--vcl-font-13)')
    expect(bodyOfIn(idcardCss, '.fb-idcard')).toContain('gap: var(--vcl-idcard-gap)')
    expect(bodyOfIn(idcardCss, '.fb-idcard-type')).toContain('width: var(--vcl-idcard-type-width)')
    const inputBody = bodyOfIn(idcardCss, '.fb-idcard-input')
    expect(inputBody).toContain('border-radius: var(--vcl-idcard-radius)')
    expect(inputBody).toContain('padding: var(--vcl-idcard-pad)')
    expect(inputBody).toContain('font-size: var(--vcl-idcard-font-size)')
  })

  it('RendererMatrix 旋钮 = 改造前的 6 圆角 / 6×8 内距 / 11 字号 / 16 单选尺寸', () => {
    expect(knobVal(matrixCss, '.fb-matrix', '--vcl-matrix-radius')).toBe(
      'var(--fb-radius, calc(6px * var(--vcl-scale)))',
    )
    expect(knobVal(matrixCss, '.fb-matrix', '--vcl-matrix-pad')).toBe('var(--vcl-space-6px) var(--vcl-space-8px)')
    expect(knobVal(matrixCss, '.fb-matrix', '--vcl-matrix-font-size')).toBe('var(--vcl-font-11)')
    expect(knobVal(matrixCss, '.fb-matrix', '--vcl-matrix-indicator-size')).toBe('calc(16px * var(--vcl-scale))')
    expect(bodyOfIn(matrixCss, '.fb-matrix-cell')).toContain('padding: var(--vcl-matrix-pad)')
    expect(bodyOfIn(matrixCss, '.fb-matrix-cell')).toContain('font-size: var(--vcl-matrix-font-size)')
    expect(bodyOfIn(matrixCss, ".fb-matrix-cell input[type='radio']")).toContain(
      'width: var(--vcl-matrix-indicator-size)',
    )
    expect(bodyOfIn(matrixCss, ".fb-matrix-cell input[type='radio']")).toContain(
      'height: var(--vcl-matrix-indicator-size)',
    )
  })

  it('RendererSerial 旋钮 = 改造前的 8 间距 / 8×12 内距 / 6 圆角 / 14 字号', () => {
    expect(knobVal(serialCss, '.fb-serial', '--vcl-serial-gap')).toBe('var(--vcl-space-8px)')
    expect(knobVal(serialCss, '.fb-serial', '--vcl-serial-pad')).toBe('var(--vcl-space-8px) var(--vcl-space-12px)')
    expect(knobVal(serialCss, '.fb-serial', '--vcl-serial-radius')).toBe(
      'var(--fb-radius, calc(6px * var(--vcl-scale)))',
    )
    expect(knobVal(serialCss, '.fb-serial', '--vcl-serial-font-size')).toBe('var(--vcl-font-14)')
    expect(bodyOfIn(serialCss, '.fb-serial')).toContain('gap: var(--vcl-serial-gap)')
    expect(bodyOfIn(serialCss, '.fb-serial')).toContain('padding: var(--vcl-serial-pad)')
    expect(bodyOfIn(serialCss, '.fb-serial')).toContain('border-radius: var(--vcl-serial-radius)')
    expect(bodyOfIn(serialCss, '.fb-serial-value')).toContain('font-size: var(--vcl-serial-font-size)')
  })

  it('RendererSignature 旋钮 = 改造前的 6 圆角 / 80 最小高 / 2×10 清除内距 / 11 字号，有按下态', () => {
    expect(knobVal(signatureCss, '.fb-signature-wrap', '--vcl-signature-radius')).toBe(
      'var(--fb-radius, calc(6px * var(--vcl-scale)))',
    )
    expect(knobVal(signatureCss, '.fb-signature-wrap', '--vcl-signature-min-height')).toBe(
      'calc(80px * var(--vcl-scale))',
    )
    expect(knobVal(signatureCss, '.fb-signature-wrap', '--vcl-signature-clear-pad')).toBe(
      '2px var(--vcl-space-10px)',
    )
    expect(knobVal(signatureCss, '.fb-signature-wrap', '--vcl-signature-clear-font-size')).toBe(
      'var(--vcl-font-11)',
    )
    expect(bodyOfIn(signatureCss, '.fb-signature-wrap')).toContain('border-radius: var(--vcl-signature-radius)')
    expect(bodyOfIn(signatureCss, '.fb-signature-wrap')).toContain('min-height: var(--vcl-signature-min-height)')
    expect(bodyOfIn(signatureCss, '.fb-signature-clear')).toContain('padding: var(--vcl-signature-clear-pad)')
    expect(bodyOfIn(signatureCss, '.fb-signature-clear')).toContain(
      'font-size: var(--vcl-signature-clear-font-size)',
    )
    expect(hasRule(signatureCss, '.fb-signature-clear:active:not(:disabled)')).toBe(true)
  })

  it('展示容器中性旋钮 = 100% 宽 / 100% 最大宽 / 0 最小高；组合图表高 = 300 跟随缩放', () => {
    for (const [css, sel, p] of [
      [dispChartCss, '.fb-display-chart', '--vcl-dispchart-'],
      [dispLoadingCss, '.fb-display-loading', '--vcl-disploading-'],
      [dispMapCss, '.fb-display-map', '--vcl-dispmap-'],
      [dispResultCss, '.fb-display-result', '--vcl-dispresult-'],
      [dispTableCss, '.fb-display-table', '--vcl-disptable-'],
      [dispToggleCss, '.fb-toggle-list', '--vcl-togglelist-'],
    ] as Array<[string, string, string]>) {
      expect(knobVal(css, sel, p + 'width')).toBe('100%')
      expect(knobVal(css, sel, p + 'max-width')).toBe('100%')
      expect(knobVal(css, sel, p + 'min-height')).toBe('0')
    }
    expect(knobVal(dispChartTableCss, '.fb-display-chart-table', '--vcl-charttable-height')).toBe(
      'calc(300px * var(--vcl-scale))',
    )
    expect(knobVal(dispChartTableCss, '.fb-display-chart-table', '--vcl-charttable-width')).toBe('100%')
    expect(knobVal(dispChartTableCss, '.fb-display-chart-table', '--vcl-charttable-min-height')).toBe('0')
    expect(bodyOfIn(dispChartTableCss, '.fb-display-chart-table')).toContain(
      'height: var(--vcl-charttable-height)',
    )
  })

  it('RichText 旋钮 = 改造前的 6 圆角 / 50 最小高 / 8×12 内距 / 13 字号 / 860 全屏限宽，有按下态', () => {
    expect(knobVal(richtextCss, '.fb-richtext', '--vcl-richtext-radius')).toBe(
      'var(--fb-radius, calc(6px * var(--vcl-scale)))',
    )
    expect(knobVal(richtextCss, '.fb-richtext', '--vcl-richtext-min-height')).toBe('calc(50px * var(--vcl-scale))')
    expect(knobVal(richtextCss, '.fb-richtext', '--vcl-richtext-pad')).toBe(
      'var(--vcl-space-8px) var(--vcl-space-12px)',
    )
    expect(knobVal(richtextCss, '.fb-richtext', '--vcl-richtext-font-size')).toBe('var(--vcl-font-13)')
    expect(knobVal(richtextCss, '.fb-richtext', '--vcl-richtext-max-width')).toBe(
      'var(--fb-rt-fullscreen-width, calc(860px * var(--vcl-scale)))',
    )
    expect(bodyOfIn(richtextCss, '.fb-richtext')).toContain('border-radius: var(--vcl-richtext-radius)')
    expect(bodyOfIn(richtextCss, '.fb-richtext-body')).toContain('padding: var(--vcl-richtext-pad)')
    expect(bodyOfIn(richtextCss, '.fb-richtext-body')).toContain('min-height: var(--vcl-richtext-min-height)')
    expect(bodyOfIn(richtextCss, '.fb-richtext-body')).toContain('font-size: var(--vcl-richtext-font-size)')
    expect(bodyOfIn(richtextCss, '.fb-richtext-preview')).toContain('min-height: var(--vcl-richtext-min-height)')
    // 全屏限宽消费点在逗号分组/多行选择器上，用片段包含找
    expect(
      ruleBodies(richtextCss).some(
        (b) =>
          b.selector.includes('.fb-richtext--fullscreen') &&
          b.body.includes('max-width: var(--vcl-richtext-max-width)'),
      ),
    ).toBe(true)
    expect(hasRule(rtToolbarCss, '.fb-rt-toolbar button:active:not(:disabled)')).toBe(true)
    expect(hasRule(rtToolbarCss, '.fb-rt-swatch:active:not(:disabled)')).toBe(true)
    expect(hasRule(rtToolbarCss, '.fb-rt-panel-actions button:active:not(:disabled)')).toBe(true)
  })

  it('RichText 工具条旋钮 = 改造前的 4×6 内距 / 24 按钮宽高 / 3 圆角 / 12 字号', () => {
    expect(knobVal(rtToolbarCss, '.fb-rt-toolbar', '--vcl-rt-toolbar-pad')).toBe(
      'var(--vcl-space-4px) var(--vcl-space-6px)',
    )
    expect(knobVal(rtToolbarCss, '.fb-rt-toolbar', '--vcl-rt-btn-width')).toBe('calc(24px * var(--vcl-scale))')
    expect(knobVal(rtToolbarCss, '.fb-rt-toolbar', '--vcl-rt-btn-height')).toBe('calc(24px * var(--vcl-scale))')
    expect(knobVal(rtToolbarCss, '.fb-rt-toolbar', '--vcl-rt-btn-radius')).toBe('calc(3px * var(--vcl-scale))')
    expect(knobVal(rtToolbarCss, '.fb-rt-toolbar', '--vcl-rt-btn-font-size')).toBe('var(--vcl-font-12)')
    expect(bodyOfIn(rtToolbarCss, '.fb-rt-toolbar button')).toContain('min-width: var(--vcl-rt-btn-width)')
    expect(bodyOfIn(rtToolbarCss, '.fb-rt-toolbar button')).toContain('height: var(--vcl-rt-btn-height)')
    expect(bodyOfIn(rtToolbarCss, '.fb-rt-toolbar button')).toContain('border-radius: var(--vcl-rt-btn-radius)')
    expect(bodyOfIn(rtToolbarCss, '.fb-rt-toolbar button')).toContain('font-size: var(--vcl-rt-btn-font-size)')
  })

  it('SubForm 旋钮 = 改造前的 6 圆角 / 100% 宽 / 6×10 头行内距 / 6 行距，有按下态', () => {
    expect(knobVal(subformCss, '.fb-subform', '--vcl-subform-radius')).toBe(
      'var(--fb-radius, calc(6px * var(--vcl-scale)))',
    )
    expect(knobVal(subformCss, '.fb-subform', '--vcl-subform-width')).toBe('var(--fb-control-width, 100%)')
    expect(knobVal(subformCss, '.fb-subform', '--vcl-subform-head-pad')).toBe(
      'var(--vcl-space-6px) var(--vcl-space-10px)',
    )
    expect(knobVal(subformCss, '.fb-subform', '--vcl-subform-row-pad')).toBe(
      'var(--vcl-space-6px) var(--vcl-space-10px)',
    )
    expect(knobVal(subformCss, '.fb-subform', '--vcl-subform-row-gap')).toBe('var(--vcl-space-6px)')
    expect(bodyOfIn(subformCss, '.fb-subform')).toContain('border-radius: var(--vcl-subform-radius)')
    expect(bodyOfIn(subformCss, '.fb-subform')).toContain('width: var(--vcl-subform-width)')
    expect(bodyOfIn(subformCss, '.fb-subform-head')).toContain('padding: var(--vcl-subform-head-pad)')
    expect(bodyOfIn(subformCss, '.fb-subform-row')).toContain('padding: var(--vcl-subform-row-pad)')
    expect(bodyOfIn(subformCss, '.fb-subform-row')).toContain('gap: var(--vcl-subform-row-gap)')
    expect(hasRule(subformCss, '.fb-subform-add:active')).toBe(true)
    expect(hasRule(subformCss, '.fb-subform-del:active')).toBe(true)
  })
})
