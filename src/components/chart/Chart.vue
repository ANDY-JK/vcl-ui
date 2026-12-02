<script lang="ts">
import { reportWarn } from '@/components/_internal/runtime-observer'
import { useT } from '@/components/_internal/i18n'

/** 模块级 t：emptyText 默认值工厂在 setup 之前执行（defineProps 被提升），不能引用 setup 局部变量 */
const t = useT()
</script>

<script setup lang="ts">
// ⛔ 保护 — 图表封装，禁止：clamp() → px，ECharts 初始化逻辑，resize 监听删除
//    需我确认：ChartType 类型扩展、color palette 默认值
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import type { EChartsOption, ECElementEvent } from 'echarts'
import BaseChart from './BaseChart.vue'
import ChartLegend from './ChartLegend.vue'
import { buildChartOption } from './options'
import { ensureWordCloud } from './utils/echarts-setup'
import { DEFAULT_COLORS } from './options/common'
import { useChartLegend } from './composables/useChartLegend'
import type { ChartProps, ChartData, ChartType, BuildParams, ChartSeriesItem } from './utils/types'
import { toSize } from './utils/chart-utils'
import { DEFAULT_ANIMATION_MS } from './options/common'

const props = withDefaults(defineProps<ChartProps>(), {
  type: undefined,
  option: undefined,
  data: () => ({}),
  categories: () => [],
  series: () => [],
  height: '100%',
  width: '100%',
  darkMode: false,
  colors: () => [],
  loading: false,
  emptyText: () => t('common.empty'),
  title: '',
  showLegend: true,
  showTooltip: true,
  smooth: true,
  showSymbol: true,
  showDataLabel: false,
  horizontal: false,
  stacked: false,
  stacked100: false,
  legendPosition: 'bottom',
  xAxis: undefined,
  yAxis: undefined,
  animation: true,
  animationDuration: DEFAULT_ANIMATION_MS,
  toolbar: () => ['saveAsImage', 'zoom'],
  palette: undefined,
  markLine: undefined,
  markArea: undefined,
})

const emit = defineEmits<{
  /** ECharts 实例就绪（拿到实例可做 setOption/dispose 等深度定制） */
  'chart-ready': [instance: ReturnType<typeof import('echarts').init>]
  /** 元素点击（透传 ECharts 事件，params 为点击目标信息） */
  click: [params: ECElementEvent]
  /** 元素双击 */
  dblclick: [params: ECElementEvent]
  /** 元素按下 */
  mousedown: [params: ECElementEvent]
  /** 元素抬起 */
  mouseup: [params: ECElementEvent]
  /** 元素悬停进入 */
  mouseover: [params: ECElementEvent]
  /** 元素悬停离开 */
  mouseout: [params: ECElementEvent]
  /** 画布空白处点击（全局坐标系） */
  globalout: [params: ECElementEvent]
  /** 右键 */
  contextmenu: [params: ECElementEvent]
  /** 图例选中态变化（含取消选中） */
  legendselectchanged: [params: ECElementEvent]
  /** 数据缩放（dataZoom 组件拖动/缩放） */
  datazoom: [params: ECElementEvent]
  /** 渲染完成一帧 */
  finished: [params: ECElementEvent]
}>()

const baseChartRef = ref<InstanceType<typeof BaseChart>>()

/* ================================================================
   容器实测宽度 → 标题截断宽度
   ================================================================ */

const rootEl = ref<HTMLDivElement>()
/**
 * 容器实测宽度（px），0 = 尚未测量（首帧/SSR）。
 *
 * 标题宽度不能写死：固定上限在 800px 宽画布上会把本可完整显示的长标题截掉
 * （2026-11-29 复核）。这里量 .chart-root 的宽度（与画布同宽），
 * 传给 buildCommonChrome 按「容器宽 − 两侧留白」截断。
 */
const containerWidth = ref(0)
let rootResizeObserver: ResizeObserver | null = null

function readRootWidth(): number {
  const w = rootEl.value?.clientWidth ?? 0
  if (w > 0) containerWidth.value = w
  return w
}

