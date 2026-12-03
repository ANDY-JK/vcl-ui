// DataTable 挂载级护栏测试（拆分重构前置 · 阶段 A）
// 锁定三处薄弱点的「组件装配路径」（composable 级行为另有 table-*.spec.ts 覆盖）：
//   1. 全屏 DOM 还原：退出后表格容器回到原父容器原位置（nextSibling 快照有效 / 失效走 append 回退）
//   2. 虚拟滚动切片：scrollTop 变化后仅渲染可视窗口行，总高由撑高占位元素保证
//   3. 行编辑闭环：双击进入编辑 → 改值 → 提交，显示更新且 emit cellChange
// 拆分前后都必须全绿（行为零变化安全网）。
import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper, type DOMWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import DataTable from '@/components/data/DataTable.vue'
import DataTableBatchDialog from '@/components/data/DataTableBatchDialog.vue'
import { useT } from '@/components/_internal/i18n'
import type { Column } from '@/components/data/composables/types'
import type { TableRow } from '@/components/_internal/api-any'

const t = useT()

const COLS: Column[] = [
  { key: 'name', title: '名称' },
  { key: 'value', title: '数值' },
]

function genRows(n: number): TableRow[] {
  return Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: `行${i}`, value: String(i) }))
}

/** 最小合法 props：关掉虚拟滚动/列宽测量/持久化，避免无关分支干扰薄弱点锁定 */
const MINIMAL = {
  columns: COLS,
  data: genRows(3),
  rowKey: 'id',
  virtualScroll: false,
  autoFit: false,
  persistence: 'none' as const,
}

/** 挂载到带前后兄弟节点的宿主容器（全屏还原测试用） */
function mountInHost(tableProps: Record<string, unknown> = MINIMAL): VueWrapper {
  return mount(
    defineComponent({
      setup() {
        // 静态 props 对象：测试内不再变更，无需响应式
        return () =>
          h('div', { class: 'host-wrap' }, [
            h('span', { class: 'before' }, 'B'),
            h(DataTable, tableProps),
            h('span', { class: 'after' }, 'A'),
          ])
      },
    }),
    { attachTo: document.body },
  )
}

/** 等待 DataTable 发出第 n 次 fullscreen-change（全屏 watch 异步收尾后才会 emit） */
async function waitFullscreenChange(dt: VueWrapper, n: number): Promise<void> {
  await vi.waitFor(() => {
    expect((dt.emitted('fullscreen-change') ?? []).length).toBeGreaterThanOrEqual(n)
  })
}

function fullscreenButton(scope: VueWrapper): DOMWrapper<HTMLButtonElement> | undefined {
  return scope
    .findAll('button')
    .find(
      (b) => b.attributes('title') === t('table.fullscreenShow') || b.attributes('title') === t('table.exitFullscreen'),
    ) as DOMWrapper<HTMLButtonElement> | undefined
}

const mounted: VueWrapper[] = []
function track<T extends VueWrapper>(w: T): T {
  mounted.push(w)
  return w
}

afterEach(() => {
  while (mounted.length) {
    const w = mounted.pop()!
    w.unmount()
  }
  document.body.innerHTML = ''
})

