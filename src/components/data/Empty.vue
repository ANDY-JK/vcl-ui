<script setup lang="ts">
// Empty — 空状态占位
// 用于无数据、无搜索结果、空列表等场景
import IconSvg from '@/components/basic/IconSvg.vue'

interface Props {
  /** 图标类型，默认 'file' */
  icon?: string
  /** 标题 */
  title?: string
  /** 描述文本 */
  description?: string
}

withDefaults(defineProps<Props>(), {
  icon: 'file',
  title: '',
  description: '',
})
</script>

<template>
  <div class="empty" role="status" aria-live="polite">
    <IconSvg :type="icon" size="lg" class="empty-icon" />
    <p v-if="title" class="empty-title">
      {{ title }}
    </p>
    <p v-if="description" class="empty-description">
      {{ description }}
    </p>
    <div v-if="$slots.default" class="empty-action">
      <!-- @slot default: 空状态底部操作区（如「刷新/重试」按钮） -->
      <slot />
    </div>
  </div>
</template>

<style scoped>
.empty {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-empty-pad         空状态内边距（默认 上下 48px / 左右 24px）
     --vcl-empty-gap         图标/标题/描述纵向间距（默认 8px）
     --vcl-empty-min-height  空状态最小高度（默认 120–200px 随缩放，20vh 居中托底） */
  --vcl-empty-pad: var(--vcl-space-48px) var(--vcl-space-24px);
  --vcl-empty-gap: var(--vcl-space-8px);
  --vcl-empty-min-height: clamp(120px * var(--vcl-scale), 20vh, 200px * var(--vcl-scale));

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--vcl-empty-pad);
  text-align: center;
  gap: var(--vcl-empty-gap);
  min-height: var(--vcl-empty-min-height);
  width: 100%;
}

.empty-icon {
  color: var(--vcl-color-text-muted);
  opacity: 0.6;
  flex-shrink: 0;
}

.empty-title {
  margin: 0;
  font-size: calc(36px * var(--vcl-scale));
  line-height: var(--vcl-leading-tight);
  font-weight: 500;
  color: var(--vcl-color-text);
  /* 容器的 padding 已是收缩后的宽度：100% 只是不越界；anywhere 让长 URL/长数字折行 */
  max-width: 100%;
  overflow-wrap: anywhere;
}

.empty-description {
  margin: 0;
  font-size: var(--vcl-font-15);
  color: var(--vcl-color-text-secondary);
  line-height: var(--vcl-leading-normal);
  max-width: 100%;
  overflow-wrap: anywhere;
}

.empty-action {
  margin-top: var(--vcl-space-8px);
}
</style>
