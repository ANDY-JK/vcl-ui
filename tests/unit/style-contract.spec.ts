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