describe('DataTable 挂载级护栏 — 全屏 DOM 还原', () => {
  it('退出全屏：表格容器回到原父容器原位置（before/after 之间）', async () => {
    const w = track(mountInHost())
    const dt = w.findComponent(DataTable)
    const hostWrap = w.find('.host-wrap').element as HTMLElement
    const tableWrap = hostWrap.querySelector('.table-wrap') as HTMLElement
    expect(tableWrap).toBeTruthy()
    expect(tableWrap.parentElement).toBe(hostWrap)

    // 进入全屏（无 .sidebar → 无 250ms 导航收起延迟）
    const enterBtn = fullscreenButton(dt)
    expect(enterBtn).toBeTruthy()
    await enterBtn!.trigger('click')
    await waitFullscreenChange(dt, 1)
    expect((dt.emitted('fullscreen-change')![0] as unknown[])[0]).toBe(true)
    // 全屏态：容器移到 body 下
    expect(tableWrap.parentElement).toBe(document.body)
    expect(document.body.classList.contains('dt-fullscreen-active')).toBe(true)

    // 退出全屏
    const exitBtn = fullscreenButton(dt)
    await exitBtn!.trigger('click')
    await waitFullscreenChange(dt, 2)
    expect((dt.emitted('fullscreen-change')![1] as unknown[])[0]).toBe(false)
    // 还原：原父容器 + 原位置（nextSibling 快照有效 → insertBefore 分支）
    expect(tableWrap.parentElement).toBe(hostWrap)
    expect(tableWrap.previousElementSibling?.classList.contains('before')).toBe(true)
    expect(tableWrap.nextElementSibling?.classList.contains('after')).toBe(true)
    // 清理：fullscreen class / inline 定位样式
    expect(document.body.classList.contains('dt-fullscreen-active')).toBe(false)
    expect(tableWrap.style.top).toBe('')
    expect(tableWrap.style.height).toBe('')
  })

  it('退出全屏且原 nextSibling 快照已失效：走 append 回退分支（仍回原父容器，不丢节点）', async () => {
    const w = track(mountInHost())
    const dt = w.findComponent(DataTable)
    const hostWrap = w.find('.host-wrap').element as HTMLElement
    const tableWrap = hostWrap.querySelector('.table-wrap') as HTMLElement
    // 进入前快照 nextSibling：组件根为 fragment（Toast + .table-wrap），
    // 快照节点是其尾部锚点（注释节点或元素），组件全屏还原用的正是这个原始节点
    const snap = tableWrap.nextSibling
    expect(snap).toBeTruthy()

    await fullscreenButton(dt)!.trigger('click')
    await waitFullscreenChange(dt, 1)
    expect(tableWrap.parentElement).toBe(document.body)

    // 模拟全屏期间父容器 DOM 变动（路由切换等）：快照节点被移出原父容器 → 快照失效
    snap!.parentNode?.removeChild(snap!)

    await fullscreenButton(dt)!.trigger('click')
    await waitFullscreenChange(dt, 2)
    // 回退分支：appendChild 回原父容器末尾，节点不丢失
    expect(tableWrap.parentElement).toBe(hostWrap)
    expect(hostWrap.lastElementChild).toBe(tableWrap)
  })
})

describe('DataTable 挂载级护栏 — 虚拟滚动切片', () => {
  // 约定（useTableCore 虚拟窗口输出）：rowH=40（默认行高×缩放1）、overscan=10、
  // happy-dom 无真实布局 → containerHeight=0（可视行数 0），
  // 窗口 = [floor(scrollTop/40)-10, ceil(scrollTop/40)+10)
  it('500 行初始仅渲染窗口切片，底部撑高元素保证总高', async () => {
    const data = genRows(500)
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, maxHeight: '200px', virtualScroll: true },
      }),
    )
    const dt = w.findComponent(DataTable)
    expect(w.find('.table-scroll').exists()).toBe(true)

    // 初始 scrollTop=0：渲染行 = [0, 10) = 10 行 ≪ 500
    const dataRows = () => w.findAll('tbody tr').filter((r) => r.attributes('aria-hidden') !== 'true')
    expect(dataRows().length).toBe(10)
    // 底部撑高（占位样式在内部 td 上）：总高 = 500 × 40 = 20000px
    const placeholders = () => w.findAll('tbody tr[aria-hidden="true"]')
    expect(placeholders().length).toBe(1)
    expect(placeholders()[0].find('td').element.style.height).toBe('19600px')
    expect(w.find('table.data-table').exists()).toBe(true)
    void dt
  })

  it('scrollTop=1000 后窗口平移：顶部/底部占位与渲染行数锁定（offset 输出约定）', async () => {
    const data = genRows(500)
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, maxHeight: '200px', virtualScroll: true },
      }),
    )
    const sc = w.find('.table-scroll')
    sc.element.scrollTop = 1000
    await sc.trigger('scroll')
    // onTableScroll 经 rAF 更新 scrollTop（happy-dom rAF 走定时器）
    await vi.waitFor(() => {
      const rows = w.findAll('tbody tr').filter((r) => r.attributes('aria-hidden') !== 'true')
      expect(rows.length).toBe(20)
    })
    // 窗口 [15, 35)：顶部占位 15×40=600px，底部 (500-15-20)×40=18600px（占位样式在内部 td 上）
    const placeholders = w.findAll('tbody tr[aria-hidden="true"]')
    expect(placeholders.length).toBe(2)
    expect(placeholders[0].find('td').element.style.height).toBe('600px')
    expect(placeholders[1].find('td').element.style.height).toBe('18600px')
    // 总高守恒：顶部 + 渲染行 + 底部 = 500 × 40
    const rendered = w.findAll('tbody tr').filter((r) => r.attributes('aria-hidden') !== 'true').length
    expect(600 + rendered * 40 + 18600).toBe(500 * 40)
    // 首行显示索引 = virtualStartIndex（td 的 data-row-idx 与真实行号对齐）
    const firstRow = w.findAll('tbody tr').find((r) => r.attributes('aria-hidden') !== 'true')
    expect(firstRow!.find('td[data-col-idx="0"]').attributes('data-row-idx')).toBe('15')
  })
})

