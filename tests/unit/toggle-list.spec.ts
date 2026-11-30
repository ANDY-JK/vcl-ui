/**
 * ToggleList · 开关回写 / 按钮变体 / 键盘可达（第 166 轮）
 *
 * 覆盖率实测该文件**分支仅 40.4%**（全库倒数第 4），`onToggle`（开关切换回写）、
 * button 变体、空态/加载态文案**全都未被执行过**。它是公开组件（data 域导出）。
 *
 * 本轮重点验证一处疑似缺陷：整行绑了 `@keydown.space.prevent`，若焦点在内层
 * `<input type="checkbox">` 上，按键冒泡到行 → `.prevent` 把默认行为（切换复选框）吃掉，
 * 而 `onItemClick` 又因 `target !== currentTarget` 提前 return —— **键盘用户无法用空格切开关**。
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import ToggleList from '@/components/data/ToggleList.vue'

const items = () => [
  { id: 1, display_name: '甲', description: '描述甲', icon: 'star', is_enabled: true },
  { id: 2, display_name: '乙', description: '描述乙', icon: 'heart', is_enabled: false },
]

const mountList = (props: Record<string, unknown> = {}) =>
  mount(ToggleList, { props: { items: items(), ...props } })

const rows = (w: ReturnType<typeof mountList>) => w.findAll('.list-item')

describe('ToggleList · 开关切换回写（onToggle）', () => {
  it('勾选开关：emit toggle(行, 新值) 且**行数据被同步回写**', async () => {
    const data = items()
    const w = mount(ToggleList, { props: { items: data } })
    const box = w.findAll('.toggle-input')[1] // 乙 当前 false
    ;(box.element as HTMLInputElement).checked = true
    await box.trigger('change')

    const ev = w.emitted('toggle')?.at(-1) as [Record<string, unknown>, boolean]
    expect(ev[1], '新值应为 true').toBe(true)
    expect((ev[0] as { id: number }).id, '第一个参数应是该行对象').toBe(2)
    expect(data[1].is_enabled, '行数据必须被同步回写，否则 extraColumns 状态标签不更新').toBe(true)
    w.unmount()
  })

  it('取消勾选同样回写 false', async () => {
    const data = items()
    const w = mount(ToggleList, { props: { items: data } })
    const box = w.findAll('.toggle-input')[0] // 甲 当前 true
    ;(box.element as HTMLInputElement).checked = false
    await box.trigger('change')
    expect(data[0].is_enabled).toBe(false)
    w.unmount()
  })

  it('自定义 toggleField 生效（读写的都是该字段）', async () => {
    const data = [{ id: 1, display_name: '甲', flag: false }]
    const w = mount(ToggleList, { props: { items: data, toggleField: 'flag' } })
    const box = w.find('.toggle-input')
    ;(box.element as HTMLInputElement).checked = true
    await box.trigger('change')
    expect((data[0] as Record<string, unknown>).flag).toBe(true)
    w.unmount()
  })

  it('行缺少该开关字段时不渲染开关（不误显示为 off）', () => {
    const data = [{ id: 1, display_name: '甲' }] // 无 is_enabled
    const w = mount(ToggleList, { props: { items: data } })
    expect(w.find('.toggle-input').exists()).toBe(false)
    w.unmount()
  })

  it('disabled 时开关被禁用', () => {
    const w = mountList({ disabled: true })
    w.findAll('.toggle-input').forEach((b) => expect((b.element as HTMLInputElement).disabled).toBe(true))
    w.unmount()
  })
})

describe('ToggleList · 行点击 vs 内层控件（不得互相抢事件）', () => {
  it('点行 → emit item-click', async () => {
    const w = mountList()
    await rows(w)[0].trigger('click')
    expect(w.emitted('item-click')?.length).toBe(1)
    w.unmount()
  })

  it('**点开关不应同时触发 item-click**（label 上 @click.stop）', async () => {
    const w = mountList()
    await w.find('.item-toggle').trigger('click')
    await nextTick()
    expect(w.emitted('item-click'), '点开关却把整行点击也发出去了').toBeUndefined()
    w.unmount()
  })

  it('行内按 Enter → emit item-click（公开契约）', async () => {
    const w = mountList()
    await rows(w)[0].trigger('keydown.enter')
    expect(w.emitted('item-click')?.length).toBe(1)
    w.unmount()
  })

  it('行本身按空格 → emit item-click 且 preventDefault（否则页面跟着滚动）', async () => {
    const w = mountList()
    const row = rows(w)[0]
    const ev = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    ;(row.element as HTMLElement).dispatchEvent(ev)
    await nextTick()
    expect(w.emitted('item-click')?.length, '行本身空格要发整行点击').toBe(1)
    expect(ev.defaultPrevented, '行本身空格未 preventDefault → 会连带滚动页面').toBe(true)
    w.unmount()
  })

  it('行内按空格 → emit item-click', async () => {
    const w = mountList()
    await rows(w)[0].trigger('keydown.space')
    expect(w.emitted('item-click')?.length).toBe(1)
    w.unmount()
  })

  it('**焦点在复选框上按空格：必须切换开关，且不得触发 item-click**', async () => {
    const data = items()
    const w = mount(ToggleList, { props: { items: data } })
    const box = w.findAll('.toggle-input')[1]

    // 真实浏览器里：焦点在 checkbox 上按空格 → keydown 冒泡到行（行上有 .prevent）
    // → 默认行为被取消 → 复选框不切换。这里用一个可取消的 keydown 复现该链路。
    const ev = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    ;(box.element as HTMLElement).dispatchEvent(ev)
    await nextTick()

    expect(ev.defaultPrevented, '空格在复选框上被 preventDefault → 键盘用户无法切换开关').toBe(false)
    expect(w.emitted('item-click'), '内层控件的按键不该被当成整行点击').toBeUndefined()
    w.unmount()
  })
})

describe('ToggleList · 空格键语义（浏览器默认行为层）', () => {
  it('焦点在开关上按空格 → 复选框状态翻转（模拟浏览器默认动作）', async () => {
    const data = items()
    const w = mount(ToggleList, { props: { items: data } })
    const box = w.findAll('.toggle-input')[1] // 乙：当前 false
    const el = box.element as HTMLInputElement
    expect(el.checked).toBe(false)

    const ev = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    el.dispatchEvent(ev)
    await nextTick()

    // 浏览器在 keydown 未被取消时才执行"切换 checkbox"这一默认动作
    if (!ev.defaultPrevented) {
      el.checked = !el.checked
      await box.trigger('change')
    }

    expect(el.checked, '空格没生效 → 键盘用户切不动开关').toBe(true)
    expect(data[1].is_enabled, '切换后必须回写行数据').toBe(true)
    w.unmount()
  })

  it('焦点在 button 变体的按钮上按空格 → 不触发 item-click（归按钮自己）', async () => {
    const w = mount(ToggleList, {
      props: { items: [{ id: 1, display_name: '张三', description: '北京' }], variant: 'button' },
    })
    const btn = w.find('.item-action-btn')
    const ev = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    ;(btn.element as HTMLElement).dispatchEvent(ev)
    await nextTick()
    expect(ev.defaultPrevented, '按钮上的空格被行拦掉 → 无法用键盘触发').toBe(false)
    expect(w.emitted('item-click'), '按钮上的空格不该冒成整行点击').toBeUndefined()
    w.unmount()
  })
})

describe('ToggleList · button 变体', () => {
  // 注意：button 变体的 address 取自 descriptionField（默认 'description'），不是 address 字段
  const btnItems = () => [{ id: 1, display_name: '张三', phone: '13800138000', description: '北京' }]

  it('渲染按钮并 emit button-click（含 name/phone/address/item）', async () => {
    const data = btnItems()
    const w = mount(ToggleList, { props: { items: data, variant: 'button', buttonLabel: '寄件' } })
    const btn = w.find('.item-action-btn')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toBe('寄件')
    await btn.trigger('click')

    const payload = w.emitted('button-click')?.at(-1)?.[0] as Record<string, unknown>
    expect(payload.name).toBe('张三')
    expect(payload.phone, 'phone 取自 phoneField').toBe(data[0].phone)
    expect(payload.address, 'address 取自 descriptionField').toBe(data[0].description)
    expect((payload.item as { id: number }).id, 'item 应携带该行').toBe(data[0].id)
    w.unmount()
  })

  it('未传 buttonLabel → 用内置文案（不为空）', () => {
    const w = mount(ToggleList, { props: { items: btnItems(), variant: 'button' } })
    expect(w.find('.item-action-btn').text().trim().length).toBeGreaterThan(0)
    w.unmount()
  })

  it('缺 phone/address 字段时降级为空串（不渲染 undefined）', async () => {
    const w = mount(ToggleList, { props: { items: [{ id: 9, display_name: '李四' }], variant: 'button' } })
    await w.find('.item-action-btn').trigger('click')
    const p = w.emitted('button-click')?.at(-1)?.[0] as Record<string, unknown>
    expect(p.phone).toBe('')
    expect(p.address).toBe('')
    w.unmount()
  })

  it('**正常状态点按钮不得冒成整行点击**（按钮上必须有 @click.stop）', async () => {
    const w = mount(ToggleList, { props: { items: btnItems(), variant: 'button' } })
    await w.find('.item-action-btn').trigger('click')
    await nextTick()
    expect(w.emitted('button-click')?.length, '前置：按钮点击本身要发出').toBe(1)
    expect(w.emitted('item-click'), '点按钮却把整行点击也发出去了（缺 @click.stop）').toBeUndefined()
    w.unmount()
  })

  it('点按钮不触发 item-click；disabled 时按钮禁用', async () => {
    const w = mount(ToggleList, { props: { items: btnItems(), variant: 'button', disabled: true } })
    await w.find('.item-action-btn').trigger('click')
    expect(w.emitted('item-click')).toBeUndefined()
    expect((w.find('.item-action-btn').element as HTMLButtonElement).disabled).toBe(true)
    w.unmount()
  })

  it('button 变体不渲染开关（两种变体互斥）', () => {
    const w = mount(ToggleList, { props: { items: btnItems(), variant: 'button' } })
    expect(w.find('.toggle-input').exists()).toBe(false)
    w.unmount()
  })
})

describe('ToggleList · 空态 / 加载态 / 追加列', () => {
  it('加载态显示 Loading，不显示行', () => {
    const w = mount(ToggleList, { props: { items: [], isLoading: true } })
    expect(w.find('.list-items').exists()).toBe(false)
    expect(w.text().length).toBeGreaterThan(0)
    w.unmount()
  })

  it('空数据 → 显示内置空文案', () => {
    const w = mount(ToggleList, { props: { items: [] } })
    expect(w.find('.list-items').exists()).toBe(false)
    expect(w.text().trim().length).toBeGreaterThan(0)
    w.unmount()
  })

  it('自定义 emptyText 优先于内置文案', () => {
    const w = mount(ToggleList, { props: { items: [], emptyText: '暂无设备' } })
    expect(w.text()).toContain('暂无设备')
    w.unmount()
  })

  it('extraColumns：逐列渲染取值', () => {
    const w = mountList({ extraColumns: [{ key: 'status', label: '状态' }] })
    expect(w.find('.item-extras').exists()).toBe(true)
    w.unmount()
  })

  it('行缺图标/描述时对应块不渲染（不留空占位）', () => {
    const w = mount(ToggleList, { props: { items: [{ id: 1, display_name: '仅标题' }] } })
    expect(w.find('.item-icon').exists()).toBe(false)
    expect(w.find('.item-desc').exists()).toBe(false)
    w.unmount()
  })
})

describe('ToggleList · 长文本布局契约（标题换行 / 追加列不被压缩）', () => {
  /**
   * 为什么是源码契约而不是 getComputedStyle：
   * vitest 未开 `css: true`，SFC 的 scoped 样式不会注入 happy-dom 文档，
   * 计算样式读不到这几条声明（读到的空值会变成假绿）。因此直接对样式文件断言。
   */
  const CSS = readFileSync('src/components/data/toggle-list-scoped.css', 'utf8')
  const compact = (s: string) => s.replace(/\s+/g, '')

  /** 取类选择器规则体；只认整条选择器，避免 `.item-title` 命中 `.item-title-x` */
  function ruleBody(selector: string): string {
    const re = new RegExp(`(?:^|\\n)\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm')
    const m = CSS.match(re)
    expect(m, `样式文件里找不到 ${selector} 规则`).toBeTruthy()
    return m![1]!
  }

  it('**标题整段换行**：.item-title 有 min-width:0 + overflow-wrap:anywhere，且不裁剪', () => {
    const body = compact(ruleBody('.item-title'))
    expect(body, '缺 min-width:0 → flex 子项按内容撑开，长标题会把 extras 挤出容器').toContain('min-width:0')
    expect(body, '缺 overflow-wrap:anywhere → 无空格长串无法断行，只能溢出').toContain('overflow-wrap:anywhere')
    // 用户已选定"整段换行"，不允许偷偷回到 clamp/省略号
    expect(body, '标题不得再用 line-clamp 截断').not.toContain('line-clamp')
    expect(body, '标题不得再用 ellipsis 截断').not.toContain('text-overflow')
    expect(body, '标题不得再用 nowrap 压成一行').not.toContain('white-space:nowrap')
  })

  it('**描述同样允许断行**：.item-desc 有 overflow-wrap:anywhere', () => {
    expect(compact(ruleBody('.item-desc'))).toContain('overflow-wrap:anywhere')
  })

  it('**追加列不被压缩**：.item-extras 有 flex-shrink:0 + white-space:nowrap', () => {
    const body = compact(ruleBody('.item-extras'))
    expect(body, '缺 flex-shrink:0 → 主内容会把 extras 挤扁').toContain('flex-shrink:0')
    expect(body, '缺 white-space:nowrap → 状态标签会折行').toContain('white-space:nowrap')
  })

  it('**主内容占据剩余空间且可收缩**：.item-content 保持 flex:1 + min-width:0', () => {
    const body = compact(ruleBody('.item-content'))
    expect(body, '内容列必须 flex:1 吃掉剩余宽度').toContain('flex:1')
    expect(body, '内容列必须 min-width:0，否则长标题仍会撑破行').toContain('min-width:0')
  })

  it('渲染层：无空格长标题完整落在 .item-title 里（不截断、不丢字）', () => {
    const longTitle = 'A'.repeat(120)
    const w = mount(ToggleList, {
      props: {
        items: [{ id: 1, display_name: longTitle, is_enabled: true }],
        extraColumns: [{ key: 'status', label: '状态' }],
      },
    })
    expect(w.find('.item-title').text(), '标题文本被裁剪 → 用户看不全名称').toBe(longTitle)
    // 结构上 extras 与主内容是同级兄弟，压缩只可能发生在 flex 布局层（上一条已锁 flex-shrink:0）
    const row = w.find('.list-item')
    const kinds = row.findAll(':scope > div').map((n) => n.classes()[0])
    expect(kinds.indexOf('item-content')).toBeLessThan(kinds.indexOf('item-extras'))
    w.unmount()
  })
})
