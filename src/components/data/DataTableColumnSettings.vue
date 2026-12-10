<script setup lang="ts">
// 列设置弹层（列显隐 / 顺序 / 宽度 / 固定面板）— 从 DataTable.vue 区块化抽出（§18-②）
// 行为约定：共享列状态经 injectDataTableContext 注入（与主文件同一引用）；
// 面板显隐与定位由本组件持有，主文件经 defineExpose 的 show/toggle/close/unfixFromMenu 驱动。
// ⛔ 保护语义（z-index var(--vcl-z-top)、动画时序、禁 clamp）在 data-table-global.css，原样保留。
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useT } from '@/components/_internal/i18n'
import IconSvg from '@/components/basic/IconSvg.vue'
import { computeFloatingPosition, getViewportBand } from '@/components/_internal/useFloating'
import { readVclScale } from '@/components/_internal/scale'
import { markLayerOpen, matchPinyin, colTitle, sortColumnsByOrder } from './composables/utils'
import { injectDataTableContext } from './composables/context'
import type { Column } from './composables/types'

const props = defineProps<{ columns: Column[] }>()

const t = useT()

const {
  hiddenColumns,
  columnWidths,
  columnOrder: _columnOrder,
  userResizedCols: _userResizedCols,
  dynamicFixedLeft,
  dynamicFixedRight,
  visibleColumns,
  isColumnFixed,
  fixLeftCascade,
  fixRightCascade,
  headerMinW,
  clearPersisted: _clearPersisted,
  applyAutoFit,
  notify,
  closeFilter,
} = injectDataTableContext()

const _colSettingsShow = ref(false)
const _colSettingsAbove = ref(false)
const _colSettingsStyle = ref<Record<string, string>>({})
const colSettingsRef = ref<HTMLElement | null>(null)
const colSettingsAnchor = ref<HTMLElement | null>(null)
// 面板宽度：380 → 480（2026-11-26）→ 600（2026-12-09 单行 7 轨后列名不再截断）。
// ⚠️ 这是**设计尺寸**：实际渲染宽是 CSS 的 min(600px * var(--vcl-scale), 96vw)，
// 定位算法必须按同一口径换算（floatingW 见 updateColSettingsPosition），否则左缘会多推。
// 两处数字必须同步：改这里要同步 data-table-global.css 的 --vcl-dt-colsettings-width。
const _colSettingsWidth = 600
let colSettingsViewportTimer: ReturnType<typeof setTimeout> | null = null
/** 面板列列表：全部列（含隐藏列），按当前拖拽顺序 */
const _settingsColumns = computed(() => sortColumnsByOrder(props.columns, _columnOrder.value))
/** 列名搜索关键词 */
const colKeyword = ref('')
/** 过滤后的列列表（保留全量索引，固定/顺序判断不受过滤影响） */
const _filteredSettingsColumns = computed(() => {
  const kw = colKeyword.value.trim().toLowerCase()
  return _settingsColumns.value
    .map((col, i) => ({ col, i }))
    .filter(({ col }) => {
      if (!kw) return true
      const title = colTitle(col)
      return title.toLowerCase().includes(kw) || matchPinyin(title, kw)
    })
})
function clampColSettingsMaxHeight(avail: number, band: ReturnType<typeof getViewportBand>) {
  const bandH = Math.max(0, band.bottom - band.top)
  // 尊重 CSS 的 70vh 上限语义，同时确保键盘顶起时不超出可视区域
  return Math.max(120, Math.min(avail, Math.floor(bandH * 0.7)))
}

