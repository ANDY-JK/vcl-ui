<script setup lang="ts">
/**
 * 大纲树面板 — 设计器左栏旁边 (v3)
 *
 * 功能：
 * 1. 树形展示表单结构（含容器嵌套层级）
 * 2. 点击节点选中 → 联动画布 + 属性面板
 * 3. 显示节点类型标签（TEXT/SELECT/CARD/GRID 等）
 * 4. hover 时显示操作按钮（删除）
 * 5. 容器节点支持展开/折叠
 * 6. 拖拽排序（简化版：仅支持同级排序）
 */
import { computed, ref, watch, type PropType } from 'vue'
import IconSvg from '@/components/basic/IconSvg.vue'
import { useT } from '@/components/_internal/i18n'
import { useScrollEdge } from '@/components/_internal/scroll-edge'
import { isContainerNode, getTypeIcon, type DesignerNode, type DesignerNodeType } from './types'

const t = useT()

/** 树的可滚动视口：面板高度是紧的，内容溢出时靠边缘遮罩暗示「还有更多」（不占布局） */
const treeScrollEl = ref<HTMLElement | null>(null)
const { atTop: treeAtTop, atBottom: treeAtBottom } = useScrollEdge(treeScrollEl)

const props = defineProps({
  nodes: { type: Array as PropType<DesignerNode[]>, default: () => [] },
  selectedId: { type: String as PropType<string | null>, default: null },
})

const emit = defineEmits<{
  select: [id: string]
  remove: [id: string]
  /** 拖拽排序：把 sourceId 移动到 targetId 的 before/after/inside */
  move: [sourceId: string, targetId: string, position: 'before' | 'after' | 'inside']
}>()

/** 搜索关键词 */
const searchQuery = ref('')

/** 方向键在树节点间移动焦点（可达性：大纲树不用鼠标也能逐节点导航） */
function onTreeKeydown(e: KeyboardEvent): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const items = Array.from((e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="treeitem"]'))
  const idx = items.indexOf(document.activeElement as HTMLElement)
  if (idx === -1) return
  e.preventDefault()
  const next = e.key === 'ArrowDown' ? Math.min(items.length - 1, idx + 1) : Math.max(0, idx - 1)
  items[next]?.focus()
}

/** 当前拖拽中的节点 id */
const dragId = ref<string | null>(null)
/** 当前拖拽悬停的目标节点 id 与落点位置（用于视觉反馈） */
const dropTarget = ref<{ id: string; position: 'before' | 'after' | 'inside' } | null>(null)

function onDragStart(id: string, e: DragEvent): void {
  dragId.value = id
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
  }
}

function onDragOver(id: string, isContainer: boolean, e: DragEvent): void {
  if (!dragId.value || dragId.value === id) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  const el = e.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  const y = e.clientY - rect.top
  let position: 'before' | 'after' | 'inside'
  if (isContainer) {
    // 容器节点：上 1/3 = before，下 1/3 = after，中间 = inside（放入容器）
    if (y < rect.height / 3) position = 'before'
    else if (y > (rect.height * 2) / 3) position = 'after'
    else position = 'inside'
  } else {
    position = y < rect.height / 2 ? 'before' : 'after'
  }
  dropTarget.value = { id, position }
}

function onDragLeave(id: string): void {
  if (dropTarget.value?.id === id) dropTarget.value = null
}

function onDrop(id: string, isContainer: boolean, e: DragEvent): void {
  e.preventDefault()
  const sourceId = dragId.value ?? e.dataTransfer?.getData('text/plain')
  dragId.value = null
  dropTarget.value = null
  if (!sourceId || sourceId === id) return
  const el = e.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  const y = e.clientY - rect.top
  let position: 'before' | 'after' | 'inside'
  if (isContainer) {
    if (y < rect.height / 3) position = 'before'
    else if (y > (rect.height * 2) / 3) position = 'after'
    else position = 'inside'
  } else {
    position = y < rect.height / 2 ? 'before' : 'after'
  }
  emit('move', sourceId, id, position)
}

function onDragEnd(): void {
  dragId.value = null
  dropTarget.value = null
}

/** 展开状态 map：nodeId → boolean */
const expandedMap = ref<Record<string, boolean>>({})

/** 默认展开所有容器 */
watch(
  () => props.nodes,
  (newNodes) => {
    function setExpanded(list: DesignerNode[]): void {
      for (const n of list) {
        if (isContainerNode(n) && n.children?.length) {
          // 仅在未设置过时初始化为展开
          if (expandedMap.value[n.id] === undefined) {
            expandedMap.value[n.id] = true
          }
          setExpanded(n.children)
        }
      }
    }
    setExpanded(newNodes)
  },
  { immediate: true, deep: true },
)

/** 切换展开/折叠 */
function toggleExpand(id: string, e: Event): void {
  e.stopPropagation()
  expandedMap.value[id] = !expandedMap.value[id]
}

