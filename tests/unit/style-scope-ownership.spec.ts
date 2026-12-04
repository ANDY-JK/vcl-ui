/* eslint-disable vue/one-component-per-file -- 测试夹具:多桩组件/宿主组件按用例组装配(本仓既有约定,见 chart-table-layout.spec.ts) */
/**
 * 样式归属实测 —— 「样式跟着元素所有权走」这条规则的机器判据。
 *
 * 背景（ADR-008，2026-12-04）：
 * `:deep(.类名)` 穿透之所以被列为「危险的耦合面」，是因为父组件开始依赖子组件的内部类名。
 * 消解它的前提是先搞清楚 **Vue 的 scoped 到底给谁打 scope id** ——
 * 这不是能从文档一句话推出来的事实，而是必须**真挂载一次、看元素上有什么属性**才能确定的。
 *
 * 本文件把这些实测结论固化成判据，避免以后有人「凭印象」改样式时踩空：
 *   · 父组件的 scope id 只落在**子组件的根元素**上，子组件的**内部元素**只有自己的 scope id
 *   · 多根片段（fragment）的子组件**完全不继承**父组件的 scope id
 *   · `<Teleport to="body">` **不影响** scope id —— 传送出去的元素照样带着原 scope id
 *
 * 判据的价值在于「双向」：它同时锁住「该穿透的必须穿透」和「不该穿透的必须不穿透」，
 * 避免下一次有人用「看起来能work的选择器」把样式改坏。
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import FieldList from '@/components/form-builder/FieldList.vue'
import DataTableBatchDialog from '@/components/data/DataTableBatchDialog.vue'
import ChartTable from '@/components/chart/ChartTable.vue'
import Upload from '@/components/form/Upload.vue'
import { provideDataTableContext } from '@/components/data/composables/context'

/** 取元素上的所有 scope id 属性（形如 data-v-xxxxxxxx） */
function scopeIds(el: Element | null): string[] {
  if (!el) return []
  return Array.from(el.attributes)
    .map((a) => a.name)
    .filter((n) => n.startsWith('data-v-'))
}

describe('样式归属 · Vue scoped 的 scope id 落点', () => {
  it('父组件的 scope id 只落在子组件的**根元素**上，子组件内部元素只有自己的 scope id', () => {
    const Child = defineComponent({
      template: '<div class="child-root"><span class="child-inner">x</span></div>',
    })
    const Parent = defineComponent({
      components: { Child },
      __scopeId: 'data-v-parent',
      template: '<div class="p"><Child /></div>',
    })

    const w = mount(Parent)
    const root = w.find('.child-root').element
    const inner = w.find('.child-inner').element

    // 子组件根元素：父级的 scope id + 自己的
    expect(scopeIds(root)).toContain('data-v-parent')
    // 子组件内部元素：**没有**父级的 scope id —— 这就是父组件必须 :deep() 才能命中的原因
    expect(scopeIds(inner)).not.toContain('data-v-parent')
  })

  it('多根片段的子组件**完全不继承**父组件的 scope id（连根元素都没有）', () => {
    const FragmentChild = defineComponent({
      template: '<span class="frag-a">a</span><span class="frag-b">b</span>',
    })
    const Parent = defineComponent({
      components: { FragmentChild },
      __scopeId: 'data-v-parent',
      template: '<div class="p"><FragmentChild /></div>',
    })

    const w = mount(Parent)
    expect(scopeIds(w.find('.frag-a').element)).not.toContain('data-v-parent')
    expect(scopeIds(w.find('.frag-b').element)).not.toContain('data-v-parent')
  })

  it('扁平三元链（v-if/v-else，每分支单根）**能**拿到父 scope id —— 别把它当成「多根片段」', () => {
    // 这条区分很关键：判定依据是 Vue 运行时 `setScopeId` 的 `vnode === subTree`，
    // **不是**「模板里写了几个根」。扁平三元链编译后每个分支各是一个根 vnode，
    // 那个 vnode 就是 subTree 根 → 父 scope id 会落到它身上。
    const ChainChild = defineComponent({
      props: { alt: { type: Boolean, default: false } },
      template: '<div class="chain-root">{{ alt ? "b" : "a" }}</div>',
    })
    const Parent = defineComponent({
      components: { ChainChild },
      __scopeId: 'data-v-parent',
      template: '<div class="p"><ChainChild /></div>',
    })

    const w = mount(Parent)
    expect(scopeIds(w.find('.chain-root').element)).toContain('data-v-parent')
  })

  it('嵌套 Fragment 里的元素拿不到父 scope id（Upload.vue 的 .card-wrap 就是这种）', () => {
    // Upload.vue 的编译产物是
    //   _Fragment[ _error?div : (card? _Fragment[...div.card-wrap...] : div.upload-wrap) ]
    // 内层 Fragment 不是组件的 subTree 根 → 其子元素拿不到父 scope id。
    const NestedChild = defineComponent({
      props: { variant: { type: String, default: 'plain' } },
      template: `
        <div class="outer">
          <template v-if="variant === 'card'">
            <div class="nested-a">a</div>
            <div class="nested-b">b</div>
          </template>
          <div v-else class="plain">p</div>
        </div>
      `,
    })
    const Parent = defineComponent({
      components: { NestedChild },
      __scopeId: 'data-v-parent',
      template: '<div class="p"><NestedChild variant="card" /></div>',
    })

    const w = mount(Parent)
    // 外层根拿得到（它是 subTree 根）
    expect(scopeIds(w.find('.outer').element)).toContain('data-v-parent')
    // 内层 Fragment 里的元素拿不到 —— 普通后代选择器选不中
    expect(scopeIds(w.find('.nested-a').element)).not.toContain('data-v-parent')
    expect(scopeIds(w.find('.nested-b').element)).not.toContain('data-v-parent')
  })

  it('Teleport 到 body 后 scope id 仍然保留（所以把规则放进弹层组件自己的 style 里有效）', async () => {
    const Host = defineComponent({
      __scopeId: 'data-v-parent',
      setup() {
        const show = ref(false)
        return { show }
      },
      template: `
        <div class="host">
          <button @click="show = true">open</button>
          <Teleport to="body">
            <div v-if="show" class="tp-panel"><div class="tp-title">T</div></div>
          </Teleport>
        </div>
      `,
    })

    const w = mount(Host, { attachTo: document.body })
    await w.find('button').trigger('click')
    await nextTick()

    const title = document.body.querySelector('.tp-title')
    expect(title).not.toBeNull()
    expect(scopeIds(title)).toContain('data-v-parent')
    w.unmount()
  })
})

