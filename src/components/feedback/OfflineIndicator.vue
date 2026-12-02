<script setup lang="ts">
// ⛔ 保护 — 离线检测，禁止：online/offline 事件监听逻辑删除
//    需我确认：离线提示样式、重连回调
import { ref, onMounted, onUnmounted } from 'vue'
import { useT } from '@/components/_internal/i18n'
import IconSvg from '@/components/basic/IconSvg.vue'

const t = useT()
const offline = ref(false)
const dismissed = ref(false)

function onOnline() {
  offline.value = false
  dismissed.value = false
}
function onOffline() {
  offline.value = true
  dismissed.value = false
}

onMounted(() => {
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
})

onUnmounted(() => {
  window.removeEventListener('online', onOnline)
  window.removeEventListener('offline', onOffline)
})
</script>

<template>
  <Transition name="slide-down">
    <div v-if="offline && !dismissed" class="offline-bar" role="alert" aria-live="assertive">
      <IconSvg type="wifi-off" size="sm" color="white" />
      <span>{{ t('offline.disconnected') }}</span>
      <button type="button" class="offline-dismiss" :aria-label="t('common.close')" @click="dismissed = true">
        <IconSvg type="x" size="sm" color="white" />
      </button>
    </div>
  </Transition>
</template>

<style scoped>
.offline-bar {
  /* 可配置旋钮（--vcl-overlay-* 族，本域共享前缀；离线横幅用 offline 子键与只读遮罩区分）：
     --vcl-overlay-offline-surface          横幅实心底（压白字，故用 solid 令牌）
     --vcl-overlay-offline-pad              横幅内边距（纵向含安全区叠加）
     --vcl-overlay-offline-gap              图标/文字/关闭钮之间间距
     --vcl-overlay-offline-hairline         关闭钮底色（半透明白，与 Toast 关闭钮同值）
     --vcl-overlay-offline-hairline-strong  关闭钮悬停底色（与 Toast 关闭钮同值） */
  --vcl-overlay-offline-surface: var(--vcl-color-warning-solid);
  --vcl-overlay-offline-pad: calc(10px * var(--vcl-scale) + env(safe-area-inset-top)) var(--vcl-space-16px);
  --vcl-overlay-offline-gap: var(--vcl-space-8px);
  --vcl-overlay-offline-hairline: rgba(255, 255, 255, 0.15);
  --vcl-overlay-offline-hairline-strong: rgba(255, 255, 255, 0.3);

  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: var(--vcl-z-top); /* 全局横幅：最高优先级，不被任何弹层/遮罩遮挡 */
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--vcl-overlay-offline-gap);
  /* 离线横幅避开刘海/状态栏（#309）：必须写进 padding **简写**里 ——
     单独写 padding-top 会被这条简写覆盖掉（同一条规则里简写在后面就赢） */
  padding: var(--vcl-overlay-offline-pad);
  /* 实心底压白字：solid 令牌（暗色下 --vcl-color-warning 提亮后白字不可读） */
  background: var(--vcl-overlay-offline-surface);
  color: var(--vcl-color-text-inverse);
  font-size: var(--vcl-font-15);
  line-height: var(--vcl-text-subtitle-line);
}

.offline-dismiss {
  display: flex;
  align-items: center;
  justify-content: center;
  /* 触控热区（WCAG 2.5.8）：桌面 24px 与现状（4+16+4）同值，粗指针下提到 44px */
  min-width: var(--vcl-touch-target);
  min-height: var(--vcl-touch-target);
  padding: var(--vcl-space-4px);
  border: none;
  background: var(--vcl-overlay-offline-hairline);
  /* 与 Toast 关闭钮统一为 radius-sm（原先 circle，记 exceptions） */
  border-radius: var(--vcl-radius-sm);
  cursor: pointer;
}
/* 与 Toast 关闭钮同一套悬停手法：半透明白从 0.15 提到 0.3（原 0.2 恒定无悬停，记 exceptions） */
@media (hover: hover) {
  .offline-dismiss:not(:disabled):hover {
    background: var(--vcl-overlay-offline-hairline-strong);
  }
}
.offline-dismiss:not(:disabled):active {
  opacity: 0.82;
}

.slide-down-enter-active,
.slide-down-leave-active {
  transition: transform var(--vcl-transition-normal);
}
.slide-down-enter-from,
.slide-down-leave-to {
  transform: translateY(-100%);
}
</style>
