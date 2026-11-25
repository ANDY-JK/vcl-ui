/**
 * 横向溢出提示 —— 给「可横滑容器」用（nav 域：Tabs / Steps / Pagination；
 * form 域：SegmentedControl）
 *
 * 放在 _internal/ 而非各域 utils/：nav 与 form 都要用，而域之间不互相 import
 * （form → nav 会把 nav 的代码拖进 form 分包，破坏域边界）；_internal 是全域共享层，
 * 两边都从这儿取，不构成跨域引用。此前两份同名同实现的拷贝已合并到此。
 *
 * ## 为什么需要它
 *
 * 容器横向滚动起来之后，滚动条被藏了（scrollbar-width: none），用户就不知道
 * 「右边还有东西」。要给出边缘渐隐的提示，就得先知道**当前是不是真的溢出**、
 * **滚到哪一头了**。
 *
 * 为什么不能纯 CSS 判定：
 *   - `animation-timeline: scroll(self inline)` 在容器装得下内容时**照样生效**
 *     （progress = 0），于是「右端渐隐」会一直挂着 —— 内容明明没溢出，右边却
 *     淡了一片，看起来像被切掉了（实测 Chrome 131+：非溢出容器 mask 依然生效）。
 *   - `container-type: scroll-state` 能判 `scrollable: inline`，但**容器不能查自己**
 *     （scroll-state 查询只对后代生效），而渐隐必须画在滚动容器自己身上。
 *   - `:has()` / `overflow` 相关伪类都拿不到「内容是否超出」。
 * 所以这里用脚本量一次 `scrollWidth - clientWidth`，把状态折成**一个类名**交给 CSS，
 * CSS 只管按类名画不画渐隐。
 *
 * ## 返回值（一个类名，CSS 直接挂 class 即可）
 *   - `none`  —— 装得下，不画渐隐
 *   - `start` —— 溢出且停在起点：只有右边还有内容 → 只渐隐右端
 *   - `end`   —— 溢出且停在终点：只有左边还有内容 → 只渐隐左端
 *   - `mid`   —— 溢出且在中间：两端都还有内容 → 两端都渐隐
 *
 * ## 三路信号（缺一路就会出现「状态滞留」）
 *   1. `scroll`（passive）—— 用户在滚
 *   2. `ResizeObserver` —— 容器自身被拖宽/重排（窗口变化、宿主改宽度）
 *   3. `MutationObserver` —— 内容增删（页签换了、页码窗口变了）
 * 三路都只排一次 rAF，一帧最多量一次。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

export type OverflowHint = 'none' | 'start' | 'end' | 'mid'

export interface OverflowHintState {
  /** 当前状态，直接当 class 后缀用：`ov-${hint}` */
  hint: Ref<OverflowHint>
  /** 是否真的溢出（内容比容器宽） */
  overflowing: Ref<boolean>
  /** 手动重测一次（内容变了但没触发上面三路信号时用） */
  sync: () => void
}

/** 子像素误差：差 1px 不算溢出（避免滚动条出现/消失引起的抖动） */
const OVERFLOW_EPSILON = 1

export function useOverflowHint(scrollEl: Ref<HTMLElement | null | undefined>): OverflowHintState {
  const overflowing = ref(false)
  const atStart = ref(true)
  const atEnd = ref(true)

  let raf = 0
  let ro: ResizeObserver | null = null
  let mo: MutationObserver | null = null
  /** 当前真正挂过监听的元素：ref 换人时必须先摘旧再挂新 */
  let bound: HTMLElement | null = null

  function sync(): void {
    const el = scrollEl.value
    if (!el) return
    const over = el.scrollWidth - el.clientWidth > OVERFLOW_EPSILON
    overflowing.value = over
    if (!over) {
      atStart.value = true
      atEnd.value = true
      return
    }
    atStart.value = el.scrollLeft <= 0
    atEnd.value = el.scrollLeft + el.clientWidth >= el.scrollWidth - OVERFLOW_EPSILON
  }

  function schedule(): void {
    if (raf) return
    raf = requestAnimationFrame(() => {
      raf = 0
      sync()
    })
  }

  function detach(): void {
    bound?.removeEventListener('scroll', schedule)
    ro?.disconnect()
    ro = null
    mo?.disconnect()
    mo = null
    bound = null
  }

  function attach(el: HTMLElement | null | undefined): void {
    if (!el || el === bound) return
    detach()
    bound = el
    el.addEventListener('scroll', schedule, { passive: true })
    // 老浏览器 / 测试环境缺这两个观察器时退化为「只在 scroll 时量」——不抛错、
    // 不影响可用性，只是内容变化后提示可能滞后一帧。
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(schedule)
      ro.observe(el)
    }
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(schedule)
      mo.observe(el, { childList: true, subtree: true })
    }
    sync()
  }

  onMounted(() => attach(scrollEl.value))

  watch(
    scrollEl,
    (el) => {
      if (el) attach(el)
      else detach()
    },
    { flush: 'post' },
  )

  onBeforeUnmount(() => {
    detach()
    if (raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
  })

  const hint = computed<OverflowHint>(() => {
    if (!overflowing.value) return 'none'
    if (atStart.value) return 'start'
    if (atEnd.value) return 'end'
    return 'mid'
  })

  return { hint, overflowing, sync }
}