describe('DataTable 挂载级护栏 — 列设置面板区块（主子装配路径）', () => {
  it('工具栏按钮打开面板；面板隐藏列后主表格表头同步更新', async () => {
    const w = track(mountInHost())
    // 面板组件常驻挂载（Teleport 内 v-if），初始不渲染
    expect(document.querySelector('.dt-col-settings')).toBeNull()

    // 工具栏列设置按钮 → 打开面板
    const btn = w.find('.col-settings-btn')
    expect(btn.exists()).toBe(true)
    await btn.trigger('click')
    await nextTick()
    const panel = document.querySelector('.dt-col-settings')
    expect(panel).toBeTruthy()
    // 列列表渲染全部列
    expect(panel!.querySelectorAll('.dt-col-item').length).toBe(2)

    // 取消勾选第一列 → 主表格表头只剩一列（共享 hiddenColumns 引用生效）
    const checkbox = panel!.querySelector('.dt-col-item input[type="checkbox"]') as HTMLInputElement
    checkbox.click()
    await nextTick()
    const ths = w.findAll('thead th').filter((th) => !th.classes().includes('th-actions-col'))
    expect(ths.length).toBe(1)
    expect(ths[0].text()).toContain('数值')
  })
})

describe('DataTable 挂载级护栏 — 批量编辑弹窗区块（主子装配路径）', () => {
  it('勾选行 → 工具栏批量按钮 → 弹窗提交：emit batchChange（rowKeys 为选中键）', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, selectable: true },
      }),
    )
    // 勾选第一行（内部选中键由 useTableExtras 维护）
    await w.find('tbody td.td-checkbox input').setValue(true)
    await nextTick()
    // 批量按钮出现（无筛选/排序时唯一的 toolbar-clear 按钮）
    const batchBtn = w.find('button.toolbar-clear')
    expect(batchBtn.exists()).toBe(true)
    await batchBtn.trigger('click')

    // 弹窗（Teleport 到 body，从区块组件内查询）
    const dlg = w.findComponent(DataTableBatchDialog)
    expect(dlg.exists()).toBe(true)
    expect(dlg.find('.dt-note-editor').exists()).toBe(true)
    // 列下拉默认第一可见列 name
    expect((dlg.find('select.dt-note-editor-input').element as HTMLSelectElement).value).toBe('name')
    await dlg.find('input.dt-note-editor-input').setValue('批量值')
    await dlg.find('input.dt-note-editor-input').trigger('keydown', { key: 'Enter' })

    expect(w.emitted('batch-change')?.[0]).toEqual(['name', '批量值', ['r0']])
    // 提交后弹窗关闭
    expect(dlg.find('.dt-note-editor').exists()).toBe(false)
  })
})

describe('DataTable 挂载级护栏 — 分页脚注区块（主子装配路径）', () => {
  it('pageSize=2 × 5 行 → 3 页脚注；翻页 emit pageChange 且行数据切换', async () => {
    const data = genRows(5)
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, pageSize: 2, virtualScroll: false },
      }),
    )
    const pager = w.find('.table-pagination')
    expect(pager.exists()).toBe(true)
    // 3 个页码按钮 + 2 个前后翻页按钮
    const pageBtns = pager.findAll('.page-btn')
    expect(pageBtns.length).toBe(5)
    // 第 1 页数据
    expect(w.findAll('tbody tr')[0].text()).toContain('行0')
    expect(w.findAll('tbody tr').length).toBe(2)
    // 下一页
    await pageBtns[4].trigger('click')
    expect(w.emitted('page-change')?.[0]).toEqual([2, 2])
    expect(w.emitted('update:current-page')?.[0]).toEqual([2])
    await nextTick()
    // 第 2 页数据
    expect(w.findAll('tbody tr')[0].text()).toContain('行2')
    // 激活态页码为 2
    expect(pager.find('.page-btn.active').text()).toBe('2')
  })
})

