<!--
  RendererDisplayLoading —— 加载态展示元素（纯静态，无需数据源）

  与 skeleton 的区别：skeleton 是"占位骨架"（预示内容将要出现的位置），Loading 是
  "正在处理"的明确指示。两者都属告知型元素，不进提交数据。

  刻意**不透传 fullscreen / overlay**：这两个开关是给"整页/整块操作"用的（会锁 body 滚动、
  盖住页面）。表单里的一个展示元素把自己铺成全屏遮罩，等于用户填到一半被自己的设计挡住——
  这是渲染器该替用户守住的边界，不是暴露成配置项。
-->
<script setup lang="ts">
import Loading from '@/components/feedback/Loading.vue'
import type { FormField } from '../types'
import { toSizeToken } from '../_internal/size-token'

const props = defineProps<{
  /** 字段定义（可选 variant/size 覆盖） */
  field: FormField
}>()

const variant = (): 'spinner' | 'skeleton' =>
  (props.field as { loadingVariant?: 'spinner' | 'skeleton' }).loadingVariant ?? 'spinner'
// 尺寸走统一归一化：持久化数据可能带 small/default/large，Loading 只认 sm/md/lg，
// 原样强转会渲染出不存在的 spinner-small 类名（设置不生效且不报错）。
const size = () => toSizeToken((props.field as { size?: unknown }).size)
</script>

<template>
  <div class="fb-display-loading">
    <!-- 明确关掉全屏与遮罩：展示元素只占自己那一格 -->
    <Loading :variant="variant()" :size="size()" :fullscreen="false" :overlay="false" />
  </div>
</template>

<style scoped>
.fb-display-loading {
  /* 可配置旋钮（L4，契约 §6）：
     本容器原先没有样式（视觉尺寸由内部 Loading 决定），只声明中性的容器级旋钮：
     --vcl-disploading-width      容器宽（默认 100%，与块级子项拉伸一致）
     --vcl-disploading-max-width  容器最大宽（默认 100%）
     --vcl-disploading-min-height 容器最小高（默认 0，不改变内容高度） */
  --vcl-disploading-width: 100%;
  --vcl-disploading-max-width: 100%;
  --vcl-disploading-min-height: 0;

  width: var(--vcl-disploading-width);
  max-width: var(--vcl-disploading-max-width);
  min-height: var(--vcl-disploading-min-height);
}
</style>