/** 树节点类型简称（按当前语言翻译） */
function typeShort(type: string): string {
  const map: Record<string, string> = {
    text: t('fbt.shortText'),
    textarea: t('fbt.shortTextarea'),
    number: t('fbt.shortNumber'),
    select: t('fbt.shortSelect'),
    radio: t('fbt.shortRadio'),
    checkbox: t('fbt.shortCheckbox'),
    cascader: t('fbt.shortCascader'),
    switch: t('fbt.shortSwitch'),
    date: t('fbt.shortDate'),
    time: t('fbt.shortTime'),
    rate: t('fbt.shortRate'),
    slider: t('fbt.shortSlider'),
    upload: t('fbt.shortUpload'),
    password: t('fbt.shortPassword'),
    tel: t('fbt.shortTel'),
    email: t('fbt.shortEmail'),
    url: t('fbt.shortUrl'),
    search: t('fbt.shortSearch'),
    subform: t('fbt.shortSubform'),
    relate: t('fbt.shortRelate'),
    richtext: t('fbt.shortRichtext'),
    signature: t('fbt.shortSignature'),
    address: t('fbt.shortAddress'),
    idcard: t('fbt.shortIdcard'),
    matrix: t('fbt.shortMatrix'),
    serial: t('fbt.shortSerial'),
    divider: t('fbt.shortDivider'),
    title: t('fbt.shortTitle'),
    card: t('fbt.shortCard'),
    grid: t('fbt.shortGrid'),
    tabs: t('fbt.shortTabs'),
    collapse: t('fbt.shortCollapse'),
    steps: t('fbt.shortSteps'),
  }
  return map[type] ?? type
}

/** 节点图标（统一走 getTypeIcon，见 designer/types.ts） */
function nodeIcon(type: DesignerNodeType): string {
  return getTypeIcon(type)
}

/** 递归渲染树节点 */
interface TreeNode {
  node: DesignerNode
  level: number
  hasChildren: boolean
  isExpanded: boolean
}

/** 扁平化树（含缩进层级），供 v-for 渲染；根据展开状态裁剪 */
const flatTree = computed<TreeNode[]>(() => {
  const result: TreeNode[] = []
  const q = searchQuery.value.trim().toLowerCase()

  // 搜索时强制展开所有容器
  const isSearching = q.length > 0

  function walk(list: DesignerNode[], level: number): void {
    for (const node of list) {
      // 搜索过滤
      if (isSearching) {
        const labelMatch = node.label.toLowerCase().includes(q)
        const typeMatch = node.type.toLowerCase().includes(q)
        const childMatch = isContainerNode(node) && node.children?.length && hasMatchInChildren(node.children, q)
        if (!labelMatch && !typeMatch && !childMatch) continue
      }

      const hasChildren = !!(node.children?.length && isContainerNode(node))
      const isExpanded = isSearching || expandedMap.value[node.id] !== false

      result.push({
        node,
        level,
        hasChildren,
        isExpanded,
      })

      // 有子节点且展开时，递归渲染子节点
      if (hasChildren && isExpanded) {
        walk(node.children!, level + 1)
      }
    }
  }

  walk(props.nodes, 0)
  return result
})

/** 检查子树中是否有匹配搜索的节点 */
function hasMatchInChildren(children: DesignerNode[], q: string): boolean {
  for (const child of children) {
    if (child.label.toLowerCase().includes(q) || child.type.toLowerCase().includes(q)) return true
    if (child.children?.length && hasMatchInChildren(child.children, q)) return true
  }
  return false
}
</script>

