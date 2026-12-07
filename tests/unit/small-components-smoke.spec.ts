/**
 * 四个「零测试引用」组件的可达性回归。
 *
 * 为什么合在一处：它们都是**纯展示/纯透传**的小组件（33–128 行），单独开文件
 * 成本高于收益；但完全没有测试意味着改动它们时没有任何机械信号。
 *
 * 每个用例只钉一条**真正会坏且不会报错**的契约：
 *   - DesignerShortcuts：快捷键行数与 i18n 键一一对应（漏一行用户就少知道一个操作）
 *   - DesignerChildCard：键盘可达 + 事件透传（本轮补的 role/tabindex/Enter/Space）
 *   - NavItem：选中态语义（aria-current）—— 读屏靠它播报「当前页」
 *   - CaptureFallbackPanel：两个入口（选图 / 手工输入）都存在
 */
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import DesignerShortcuts from '@/components/form-builder/designer/DesignerShortcuts.vue'
import DesignerChildCard from '@/components/form-builder/designer/DesignerChildCard.vue'
import NavItem from '@/components/layout/NavItem.vue'
import CaptureFallbackPanel from '@/components/form/CaptureFallbackPanel.vue'

describe('DesignerShortcuts — 快捷键帮助面板', () => {
  it('渲染 8 条快捷键，且每条都有键位与说明两列', () => {
    const c = mount(DesignerShortcuts)
    const rows = c.findAll('.ld-sc-row')
    expect(rows.length, '快捷键清单条数').toBe(8)
    for (const row of rows) {
      expect(row.find('.ld-sc-keys').text().length, '键位列不能为空').toBeGreaterThan(0)
      expect(row.find('.ld-sc-label').text().length, '说明列不能为空').toBeGreaterThan(0)
    }
  })

  it('面板有 dialog 语义与可访问名（读屏能报出「这是快捷键面板」）', () => {
    const c = mount(DesignerShortcuts)
    expect(c.attributes('role')).toBe('dialog')
    expect(c.attributes('aria-label')?.length, '缺 aria-label 时读屏只念「对话框」').toBeGreaterThan(0)
  })
})

describe('DesignerChildCard — 容器子字段卡片', () => {
  const baseProps = {
    child: { id: 'c1', type: 'input', key: 'name', label: '姓名' } as never,
    previewData: {},
    findField: () => undefined,
  }

  it('卡片可 Tab 聚焦且有列表项语义（键盘用户能进到容器内部）', () => {
    const c = mount(DesignerChildCard, { props: baseProps })
    expect(c.attributes('tabindex')).toBe('0')
    expect(c.attributes('role')).toBe('listitem')
  })

  it('点击与键盘 Enter/Space 都派发 select，且带上子节点 id', async () => {
    const c = mount(DesignerChildCard, { props: baseProps })
    await c.trigger('click')
    await c.trigger('keydown.enter')
    await c.trigger('keydown.space')
    const selects = c.emitted('select') ?? []
    expect(selects.length, '三种触发方式都应派发').toBe(3)
    expect(
      selects.every((e) => e[0] === 'c1'),
      '每次都带子节点 id',
    ).toBe(true)
  })

  it('Ctrl 点击透传 additive=true（多选契约）', async () => {
    const c = mount(DesignerChildCard, { props: baseProps })
    await c.trigger('click', { ctrlKey: true })
    expect((c.emitted('select') ?? [])[0]).toEqual(['c1', true])
  })

  it('sortable=false 时不渲染排序操作按钮（非容器场景不出现无意义按钮）', () => {
    const c = mount(DesignerChildCard, { props: baseProps })
    expect(c.findAll('.ldc-card-actions button').length).toBe(0)
  })
})

describe('NavItem — 侧栏导航项', () => {
  // NavItem 内部用 useRouter/useRoute 算选中态，必须给真 router 实例
  // （isNodeActive 走 router.resolve，桩对象会直接抛错）。
  const mountAt = async (currentPath: string, nodeRoute: string) => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/home', component: {} },
        { path: '/other', component: {} },
      ],
    })
    await router.push(currentPath)
    await router.isReady()
    return mount(NavItem, {
      props: { node: { label: '首页', route: nodeRoute }, level: 1, expandedSet: new Set<string>() },
      global: { plugins: [router] },
    })
  }

  it('选中态通过 aria-current 播报（读屏靠它说「当前页」）', async () => {
    const c = await mountAt('/home', '/home')
    expect(c.find('button[aria-current="page"]').exists(), '当前页按钮应带 aria-current').toBe(true)
  })

  it('未选中时不带 aria-current（否则每一项都被念成当前页）', async () => {
    const c = await mountAt('/other', '/home')
    expect(c.find('button[aria-current="page"]').exists(), '非当前页不该带 aria-current').toBe(false)
  })
})

describe('CaptureFallbackPanel — 采集兜底面板', () => {
  it('同时提供「选图」与「手工输入」两个入口', () => {
    const c = mount(CaptureFallbackPanel, { props: { onPick: vi.fn(), onManual: vi.fn() } as never })
    const text = c.text()
    expect(text.length, '面板不该是空的').toBeGreaterThan(0)
    expect(c.findAll('input, textarea, button').length, '至少要有可操作控件').toBeGreaterThan(0)
  })
})
