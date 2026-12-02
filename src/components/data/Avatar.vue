<script setup lang="ts">
// ⛔ 保护 — 头像，禁止：clamp() 尺寸 → px，fallback 文字逻辑
//    需我确认：shape 形状、size 尺寸挡位
import { computed, ref, watch } from 'vue'

interface Props {
  /** 图片地址；未传时按 name 首字生成文字头像 */
  src?: string
  /** 显示名（取首字渲染；文字头像的数据来源） */
  name?: string
  /** 尺寸档位（默认 'md'） */
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** 形状：圆形（默认）| 圆角方 */
  shape?: 'circle' | 'rounded'
}

const props = withDefaults(defineProps<Props>(), {
  size: 'md',
  shape: 'circle',
})

const initials = computed(() => {
  const trimmed = (props.name || '').trim()
  if (!trimmed) return '?'
  // `s[0]` 取的是一个 UTF-16 **码元**：名字以 emoji 开头时会拿到孤立代理，
  // 头像上渲染成豆腐块（#277）。改用按码点取首字符。
  return trimmed
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => Array.from(s)[0] ?? '')
    .join('')
    .toUpperCase()
})

// 内置档位的尺寸/字号是组件自己的设计尺寸，走等比缩放——落成 CSS 类（.avatar.size-*，见下方样式块），
// 而不是内联 style：与 Skeleton 同口径；内联 calc 在 happy-dom 会被整条丢弃。
// 档位像素值不变（32/40/56/72、12/14/18/24），只跟随 --vcl-scale。

// 图片加载失败时回退到 initials 文字头像
const imgError = ref(false)
const showImg = computed(() => !!props.src && !imgError.value)
function onImgError() {
  imgError.value = true
}
// src 变更时重置失败态（避免换图后永远显示首字母）
watch(
  () => props.src,
  () => {
    imgError.value = false
  },
)
</script>

<template>
  <div class="avatar" :class="[`size-${size}`, `shape-${shape}`]">
    <img v-if="showImg" :src="src" :alt="name || 'avatar'" class="avatar-img" @error="onImgError" />
    <span v-else class="avatar-text">
      {{ initials }}
    </span>
  </div>
</template>

<style scoped>
.avatar {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-avatar-width   头像宽（默认 md 40px，各档位覆盖）
     --vcl-avatar-height  头像高（默认 md 40px，各档位覆盖）
     --vcl-avatar-radius  头像圆角（默认圆形） */
  --vcl-avatar-width: calc(40px * var(--vcl-scale));
  --vcl-avatar-height: calc(40px * var(--vcl-scale));
  --vcl-avatar-radius: var(--vcl-radius-circle);

  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  width: var(--vcl-avatar-width);
  height: var(--vcl-avatar-height);
  border-radius: var(--vcl-avatar-radius);
  background: var(--vcl-color-primary);
  color: var(--vcl-color-text-inverse);
  font-weight: 600;
  user-select: none;
}

.shape-circle {
  --vcl-avatar-radius: var(--vcl-radius-circle);
}
.shape-rounded {
  --vcl-avatar-radius: var(--vcl-radius-md);
}

/* 内置档位（= 组件自己的设计尺寸）跟随 --vcl-scale；字号同档位缩，保持头身比例。
   行高固定 1，与 .avatar-text 同口径：单行首字母不按浏览器默认 1.2 撑行盒。 */
.avatar.size-sm {
  --vcl-avatar-width: calc(32px * var(--vcl-scale));
  --vcl-avatar-height: calc(32px * var(--vcl-scale));
  font-size: var(--vcl-font-12);
  line-height: 1;
}
.avatar.size-md {
  --vcl-avatar-width: calc(40px * var(--vcl-scale));
  --vcl-avatar-height: calc(40px * var(--vcl-scale));
  font-size: var(--vcl-font-14);
  line-height: 1;
}
.avatar.size-lg {
  --vcl-avatar-width: calc(56px * var(--vcl-scale));
  --vcl-avatar-height: calc(56px * var(--vcl-scale));
  font-size: var(--vcl-font-18);
  line-height: 1;
}
.avatar.size-xl {
  --vcl-avatar-width: calc(72px * var(--vcl-scale));
  --vcl-avatar-height: calc(72px * var(--vcl-scale));
  font-size: calc(24px * var(--vcl-scale));
  line-height: 1;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar-text {
  line-height: 1;
}
</style>