function updateColSettingsPosition() {
  if (!_colSettingsShow.value) return
  const rect = colSettingsAnchor.value?.getBoundingClientRect()
  const band = getViewportBand()
  if (!rect) {
    _colSettingsStyle.value = {
      top: `${band.top + 56}px`,
      right: `${Math.max(16, window.innerWidth - band.right + 16)}px`,
    }
    return
  }
  const result = computeFloatingPosition({
    rect,
    floatingW: Math.min(_colSettingsWidth * readVclScale(), window.innerWidth * 0.96),
    floatingH: 300,
    offset: 4,
    defaultDirection: 'down',
    band,
  })
  _colSettingsAbove.value = result.direction === 'up'
  const initialAvail =
    result.direction === 'up' ? Math.max(120, rect.top - band.top - 12) : Math.max(120, band.bottom - rect.bottom - 12)
  const initialMaxH = clampColSettingsMaxHeight(initialAvail, band)
  _colSettingsStyle.value =
    result.direction === 'up'
      ? { bottom: `${window.innerHeight - rect.top + 4}px`, left: `${result.left}px`, maxHeight: `${initialMaxH}px` }
      : { top: `${rect.bottom + 4}px`, left: `${result.left}px`, maxHeight: `${initialMaxH}px` }

  nextTick(() => {
    const el = colSettingsRef.value
    if (!el || !_colSettingsShow.value) return
    const curBand = getViewportBand()
    const curRect = colSettingsAnchor.value?.getBoundingClientRect()
    if (!curRect) return
    // 擦除内联 max-height 测自然高度，避免上一轮残留夹小测量
    const prevMax = el.style.maxHeight
    el.style.maxHeight = ''
    const h = el.scrollHeight || el.offsetHeight
    el.style.maxHeight = prevMax
    const fitsBelow = curRect.bottom + 4 + h <= curBand.bottom - 8
    const spaceAbove = curRect.top - curBand.top - 8
    const spaceBelow = curBand.bottom - curRect.bottom - 8
    let above = _colSettingsAbove.value
    if (!fitsBelow && spaceAbove > spaceBelow) above = true
    else if (above && spaceBelow > spaceAbove && curRect.bottom + 4 + h <= curBand.bottom - 8) above = false
    _colSettingsAbove.value = above
    if (above) {
      const avail = Math.max(120, curRect.top - curBand.top - 12)
      const maxH = clampColSettingsMaxHeight(avail, curBand)
      const top = Math.max(curBand.top + 8, curRect.top - 4 - Math.min(h, maxH))
      _colSettingsStyle.value = { top: `${top}px`, left: `${result.left}px`, maxHeight: `${maxH}px` }
    } else {
      const avail = Math.max(120, curBand.bottom - curRect.bottom - 12)
      const maxH = clampColSettingsMaxHeight(avail, curBand)
      const top = Math.min(curRect.bottom + 4, curBand.bottom - 8 - Math.min(h, maxH))
      _colSettingsStyle.value = {
        top: `${Math.max(curBand.top + 8, top)}px`,
        left: `${result.left}px`,
        maxHeight: `${maxH}px`,
      }
    }
    // 最终兜底：键盘弹起后触发按钮本身可能已落在可视区之外（rect.top > band.bottom），
    // 上面按锚点算出的 top + maxHeight 仍会越过可视底边（2026-11-29 实测 496 > 400）。
    // 只在「确实越界」时收口：先压高度，压到 120 仍放不下才把 top 往上提。
    const final = _colSettingsStyle.value
    const curTop = parseFloat(String(final.top ?? '0'))
    const curMaxH = parseFloat(String(final.maxHeight ?? '0'))
    if (Number.isFinite(curTop) && Number.isFinite(curMaxH)) {
      const limit = curBand.bottom - 8
      const room = limit - curTop
      if (room < curMaxH) {
        const nextMaxH = Math.max(120, room)
        const nextTop = nextMaxH > room ? Math.max(curBand.top + 8, limit - nextMaxH) : curTop
        _colSettingsStyle.value = { ...final, top: `${nextTop}px`, maxHeight: `${nextMaxH}px` }
      }
    }
    // 横向兜底：定位时按「设计宽 × readVclScale()」预算的宽度，若视图宽度在打开瞬间
    // 还在变化（分栏拖动 / IAB 面板展开动画），探针缓存会取到旧 scale，预算宽比实际渲染宽
    // 小一截 → 左缘多推、右缘溢出（2026-12-10 IAB 实测 1285 > 1280）。这里直接量 DOM 实宽
    // 再收口，不依赖任何缓存。
    const actualW = el.getBoundingClientRect().width
    const curLeft = parseFloat(String(_colSettingsStyle.value.left ?? '0'))
    if (actualW > 0 && Number.isFinite(curLeft) && curLeft + actualW > curBand.right - 8) {
      const clampedLeft = Math.max(curBand.left + 8, curBand.right - 8 - actualW)
      _colSettingsStyle.value = { ..._colSettingsStyle.value, left: `${clampedLeft}px` }
    }
  })
}

