/**
 * 控件尺寸归一化 —— **两套命名共存的唯一收口点**
 *
 * ## 为什么需要它
 *
 * 组件库对外只有一套尺寸档位：`sm | md | lg`（Button / Input / Select / Loading / Avatar 等
 * 全部按这套取值）。但低代码侧有两个来源会喂进来另一套命名：
 *
 * 1. `field.props.styleConfig.size` —— **已持久化进用户已保存的表单 JSON**，
 *    取值是 `small | default | large`。改名等于把老表单的尺寸设置全部作废，不能动。
 * 2. 设计器下拉框（`PropsPanel`）直接把这套值写回 styleConfig，同理。
 *
 * 而 `FormRenderer` 里有一处手写映射（`styleSize` computed），`RendererDisplayLoading`
 * 却把 `field.size` **原样强转**成 `'sm' | 'md' | 'lg'` 传给 Loading ——
 * 持久化数据里若带着 `small`，就会渲染出 `spinner-small` 这个不存在的类名，
 * 表现为「尺寸设置不生效且没有任何报错」。这正是「同一个概念，两个组件各处理一套」的典型。
 *
 * 把归一化收到这里，两处都调它：老数据不用迁移，新代码不用记两套值。
 *
 * ## 边界
 *
 * - 只做「认两套命名」，不做大小写/空格宽容 —— 值来自我们自己写的下拉框和类型定义，
 *   不存在脏输入；多一层猜测反而掩盖真正的不一致。
 * - 未知值回落 `md`（与既有 `FormRenderer.styleSize` 的 default 分支一致）。
 */

/** 组件库对外尺寸档位 */
export type SizeToken = 'sm' | 'md' | 'lg'

/** 低代码持久化层历史上使用的尺寸命名 */
export type LegacySizeToken = 'small' | 'default' | 'large'

/** 归一化：两套命名 → 组件库档位；未识别值回落 md */
export function toSizeToken(v: unknown): SizeToken {
  switch (v) {
    case 'sm':
    case 'small':
      return 'sm'
    case 'lg':
    case 'large':
      return 'lg'
    case 'md':
    case 'default':
    default:
      return 'md'
  }
}
