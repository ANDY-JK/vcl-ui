/**
 * useDesignerPanels — 设计器三面板宽度 / 显隐管理（拆分自 FormDesigner.vue，超 800 行整改）
 *
 * 职责：面板拖拽调宽 + localStorage 持久化。
 * 窄屏自动收起大纲列已由 CSS @container 替代（designer-layout.css），不再需要 JS 检测。
 * FormDesigner 只保留调用与模板绑定，宽度语义与持久化细节收口在此。
 */
import { ref, computed } from 'vue'

/** 宽度与显隐的持久化 key（同一浏览器记住用户调过的布局） */
const PANEL_STORE_KEY = 'vcl-designer-panels'
/** 面板宽度下限/上限：再窄放不下内容，再宽会把画布挤没 */
const PANEL_MIN_W = 150
const PANEL_MAX_W = 420

/**
 * 面板宽度存**设计尺寸**（220/190/290，clamp 150~420），渲染时才乘 --vcl-scale：
 * 模板写 `width: max(150px, calc(Npx * var(--vcl-scale)))`，150px 是可用性地板
 * （0.55 时 220*0.55=121，纯 calc 会跌破地板，故用 CSS max 兜住）。
 * 尺子＝tokens.css --vcl-scale（现行曲线 0.55~0.9）。
 * 用户拖过/存过布局则由 restorePanels 覆盖，永不强行改。
 */

/**
 * 真实渲染值探针：借一个隐藏元素把 --vcl-scale 落进布局的结果量出来。
 * 自定义属性的计算值是未化简的记号流，getComputedStyle 读不出数字；
 * 只有落到布局里才能拿到真值——这是与 CSS 唯一不会失步的镜子，
 * 曲线怎么改它都自动跟。
 * 探针不可用（SSR / 测试环境不解析 CSS 变量布局，量到 0）时回落 1。
 * 拖拽换算与旧值迁移都用它除当前 scale。
 */
function renderedScale(): number {
  if (typeof document !== 'undefined' && typeof document.body !== 'undefined') {
    const probe = document.createElement('div')
    probe.style.cssText =
      'position:absolute;visibility:hidden;pointer-events:none;width:calc(100px * var(--vcl-scale));'
    document.body.appendChild(probe)
    const pw = probe.getBoundingClientRect().width
    probe.remove()
    const scale = pw / 100
    if (pw > 0 && Number.isFinite(scale) && scale >= 0.1 && scale <= 4) return scale
  }
  return 1
}

export function useDesignerPanels() {
  const paletteW = ref(clampPanelW(220))
  const outlineW = ref(clampPanelW(190))
  const propsW = ref(clampPanelW(290))
  const showPalette = ref(true)
  const showOutline = ref(true)
  const showProps = ref(true)
  const resizing = ref<'palette' | 'outline' | 'props' | null>(null)
  /** 大纲列实际可见性 = 用户开关（窄屏自动收起由 CSS @container 控制） */
  const outlineVisible = computed(() => showOutline.value)

  function clampPanelW(w: number): number {
    return Math.min(PANEL_MAX_W, Math.max(PANEL_MIN_W, Math.round(w)))
  }

  function persistPanels(): void {
    try {
      localStorage.setItem(
        PANEL_STORE_KEY,
        JSON.stringify({
          paletteW: paletteW.value,
          outlineW: outlineW.value,
          propsW: propsW.value,
          showPalette: showPalette.value,
          showOutline: showOutline.value,
          showProps: showProps.value,
        }),
      )
    } catch {
      // 隐私模式 / 配额满：记不住不影响使用
    }
  }

  function restorePanels(): void {
    // SSR 安全：localStorage 在无 window 环境是未定义标识符，先于 try 拦截
    if (typeof localStorage === 'undefined') return
    try {
      const raw = localStorage.getItem(PANEL_STORE_KEY)
      if (!raw) return
      const saved = JSON.parse(raw) as Partial<{
        paletteW: number
        outlineW: number
        propsW: number
        showPalette: boolean
        showOutline: boolean
        showProps: boolean
      }>
      // 旧值是按上一视口缩放后的 px；先除当前 scale 还原成设计值再 clamp
      if (typeof saved.paletteW === 'number') paletteW.value = clampPanelW(saved.paletteW / renderedScale())
      if (typeof saved.outlineW === 'number') outlineW.value = clampPanelW(saved.outlineW / renderedScale())
      if (typeof saved.propsW === 'number') propsW.value = clampPanelW(saved.propsW / renderedScale())
      if (typeof saved.showPalette === 'boolean') showPalette.value = saved.showPalette
      if (typeof saved.showOutline === 'boolean') showOutline.value = saved.showOutline
      if (typeof saved.showProps === 'boolean') showProps.value = saved.showProps
    } catch {
      // 缓存损坏：回落默认宽度
    }
  }

  restorePanels()

  /**
   * 当前拖拽的清理句柄。
   *
   * 为什么需要（第 164 轮实测）：原实现每次 startResize 都把 onMove/onUp 两个监听挂到 window，
   * 而 onUp 只解绑**自己那一对**。于是「第一根分隔条还没松手就按下第二根」时，第一对的
   * mousemove 永远留在 window 上 —— 松手后鼠标一动，**旧面板仍在跟着变宽**（幽灵拖拽），
   * 且 `resizing` 会被旧闭包写成错误的值。组件卸载同理：拖拽中途设计器切走/关闭，
   * 监听继续改已卸载组件的状态（且没有任何人再能解绑它）。
   *
   * 收口成一个句柄：新拖拽开始前先停掉旧的，卸载时调 stopResize 即可。
   */
  let activeCleanup: (() => void) | null = null

  /** 停掉当前拖拽（若有）：解绑 window 监听、清 resizing。重复调用安全。 */
  function stopResize(): void {
    if (activeCleanup) {
      activeCleanup()
      activeCleanup = null
    }
    resizing.value = null
  }

  /** 拖分隔条调宽（属性面板在右侧，向左拖才变宽） */
  function startResize(key: 'palette' | 'outline' | 'props', e: MouseEvent): void {
    e.preventDefault()
    // 新拖拽开始前先收掉旧的：否则两对监听并存，松手只能停掉后一对
    stopResize()
    const startX = e.clientX
    const dir = key === 'props' ? -1 : 1
    const startW = key === 'palette' ? paletteW.value : key === 'outline' ? outlineW.value : propsW.value
    resizing.value = key
    const onMove = (ev: MouseEvent): void => {
      // 光标位移是屏幕 px；除当前 scale 换算成设计值增量，否则 splitter 跟不上光标
      const next = clampPanelW(startW + ((ev.clientX - startX) * dir) / renderedScale())
      if (key === 'palette') paletteW.value = next
      else if (key === 'outline') outlineW.value = next
      else propsW.value = next
    }
    const onUp = (): void => {
      stopResize()
      persistPanels()
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    activeCleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }

  function togglePanel(key: 'palette' | 'outline' | 'props'): void {
    if (key === 'palette') showPalette.value = !showPalette.value
    else if (key === 'outline') showOutline.value = !showOutline.value
    else showProps.value = !showProps.value
    persistPanels()
  }

  return {
    paletteW,
    outlineW,
    propsW,
    showPalette,
    showOutline,
    showProps,
    resizing,
    outlineVisible,
    startResize,
    stopResize,
    togglePanel,
  }
}