/** 视口变化（键盘弹起/旋转）合并窗口：连续 resize 只重排一次，50ms 小于一帧感知 */
const COL_SETTINGS_VIEWPORT_DEBOUNCE_MS = 50

function scheduleColSettingsPosition() {
  if (colSettingsViewportTimer) clearTimeout(colSettingsViewportTimer)
  colSettingsViewportTimer = setTimeout(() => {
    colSettingsViewportTimer = null
    updateColSettingsPosition()
  }, COL_SETTINGS_VIEWPORT_DEBOUNCE_MS)
}

function onColSettingsViewportChange() {
  if (!_colSettingsShow.value) return
  scheduleColSettingsPosition()
}

function attachColSettingsListeners() {
  if (typeof window === 'undefined') return
  window.addEventListener('resize', onColSettingsViewportChange)
  window.visualViewport?.addEventListener('resize', onColSettingsViewportChange)
  window.visualViewport?.addEventListener('scroll', onColSettingsViewportChange, { passive: true })
}

function detachColSettingsListeners() {
  if (typeof window === 'undefined') return
  window.removeEventListener('resize', onColSettingsViewportChange)
  window.visualViewport?.removeEventListener('resize', onColSettingsViewportChange)
  window.visualViewport?.removeEventListener('scroll', onColSettingsViewportChange)
  if (colSettingsViewportTimer) {
    clearTimeout(colSettingsViewportTimer)
    colSettingsViewportTimer = null
  }
}

watch(_colSettingsShow, (open) => {
  if (open) {
    attachColSettingsListeners()
  } else {
    detachColSettingsListeners()
  }
})

onBeforeUnmount(() => {
  detachColSettingsListeners()
})

function toggleColSettings(e?: MouseEvent) {
  _colSettingsShow.value = !_colSettingsShow.value
  if (!_colSettingsShow.value) return
  markLayerOpen()
  closeFilter()
  colSettingsAnchor.value = (e?.currentTarget as HTMLElement | null) ?? colSettingsAnchor.value
  updateColSettingsPosition()
}
function closeColSettings() {
  _colSettingsShow.value = false
}
function toggleColVisible(colKey: string) {
  if (hiddenColumns.value.has(colKey)) {
    hiddenColumns.value.delete(colKey)
  } else {
    const visibleCount = props.columns.length - hiddenColumns.value.size
    if (visibleCount <= 1) return // 至少保留一列
    hiddenColumns.value.add(colKey)
  }
  hiddenColumns.value = new Set(hiddenColumns.value)
}
/** 全部显示 / 全部隐藏（保留第一列 — 按当前排序后的第一列，与表格实际显示顺序一致） */
function toggleAllColsVisible(show: boolean) {
  if (show) {
    hiddenColumns.value = new Set()
  } else {
    hiddenColumns.value = new Set(_settingsColumns.value.map((c) => c.key).slice(1))
  }
}
/* ===== 排序 / 筛选的运行时开关（2026-11-26 列设置改版）=====
   原型要点②：排序/筛选以前只有「列定义时写死」，14 列想全关要点 14 次。
   这里给**每列一个运行时覆盖**：Map 存「被关掉的列 key」，不覆盖 = 跟列定义走。
   面板内改完经 context 同步给表格本体（DataTable.vue 读这两个 Map 渲染表头）。 */
