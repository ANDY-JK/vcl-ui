<script setup lang="ts">
// ⛔ 保护 — 分割线，禁止：clamp() margin → px，dashed/solid 样式
//    需我确认：direction 方向、text 插槽位置
interface Props {
  /** 分隔线文案（居中显示在线上） */
  text?: string
  /** 方向：水平线（默认）| 垂直线 */
  direction?: 'horizontal' | 'vertical'
  /** 虚线样式 */
  dashed?: boolean
}

withDefaults(defineProps<Props>(), {
  direction: 'horizontal',
  dashed: false,
})
</script>

<template>
  <div v-if="direction === 'horizontal'" class="divider-h" :class="{ dashed, 'with-text': !!text }">
    <span v-if="text" class="divider-text" :title="text">{{ text }}</span>
  </div>
  <!-- vertical 模式 text 无效，仅 horizontal 支持文字 -->
  <div v-else class="divider-v" :class="{ dashed }" />
</template>

<style scoped>
.divider-h {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-divider-border-w        分割线粗细（默认 1px）
     --vcl-divider-text-pad-x      文字段横向内距（默认 16px）
     --vcl-divider-text-font-size  文字段字号（默认 15px） */
  --vcl-divider-border-w: var(--vcl-border-w);
  --vcl-divider-text-pad-x: var(--vcl-space-16px);
  --vcl-divider-text-font-size: var(--vcl-font-15);

  display: flex;
  align-items: center;
  width: 100%;
  border-top: var(--vcl-divider-border-w) solid var(--vcl-color-border);
}
.divider-h.dashed {
  border-top-style: dashed;
}
.divider-h.with-text {
  border-top: none;
}
.divider-h.with-text::before,
.divider-h.with-text::after {
  content: '';
  flex: 1;
  border-top: var(--vcl-divider-border-w) solid var(--vcl-color-border);
}
.divider-h.with-text.dashed::before,
.divider-h.with-text.dashed::after {
  border-top-style: dashed;
}
.divider-text {
  padding: 0 var(--vcl-divider-text-pad-x);
  font-size: var(--vcl-divider-text-font-size);
  line-height: var(--vcl-text-subtitle-line);
  color: var(--vcl-color-text-muted);
  /* 保持单行（nowrap），但要能收敛：flex 子项默认 min-width:auto 会把整条线撑爆，
     min-width:0 允许收缩，超长时以省略号收尾而不是溢出被裁。 */
  white-space: nowrap;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.divider-v {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-divider-border-w    分割线粗细（默认 1px）
     --vcl-divider-min-height  垂直线最小高度（默认 16px）
     --vcl-divider-width       垂直线视觉宽（默认 1px） */
  --vcl-divider-border-w: var(--vcl-border-w);
  --vcl-divider-min-height: calc(16px * var(--vcl-scale));
  --vcl-divider-width: 1px;

  display: inline-block;
  width: var(--vcl-divider-width);
  height: 100%;
  min-height: var(--vcl-divider-min-height);
  border-inline-start: var(--vcl-divider-border-w) solid var(--vcl-color-border);
  align-self: stretch;
}
.divider-v.dashed {
  border-inline-start-style: dashed;
}
</style>