describe('DataTable 挂载级护栏 — 工具栏区块（主子装配路径）', () => {
  it('全局搜索：展开输入框 → 防抖过滤数据行 → 收起恢复并清空关键词', async () => {
    vi.useFakeTimers()
    try {
      const w = track(mountInHost())
      const toolbar = w.find('.table-top-bar')
      expect(toolbar.exists()).toBe(true)
      // 展开搜索输入框
      await toolbar.find('.global-search-toggle').trigger('click')
      const input = toolbar.find('input.global-search-input')
      expect(input.exists()).toBe(true)
      // 输入关键词（v-model 直写主文件 globalSearch ref → 防抖过滤）
      await input.setValue('行1')
      await vi.advanceTimersByTimeAsync(250)
      await nextTick()
      // 只剩 1 行，计数显示过滤态
      expect(w.findAll('tbody tr').length).toBe(1)
      expect(toolbar.find('.toolbar-count').text()).toContain('1')
      // 收起（Escape）→ 清空关键词，数据恢复
      await input.trigger('keydown', { key: 'Escape' })
      await vi.advanceTimersByTimeAsync(250)
      await nextTick()
      expect(toolbar.find('input.global-search-input').exists()).toBe(false)
      expect(w.findAll('tbody tr').length).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })

  // v2（Q5）：onExport 回调 prop 收敛为 @export 事件——监听检测走 vnode.props（defineEmits 无 hasListeners）
  it('导出按钮：挂 @export 监听 → emit export（服务端导出接管，不产内置文件）', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, exportable: true, onExport: () => {} },
      }),
    )
    // 工具栏功能按钮共用 .toolbar-export-btn 类，CSV 导出按钮靠 title（i18n 文案）定位
    await w.find(`button[title="${t('table.downloadCsv')}"]`).trigger('click')
    expect(w.emitted('export')).toHaveLength(1)
  })
})