const sortDisabledOverrides = injectDataTableContext().sortDisabledOverrides
const filterDisabledOverrides = injectDataTableContext().filterDisabledOverrides

/** 列的排序入口当前是否可用（列定义与覆盖开关的合成） */
function isSortOn(col: Column): boolean {
  return col.sortable !== false && !sortDisabledOverrides.value.has(col.key)
}
function isFilterOn(col: Column): boolean {
  return col.filterable !== false && !filterDisabledOverrides.value.has(col.key)
}
function toggleSortOn(col: Column) {
  const next = new Set(sortDisabledOverrides.value)
  if (isSortOn(col)) next.add(col.key)
  else next.delete(col.key)
  sortDisabledOverrides.value = next
}
function toggleFilterOn(col: Column) {
  const next = new Set(filterDisabledOverrides.value)
  if (isFilterOn(col)) next.add(col.key)
  else next.delete(col.key)
  filterDisabledOverrides.value = next
}

/** 三态：all / some / none（只看当前**过滤结果**？不 —— 全选是维度级操作，看全量列） */
type MasterState = 'all' | 'some' | 'none'
function masterStateOf(on: (c: Column) => boolean): MasterState {
  const cols = _settingsColumns.value
  const n = cols.filter(on).length
  if (n === 0) return 'none'
  if (n === cols.length) return 'all'
  return 'some'
}
const visibleMasterState = computed<MasterState>(() =>
  hiddenColumns.value.size === 0 ? 'all' : hiddenColumns.value.size >= _settingsColumns.value.length ? 'none' : 'some',
)
const sortMasterState = computed<MasterState>(() => masterStateOf(isSortOn))
const filterMasterState = computed<MasterState>(() => masterStateOf(isFilterOn))

/** 维度级全开 / 全关（表头 ☑ 全：点一下全关、再点全开；半勾时点 = 全开） */
function toggleAllSortable(off: boolean) {
  sortDisabledOverrides.value = off
    ? new Set(_settingsColumns.value.filter((c) => c.sortable !== false).map((c) => c.key))
    : new Set()
}
function toggleAllFilterable(off: boolean) {
  filterDisabledOverrides.value = off
    ? new Set(_settingsColumns.value.filter((c) => c.filterable !== false).map((c) => c.key))
    : new Set()
}

