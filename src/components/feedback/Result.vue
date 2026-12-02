<script setup lang="ts">
// ⛔ 保护 — 结果页，禁止：clamp() → px，slot 层级修改
//    需我确认：status 图标映射、extra slot 结构
import IconSvg from '@/components/basic/IconSvg.vue'
import Button from '@/components/basic/Button.vue'

interface Props {
  /** 结果类型（决定图标与配色） */
  status: 'success' | 'error' | 'info' | 'warning' | '404' | 'empty'
  /** 主标题 */
  title: string
  /** 描述文案 */
  description?: string
  /** 操作按钮文字（非空才渲染按钮，点击抛 action） */
  actionText?: string
  /** 操作按钮占满宽度 */
  fullWidth?: boolean
}

withDefaults(defineProps<Props>(), {
  description: '',
  actionText: '',
  fullWidth: false,
})

const emit = defineEmits<{
  /** 点击操作按钮 */
  action: []
}>()

const iconMap: Record<string, string> = {
  success: 'circle-check',
  error: 'x',
  info: 'circle-alert',
  warning: 'circle-alert',
  '404': 'file',
  empty: 'file',
}

const colorMap: Record<string, string> = {
  success: 'var(--vcl-color-success)',
  error: 'var(--vcl-color-danger)',
  info: 'var(--vcl-color-info)',
  warning: 'var(--vcl-color-warning)',
  '404': 'var(--vcl-color-text-muted)',
  empty: 'var(--vcl-color-text-muted)',
}
</script>

<template>
  <div class="result" :class="{ fullWidth }" role="status" :aria-label="title">
    <IconSvg :type="iconMap[status]" size="lg" :color="colorMap[status]" class="result-icon" />
    <h2 class="result-title">
      {{ title }}
    </h2>
    <p v-if="description" class="result-desc">
      {{ description }}
    </p>
    <div v-if="$slots.extra || actionText" class="result-actions">
      <Button v-if="actionText" :text="actionText" variant="primary" @click="emit('action')" />
      <!-- @slot extra: 结果区底部追加操作按钮（与 actionText 按钮并存） -->
      <slot name="extra" />
    </div>
    <!-- @slot default: 结果区底部扩展内容 -->
    <slot />
  </div>
</template>

<style scoped>
.result {
  /* 可配置旋钮（--vcl-result-* 族）：
     --vcl-result-pad            结果区上下/左右内边距
     --vcl-result-gap            底部操作按钮之间的间距
     --vcl-result-indicator-size 状态图标尺寸（64px 无 L3 档位，保留原 calc 形态）
     --vcl-result-max-width      描述文案最大宽度（480px 同上）
     --vcl-result-title-font-size 标题字号（36px：L3 字号标尺无此档，见 exceptions） */
  --vcl-result-pad: var(--vcl-space-64px) var(--vcl-space-20px);
  --vcl-result-gap: var(--vcl-space-12px);
  --vcl-result-indicator-size: calc(64px * var(--vcl-scale));
  --vcl-result-max-width: calc(480px * var(--vcl-scale));
  --vcl-result-title-font-size: calc(36px * var(--vcl-scale));

  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: var(--vcl-result-pad);
}

.result.fullWidth {
  grid-column: 1 / -1;
}

.result-icon {
  width: var(--vcl-result-indicator-size);
  height: var(--vcl-result-indicator-size);
  margin-bottom: var(--vcl-space-20px);
}

.result-title {
  /* 36px 无 L3 字号档，就近取 28 会明显变小，故由 L4 旋钮承载原 calc 值 */
  font-size: var(--vcl-result-title-font-size);
  line-height: var(--vcl-leading-tight);
  font-weight: 600;
  margin-bottom: var(--vcl-space-8px);
  color: var(--vcl-color-text);
}

.result-desc {
  font-size: var(--vcl-font-15);
  color: var(--vcl-color-text-secondary);
  max-width: var(--vcl-result-max-width);
  line-height: var(--vcl-leading-relaxed);
}

.result-actions {
  display: flex;
  gap: var(--vcl-result-gap);
  margin-top: var(--vcl-space-24px);
}
</style>
