<script setup lang="ts">
// 证件号码字段 — 类型下拉（props.idcardTypes 换行分隔）+ 号码输入
import { computed, ref } from 'vue'
import { useT } from '@/components/_internal/i18n'
import type { FormField } from '../types'

const t = useT()

const props = defineProps<{
  /** 字段定义（idcardTypes 取自 props） */
  field: FormField
  /** 当前值（证件号码字符串） */
  modelValue: unknown
  /**
   * 外部判定为无效（不带文案）：挂到**可聚焦控件/组容器**上（#344）。
   * 每个渲染器的可聚焦元素不同：证件号是 input、矩阵是单选组容器。
   */
  invalid?: boolean
  /** 外部错误元素的 id：挂到 aria-describedby，读屏可回查「为什么无效」 */
  describedby?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [v: unknown]
}>()

/** 证件类型列表 */
const idcardTypes = computed(() => {
  const raw = (props.field.props?.idcardTypes as string) ?? t('fb.idType1')
  return raw.split('\n').filter(Boolean)
})

/** 证件当前类型索引 */
const idcardTypeIndex = ref(0)
</script>

<template>
  <div class="fb-idcard">
    <select v-model="idcardTypeIndex" class="fb-idcard-type">
      <option v-for="(item, i) in idcardTypes" :key="i" :value="i">{{ item }}</option>
    </select>
    <input
      class="fb-idcard-input"
      :aria-invalid="invalid || undefined"
      :aria-describedby="describedby"
      :value="(modelValue as string) ?? ''"
      :placeholder="idcardTypes[idcardTypeIndex] || t('formBuilder.idNumber')"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
  </div>
</template>

<style scoped>
.fb-idcard {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-idcard-gap          类型下拉与号码输入的间距（默认 6px）
     --vcl-idcard-type-width   类型下拉宽度（默认 110px）
     --vcl-idcard-pad          控件内距（默认 7px / 10px）
     --vcl-idcard-radius       控件圆角（默认 6px）
     --vcl-idcard-font-size    控件字号（默认 13px） */
  --vcl-idcard-gap: var(--vcl-space-6px);
  --vcl-idcard-type-width: calc(110px * var(--vcl-scale));
  --vcl-idcard-pad: calc(7px * var(--vcl-scale)) var(--vcl-space-10px);
  --vcl-idcard-radius: var(--fb-radius, calc(6px * var(--vcl-scale)));
  --vcl-idcard-font-size: var(--vcl-font-13);

  display: flex;
  gap: var(--vcl-idcard-gap);
  width: var(--fb-control-width, 100%);
}
.fb-idcard-type {
  width: var(--vcl-idcard-type-width);
  flex-shrink: 0;
  border: var(--vcl-border-w) solid var(--vcl-color-border);
  border-color: var(--fb-field-border, var(--vcl-color-border, #e2e8f0));
  border-radius: var(--vcl-idcard-radius);
  padding: var(--vcl-idcard-pad);
  font-size: var(--vcl-idcard-font-size);
  line-height: var(--vcl-text-body-line);
  background: var(--vcl-color-bg);
  color: var(--vcl-color-text);
  outline: none;
}
.fb-idcard-input {
  flex: 1;
  border: var(--vcl-border-w) solid var(--vcl-color-border);
  border-color: var(--fb-field-border, var(--vcl-color-border, #e2e8f0));
  border-radius: var(--vcl-idcard-radius);
  padding: var(--vcl-idcard-pad);
  font-size: var(--vcl-idcard-font-size);
  line-height: var(--vcl-text-body-line);
  background: var(--vcl-color-bg);
  color: var(--vcl-color-text);
  outline: none;
}
.fb-idcard-input:focus {
  border-color: var(--fb-field-focus-border, var(--vcl-color-primary, #3b82f6));
}
</style>
