/** 截断文本气泡 composable
 *
 * 功能：当单元格文本被截断（ellipsis）时，hover 300ms 后显示 tooltip。
 * - 自动检测文本是否溢出（scrollWidth > clientWidth）
 * - 超过 50 字的有弹窗图标，不用 tooltip
 * - 使用 computeFloatingPosition 自动判断弹出方向（上/下）
 * - HTML 转义 + \n→<br> 支持多行文本
 */
import { ref, onMounted, onUnmounted, getCurrentInstance, type Ref } from 'vue'
import { computeFloatingPosition } from '@/components/_internal/useFloating'
import { EXPAND_ICON_TEXT_MIN } from './utils'

/** hover 后延迟多久弹气泡（ms）：等指针在格子上停稳再弹，扫过时不出气泡 */
const TOOLTIP_HOVER_DELAY_MS = 300

export interface UseTableTooltipOptions {
  /** 截断模式，仅 ellipsis 模式下激活 tooltip */
  truncateMode: Ref<string>
}

export interface TableTooltipReturn {
  _tooltipText: Ref<string>
  _tooltipVisible: Ref<boolean>
  _tooltipStyle: Ref<Record<string, string>>
  showTooltip: (e: MouseEvent, text: string) => void
  /** 触屏点按路径：直接给单元格元素，立即显示气泡（触屏没有 hover） */
  toggleTooltipFor: (td: HTMLElement, text: string) => void
  hideTooltip: () => void
  onTooltipKeydown: (e: KeyboardEvent) => void
}

/** 当前是否粗指针（触屏/平板）——触屏没有 hover，截断气泡必须另给入口 */
export function isCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}

export function useTableTooltip(options: UseTableTooltipOptions): TableTooltipReturn {
  const { truncateMode } = options

  const _tooltipText = ref('')
  const _tooltipVisible = ref(false)
  const _tooltipStyle = ref<Record<string, string>>({})
  let _tooltipTimer: ReturnType<typeof setTimeout> | null = null
  /** 本次气泡是不是「触屏点按」打开的（只有这种才需要点别处收起） */
  let _touchTooltip = false
  /** 触屏点按打开气泡时，正在显示的单元格 */
  let _touchAnchor: HTMLElement | null = null

  /** 渲染气泡内容与定位（hover 与触屏两条路径共用） */
  function renderTooltip(td: HTMLElement, text: string) {
    const rect = td.getBoundingClientRect()
    // 转义 HTML 后 \n → <br>，支持多行文本正常换行
    _tooltipText.value = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/\n/g, '<br>')
    _tooltipStyle.value = (() => {
      const result = computeFloatingPosition({
        rect,
        floatingW: Math.min(400, window.innerWidth - rect.left - 16),
        floatingH: 80, // 预估 tooltip 高度
        offset: 4,
        defaultDirection: 'down',
      })
      const base: Record<string, string> = {
        position: 'fixed',
        left: `${result.left}px`,
        maxWidth: `${Math.min(400, window.innerWidth - result.left - 16)}px`,
        maxHeight: '200px',
        overflowY: 'auto',
        zIndex: 'var(--vcl-z-tooltip, 3000)',
      }
      // above 模式用 bottom 定位，底边贴着单元格顶部
      return result.above
        ? { ...base, bottom: `${window.innerHeight - rect.top + 4}px`, top: 'auto' }
        : { ...base, top: `${result.top}px` }
    })()
    _tooltipVisible.value = true
  }

  function showTooltip(e: MouseEvent, text: string) {
    if (!text || truncateMode.value !== 'ellipsis') return
    // 超长文本由展开图标承接（阈值与 DataTable 渲染图标的判定同源）
    if (text.length > EXPAND_ICON_TEXT_MIN) return
    const td = (e.target as HTMLElement).closest('td') as HTMLElement | null
    if (!td) return
    // 检测内部 .cell-text-inner span 是否溢出
    const span = td.querySelector('.cell-text-inner') as HTMLElement | null
    if (!span || span.scrollWidth <= span.clientWidth + 2) return
    _tooltipTimer = setTimeout(() => {
      renderTooltip(td, text)
    }, TOOLTIP_HOVER_DELAY_MS)
  }

  /**
   * 触屏点按单元格显示截断气泡（触屏没有 hover，长文本否则永远看不到全文）。
   * 桌面 hover 路径完全不受影响（调用方先判 isCoarsePointer）。
   * 同一个单元格再点一次 = 收起。
   */
  function toggleTooltipFor(td: HTMLElement, text: string) {
    if (!text || truncateMode.value !== 'ellipsis') return
    if (text.length > EXPAND_ICON_TEXT_MIN) return
    const span = td.querySelector('.cell-text-inner') as HTMLElement | null
    if (!span || span.scrollWidth <= span.clientWidth + 2) return
    if (_touchTooltip && _touchAnchor === td) {
      _touchTooltip = false
      _touchAnchor = null
      hideTooltip()
      return
    }
    if (_tooltipTimer) {
      clearTimeout(_tooltipTimer)
      _tooltipTimer = null
    }
    _touchTooltip = true
    _touchAnchor = td
    renderTooltip(td, text)
  }

  /** 触屏点按打开的气泡：点别处收起（桌面 hover 路径不受影响） */
  function onDocPointerDown(e: Event) {
    if (!_touchTooltip) return
    const t = e.target as HTMLElement | null
    if (t && typeof t.closest === 'function' && t.closest('.dt-cell-tooltip')) return
    _touchTooltip = false
    _touchAnchor = null
    hideTooltip()
  }

  function hideTooltip() {
    if (_tooltipTimer) {
      clearTimeout(_tooltipTimer)
      _tooltipTimer = null
    }
    _tooltipVisible.value = false
  }

  function onTooltipKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      // 收起提示即消费 Esc（#280）
      e.preventDefault?.()
      hideTooltip()
    }
  }

  // 同 useTableColumns：单测直接调用时没有宿主实例，onMounted/onUnmounted 只会刷 warn
  if (getCurrentInstance()) {
    onMounted(() => {
      document.addEventListener('pointerdown', onDocPointerDown, true)
    })
    onUnmounted(() => {
      if (_tooltipTimer) clearTimeout(_tooltipTimer)
      document.removeEventListener('pointerdown', onDocPointerDown, true)
    })
  }

  return {
    _tooltipText,
    _tooltipVisible,
    _tooltipStyle,
    showTooltip,
    toggleTooltipFor,
    hideTooltip,
    onTooltipKeydown,
  }
}