<template>
  <!-- 同上：与组件面板/属性面板并存，各自要有名字 -->
  <aside class="ldo-panel" :aria-label="t('fbt.formOutline')">
    <div class="ldo-header">
      <IconSvg type="list-tree" size="sm" />
      <span>{{ t('fbt.formOutline') }}</span>
    </div>
    <!-- 搜索框 -->
    <div class="ldo-search">
      <IconSvg type="search" size="xs" />
      <input v-model="searchQuery" class="ldo-search-input" :placeholder="t('fbt.searchNodesPh')" />
    </div>
    <!-- 树：滚动视口 + 顶/底渐隐遮罩（表头/搜索留在滚动区外不动；遮罩绝对定位，不占布局高度） -->
    <div class="vcl-scroll-edge">
      <div
        ref="treeScrollEl"
        class="ldo-tree"
        :role="flatTree.length ? 'tree' : undefined"
        :aria-label="flatTree.length ? t('fbd.structureTree') : undefined"
        @keydown="onTreeKeydown"
      >
        <div v-if="!flatTree.length" class="ldo-empty">
          <span>{{ t('fbt.noNodes') }}</span>
        </div>
        <div
          v-for="item in flatTree"
          :key="item.node.id"
          class="ldo-node"
          :class="{
            selected: item.node.id === selectedId,
            container: isContainerNode(item.node),
            'ldo-dragging': item.node.id === dragId,
            'ldo-drop-before': dropTarget?.id === item.node.id && dropTarget.position === 'before',
            'ldo-drop-after': dropTarget?.id === item.node.id && dropTarget.position === 'after',
            'ldo-drop-inside': dropTarget?.id === item.node.id && dropTarget.position === 'inside',
          }"
          :style="{ '--ldo-indent': `${8 + item.level * 16}px` }"
          :draggable="true"
          role="treeitem"
          :tabindex="(selectedId ?? flatTree[0]?.node.id) === item.node.id ? 0 : -1"
          :aria-selected="item.node.id === selectedId"
          :aria-expanded="item.hasChildren ? item.isExpanded : undefined"
          @click="emit('select', item.node.id)"
          @keydown.enter.prevent="emit('select', item.node.id)"
          @keydown.space.prevent="emit('select', item.node.id)"
          @dragstart="onDragStart(item.node.id, $event)"
          @dragover="onDragOver(item.node.id, isContainerNode(item.node), $event)"
          @dragleave="onDragLeave(item.node.id)"
          @drop="onDrop(item.node.id, isContainerNode(item.node), $event)"
          @dragend="onDragEnd"
        >
          <!-- 展开/折叠箭头 -->
          <span v-if="item.hasChildren" class="ldo-expand-toggle" @click="toggleExpand(item.node.id, $event)">
            <IconSvg :type="item.isExpanded ? 'chevron-down' : 'chevron-right'" size="xs" />
          </span>
          <!-- 无子节点时占位 -->
          <span v-else class="ldo-expand-placeholder" />

          <IconSvg :type="nodeIcon(item.node.type)" size="xs" class="ldo-tree-icon" />
          <span class="ldo-tree-label" :title="item.node.label">{{ item.node.label }}</span>
          <span class="ldo-tree-type">{{ typeShort(item.node.type) }}</span>
          <span class="ldo-tree-actions" @click.stop>
            <button type="button" class="ldo-del-btn" :title="t('common.delete')" @click="emit('remove', item.node.id)">
              <IconSvg type="trash-2" size="xs" />
            </button>
          </span>
        </div>
      </div>
      <div
        class="vcl-scroll-edge__veil vcl-scroll-edge__veil--top"
        :style="{ opacity: treeAtTop ? 0 : 1 }"
        aria-hidden="true"
      />
      <div
        class="vcl-scroll-edge__veil vcl-scroll-edge__veil--bottom"
        :style="{ opacity: treeAtBottom ? 0 : 1 }"
        aria-hidden="true"
      />
    </div>
  </aside>
</template>

<style src="../../_internal/scroll-edge.css"></style>

<style scoped>
/* 展开/折叠箭头 */
.ldo-expand-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
  width: calc(16px * var(--vcl-scale));
  height: calc(16px * var(--vcl-scale));
  cursor: pointer;
  flex-shrink: 0;
  border-radius: calc(3px * var(--vcl-scale));
  transition: background var(--vcl-duration-fast);
}
/* 箭头视觉只有 16px：直接 min-* 44px 会把树节点行高撑到 44px、缩进层级全错位
   （2026-11-26 审计实测）。热区用伪元素扩，视觉盒不动。 */
.ldo-expand-toggle::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--vcl-touch-target);
  height: var(--vcl-touch-target);
  translate: -50% -50%;
}
@media (hover: hover) {
  .ldo-expand-toggle:hover {
    background: var(--vcl-color-bg-hover);
  }
}
/* 按下：补独立视觉，不拿悬停顶（契约 §7） */
.ldo-expand-toggle:active {
  background: var(--vcl-color-border);
}
/* 无子节点时的占位（保持对齐） */
.ldo-expand-placeholder {
  display: inline-block;
  width: calc(16px * var(--vcl-scale));
  flex-shrink: 0;
}

/* ── 拖拽排序反馈 ── */
.ldo-node {
  cursor: grab;
  position: relative;
}
.ldo-node:active {
  cursor: grabbing;
}
.ldo-node.ldo-dragging {
  opacity: 0.4;
}
/* 落点位置指示线（before/after 上下沿；inside 整框高亮） */
.ldo-node.ldo-drop-before::before,
.ldo-node.ldo-drop-after::after {
  content: '';
  position: absolute;
  left: var(--vcl-space-4px);
  right: var(--vcl-space-4px);
  height: 2px;
  background: var(--vcl-color-primary);
  border-radius: 1px;
}
.ldo-node.ldo-drop-before::before {
  top: -1px;
}
.ldo-node.ldo-drop-after::after {
  bottom: -1px;
}
.ldo-node.ldo-drop-inside {
  box-shadow: inset 0 0 0 2px var(--vcl-color-primary);
  background: var(--vcl-color-primary-light);
}
</style>
