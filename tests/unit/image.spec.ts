/**
 * Image · 根节点宽度收口契约（CSS）
 *
 * 根节点宽度来自内联 style（`width: _w`，取 width 或 size），没有上限：
 * 宿主容器比图片宽度还窄时，`.v-image` 会撑出父级、把页面顶出横向滚动条。
 * 修法是给 `.v-image` 加 `max-width: 100%`（配合已有的 `overflow: hidden`），
 * 只约束宽度 —— `height` 仍由内联 style 决定，`object-fit` 的取值与作用位置不变。
 *
 * 【取舍】只压宽不压高：宿主比 width 还窄时，盒宽被压、高度不跟缩，极端情况下
 * 宽高比会变（如 round 头像在 50px 盒里放 60px 图会呈椭圆）。「尺寸比例」是
 * Image.vue 文件头列出的保护项，等比缩放需要单独确认，本文件按「接受该取舍」钉住契约。
 *
 * VTU 不注入 SFC 样式，所以直接读组件源码里的 `<style scoped>` 做契约断言。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SFC = readFileSync(resolve(process.cwd(), 'src/components/data/Image.vue'), 'utf8')
// 注释里也会出现 CSS 片段，先剥注释再解析
const styleBlock = (SFC.match(/<style scoped>([\s\S]*?)<\/style>/)?.[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '')

/** 取某个选择器的声明块（选择器独占一行） */
function declarations(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = source.match(new RegExp(`^[ \\t]*${escaped}[ \\t]*\\{([^}]*)\\}`, 'm'))
  expect(m, `缺少规则：${selector}`).not.toBeNull()
  return m![1]!
}

describe('Image · .v-image 宽度不超过容器', () => {
  it('.v-image 声明 max-width: 100%（width/size 大于容器时不再撑出页面）', () => {
    expect(styleBlock, '缺少 <style scoped> 块').not.toBe('')
    const root = declarations(styleBlock, '.v-image')
    expect(root).toMatch(/max-width\s*:\s*100%\s*;/)
  })

  it('overflow: hidden 保留（收口后多出的部分仍被裁掉，不露出背景外的图）', () => {
    const root = declarations(styleBlock, '.v-image')
    expect(root).toMatch(/overflow\s*:\s*hidden\s*;/)
  })

  it('只压宽不压高：.v-image 不设 height / max-height（宽高比在极端窄宿主里可能变化，属已接受的取舍）', () => {
    const root = declarations(styleBlock, '.v-image')
    expect(root).not.toMatch(/^\s*height\s*:/m)
    expect(root).not.toMatch(/max-height\s*:/)
    // 内联 style 的 height 绑定没变
    expect(SFC).toMatch(/:style="\{ width: _w, height: _h, borderRadius: _rad \}"/)
  })

  it('object-fit 仍由 fit prop 透传到 <img>，填充方式不变', () => {
    expect(SFC).toMatch(/:style="\{ objectFit: fit, borderRadius: _rad \}"/)
    const img = declarations(styleBlock, '.v-image-img')
    expect(img).toMatch(/width\s*:\s*100%\s*;/)
    expect(img).toMatch(/height\s*:\s*100%\s*;/)
  })
})