describe('DataTable 挂载级护栏 — 行编辑闭环', () => {
  it('双击进入编辑 → 改值 → blur 提交：显示更新且 emit cellChange', async () => {
    const data = [{ id: 'r1', name: '旧值' }]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, editable: true },
      }),
    )
    const td = w.find('td[data-row-idx="0"][data-col-idx="0"]')
    expect(td.exists()).toBe(true)
    await td.trigger('dblclick')

    const input = w.find('input.cell-edit-input')
    expect(input.exists()).toBe(true)
    expect((input.element as HTMLInputElement).value).toBe('旧值')

    const inputEl = input.element as HTMLInputElement
    inputEl.value = '新值'
    await input.trigger('input')
    await input.trigger('blur') // commitEdit

    // emit 装配路径：cellChange(rowKey, colKey, newValue)
    expect(w.emitted('cell-change')?.[0]).toEqual(['r1', 'name', '新值'])
    // 提交后退出编辑态，显示值经本地 override 更新
    expect(w.find('input.cell-edit-input').exists()).toBe(false)
    expect(w.find('td[data-row-idx="0"][data-col-idx="0"]').text()).toContain('新值')
  })

  it('编辑中 Enter 提交：同样 emit cellChange 并退出编辑态', async () => {
    const data = [{ id: 'r1', name: 'a' }]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, editable: true },
      }),
    )
    await w.find('td[data-row-idx="0"][data-col-idx="0"]').trigger('dblclick')
    const input = w.find('input.cell-edit-input')
    const inputEl = input.element as HTMLInputElement
    inputEl.value = 'b'
    await input.trigger('input')
    await input.trigger('keydown', { key: 'Enter' })

    expect(w.emitted('cell-change')?.[0]).toEqual(['r1', 'name', 'b'])
    expect(w.find('input.cell-edit-input').exists()).toBe(false)
    expect(w.find('td[data-row-idx="0"][data-col-idx="0"]').text()).toContain('b')
  })

  // 列值类型归一化的装配路径：模板双击 → 编辑框 → Enter → commitEdit → normalizeCellInput
  // （composable 级另有 table-edit.spec.ts 覆盖；这里锁的是「模板真的接上了」）
  it('type=date 列：双击输入 9/12 → 提交后显示当年 9月12日（Excel 习惯）', async () => {
    const typedCols: Column[] = [
      { key: 'name', title: '名称' },
      { key: 'day', title: '日期', type: 'date' },
    ]
    const data = [{ id: 'r1', name: 'a', day: '' }]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, columns: typedCols, editable: true },
      }),
    )
    await w.find('td[data-row-idx="0"][data-col-idx="1"]').trigger('dblclick')
    const input = w.find('input.cell-edit-input')
    const inputEl = input.element as HTMLInputElement
    inputEl.value = '9/12'
    await input.trigger('input')
    await input.trigger('keydown', { key: 'Enter' })

    const expected = `${new Date().getFullYear()}-09-12`
    expect(w.emitted('cell-change')?.[0]).toEqual(['r1', 'day', expected])
    // 关键：表格里显示的是归一化后的值，而不是原样 9/12
    expect(w.find('td[data-row-idx="0"][data-col-idx="1"]').text()).toContain(expected)
  })

  it('type=number 列：非法值 Enter 提交被拦截，保持编辑态且不落库', async () => {
    const typedCols: Column[] = [
      { key: 'name', title: '名称' },
      { key: 'amount', title: '金额', type: 'number' },
    ]
    const data = [{ id: 'r1', name: 'a', amount: '10' }]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, columns: typedCols, editable: true },
      }),
    )
    await w.find('td[data-row-idx="0"][data-col-idx="1"]').trigger('dblclick')
    const input = w.find('input.cell-edit-input')
    const inputEl = input.element as HTMLInputElement
    inputEl.value = 'abc'
    await input.trigger('input')
    await input.trigger('keydown', { key: 'Enter' })

    // 未落库、仍可继续输入（不把用户困在非法值上）
    expect(w.emitted('cell-change')).toBeUndefined()
    expect(w.find('input.cell-edit-input').exists()).toBe(true)
  })

  it('未声明 type 的列：提交值原样保留（存量表格零行为变化）', async () => {
    const data = [{ id: 'r1', name: 'a' }]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, editable: true },
      }),
    )
    await w.find('td[data-row-idx="0"][data-col-idx="0"]').trigger('dblclick')
    const input = w.find('input.cell-edit-input')
    const inputEl = input.element as HTMLInputElement
    inputEl.value = '9/12'
    await input.trigger('input')
    await input.trigger('keydown', { key: 'Enter' })

    expect(w.emitted('cell-change')?.[0]).toEqual(['r1', 'name', '9/12'])
  })

  it('type=date 列：改值后 blur 提交同样归一化（失焦路径与 Enter 路径同口径）', async () => {
    const typedCols: Column[] = [
      { key: 'name', title: '名称' },
      { key: 'day', title: '日期', type: 'date' },
    ]
    const data = [{ id: 'r1', name: 'a', day: '2026-08-03' }]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, columns: typedCols, editable: true },
      }),
    )
    await w.find('td[data-row-idx="0"][data-col-idx="1"]').trigger('dblclick')
    const input = w.find('input.cell-edit-input')
    const inputEl = input.element as HTMLInputElement
    inputEl.value = '9/12'
    await input.trigger('input')
    await input.trigger('blur')

    const expected = `${new Date().getFullYear()}-09-12`
    expect(w.emitted('cell-change')?.[0]).toEqual(['r1', 'day', expected])
    expect(w.find('td[data-row-idx="0"][data-col-idx="1"]').text()).toContain(expected)
  })

  it('Enter 提交后下移一行同列并直接续编（Excel 连续录入）', async () => {
    const data = [
      { id: 'r1', name: 'a' },
      { id: 'r2', name: 'b' },
    ]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, editable: true },
      }),
    )
    await w.find('td[data-row-idx="0"][data-col-idx="0"]').trigger('dblclick')
    const input = w.find('input.cell-edit-input')
    const inputEl = input.element as HTMLInputElement
    inputEl.value = '改a'
    await input.trigger('input')
    await input.trigger('keydown', { key: 'Enter' })
    await nextTick()
    await nextTick()

    expect(w.emitted('cell-change')?.[0]).toEqual(['r1', 'name', '改a'])
    // 直接落到下一行同列并进入编辑（不同行同列）
    const next = w.find('td[data-row-idx="1"][data-col-idx="0"] input.cell-edit-input')
    expect(next.exists()).toBe(true)
  })

  it('矩形选区右下角渲染填充柄；无选区时不渲染', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, editable: true },
      }),
    )
    // 初始无选区 → 无填充柄
    expect(w.find('.cell-fill-handle').exists()).toBe(false)

    // Ctrl+A 式的程序化选区：用 Shift+ArrowRight 从首格扩展
    await w.find('td[data-row-idx="0"][data-col-idx="0"]').trigger('click')
    await nextTick()
    // 单击也应给出填充柄（单选即最小选区）
    expect(w.find('.cell-fill-handle').exists()).toBe(true)
    // 填充柄位于选区右下角那一格
    expect(w.find('td[data-row-idx="0"][data-col-idx="0"] .cell-fill-handle').exists()).toBe(true)
  })

  it('填充拖拽中数据变更：取消拖拽并清理 body 类，不留悬空监听', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, editable: true },
      }),
    )
    await w.find('td[data-row-idx="0"][data-col-idx="0"]').trigger('click')
    await nextTick()
    const handle = w.find('.cell-fill-handle')
    expect(handle.exists()).toBe(true)

    // 启动拖拽：body 上出现拖拽标记类
    await handle.trigger('mousedown', { button: 0 })
    expect(document.body.classList.contains('dt-fill-dragging')).toBe(true)

    // 拖拽途中数据整体变化（筛选/分页/刷新）→ 索引已失效，应取消拖拽
    await w.setProps({ data: genRows(3), columns: COLS })
    await nextTick()
    expect(document.body.classList.contains('dt-fill-dragging')).toBe(false)
    // 预览也清空
    expect(w.find('.cell-fill-preview').exists()).toBe(false)
  })

  it('卸载组件时清理填充拖拽残留（不留悬空 document 监听）', async () => {
    const w = mount(DataTable, {
      attachTo: document.body,
      props: { ...MINIMAL, editable: true },
    })
    await w.find('td[data-row-idx="0"][data-col-idx="0"]').trigger('click')
    await nextTick()
    await w.find('.cell-fill-handle').trigger('mousedown', { button: 0 })
    expect(document.body.classList.contains('dt-fill-dragging')).toBe(true)

    w.unmount()
    expect(document.body.classList.contains('dt-fill-dragging')).toBe(false)
  })
})