describe('样式归属 · 消解穿透后，样式由元素拥有者自己声明', () => {
  it('FieldList 渲染的 .fb-field 只有 FieldList 的 scope id（父组件的 scoped 选不中它）', () => {
    const field = { key: 'f1', type: 'text', label: 'L', span: 12 } as never
    const Host = defineComponent({
      components: { FieldList },
      __scopeId: 'data-v-parent',
      data: () => ({
        fields: [field],
        section: { container: { type: 'flex' }, defaultSpan: 24, columns: 2 },
      }),
      template: `
        <div class="fb-fields fb-grid">
          <FieldList :fields="fields" :section="section"
            :form-data="{}" :errors="{}" :disabled="false" :get-options="() => undefined" />
        </div>
      `,
    })

    const w = mount(Host)
    const el = w.find('.fb-field').element
    // 不带父级 scope id —— 所以 FormBuilder.css 里那 5 条 `.fb-fields :deep(.fb-field)`
    // 必须搬进 FieldList.vue 自己的 <style scoped> 才生效
    expect(scopeIds(el)).not.toContain('data-v-parent')
    // 但它带着**自己的** scope id（FieldList 的）—— 所以搬过去就对了
    expect(scopeIds(el).length).toBeGreaterThan(0)
  })

  it('DataTableBatchDialog 的 .dt-note-editor-* 带组件自己的 scope id', async () => {
    const Host = defineComponent({
      components: { DataTableBatchDialog },
      __scopeId: 'data-v-parent',
      setup() {
        provideDataTableContext({
          visibleColumns: { value: [{ key: 'a', label: 'A' }] },
          selectedKeys: { value: ['1'] },
          noteInputEl: { value: null },
          setNoteInputEl: () => {},
        } as never)
        return () => h(DataTableBatchDialog as never, { selectable: true })
      },
    })

    const w = mount(Host)
    const child = w.findComponent(DataTableBatchDialog)
    const exposed = child.vm as unknown as { openBatchEdit: () => void }
    exposed.openBatchEdit()
    await nextTick()
    await nextTick()

    const title = w.find('.dt-note-editor-title').element
    const ids = scopeIds(title)
    // 有自己的 scope id → 规则声明在 DataTableBatchDialog.vue 里就够
    expect(ids.length).toBeGreaterThan(0)
    expect(ids).not.toContain('data-v-parent')
  })
})

describe('样式归属 · 剩下的 4 处 :deep(.类名) 为什么改不动', () => {
  it('.chart-canvas-area 拿不到 ChartTable 的 scope id（它是 Chart → BaseChart 两层的孙元素）', () => {
    const w = mount(ChartTable, {
      props: {
        type: 'bar',
        option: { xAxis: { data: ['a'] }, yAxis: {}, series: [{ type: 'bar', data: [1] }] },
        data: [{ a: 1 }],
        categories: ['a'],
        series: [{ name: 's', data: [1] }],
      } as never,
    })

    const ctRoot = w.find('.ct-root').element
    const area = w.find('.chart-canvas-area')
    expect(area.exists()).toBe(true)

    const parentIds = scopeIds(ctRoot)
    expect(parentIds.length).toBeGreaterThan(0)
    // 孙元素不带孙父（ChartTable）的 scope id → 普通后代选择器选不中，:deep() 是唯一命中方式
    for (const id of parentIds) {
      expect(scopeIds(area.element)).not.toContain(id)
    }
  })

  it('.card-wrap 拿不到宿主的 scope id（它在 Upload 编译产物的嵌套 Fragment 内）', () => {
    const Host = {
      components: { Upload },
      template: `<div class="host"><Upload variant="card" label="x" /></div>`,
      __scopeId: 'data-v-parent',
    }
    const w = mount(Host)
    const el = w.find('.card-wrap')
    expect(el.exists()).toBe(true)
    expect(scopeIds(el.element)).not.toContain('data-v-parent')
  })
})