onMounted(() => {
  const el = rootEl.value
  if (!el) return
  readRootWidth()
  // 环境降级：无 ResizeObserver 时保留首帧实测宽度（与 BaseChart 的兜底一致）
  if (typeof ResizeObserver === 'undefined') return
  rootResizeObserver = new ResizeObserver((entries) => {
    const w = entries[0]?.contentRect.width ?? el.clientWidth
    // 只在宽度变化 ≥8px 时更新：拖拽窗口时每帧重建整份 option 不值当，
    // 8px 内标题截断差异肉眼不可见（titleTextWidth 两侧还各留 16px）。
    if (w > 0 && Math.abs(w - containerWidth.value) >= 8) containerWidth.value = w
  })
  rootResizeObserver.observe(el)
})

/* ================================================================
   极简推断
   ================================================================ */

/**
 * 只给 `data` 时推断出「类目 + 系列 + 图类型」。
 *
 * 四种形状（与 `ChartProps.data` 的文档一致，见 utils/types.ts）：
 *   ① 单序列数值数组 `[1,2,3]`
 *   ② 多序列二维数组 `[[1,2],[3,4]]`
 *   ③ 饼图项列表 `[{name,value}]`
 *   ④ **ChartData 完整结构** `{ categories, series }` —— 第 154 轮补：文档列了却不认，
 *      传它等于"什么都不画"，而界面并不报错（最糟的一种失败）。
 *
 * 两个"别猜"原则：
 *   · **空数组返回 null**：原来 `[].every(...)` 为真会"猜出"一条空 series，
 *     BaseChart 见 `series.length > 0` 就认为有数据 → 用户看到一块**空画布**而不是"暂无数据"；
 *   · **认不出的形状返回 null**：宁可让空态说话，也不画一张假的。
 *
 * 图类型：ChartData 的 `series[0].type` 有值就听它的（数据本身说明了怎么画），否则 bar。
 */
function inferChartData(raw: unknown): { categories: string[]; series: ChartSeriesItem[]; type: ChartType } | null {
  if (!raw) return null

  // ④ ChartData 完整结构
  if (!Array.isArray(raw) && typeof raw === 'object') {
    const d = raw as ChartData
    if (!Array.isArray(d.series) || !d.series.length) return null
    const t0 = d.series[0]?.type
    return {
      categories: Array.isArray(d.categories) ? d.categories : [],
      series: d.series,
      type: (t0 as ChartType) || 'bar',
    }
  }

  if (!Array.isArray(raw)) return null
  // 空数组：交给空态（见上面"别猜"）
  if (!raw.length) return null

  // ① 单序列数值数组
  if (raw.every((v) => typeof v === 'number')) {
    return { categories: raw.map((_, i) => `${i + 1}`), series: [{ name: '', data: raw }], type: 'bar' }
  }
  // ② 多序列二维数组
  if (raw.every((v) => Array.isArray(v))) {
    const maxLen = Math.max(...raw.map((a: unknown[]) => a.length))
    return {
      categories: Array.from({ length: maxLen }, (_, i) => `${i + 1}`),
      series: raw.map((arr: number[], i: number) => ({ name: t('chart.seriesFallback', { n: i + 1 }), data: arr })),
      type: 'bar',
    }
  }
  // ③ 饼图项列表
  if (raw.every((v) => typeof v === 'object' && v !== null && ('name' in v || 'value' in v))) {
    return {
      categories: raw.map((d) => String((d as Record<string, unknown>).name ?? '')),
      series: [{ name: '', data: raw.map((d) => (d as Record<string, unknown>).value ?? 0) }],
      type: 'bar',
    }
  }
  return null
}

function validateData(categories: string[], series: ChartSeriesItem[]): void {
  for (const s of series) {
    if (s.data && Array.isArray(s.data) && categories.length > 0 && s.data.length !== categories.length) {
      reportWarn(
        `[Chart] 系列 "${s.name}" 数据长度(${s.data.length})与分类数(${categories.length})不一致，ECharts 将自动处理不等长数据`,
      )
    }
  }
}

/* ================================================================
   构建 option — ECharts 内置图例关闭，由 ChartLegend 接管
   ================================================================ */

