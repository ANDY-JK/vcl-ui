/**
 * check:responsive 闸门自测
 *
 * ## 为什么要自测这道闸口
 *
 * 它守着整条移动端适配的防回退线：改一行 CSS 把 44px 热区缩回 18px，
 * 其它闸口和单测全绿也发现不了。所以它自己必须会红 ——
 * 一次错误的判据放宽（比如「同块出现一次 var(--vcl-touch-target) 就整块放行」）
 * 会让闸门长期假绿，而且没有任何信号。
 *
 * 本轮真踩过这个坑：把 .chart-tool-btn 的 min-height 从令牌改成 18px，
 * 老判据因为同块还有 min-width 令牌而放行。现按轴独立判定。
 *
 * 三个夹具：
 *   ok  —— 规范写法 + 两条有理由的豁免 → 必须绿（不误报）
 *   bad —— 热区回退、无上限固定宽、100vh 无 dvh、:has() 无兜底 → 必须红
 */
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const SCRIPT = resolve('scripts/check-responsive.mjs')

function run(root: string) {
  const r = spawnSync(process.execPath, [SCRIPT, '--root', root], { encoding: 'utf8' })
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` }
}

describe('check:responsive 闸门自测', () => {
  it('**规范写法与有理由的豁免必须通过**（不误报）', () => {
    const { code, out } = run('tests/fixtures/responsive/ok')
    expect(code, `合法样式被判失败：\n${out}`).toBe(0)
  })

  it('**热区按轴独立判定**（宽度达标不代表高度达标）', () => {
    const { code, out } = run('tests/fixtures/responsive/bad')
    expect(code, '热区回退没报 → 闸门假绿').toBe(1)
    expect(out).toContain('min-height:calc(18px * var(--vcl-scale))')
    expect(out).toContain('R3')
  })

  it('**R2 / R4 / R5 各自都会报**（不能只守热区一项）', () => {
    const { out } = run('tests/fixtures/responsive/bad')
    expect(out, '无上限固定宽没报').toContain('R2')
    expect(out, '100vh 缺 dvh 没报').toContain('R4')
    expect(out, ':has() 缺兜底没报').toContain('R5')
  })

  it('**伪元素扩热区视为达标**（图标钮视觉盒不动、热区由 ::after 承担）', () => {
    // 仓库真量：OutlineTree 的 16px 展开箭头就是这种写法（min-* 直撑会把树行高撑到 44）
    const { code } = run('src/components/form-builder/designer')
    expect(code, '伪元素扩热区被判违规 → 闸口不认识这个模式').toBe(0)
  })
})
