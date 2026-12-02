<script setup lang="ts">
/**
 * 导入进度条
 */
import { useT } from '@/components/_internal/i18n'

const t = useT()

defineProps<{
  /** 已完成条数 */
  current: number
  /** 总条数 */
  total: number
  /** 进度说明文字（空串用内置 i18n） */
  label?: string
}>()

const percent = (current: number, total: number): number => {
  if (total === 0) return 0
  return Math.min(100, Math.round((current / total) * 100))
}
</script>

<template>
  <div class="import-progress">
    <div class="progress-header">
      <span class="progress-label">{{ label || t('routePlanner.processing') }}</span>
      <span class="progress-count">{{ current }} / {{ total }}</span>
    </div>
    <div
      class="progress-bar"
      role="progressbar"
      :aria-valuenow="percent(current, total)"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-label="label || t('routePlanner.processing')"
    >
      <div class="progress-fill" :style="{ width: percent(current, total) + '%' }" />
    </div>
  </div>
</template>

<style scoped>
.import-progress {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-import-progress-pad        面板内距（默认 12px）
     --vcl-import-progress-radius     面板圆角（默认 8px）
     --vcl-import-progress-bar-h      进度条高度（默认 6px）
     --vcl-import-progress-bar-radius 进度条圆角（默认 3px） */
  --vcl-import-progress-pad: var(--vcl-space-12px);
  --vcl-import-progress-radius: var(--vcl-radius-md);
  --vcl-import-progress-bar-h: calc(6px * var(--vcl-scale));
  --vcl-import-progress-bar-radius: calc(3px * var(--vcl-scale));

  padding: var(--vcl-import-progress-pad);
  background: var(--vcl-color-surface);
  border-radius: var(--vcl-import-progress-radius);
  border: var(--vcl-border-w) solid var(--vcl-color-border);
}

.progress-header {
  display: flex;
  justify-content: space-between;
  margin-bottom: var(--vcl-space-8px);
  font-size: var(--vcl-font-15);
  line-height: var(--vcl-text-subtitle-line);
  color: var(--vcl-color-text);
}

.progress-count {
  color: var(--vcl-color-text-muted);
  font-variant-numeric: tabular-nums;
}

.progress-bar {
  height: var(--vcl-import-progress-bar-h);
  background: var(--vcl-color-border);
  border-radius: var(--vcl-import-progress-bar-radius);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--vcl-color-primary);
  border-radius: var(--vcl-import-progress-bar-radius);
  transition: width var(--vcl-duration-slow) ease;
}
</style>