/** 是否已存在手动调整的列宽（驱动「重置列宽」按钮亮起/置灰） */
const _userResizeTick = ref(0)
watch(columnWidths, () => {
  _userResizeTick.value++
})
const hasManualWidths = computed(() => {
  void _userResizeTick.value
  return _userResizedCols.value.size > 0
})
/** 重置列宽：清除手动调整的列宽与持久化存储，恢复 autoFit 自动列宽 */
function resetColumnWidths() {
  _userResizedCols.value.clear()
  columnWidths.value = {}
  _clearPersisted('colwidth')
  applyAutoFit()
  notify(t('table.colWidthReset'))
}
function moveCol(colKey: string, dir: -1 | 1) {
  const keys = [..._columnOrder.value]
  const idx = keys.indexOf(colKey)
  const target = idx + dir
  if (idx < 0 || target < 0 || target >= keys.length) return
  keys.splice(idx, 1)
  keys.splice(target, 0, colKey)
  _columnOrder.value = keys
}
/** 面板列宽显示（与表头渲染一致的回退） */
function colWidthPx(col: Column): number {
  return Math.round(columnWidths.value[col.key] || Math.max(headerMinW(col), 60))
}
/** 输入框回车：失焦即触发 change（校验与写入在 onColWidthInput 里） */
function onWidthEnter(e: Event) {
  ;(e.target as HTMLInputElement).blur()
}
/** Esc：还原当前值后失焦，不写入用户输了一半的数字 */
function onWidthEscape(col: Column, e: Event) {
  const input = e.target as HTMLInputElement
  input.value = String(colWidthPx(col))
  input.blur()
}
/** 面板列宽微调（步进 10px，下限表头最小宽），写入 columnWidths 自动持久化 */
function adjustColWidth(colKey: string, delta: number) {
  const col = props.columns.find((c) => c.key === colKey)
  const minW = col ? Math.max(headerMinW(col), 30) : 30
  const cur = columnWidths.value[colKey] || minW
  columnWidths.value = { ...columnWidths.value, [colKey]: Math.max(minW, Math.round(cur + delta)) }
  _userResizedCols.value.add(colKey)
}
/** 用户直接输入列宽：空/非数字/超范围都回退到当前宽度（不静默乱写） */
function onColWidthInput(col: Column, e: Event) {
  const input = e.target as HTMLInputElement
  const raw = Number(input.value)
  const minW = Math.max(headerMinW(col), 30)
  const next = Number.isFinite(raw) && raw > 0 ? Math.min(2000, Math.max(minW, Math.round(raw))) : colWidthPx(col)
  input.value = String(next) // 钳制后回写，用户立刻看到实际生效值
  columnWidths.value = { ...columnWidths.value, [col.key]: next }
  _userResizedCols.value.add(col.key)
}
/** 当前左侧连续固定列数（与右键菜单/表头右键状态同步） */
const _leftFixedCount = computed(() => {
  const keys = _settingsColumns.value.map((c) => c.key)
  let n = 0
  while (n < keys.length && dynamicFixedLeft.value.has(keys[n])) n++
  return n
})
/** 当前右侧连续固定列数 */
const _rightFixedCount = computed(() => {
  const keys = _settingsColumns.value.map((c) => c.key)
  let n = 0
  while (n < keys.length && dynamicFixedRight.value.has(keys[keys.length - 1 - n])) n++
  return n
})
/** 设置固定前 N 列（0 = 不固定） */
function setLeftFixedCount(n: number) {
  const keys = _settingsColumns.value.map((c) => c.key)
  dynamicFixedLeft.value = new Set(n > 0 ? keys.slice(0, n) : [])
}
/** 设置固定后 N 列（0 = 不固定） */
function setRightFixedCount(n: number) {
  const keys = _settingsColumns.value.map((c) => c.key)
  dynamicFixedRight.value = new Set(n > 0 ? keys.slice(keys.length - n) : [])
}
/** 每列固定按钮：左 = 该列及左侧所有列；右 = 该列及右侧所有列；无 = 从该列断开区域（保留外侧） */
function setColFixed(col: Column, pos: 'left' | 'right' | null) {
  if (pos === 'left') fixLeftCascade(col.key)
  else if (pos === 'right') fixRightCascade(col.key)
  else {
    const keys = _settingsColumns.value.map((c) => c.key)
    const idx = keys.indexOf(col.key)
    if (idx < 0) return
    const l = new Set(dynamicFixedLeft.value)
    const r = new Set(dynamicFixedRight.value)
    if (l.has(col.key)) {
      // 左侧区域从该列断开：取消该列及其右侧的左侧固定
      for (const k of keys.slice(idx)) l.delete(k)
    }
    if (r.has(col.key)) {
      // 右侧区域从该列断开：取消该列及其左侧的右侧固定
      for (const k of keys.slice(0, idx + 1)) r.delete(k)
    }
    dynamicFixedLeft.value = l
    dynamicFixedRight.value = r
  }
}
/** 固定快捷操作：全部固定左 / 全部固定右 / 取消全部固定 */
function setAllFixed(side: 'left' | 'right' | null) {
  const keys = _settingsColumns.value.map((c) => c.key)
  if (side === 'left') {
    dynamicFixedLeft.value = new Set(keys)
    dynamicFixedRight.value = new Set()
  } else if (side === 'right') {
    dynamicFixedRight.value = new Set(keys)
    dynamicFixedLeft.value = new Set()
  } else {
    dynamicFixedLeft.value = new Set()
    dynamicFixedRight.value = new Set()
  }
}
/** 全部固定左/右：当前所有列已动态固定到该侧时激活（驱动切换按钮） */
const allFixedLeft = computed(() => {
  const keys = visibleColumns.value.map((c) => c.key)
  return keys.length > 0 && keys.every((k) => dynamicFixedLeft.value.has(k))
})
const allFixedRight = computed(() => {
  const keys = visibleColumns.value.map((c) => c.key)
  return keys.length > 0 && keys.every((k) => dynamicFixedRight.value.has(k))
})
/** 列头右键「取消固定」：从该列断开区域（保留外侧固定） */
function onUnfixFromMenu(colKey: string) {
  const keys = _settingsColumns.value.map((c) => c.key)
  const idx = keys.indexOf(colKey)
  if (idx < 0) return
  if (dynamicFixedLeft.value.has(colKey)) setLeftFixedCount(Math.max(0, idx))
  if (dynamicFixedRight.value.has(colKey)) setRightFixedCount(Math.max(0, keys.length - 1 - idx))
}
/** 面板固定区域摘要：固定前 N 列 / 固定后 M 列 */
const _fixedSummary = computed(() => {
  const parts: string[] = []
  if (_leftFixedCount.value > 0) parts.push(t('table.fixedLeftCount', { n: _leftFixedCount.value }))
  if (_rightFixedCount.value > 0) parts.push(t('table.fixedRightCount', { n: _rightFixedCount.value }))
  return parts.length ? parts.join(t('table.fixedJoin')) : ''
})