describe('DataTable 挂载级护栏 — 交互体验第二批（撤销/重做按钮 · 归一化失败提示 · number 列呈现）', () => {
  it('撤销/重做按钮：无记录禁用；编辑后点击撤销回值，重做复原', async () => {
    const data = [{ id: 'r1', name: '旧值' }]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, editable: true },
      }),
    )
    const undoBtn = w.find(`button[title="${t('table.undo')}"]`)
    const redoBtn = w.find(`button[title="${t('table.redo')}"]`)
    expect(undoBtn.exists()).toBe(true)
    expect((undoBtn.element as HTMLButtonElement).disabled).toBe(true)
    expect((redoBtn.element as HTMLButtonElement).disabled).toBe(true)

    // 编辑一次：旧值 → 新值
    await w.find('td[data-row-idx="0"][data-col-idx="0"]').trigger('dblclick')
    const input = w.find('input.cell-edit-input')
    const inputEl = input.element as HTMLInputElement
    inputEl.value = '新值'
    await input.trigger('input')
    await input.trigger('blur')
    expect(w.find('td[data-row-idx="0"][data-col-idx="0"]').text()).toContain('新值')

    // 撤销 → 回原值；重做 → 复原
    expect((undoBtn.element as HTMLButtonElement).disabled).toBe(false)
    await undoBtn.trigger('click')
    expect(w.find('td[data-row-idx="0"][data-col-idx="0"]').text()).toContain('旧值')
    await redoBtn.trigger('click')
    expect(w.find('td[data-row-idx="0"][data-col-idx="0"]').text()).toContain('新值')
  })

  it('非编辑模式不渲染撤销/重做按钮（不给「有东西可撤」的假暗示）', async () => {
    const w = track(mountInHost({ ...MINIMAL, editable: false }))
    expect(w.find(`button[title="${t('table.undo')}"]`).exists()).toBe(false)
    expect(w.find(`button[title="${t('table.redo')}"]`).exists()).toBe(false)
  })

  it('归一化失败：Enter 提交非法值 → cell 级红圈提示气泡；继续输入消失，修正后提交', async () => {
    const typedCols: Column[] = [
      { key: 'name', title: '名称' },
      { key: 'amount', title: '金额', type: 'number' },
    ]
    const data = [{ id: 'r1', name: 'a', amount: '10' }]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data, columns: typedCols, editable: true },
      }),
    )
    await w.find('td[data-row-idx="0"][data-col-idx="1"]').trigger('dblclick')
    const input = w.find('input.cell-edit-input')
    const inputEl = input.element as HTMLInputElement
    inputEl.value = 'abc'
    await input.trigger('input')
    await input.trigger('keydown', { key: 'Enter' })
    // 保持编辑态 + cell 级提示（用户视线在格子里，不再依赖右下角 toast）
    expect(w.find('input.cell-edit-input').exists()).toBe(true)
    const hint = w.find('.cell-edit-invalid-hint')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toBe(t('table.invalidNumber'))
    expect(input.attributes('aria-invalid')).toBe('true')
    // 继续输入 → 旧失败提示过期即清除
    inputEl.value = 'abc2'
    await input.trigger('input')
    expect(w.find('.cell-edit-invalid-hint').exists()).toBe(false)
    // 修正为合法值 → 正常落库
    inputEl.value = '99'
    await input.trigger('input')
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('cell-change')?.[0]).toEqual(['r1', 'amount', '99'])
    expect(w.find('.cell-edit-invalid-hint').exists()).toBe(false)
  })

  it('F2 选中格进入编辑（Excel 惯例，全局 keydown 装配路径）', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data: [{ id: 'r1', name: 'a' }], editable: true },
      }),
    )
    await w.find('td[data-row-idx="0"][data-col-idx="0"]').trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2' }))
    await nextTick()
    expect(w.find('input.cell-edit-input').exists()).toBe(true)
  })

  it('number 列默认右对齐 + 等宽数字 + 移动端数字键盘（未声明 type 的列行为不变）', async () => {
    const cols: Column[] = [
      { key: 'name', title: '名称' },
      { key: 'amount', title: '金额', type: 'number' },
    ]
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, data: [{ id: 'r1', name: 'a', amount: '1' }], columns: cols, editable: true },
      }),
    )
    const numTd = w.find('td[data-row-idx="0"][data-col-idx="1"]')
    expect(numTd.element.style.textAlign).toBe('right')
    expect(numTd.classes()).toContain('cell-numeric')
    // 未声明 type 的列保持默认左对齐
    expect(w.find('td[data-row-idx="0"][data-col-idx="0"]').element.style.textAlign).toBe('left')
    // 移动端键盘提示：number 列 decimal
    await numTd.trigger('dblclick')
    expect(w.find('input.cell-edit-input').attributes('inputmode')).toBe('decimal')
  })
})

