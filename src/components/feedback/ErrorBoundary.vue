<!-- ⛔ 保护 — 错误边界，禁止修改 fallback slot 结构，禁止删除 onErrorCaptured
     需我确认：retry 重试逻辑、错误信息展示格式 -->
<template>
  <div v-if="hasError" class="error-boundary-fallback" role="alert" aria-live="assertive">
    <!-- @slot fallback: 自定义错误兜底 UI（作用域：error、retry）；不传则回退内置图标 + 标题 + 重试按钮 -->
    <slot name="fallback" :error="error" :retry="retry">
      <div class="eb-icon">!</div>
      <p class="eb-title">
        {{ title || t('errorBoundary.title') }}
      </p>
      <p class="eb-desc">
        {{ error?.message || t('errorBoundary.unknownError') }}
      </p>
      <button type="button" class="eb-btn" @click="retry">
        {{ retryText || t('errorBoundary.retry') }}
      </button>
    </slot>
  </div>
  <!-- @slot default: 正常态子内容（作用域：key，重置时强制重建） -->
  <slot v-else :key="resetKey" />
</template>

<script setup lang="ts">
import { reportError } from '@/components/_internal/runtime-observer'
import { ref, watch, onUnmounted, onErrorCaptured } from 'vue'
import { useT } from '@/components/_internal/i18n'

const t = useT()

interface Props {
  /** 错误面板标题（空串用内置 i18n） */
  title?: string
  /** 重试按钮文字（空串用内置 i18n） */
  retryText?: string
  /** 监听值变化时自动重置错误状态（如路由参数、组件 key 等） */
  watchKey?: string | number
}

const props = withDefaults(defineProps<Props>(), {
  title: '',
  retryText: '',
  watchKey: undefined,
})

const emit = defineEmits<{
  /** 子树抛错时通知（已捕获，不冒泡到全局；retry 或 watchKey 变化后恢复） */
  error: [err: Error]
}>()

const hasError = ref(false)
const error = ref<Error | null>(null)
const resetKey = ref(0)

/** 重挂后该时间窗口内再次抛错 → 判定「原地复发」（错误不来自本组件树）；窗口内没再抛错 → 认定重挂已救回，标记清零 */
const RECURRING_WINDOW_MS = 3000
/** 上次点击重新加载的时间戳 */
let lastRetryAt = 0
/** 原地复发标记：再点一次转整页重载，不再无限重挂 */
let deadEnd = false
/** 静默期计时器：到期未再抛错即解除升级状态 */
let settleTimer: ReturnType<typeof setTimeout> | null = null

function clearError() {
  hasError.value = false
  error.value = null
  resetKey.value++
}

function clearEscalation() {
  lastRetryAt = 0
  deadEnd = false
  if (settleTimer) {
    clearTimeout(settleTimer)
    settleTimer = null
  }
}

onErrorCaptured((err: Error) => {
  if (settleTimer) {
    clearTimeout(settleTimer)
    settleTimer = null
  }
  if (lastRetryAt && Date.now() - lastRetryAt < RECURRING_WINDOW_MS) deadEnd = true
  hasError.value = true
  error.value = err
  reportError('[ErrorBoundary] 捕获组件错误:', err.message)
  emit('error', err)
  return false
})

function retry() {
  if (deadEnd) {
    // 先复位再重载：重载被沙箱 iframe / 微前端宿主拦下时，按钮退化成再重挂一次而不是彻底无响应
    clearEscalation()
    clearError()
    if (typeof window !== 'undefined') window.location.reload()
    return
  }
  lastRetryAt = Date.now()
  clearError()
  settleTimer = setTimeout(clearEscalation, RECURRING_WINDOW_MS)
}

/** watchKey 变化时自动重置，避免错误状态残留到新内容 */
watch(
  () => props.watchKey,
  () => {
    clearEscalation()
    if (hasError.value) clearError()
  },
)

