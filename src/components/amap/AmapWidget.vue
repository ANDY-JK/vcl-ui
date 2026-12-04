<script setup lang="ts" generic="T extends Record<string, any> = Record<string, any>">
/**
 * AmapWidget.vue — 通用高德地图组件
 *
 * 封装 @vuemap/vue-amap 的初始化、Key 管理、标记管理、信息窗等通用功能。
 * 业务侧只需传入 markers / center / zoom，无需重复处理 initAMapApiLoader / securityConfig。
 *
 * 功能：
 *   - 自动从统一 Key 管理读取 JS API Key + Security Code
 *   - 自动初始化 initAMapApiLoader
 *   - 支持 v-model:center / v-model:zoom 双向绑定
 *   - markers 数组驱动标记渲染（自动增删）
 *   - 点击标记 emit marker-click 事件
 *   - 点击地图 emit map-click 事件
 *   - 支持插件加载（ToolBar / Scale 等）
 */
import { ref, watch, nextTick } from 'vue'
import { ElAmap } from '@vuemap/vue-amap'
import '@vuemap/vue-amap/dist/style.css'
import { getAmapJsKey, getAmapSecurityCode } from './amap-key'
import { amapLoader } from './amap-loader'
import { sanitizeHTML } from '@/components/_internal/sanitize'
import { useT } from '@/components/_internal/i18n'
import { mapMarkerIcon, MAP_MARKER_BLUE, MAP_MARKER_GREEN, MAP_MARKER_RED } from '@/components/_internal/map-marker'
import type {
  AmapCtor,
  AmapInfoWindow,
  AmapLngLat,
  AmapMapClickEvent,
  AmapMapInstance,
  AmapMarkerInstance,
  MarkerItem,
} from './types'

const t = useT()

// ════════════════════════════════════════
// Props & Emits
// ════════════════════════════════════════

const props = withDefaults(
  defineProps<{
    /** 地图中心 [lng, lat] */
    center?: [number, number]
    /** 缩放级别 */
    zoom?: number
    /** 标记列表 */
    markers?: MarkerItem<T>[]
    /** 是否显示工具条 */
    showToolBar?: boolean
    /** 是否显示比例尺 */
    showScale?: boolean
    /** 地图样式 ID */
    mapStyle?: string
    /** 自定义类名 */
    customClass?: string
  }>(),
  {
    center: () => [116.397428, 39.90923],
    zoom: 13,
    markers: () => [],
    showToolBar: true,
    showScale: true,
    mapStyle: '',
    customClass: '',
  },
)

const emit = defineEmits<{
  /** 点击标记：[标记对象, 序号] */
  'marker-click': [marker: MarkerItem<T>, index: number]
  /** 点击地图空白处：[经度, 纬度] */
  'map-click': [lng: number, lat: number]
  /** 地图初始化完成：拿到 AMap 地图实例可做深度定制 */
  ready: [map: AmapMapInstance]
}>()

// ════════════════════════════════════════
// 地图初始化（setup 内执行，非模块加载时）
// 用 amapLoader 协调器：首次渲染用当前 key 初始化；已初始化后 setAmapKey 无法热换（SDK 限制）
// ════════════════════════════════════════

// securityJsCode 仅开发期来自 .env（见 _internal/env-guard），生产由宿主运行时 setAmapKeys() 注入。
// 为空时不写全局配置：写入空串会让高德以"未配置安全密钥"失败，报错更难定位。
const AMAP_SECRET = getAmapSecurityCode()

if (typeof window !== 'undefined' && AMAP_SECRET) {
  ;(window as unknown as Record<string, unknown>)._AMapSecurityConfig = {
    securityJsCode: AMAP_SECRET,
  }
}

// 首次渲染时用当时的 key 初始化（模块级同步初始化已移除）
// SSR 守卫：ensureInit 内部会注入 <script> 操作 document，服务端渲染直接跳过，客户端挂载时重试
if (typeof window !== 'undefined') {
  amapLoader.ensureInit(getAmapJsKey())
}

const mapReady = ref(false)
let mapInstance: AmapMapInstance | null = null

/** 颜色映射到图标 URL：三枚全部走本库自绘的内联 SVG 水滴（`_internal/map-marker.ts`）。
 *  ⚠️ 原先这里是指向 `webapi.amap.com/theme/v1.3/markers/n/*.png` 的运行时取件——
 *  高德官方主题图已经在掉件（`mark_g.png` 于 2026-09-27 实测 404 下线），外链留着就是一颗
 *  随时可能空掉的针。09-28 把 red/blue 也收进自绘，取色与尺寸按实测值来，形状与 09-27 那颗 green 同款。 */
const ICON_MAP: Record<string, string> = {
  red: mapMarkerIcon(MAP_MARKER_RED),
  blue: mapMarkerIcon(MAP_MARKER_BLUE),
  green: mapMarkerIcon(MAP_MARKER_GREEN),
}

/** 标记实例列表 */
let markerInstances: unknown[] = []
let infoWindow: AmapInfoWindow | null = null

