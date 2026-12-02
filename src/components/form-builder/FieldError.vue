<script setup lang="ts">
/**
 * 字段级错误提示组件
 *
 * 显示在字段下方，有错误时红色文本 + 动画入场。
 * 无错误时不渲染（v-if 控制由外部负责，这里用 transition 做入场）。
 */
interface Props {
  /** 错误信息（空字符串 = 无错误） */
  message: string
  /** 元素 id：供输入框的 aria-describedby 指向「为什么无效」（#338） */
  id?: string
}
defineProps<Props>()
</script>

<template>
  <Transition name="fb-error">
    <p v-if="message" :id="id" class="fb-field-error" role="alert">
      <svg class="fb-error-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path
          d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm-.75 3.5a.75.75 0 0 1 1.5 0v4a.75.75 0 0 1-1.5 0v-4zM8 12a1 1 0 1 1 0-2 1 1 0 0 1 0 2z"
        />
      </svg>
      <span>{{ message }}</span>
    </p>
  </Transition>
</template>

<style scoped>
.fb-field-error {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-fielderror-gap             图标与文案间距（默认 4px）
     --vcl-fielderror-pad             左右内距（默认 0 2px）
     --vcl-fielderror-font-size       错误文案字号（默认 12px）
     --vcl-fielderror-indicator-size  错误图标尺寸（默认 13px） */
  --vcl-fielderror-gap: var(--vcl-space-4px);
  --vcl-fielderror-pad: 0 var(--vcl-space-2px);
  --vcl-fielderror-font-size: var(--vcl-font-12);
  --vcl-fielderror-indicator-size: calc(13px * var(--vcl-scale));

  display: flex;
  align-items: center;
  gap: var(--vcl-fielderror-gap);
  margin: var(--vcl-space-4px) 0 0;
  padding: var(--vcl-fielderror-pad);
  font-size: var(--vcl-fielderror-font-size);
  line-height: var(--vcl-leading-snug);
  color: var(--vcl-color-danger-on-surface);
}
.fb-error-icon {
  width: var(--vcl-fielderror-indicator-size);
  height: var(--vcl-fielderror-indicator-size);
  flex-shrink: 0;
}

/* 入场动画 */
.fb-error-enter-active {
  transition:
    opacity var(--vcl-duration-normal) ease,
    transform var(--vcl-duration-normal) ease;
}
.fb-error-leave-active {
  transition:
    opacity var(--vcl-duration-fast) ease,
    transform var(--vcl-duration-fast) ease;
}
.fb-error-enter-from {
  opacity: 0;
  transform: translateY(-4px);
}
.fb-error-leave-to {
  opacity: 0;
  transform: translateY(-2px);
}
</style>