/* ═══════════ 选项列着色口径（第 190 轮） ═══════════
 *
 * 第 189 轮修好 optColor 的字符串比较后，还有一层口径问题：
 * 调用点传的是 `cellVal(...)` —— **显示文本**（含 col.render 的结果）。
 * 而"状态列配徽标"的常规写法是 `options` + `render`（显示"待办"而非 1），
 * 于是 optColor 拿到 "待办"、选项值是 1，仍然匹配不上，颜色依旧不生效。
 * 着色应当按**取值**匹配（配置的 value），与显示文本无关。
 */
describe('选项列着色：按取值匹配，与 render 无关', () => {
  const OPT_COL = (render?: (v: unknown) => string): Column => ({
    key: 's',
    title: '状态',
    options: [{ value: 1, label: '待办', color: '#ef4444' }],
    ...(render ? { render } : {}),
  })

  const colorOf = (w: VueWrapper): string => {
    const span = w.find('.cell-text-inner span[style]')
    return span.exists() ? (span.element as HTMLElement).style.color : ''
  }

  it('无 render：按原值着色（数字 value 也命中）', async () => {
    const w = mount(DataTable, {
      props: { ...MINIMAL, columns: [OPT_COL()], data: [{ id: 'r1', s: 1 }] },
      attachTo: document.body,
    })
    await nextTick()
    expect(['#ef4444', 'rgb(239, 68, 68)']).toContain(colorOf(w))
  })

  it('**有 render（显示标签）时仍按取值着色**（旧实现拿显示文本比，颜色丢失）', async () => {
    const w = mount(DataTable, {
      props: {
        ...MINIMAL,
        columns: [OPT_COL((v) => (v === 1 ? '待办' : '其他'))],
        data: [{ id: 'r1', s: 1 }],
      },
      attachTo: document.body,
    })
    await nextTick()
    expect(w.text(), '显示的是标签').toContain('待办')
    expect(['#ef4444', 'rgb(239, 68, 68)'], '颜色也要在').toContain(colorOf(w))
  })

  it('取值未命中选项 → 不着色（inherit）', async () => {
    const w = mount(DataTable, {
      props: { ...MINIMAL, columns: [OPT_COL()], data: [{ id: 'r1', s: 99 }] },
      attachTo: document.body,
    })
    await nextTick()
    expect(colorOf(w)).toBe('inherit')
  })
})