onUnmounted(clearEscalation)
</script>

<style scoped>
.error-boundary-fallback {
  /* 可配置旋钮（--vcl-error-boundary-* 族）：
     --vcl-error-boundary-pad            兜底区四周内边距
     --vcl-error-boundary-indicator-size 感叹号圆标尺寸（48px 无 L3 档位，保留原 calc 形态）
     --vcl-error-boundary-max-width      错误描述最大宽度（400px 同上）
     --vcl-error-boundary-pad-y          重试按钮纵向内距
     --vcl-error-boundary-pad-x          重试按钮横向内距
     --vcl-error-boundary-radius         重试按钮圆角
     按钮旋钮在此声明、由 .eb-btn 消费（同文件、非 Teleport，继承成立）。 */
  --vcl-error-boundary-pad: var(--vcl-space-64px);
  --vcl-error-boundary-indicator-size: calc(48px * var(--vcl-scale));
  --vcl-error-boundary-max-width: calc(400px * var(--vcl-scale));
  --vcl-error-boundary-pad-y: var(--vcl-space-8px);
  --vcl-error-boundary-pad-x: var(--vcl-space-24px);
  --vcl-error-boundary-radius: var(--vcl-radius-md);

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--vcl-error-boundary-pad);
  text-align: center;
}
.eb-icon {
  width: var(--vcl-error-boundary-indicator-size);
  height: var(--vcl-error-boundary-indicator-size);
  border-radius: var(--vcl-radius-circle);
  /* 实心底压白色图标：用 solid 令牌（暗色下 --vcl-color-warning 被提亮，白字对比度仅 1.67） */
  background: var(--vcl-color-warning-solid);
  color: var(--vcl-color-text-inverse);
  font-size: calc(36px * var(--vcl-scale));
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: var(--vcl-space-16px);
}
.eb-title {
  font-size: var(--vcl-font-28);
  /* 契约 §3.2：裸 1.3 就近归一；1.2/1.4 等距，大标题取紧档（1.3 -> 1.2，已记 exceptions） */
  line-height: var(--vcl-leading-tight);
  font-weight: 600;
  color: var(--vcl-color-text);
  margin-bottom: var(--vcl-space-4px);
}
.eb-desc {
  font-size: var(--vcl-font-15);
  line-height: var(--vcl-text-subtitle-line);
  color: var(--vcl-color-text-muted);
  margin-bottom: var(--vcl-space-16px);
  max-width: var(--vcl-error-boundary-max-width);
  word-break: break-all;
}
.eb-btn {
  padding: var(--vcl-error-boundary-pad-y) var(--vcl-error-boundary-pad-x);
  border: var(--vcl-border-w) solid var(--vcl-color-primary-solid);
  border-radius: var(--vcl-error-boundary-radius);
  /* 与 Button primary 同口径：实心底用 -solid 令牌。主色基色 #4f6ef7 压白字只有 4.28（< AA 4.5），
     -solid #3b56e0 是 5.84；hover/active 分别走 -solid-hover(6.73) / -solid-active(7.53) */
  background: var(--vcl-color-primary-solid);
  color: var(--vcl-color-text-inverse);
  font-size: var(--vcl-font-15);
  line-height: var(--vcl-text-subtitle-line);
  cursor: pointer;
  font-family: inherit;
}
@media (hover: hover) {
  .eb-btn:not(:disabled):hover {
    background: var(--vcl-color-primary-solid-hover);
    border-color: var(--vcl-color-primary-solid-hover);
  }
}
/* 按下态比悬停再深一档（与 Button primary 同一套三档），不用 opacity 冒充 hover */
.eb-btn:not(:disabled):active {
  background: var(--vcl-color-primary-solid-active);
  border-color: var(--vcl-color-primary-solid-active);
}
.eb-btn:disabled {
  opacity: var(--vcl-disabled-opacity);
  cursor: not-allowed;
}
</style>
