// ==================== 子菜单浮层定位（Teleport → body + fixed） ====================
//
// 为什么传送：浮层原来 absolute 在 .menu-item-wrap 里，遇到任何 overflow:hidden 的祖先
// （卡片、表格、弹窗、滚动容器）会被直接裁掉，也无法盖在其它内容之上。
// 现在送到 body、用 fixed 定位，坐标按触发项的 getBoundingClientRect 现算；
// 翻转与夹取复用 _internal/useFloating 的 computeFloatingPosition（8px 视口安全边距）。
//
// 抽成独立模块的原因：Menu.vue 已触到 nav 域单文件行数止涨线（check:constants 第 [7] 项），
// 而「量尺寸 → 算坐标 → 跟随视口」与菜单的展开/键盘逻辑互不相干，单独成文件后各自可读。
import { computed, onBeforeUnmount, reactive, watch, type ComputedRef } from 'vue'
import { computeFloatingPosition, getViewportBand } from '@/components/_internal/useFloating'

/** 浮层与触发项的间距（CSS 侧对应 --vcl-space-4px） */
const OVERLAY_GAP = 4
/** 视口安全边距：与 computeFloatingPosition 内部的 8 保持一致 */
const VIEWPORT_MARGIN = 8

/** 浮层坐标：top/left 恒有；maxHeight 仅在上下都不够时由算法给出 */
export interface OverlayPosition {
  top: number
  left: number
  maxHeight: number | null
}

export interface MenuOverlayOptions {
  /** 当前展开的项（null/undefined 表示没有浮层打开） */
  hoverKey: ComputedRef<string | number | null | undefined> | { value: string | number | null | undefined }
  /** 是否处于「浮层展开」模式（横向导航或折叠侧栏）；侧向展开用 right，否则往下 */
  isHoverMode: { value: boolean }
  /** 侧向展开（折叠侧栏）：与触发项顶对齐并做上下夹取 */
  isSidePlacement: boolean | { value: boolean }
}

/**
 * 管理所有子菜单浮层的 DOM 句柄与坐标。
 * - `setWrapEl` / `setOverlayEl` 给模板当函数 ref：卸载时自动摘除；
 * - `overlayStyle` 返回可直接绑到浮层的内联样式。
 */
export function useMenuOverlay(opts: MenuOverlayOptions) {
  const wrapEls = new Map<string | number, HTMLElement>()
  const overlayEls = new Map<string | number, HTMLElement>()

  function setWrapEl(key: string | number, el: unknown): void {
    const node = el as HTMLElement | null
    if (node) wrapEls.set(key, node)
    else wrapEls.delete(key)
  }
  function setOverlayEl(key: string | number, el: unknown): void {
    const node = el as HTMLElement | null
    if (node) overlayEls.set(key, node)
    else overlayEls.delete(key)
  }

  const overlayPos = reactive(new Map<string | number, OverlayPosition>())

  const sideMode = computed(() =>
    typeof opts.isSidePlacement === 'boolean' ? opts.isSidePlacement : opts.isSidePlacement.value,
  )

  function updateOverlayPos(key: string | number): void {
    const trigger = wrapEls.get(key)
    const overlay = overlayEls.get(key)
    if (!trigger || !overlay) return
    const rect = trigger.getBoundingClientRect()
    // 浮层常驻 DOM（收起只是 visibility:hidden），尺寸始终可量
    const fw = overlay.offsetWidth
    const fh = overlay.offsetHeight
    const band = getViewportBand()
    const res = computeFloatingPosition({
      rect,
      floatingW: fw,
      floatingH: fh,
      offset: OVERLAY_GAP,
      defaultDirection: sideMode.value ? 'right' : 'down',
      band,
    })
    // 侧向展开沿用原来的「与触发项顶对齐」（原 CSS top:0），只补视口上下夹取；
    // 向下展开的上下翻转/夹取已在 computeFloatingPosition 内完成。
    const top = sideMode.value
      ? Math.min(
          Math.max(rect.top, band.top + VIEWPORT_MARGIN),
          Math.max(band.top + VIEWPORT_MARGIN, band.bottom - VIEWPORT_MARGIN - fh),
        )
      : res.top
    overlayPos.set(key, { top: Math.round(top), left: Math.round(res.left), maxHeight: res.maxHeight })
  }

  function overlayStyle(key: string | number): Record<string, string> | undefined {
    const pos = overlayPos.get(key)
    if (!pos) return undefined
    const style: Record<string, string> = { top: `${pos.top}px`, left: `${pos.left}px` }
    // 上下都不够时由 computeFloatingPosition 给限高，浮层内部滚动而不是溢出视口
    if (pos.maxHeight) style.maxHeight = `${pos.maxHeight}px`
    return style
  }

  // 打开前先定位（flush:'pre'）：浮层常驻 DOM，能在挂上 --visible 之前量到真实尺寸，
  // 避免"先出现在旧坐标、下一帧再跳过去"。
  watch(
    () => opts.hoverKey.value,
    (key) => {
      if (key === null || key === undefined) return
      updateOverlayPos(key)
    },
    { flush: 'pre' },
  )

  // 滚动 / 窗口尺寸变化：跟随触发项重算（与仓库其它浮层 useFloating 同一取舍：跟随而非关闭；
  // 触发项滚出视口时由夹取把它留在视口边缘）。scroll 不冒泡，用捕获阶段收内部容器滚动。
  let listening = false
  function onViewportMove(): void {
    const key = opts.hoverKey.value
    if (key === null || key === undefined) return
    updateOverlayPos(key)
  }
  function syncViewportListeners(): void {
    const need = typeof window !== 'undefined' && opts.isHoverMode.value && opts.hoverKey.value != null
    if (need === listening) return
    listening = need
    if (need) {
      window.addEventListener('resize', onViewportMove)
      document.addEventListener('scroll', onViewportMove, true)
    } else {
      window.removeEventListener('resize', onViewportMove)
      document.removeEventListener('scroll', onViewportMove, true)
    }
  }
  watch([() => opts.hoverKey.value, () => opts.isHoverMode.value], syncViewportListeners, { flush: 'post' })
  onBeforeUnmount(() => {
    if (!listening) return
    listening = false
    window.removeEventListener('resize', onViewportMove)
    document.removeEventListener('scroll', onViewportMove, true)
  })

  return { setWrapEl, setOverlayEl, overlayStyle, updateOverlayPos }
}