const resolvedOption = computed<EChartsOption | null>(() => {
  if (props.option) return props.option

  if (!props.type && !props.series?.length && !props.categories?.length) {
    const inferred = inferChartData(props.data)
    if (inferred) {
      // 类型由推断给出（ChartData 的 series[0].type 优先）—— 它决定选哪个 builder
      // （`buildChartOption` 按第一个参数分发）。注意 `BuildParams.type` 全仓无消费方，
      // 所以不额外造一个没人读的参数（"假接口不留"）。
      return buildChartOption(inferred.type, buildParams(inferred.categories, inferred.series))
    }
    return null
  }

  if (!props.type) return null
  const dataObj = props.data as ChartData | undefined
  const cats = props.categories?.length ? props.categories : dataObj?.categories || []
  const srs = props.series?.length ? props.series : dataObj?.series || []
  validateData(cats, srs)
  return buildChartOption(props.type, buildParams(cats, srs))
})

function buildParams(categories: string[], series: ChartSeriesItem[]): BuildParams & { containerWidth: number } {
  return {
    type: props.type || 'bar',
    categories,
    series,
    data: (props.data as ChartData) || {},
    title: props.title || '',
    showLegend: false, // ⛔ ECharts 内置图例关闭
    showTooltip: props.showTooltip ?? true,
    smooth: props.smooth ?? true,
    showSymbol: props.showSymbol ?? true,
    colors: props.colors || [],
    darkMode: props.darkMode ?? false,
    showDataLabel: props.showDataLabel,
    horizontal: props.horizontal,
    stacked: props.stacked,
    stacked100: props.stacked100,
    legendPosition: props.legendPosition,
    xAxis: props.xAxis,
    yAxis: props.yAxis,
    animation: props.animation,
    animationDuration: props.animationDuration,
    palette: props.palette,
    markLine: props.markLine,
    markArea: props.markArea,
    // 大数据降采样透传（未配置时由各 builder 按点数阈值自动决定）
    sampling: (props as Record<string, unknown>).sampling as BuildParams['sampling'],
    // 标题截断宽度用（非 BuildParams 正式字段，common.ts 按可选附加字段读取）
    containerWidth: containerWidth.value,
  }
}

/* ================================================================
   ChartLegend 数据 + 交互
   ================================================================ */

function bindEvents() {
  const instance = baseChartRef.value?.chart
  if (!instance || instance.isDisposed()) return
  const events = [
    'click',
    'dblclick',
    'mousedown',
    'mouseup',
    'mouseover',
    'mouseout',
    'globalout',
    'contextmenu',
    'legendselectchanged',
    'datazoom',
    'finished',
  ] as const
  for (const name of events) {
    instance.off(name)
    const handler = (params: unknown) => {
      if (name === 'legendselectchanged' && typeof params === 'object' && params !== null && 'selected' in params) {
        syncFromEcharts((params as { selected: Record<string, boolean> }).selected)
      }
      ;(emit as (event: string, ...args: unknown[]) => void)(name, params)
    }
    instance.on(name as string, handler)
  }
}

// wordCloud 图表类型按需加载 echarts-wordcloud 模块（~30KB gzip）
// 其他类型不需要此模块，避免增加首屏 bundle
// 加载完成后 wordCloudReady=true → :key 变化 → BaseChart 重新创建 → 自动 setOption
const wordCloudReady = ref(false)

