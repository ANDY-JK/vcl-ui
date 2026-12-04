<script setup lang="ts">
/**
 * 字段列表渲染器 — FormBuilder 内部的字段列表复用片段
 *
 * 接收一个（已按容器/分组切分好的）字段数组 + 共享表单数据对象，
 * 逐个渲染 FormRenderer，统一处理 v-model 绑定、网格 span、错误与禁用态。
 * formData 传入的是响应式对象（按引用），子组件内直接写其属性即可触发父级深 watcher。
 */
import FormRenderer from './FormRenderer.vue'
import type { FormField, FormErrors, RenderSection } from './types'
import type { Option } from '@/components/shared/types'

const props = defineProps<{
  fields: FormField[]
  section: RenderSection
  formData: Record<string, unknown>
  errors: FormErrors
  disabled: boolean
  getOptions: (field: FormField) => Option[] | undefined
}>()

const emit = defineEmits<{
  change: [field: FormField]
  'update:field': [key: string, value: unknown]
  /** 字段获得焦点（focusin 冒泡，2026-10-31 接通 onFocus 动作） */
  focus: [field: FormField]
  /** 字段失去焦点（focusout 冒泡，2026-10-31 修复 onBlur 动作从未派发） */
  blur: [field: FormField]
}>()

/**
 * 字段包装样式（span 统一为 24 全域语义：12 = 半宽，与 PropsPanel/flex 一致）：
 * - 网格 section：--fb-span 下发折算后的跨列数（span/24×列数，2 列 span 12 → 1 格）
 * - flex section：--fb-span 保持 24 全域，追加 --fb-basis（span 折算宽度占比，
 *   消费在本文件样式块的 .fb-flex .fb-field 规则上；FieldList 是多根片段，
 *   不继承父组件 scope id，父级 scoped 选择器选不中这里的 .fb-field，
 *   故包装层样式随元素所有权一起放在本文件）
 */
function fieldStyle(field: FormField): Record<string, string | number> {
  const raw = Math.min(Math.max(1, field.span || props.section.defaultSpan), 24)
  if (props.section.container?.type === 'flex') {
    return { '--fb-span': raw, '--fb-basis': `${(raw / 24) * 100}%` }
  }
  const cells = Math.max(1, Math.min(props.section.columns, Math.round((raw / 24) * props.section.columns)))
  return { '--fb-span': cells }
}
</script>

<template>
  <!--
    focusin / focusout 而不是 focus / blur：后两者**不冒泡**，原子字段组件（Input/Select/
    DatePicker/自定义渲染）各不相同、要一一补 emit；前两者从任何内部元素都能冒泡到本包裹层，
    一处接住全部字段类型的"获得焦点 / 失去焦点"，不必改 20 多个原子组件。
  -->
  <div
    v-for="field in fields"
    :key="field.key"
    class="fb-field"
    :style="fieldStyle(field)"
    @focusin="emit('focus', field)"
    @focusout="emit('blur', field)"
  >
    <FormRenderer
      :model-value="formData[field.key]"
      :field="field"
      :error="errors[field.key]"
      :disabled="disabled || field.disabled"
      :dynamic-options="getOptions(field)"
      @update:model-value="emit('update:field', field.key, $event)"
      @change="emit('change', field)"
    />
  </div>
</template>

<style scoped>
/* 字段包装层样式 —— 从 FormBuilder.css 搬来（2026-12-03，消解对子组件内部样式的穿透）。
   .fb-field 由本组件渲染，样式归元素所有者，父组件 FormBuilder 因此不再需要 :deep。

   容器类名（.fb-fields / .fb-grid / .fb-flex）由父组件在包裹层上打，
   本组件只消费 —— 选择器语义与搬移前完全一致（父层类名在前、.fb-field 在后，
   且 .fb-field 命中的是本组件 scope id，编译后为 `.fb-grid .fb-field[data-v-xxx]`）。

   本组件是多根片段，根元素不会拿到父组件的 scope id，但**会拿到自己的**，
   故这层样式对本组件渲染出的 .fb-field 照常生效。

   机理（别被旧注释带偏）：搬移前父级那条 `.fb-fields :deep(.fb-field)` 编译后是
   `.fb-fields[data-v-父] .fb-field` —— 父级 scope id 挂在**容器**上，`:deep` 之后的
   `.fb-field` 不带任何 scope id。也就是说旧规则靠的是「容器带父 scope id + 后代不限」，
   **不是**靠 .fb-field 继承父 scope id。搬过来后是 `.fb-fields .fb-field[data-v-本组件]`，
   挂 scope id 的对象从「容器」换成了「.fb-field 自身」，命中集合与层叠结果不变。 */

/* 字段容器：允许收缩，避免窄列里被内容撑破 */
.fb-fields .fb-field {
  min-width: 0;
}

/* grid 模式下按 span 跨列（--fb-span 已由本组件折算为格数） */
.fb-grid .fb-field {
  grid-column: span var(--fb-span, 1);
}

/* flex 横排：按 span 折算占比（--fb-basis 由本组件折算） */
.fb-flex .fb-field {
  flex: 0 1 var(--fb-basis, 100%);
}

/* 窄屏单列化：容器查询只能样式化容器的「后代」，不能给容器自身换 grid-template——
   旧写法在查询内改 .fb-grid 自身列数（grid-template-columns: 1fr），因该限制从未生效
   （390px 实测栅格表单仍双列、每格 138px）。改从后代下手：字段跨满全部轨道 = 视觉单列；
   flex 横排同理 basis 100% 逐个整行。查询的容器即 .fb-grid/.fb-flex 自身（二者均声明了
   container-name: form-builder），阈值 640px 用容器宽度而非视口宽度——弹窗/窄卡片内的
   表单同样能正确塌成单列 */
@container form-builder (max-width: 640px) {
  .fb-grid .fb-field {
    grid-column: 1 / -1;
  }
  /* 不换行模式（wrap=false）保持原占比：设计器「强制一行」的意图优先于移动端降级 */
  .fb-flex:not(.fb-flex--nowrap) .fb-field {
    flex-basis: 100%;
  }
}
</style>