function onMapInit(map: AmapMapInstance) {
  mapInstance = map
  mapReady.value = true

  const plugins: string[] = []
  if (props.showToolBar) plugins.push('AMap.ToolBar')
  if (props.showScale) plugins.push('AMap.Scale')

  if (plugins.length > 0) {
    mapInstance.plugin(plugins, () => {
      const AMapNS = AMap as unknown as Record<string, unknown>
      const map = mapInstance
      if (!map) return
      if (props.showToolBar) {
        map.addControl(new (AMapNS.ToolBar as new () => unknown)())
      }
      if (props.showScale) {
        map.addControl(new (AMapNS.Scale as new () => unknown)())
      }
    })
  }

  const AMapNS = AMap as unknown as Record<string, unknown>
  infoWindow = new (AMapNS.InfoWindow as AmapCtor<AmapInfoWindow>)({
    isCustom: true,
    offset: new (AMapNS.Pixel as AmapCtor<unknown>)(0, -35),
  })

  mapInstance.on('click', (e: unknown) => {
    const lnglat = (e as AmapMapClickEvent).lnglat as AmapLngLat | undefined
    if (lnglat) {
      emit('map-click', lnglat.getLng(), lnglat.getLat())
    }
  })

  renderMarkers()
  emit('ready', mapInstance)
}

// ════════════════════════════════════════
// 标记管理
// ════════════════════════════════════════

function clearMarkers() {
  markerInstances.forEach((m) => {
    try {
      mapInstance?.remove(m)
    } catch {
      /* ignore */
    }
  })
  markerInstances = []
}

function renderMarkers() {
  if (!mapInstance || !mapReady.value) return
  clearMarkers()

  const AMapNS = AMap as unknown as Record<string, unknown>

  props.markers.forEach((item, idx) => {
    const iconUrl = item.iconUrl || ICON_MAP[item.color || 'blue']
    const iconSize = item.iconSize || [24, 24]

    const marker = new (AMapNS.Marker as AmapCtor<AmapMarkerInstance>)({
      position: [item.longitude, item.latitude],
      title: item.title || '',
      zIndex: 90,
      icon: new (AMapNS.Icon as AmapCtor<unknown>)({
        size: iconSize,
        image: iconUrl,
        imageSize: iconSize,
      }),
    })

    marker.on('click', () => {
      if (item.infoWindow) {
        // 白名单消毒：infoWindow 为 HTML 字符串，可能含用户输入（店名/地址），剥离脚本/事件属性防 XSS
        infoWindow?.setContent(sanitizeHTML(item.infoWindow))
        if (mapInstance) infoWindow?.open(mapInstance, marker.getPosition())
      }
      emit('marker-click', item, idx)
    })

    mapInstance?.add(marker)
    markerInstances.push(marker)
  })
}

watch(
  () => props.markers,
  () => {
    nextTick(renderMarkers)
  },
  { deep: true },
)

watch(
  () => props.center,
  (newCenter) => {
    if (mapInstance && newCenter) {
      mapInstance.setCenter(newCenter)
    }
  },
)

watch(
  () => props.zoom,
  (newZoom) => {
    if (mapInstance && newZoom) {
      mapInstance.setZoom(newZoom)
    }
  },
)

defineExpose({
  getMap: () => mapInstance,
  setZoomAndCenter: (zoom: number, center: [number, number]) => {
    mapInstance?.setZoomAndCenter(zoom, center)
  },
  clearMarkers,
  renderMarkers,
  openInfoWindow: (content: string, position: [number, number]) => {
    infoWindow?.setContent(sanitizeHTML(content))
    if (mapInstance) infoWindow?.open(mapInstance, position)
  },
  closeInfoWindow: () => {
    infoWindow?.close()
  },
})
</script>

<template>
  <div
    class="amap-widget"
    :class="customClass"
    style="width: 100%; height: 100%; position: relative"
    role="region"
    :aria-label="t('amap.mapWithMarkers', { n: markers.length })"
  >
    <ElAmap :center="center" :zoom="zoom" :map-style="mapStyle" @init="onMapInit" />
  </div>
</template>

<style scoped>
.amap-widget {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-amap-radius 地图容器圆角（默认 8px）
     --vcl-amap-min-h  地图最小高度（默认 300px；原写死在模板内联样式，收进来便于统一覆盖） */
  --vcl-amap-radius: var(--vcl-radius-md);
  --vcl-amap-min-h: calc(300px * var(--vcl-scale));

  border-radius: var(--vcl-amap-radius);
  min-height: var(--vcl-amap-min-h);
  overflow: hidden;
}
/* 地图容器是两层 height:100%；宿主没给确定高度时 100% 退化为 auto → 地图 0 高，
   只剩根盒 min-height 那 270px 空白（2026-11-29 窄屏审查）。让内层绝对定位铺满根盒：
   根盒已有 min-height 兜底，宿主给了高度时也跟着撑满。
   目标写成「本组件唯一那个元素子节点」而不是第三方内部类名 .el-vue-amap-container：
   地图层是 <ElAmap> 的根元素，而 ElAmap 是本组件模板里唯一的子组件，
   所以 .amap-widget > * 命中的就是它 —— 既不用 :deep() 穿透，也不再依赖第三方内部类名。

   ⚠️ `> *` 是宽泛选择器：将来若往这个根盒里加**别的**子元素，会被一起绝对定位。
   故约定：根盒下只允许 ElAmap 一个子组件；确需新增时把选择器收窄到具体类名，
   不要沿用这条通配规则。 */
.amap-widget > * {
  position: absolute;
  inset: 0;
  height: auto;
}
</style>