// HTML 图例与隐藏系列下沉 useChartLegend（#458）：ECharts 内置图例被 showLegend:false 关闭，
// 显隐改为「隐藏系列数据后重新 setOption」；图例项名与过滤名同源是硬约束。
const { legendItems, chartOption, onLegendToggle, onLegendToggleAll, syncFromEcharts } = useChartLegend({
  showLegend: props.showLegend,
  type: props.type as string,
  resolvedOption,
  t,
  colors: DEFAULT_COLORS,
  emitLegendSelectChanged: (selected) => {
    ;(emit as (event: string, ...args: unknown[]) => void)('legendselectchanged', {
      type: 'legendselectchanged',
      selected,
    })
  },
})
/** echarts-wordcloud 加载失败（可选 peer 未安装）→ 必须给可见提示，不能静默留空 */
const wordCloudFailed = ref(false)
let _isMounted = true
onUnmounted(() => {
  _isMounted = false
  rootResizeObserver?.disconnect()
  rootResizeObserver = null
})
watch(
  () => props.type,
  async (t) => {
    if (t === 'wordCloud') {
      const ok = await ensureWordCloud()
      if (!_isMounted) return
      wordCloudFailed.value = !ok
      // wordCloudReady 变化触发 :key 变化 → BaseChart 重新挂载 → 自动渲染 wordCloud
      wordCloudReady.value = ok
    } else {
      wordCloudReady.value = false
      wordCloudFailed.value = false
    }
  },
  { immediate: true },
)

// 监听实例变化（覆盖 mount/type/darkMode 所有重建场景）
// ⚠️ 必须 watch `instanceSeq`（BaseChart 暴露的自增印记），**不能** watch `chart`：
// `chartInstance` 是非响应式的闭包变量，getter 在"实例从无到有"这一步不会被重新求值
// → bindEvents 与 chart-ready 双双落空（第 156 轮实测：文档列出的 click/datazoom/
// finished 等事件一个都不发）。印记是响应式 ref，实例换新必触发。
watch(
  () => baseChartRef.value?.instanceSeq,
  () => {
    const inst = baseChartRef.value?.chart
    if (inst && !inst.isDisposed()) {
      bindEvents()
      ;(emit as (event: string, ...args: unknown[]) => void)('chart-ready', inst)
    }
  },
  { immediate: true },
)

defineExpose({
  /** 原始 ECharts 实例（透传自 BaseChart） */
  get chart() {
    return baseChartRef.value?.chart
  },
  /** 获取当前 option 副本 */
  getOption() {
    return baseChartRef.value?.getOption()
  },
  /** 设置 option（透传给 BaseChart，会自动注入 toolbox） */
  setOption(opt: EChartsOption, opts?: { notMerge?: boolean; replaceMerge?: string[] }) {
    baseChartRef.value?.setOption(opt, opts)
  },
  /** 重新计算尺寸 */
  resize(opts?: { width?: number; height?: number; silent?: boolean }) {
    baseChartRef.value?.resize(opts)
  },
  /** 派发图表行为（showTip / highlight 等） */
  dispatchAction(payload: Record<string, unknown>) {
    baseChartRef.value?.dispatchAction(payload)
  },
  /** 清空当前实例所有内容（保留实例） */
  clear() {
    baseChartRef.value?.clear()
  },
  /** 显示加载动画 */
  showLoading(type?: string, opts?: Record<string, unknown>) {
    baseChartRef.value?.showLoading(type, opts)
  },
  /** 隐藏加载动画 */
  hideLoading() {
    baseChartRef.value?.hideLoading()
  },
})
</script>

<template>
  <div ref="rootEl" class="chart-root" :style="{ height: toSize(height, '100%'), width: toSize(width, '100%') }">
    <BaseChart
      ref="baseChartRef"
      :key="props.type === 'wordCloud' ? `wc-${wordCloudReady}` : 'chart'"
      class="chart-canvas-area"
      :option="props.type === 'wordCloud' && !wordCloudReady ? null : chartOption"
      :empty-text="wordCloudFailed ? t('chart.wordCloudMissing') : emptyText"
      height="100%"
      width="100%"
      :dark-mode="darkMode"
      :loading="loading"
      :toolbar="toolbar"
    />
    <ChartLegend
      v-if="legendItems.length > 0"
      :items="legendItems"
      @toggle="onLegendToggle"
      @toggle-all="onLegendToggleAll"
    />
  </div>
</template>

<style scoped>
.chart-root {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.chart-canvas-area {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-chart-canvas-min-h 画布最小高度（默认 120px） */
  --vcl-chart-canvas-min-h: calc(120px * var(--vcl-scale));

  flex: 1;
  min-height: var(--vcl-chart-canvas-min-h);
  min-width: 0;
}
</style>