/* ═══════════ col.cell / #cell 插槽的值通道口径（TD-86 第三项核对） ═══════════
 *
 * TD-86 记下三处"显示文本 vs 取值"待核对位置，着色（第 189/190 轮）、筛选与搜索
 * （第 191 轮）都已核完，这是最后一处：col.cell 与 #cell 插槽拿到的 value 是哪条通道。
 *
 * 核对结论（**无缺陷，钉住契约**）：两处都走 cellShow —— 显示通道。
 * - col.render 的结果**会**先套上（cellShow → cellVal → getCellText 含 render）；
 * - 占位符在 render **之后**：render 对空值返回非空串时，占位符被 render 结果顶掉
 *   （render 的职责就是给每个值配显示文本，含空值 —— 职责边界，不是占位符失效）；
 *   render 不在或产空白时才回落 blankText；
 * - 本地编辑覆盖值优先（改完 cell 立即看到新值）。
 * 该路径上没有任何"按配置匹配"的逻辑（着色走 cellRaw），所以两条通道在这里
 * 各司其职：渲染吃显示文本，配置匹配吃取值。
 *
 * 为什么值得钉住：这是 col.cell/`#cell` 插槽 value 语义的唯一行为级用例
 * （此前全仓零覆盖）。将来有人"统一两通道"或改 cellShow 签名时，这几条
 * 断言就是护栏。
 */
describe('col.cell / #cell 插槽：按显示文本通道（TD-86 第三项核对）', () => {
  const CELL_COL = (): Column => ({
    key: 's',
    title: '状态',
    render: (v) => `R:${String(v ?? '')}`,
    cell: (v) => `<b>CELL[${String(v)}]</b>`,
  })
  const PLAIN_CELL_COL = (): Column => ({
    key: 's',
    title: '状态',
    cell: (v) => `<b>CELL[${String(v)}]</b>`,
  })

  it('col.cell 收到 render 后的显示文本（不是原始值）', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, columns: [CELL_COL()], data: [{ id: 'r1', s: 1 }] },
      }),
    )
    await nextTick()
    expect(w.text()).toContain('CELL[R:1]')
  })

  it('空值 + render：col.cell 收到 render 的结果（render 顶掉占位符）', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, columns: [CELL_COL()], data: [{ id: 'r1', s: '' }] },
      }),
    )
    await nextTick()
    expect(w.text()).toContain('CELL[R:]')
  })

  it('空值无 render：col.cell 收到占位符（blankText 默认 "-"），不是原空值', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, columns: [PLAIN_CELL_COL()], data: [{ id: 'r1', s: '' }] },
      }),
    )
    await nextTick()
    expect(w.text()).toContain('CELL[-]')
  })

  it('blankText 传空串关闭占位：col.cell 收到原空值', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, columns: [PLAIN_CELL_COL()], data: [{ id: 'r1', s: '' }], blankText: '' },
      }),
    )
    await nextTick()
    expect(w.text()).toContain('CELL[]')
  })

  it('#cell 插槽同口径：value 是 render 后的显示文本（插槽优先于 col.cell）', async () => {
    const w = track(
      mount(DataTable, {
        attachTo: document.body,
        props: { ...MINIMAL, columns: [CELL_COL()], data: [{ id: 'r1', s: 1 }] },
        slots: {
          cell: `<template #cell="{ column, row, value }"><i class="slot-probe">S[{{ value }}]</i></template>`,
        },
      }),
    )
    await nextTick()
    expect(w.find('.slot-probe').exists()).toBe(true)
    expect(w.find('.slot-probe').text()).toBe('S[R:1]')
    // 插槽存在时 col.cell 不再执行
    expect(w.text()).not.toContain('CELL[')
  })
})