defineExpose({
  /** 面板显隐（主文件读：工具栏按钮 active 态 / 外点关闭判断） */
  show: _colSettingsShow,
  /** 工具栏列设置按钮点击（含定位计算） */
  toggle: toggleColSettings,
  /** 主文件外点/Esc/滚动关闭路径 */
  close: closeColSettings,
  /** 列头右键「取消固定」入口 */
  unfixFromMenu: onUnfixFromMenu,
})
</script>

<template>
  <!-- ========== 列设置面板（显隐 / 顺序 / 固定） ========== -->
  <Teleport to="body">
    <div
      v-if="_colSettingsShow"
      ref="colSettingsRef"
      class="dt-col-settings"
      :class="{ 'dt-dropdown-above': _colSettingsAbove }"
      :style="_colSettingsStyle"
      @click.stop
    >
      <input v-model="colKeyword" class="dt-col-search" :placeholder="t('table.searchCols')" />
      <div class="dt-col-list">
        <!-- 表头两行：上行是「列 / 排序 / 筛选 / 列名 / 宽度 / 顺序·固定」标签 + 维度级控制（全选 / 重置 / 三段固定），
             下行是三态全选 ☑（全勾 / 半勾 / 全不勾）。原型要点：全选跟着列走，顶部不再另起一套按钮。 -->
        <div class="dt-col-head">
          <div class="dt-col-head-labels">
            <span class="dt-col-head-cell" :title="t('table.colVisHeadHint')">{{ t('table.dimVisible') }}</span>
            <span class="dt-col-head-cell" :title="t('table.colSortHeadHint')">{{ t('table.dimSort') }}</span>
            <span class="dt-col-head-cell" :title="t('table.colFilterHeadHint')">{{ t('table.dimFilter') }}</span>
            <span class="dt-col-head-cell dt-col-head-title" :title="t('table.colNameHead')">{{
              t('table.colNameHead')
            }}</span>
            <span class="dt-col-head-cell dt-col-head-label">{{ t('table.widthHead') }}</span>
            <span class="dt-col-head-cell dt-col-head-label" :title="t('table.moveHeadHint')">{{
              t('table.moveHead')
            }}</span>
            <span class="dt-col-head-cell dt-col-head-label">{{ t('table.fixedHead') }}</span>
          </div>
          <div class="dt-col-head-ctrls">
            <label class="dt-col-master" :title="t('table.masterVisibleHint')">
              <input
                type="checkbox"
                :checked="visibleMasterState === 'all'"
                :indeterminate="visibleMasterState === 'some'"
                :aria-label="t('table.masterVisibleAria')"
                @change="
                  toggleAllColsVisible(
                    visibleMasterState !== 'all',
                  ) /* 全开→点=全隐藏；半勾/全不勾→点=全显示（三态同语义） */
                "
              />
            </label>
            <label class="dt-col-master" :title="t('table.masterSortHint')">
              <input
                type="checkbox"
                :checked="sortMasterState === 'all'"
                :indeterminate="sortMasterState === 'some'"
                :aria-label="t('table.masterSortAria')"
                @change="toggleAllSortable(sortMasterState !== 'none')"
              />
            </label>
            <label class="dt-col-master" :title="t('table.masterFilterHint')">
              <input
                type="checkbox"
                :checked="filterMasterState === 'all'"
                :indeterminate="filterMasterState === 'some'"
                :aria-label="t('table.masterFilterAria')"
                @change="toggleAllFilterable(filterMasterState !== 'none')"
              />
            </label>
            <span class="dt-col-head-spacer" />
            <button
              type="button"
              class="dt-col-reset-width"
              :disabled="!hasManualWidths"
              :title="t('table.resetColWidthsHint')"
              @click="resetColumnWidths"
            >
              {{ t('table.resetColWidths') }}
            </button>
            <!-- 第 6 格：顺序列表头留空（行的 ↑↓ 在这里），三段开关才落到「固定」列下 -->
            <span class="dt-col-head-spacer" />
            <!-- 三段顺序与每行一致：无 / 左 / 右（原型口径）。此前写成 左/无/右，
                 与行内 无/左/右 相反 —— 用户看到的是「上下对不上」的错乱感。 -->
            <span class="dt-col-fix-master" role="group" :aria-label="t('table.fixMasterAria')">
              <button
                type="button"
                :class="{ active: !allFixedLeft && !allFixedRight }"
                :title="t('table.clearAllFixed')"
                @click="setAllFixed(null)"
              >
                {{ t('common.none') }}
              </button>
              <button
                type="button"
                :class="{ active: allFixedLeft }"
                :title="t('table.fixAllLeft')"
                @click="setAllFixed('left')"
              >
                {{ t('table.leftShort') }}
              </button>
              <button
                type="button"
                :class="{ active: allFixedRight }"
                :title="t('table.fixAllRight')"
                @click="setAllFixed('right')"
              >
                {{ t('table.rightShort') }}
              </button>
            </span>
          </div>
        </div>
        <div
          v-for="{ col, i } in _filteredSettingsColumns"
          :key="col.key"
          class="dt-col-item"
          :class="{
            hidden: hiddenColumns.has(col.key),
            'in-left-fixed': i < _leftFixedCount,
            'in-right-fixed': i >= _settingsColumns.length - _rightFixedCount,
          }"
        >
          <!-- 勾选框：视觉盒缩回 ~13px（0.9 缩放），外层 label 保持 24×24 热区 ——
               WCAG 24px 要的是可点面积，不是蓝方块本身的大小（2026-11-28 用户复判「按钮太大」）。
               原生 input 不能可靠挂伪元素，所以用 label 包一层做热区。 -->
          <label class="dt-col-check-wrap">
            <input
              type="checkbox"
              :checked="!hiddenColumns.has(col.key)"
              :aria-label="t('table.showCol', { name: colTitle(col) })"
              @change="toggleColVisible(col.key)"
            />
          </label>
          <!-- 排序 / 筛选入口开关（列定义 disabled 时勾选框也 disabled：静态不支持的不给假开关） -->
          <label class="dt-col-check-wrap">
            <input
              type="checkbox"
              class="dt-col-sort-check"
              :checked="isSortOn(col)"
              :disabled="col.sortable === false"
              :aria-label="t('table.colSortAria', { name: colTitle(col) })"
              @change="toggleSortOn(col)"
            />
          </label>
          <label class="dt-col-check-wrap">
            <input
              type="checkbox"
              class="dt-col-filter-check"
              :checked="isFilterOn(col)"
              :disabled="col.filterable === false"
              :aria-label="t('table.colFilterAria', { name: colTitle(col) })"
              @change="toggleFilterOn(col)"
            />
          </label>
          <span class="dt-col-title" :title="colTitle(col)">{{ colTitle(col) }}</span>
          <span class="dt-col-width">
            <!-- 可自定义：真实输入框（回车/失焦生效，Esc 还原，超范围自动钳制），两侧 −/+ 微调。
                 用户复判（2026-11-29）：−/+ 是必要的，误删后恢复。 -->
            <button
              type="button"
              :disabled="colWidthPx(col) <= Math.max(headerMinW(col), 30)"
              :title="t('table.narrower')"
              @click="adjustColWidth(col.key, -10)"
            >
              −
            </button>
            <input
              class="dt-col-width-input"
              type="number"
              inputmode="numeric"
              :value="colWidthPx(col)"
              :min="Math.max(headerMinW(col), 30)"
              :max="2000"
              :aria-label="t('table.colWidthAria', { name: colTitle(col) })"
              :title="t('table.colWidthHint')"
              @change="onColWidthInput(col, $event)"
              @keydown.enter.prevent="onWidthEnter"
              @keydown.esc.prevent="onWidthEscape(col, $event)"
            />
            <button
              type="button"
              :disabled="colWidthPx(col) >= 2000"
              :title="t('table.wider')"
              @click="adjustColWidth(col.key, 10)"
            >
              +
            </button>
          </span>
          <span class="dt-col-move">
            <button type="button" :disabled="i === 0" :title="t('table.moveUp')" @click="moveCol(col.key, -1)">
              <IconSvg type="arrow-up" size="xs" />
            </button>
            <button
              type="button"
              :disabled="i === _settingsColumns.length - 1"
              :title="t('table.moveDown')"
              @click="moveCol(col.key, 1)"
            >
              <IconSvg type="arrow-down" size="xs" />
            </button>
          </span>
          <span class="dt-col-ops">
            <span class="dt-col-fixed-group" :class="{ disabled: hiddenColumns.has(col.key) }">
              <button
                type="button"
                :class="{ active: !isColumnFixed(col) }"
                :title="t('table.unfixedHint')"
                :disabled="hiddenColumns.has(col.key)"
                @click="setColFixed(col, null)"
              >
                {{ t('common.none') }}
              </button>
              <button
                type="button"
                :class="{ active: isColumnFixed(col) === 'left' }"
                :title="t('table.fixLeftHint')"
                :disabled="hiddenColumns.has(col.key)"
                @click="setColFixed(col, 'left')"
              >
                {{ t('table.leftShort') }}
              </button>
              <button
                type="button"
                :class="{ active: isColumnFixed(col) === 'right' }"
                :title="t('table.fixRightHint')"
                :disabled="hiddenColumns.has(col.key)"
                @click="setColFixed(col, 'right')"
              >
                {{ t('table.rightShort') }}
              </button>
            </span>
          </span>
        </div>
        <div v-if="!_filteredSettingsColumns.length" class="dt-col-no-result">{{ t('table.noMatchCols') }}</div>
      </div>
      <div class="dt-col-footer">
        <span class="dt-col-footer-fixed">{{ t('table.fixedLabel') }}{{ _fixedSummary || t('table.unfixed') }}</span>
        <span class="dt-col-footer-hint">{{ t('table.fixedHint') }}</span>
      </div>
    </div>
  </Teleport>
</template>
