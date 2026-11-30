# 反馈提示（feedback）

> 本页由 `npm run gen:docs` 从源码自动生成，请勿手改；改源码后重新生成（`check:docs` 闸口会卡漂移）。

## 组件一览

| 组件 | Props 数 | Events 数 | Slots 数 |
| --- | --- | --- | --- |
| `Toast` | 8 | 0 | 0 |
| `Loading` | 9 | 0 | 0 |
| `Popover` | 7 | 0 | 2 |
| `NotificationCenter` | 6 | 4 | 0 |
| `Result` | 5 | 1 | 2 |
| `Drawer` | 11 | 4 | 3 |
| `OfflineIndicator` | 0 | 0 | 0 |
| `ReadOnlyOverlay` | 2 | 0 | 0 |
| `ErrorBoundary` | 3 | 1 | 2 |
| `ConfirmModal` | 8 | 3 | 0 |

## 组合式函数 / 工具导出

| 导出 | 说明 |
| --- | --- |
| `beepSuccess` | 成功提示音（上行双音） |
| `beepError` | 错误提示音（低频方波） |
| `beepNotify` | 通知提示音（三连中性音） |
| `beepWarning` | 警告提示音（下行双音） |
| `unlockAudio` | 首次用户交互后显式解锁 AudioContext（浏览器自动播放策略要求；一次解锁永久可用） |
| `speak` | 播报文字；rate 0.1~10，pitch 0~2；lang 指定语言（默认 'zh'），'auto' 为自动检测 |
| `stopSpeak` | 立即停止当前语音播报并丢弃挂起请求 |
| `unlockVoice` | 首次播报/显式解锁时才挂监听并预热 —— 库不得在 import 期改宿主全局状态 |
| `notify` | 发送系统通知——首次调用时请求权限 |
| `getNotifyStatus` | 获取当前通知权限状态 |
| `useToast` | inject 辅助函数 — 在子组件 setup() 中调用获取 Toast API |
| `TOAST_KEY` | provide/inject key |
| `installErrorGuard` | 安装全局错误兜底。 |
| `uninstallErrorGuard` | 注销当前兜底（幂等）：还原宿主 handler + 移除浏览器监听 |

---

## `Toast`

> 🔗 在线示例：`npm run dev` 启动 demo 站后访问 `#/toast`（Props 表与交互行为以 demo 页为准）

### Props

| 属性 | 类型 | 默认值 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `variant` | `'toast' \| 'inline'` | `'toast'` | 否 | 'toast' 全局弹幕 \| 'inline' 内联提示条（替代 Alert） |
| `type` | `'circle-alert' \| 'info' \| 'success' \| 'warning' \| 'error'` | `'circle-alert'` | 否 | 语义类型（决定图标与配色） |
| `title` | `string` | — | 否 | 标题（加粗首行） |
| `message` | `string` | — | 否 | 正文消息 |
| `closable` | `boolean` | `false` | 否 | 显示关闭按钮 |
| `showIcon` | `boolean` | `true` | 否 | 显示语义图标（默认开） |
| `position` | `'top' \| 'top-left' \| 'top-right' \| 'bottom-left' \| 'bottom-right'` | `'top'` | 否 | toast 弹幕出没方位（默认 'top'） |
| `teleportTo` | `string \| HTMLElement` | `'body'` | 否 | Teleport 目标（WC/Shadow DOM 宿主指向自身容器），默认 'body' |

## `Loading`

> 🔗 在线示例：`npm run dev` 启动 demo 站后访问 `#/loading`（Props 表与交互行为以 demo 页为准）

### Props

| 属性 | 类型 | 默认值 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `variant` | `'spinner' \| 'skeleton' \| 'skeleton-text' \| 'skeleton-card'` | `'spinner'` | 否 | 'spinner' 旋转图标 \| 'skeleton' 骨架屏 \| 'skeleton-text' 文字骨架 \| 'skeleton-card' 卡片骨架 |
| `size` | `'sm' \| 'md' \| 'lg'` | `'md'` | 否 | spinner 尺寸档位（默认 'md'） |
| `text` | `string` | — | 否 | 加载提示文字 |
| `rows` | `number` | `3` | 否 | skeleton 模式 — 行数 |
| `width` | `string` | `'100%'` | 否 | skeleton 模式 — 自定义宽高 |
| `height` | `string` | `'calc(14px * var(--vcl-scale))'` | 否 | 骨架块高度（默认 14px，随 --vcl-scale 缩放） |
| `fullscreen` | `boolean` | `false` | 否 | 全屏加载遮罩：fixed 定位 + backdrop-filter + spinner 居中 |
| `overlay` | `boolean` | `true` | 否 | fullscreen 模式 — 遮罩背景色（CSS 颜色或变量，默认半透明黑） |
| `teleportTo` | `string \| HTMLElement` | `'body'` | 否 | Teleport 目标（WC/Shadow DOM 宿主指向自身容器），默认 'body' |

## `Popover`

> 🔗 在线示例：`npm run dev` 启动 demo 站后访问 `#/popover`（Props 表与交互行为以 demo 页为准）

### Props

| 属性 | 类型 | 默认值 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `variant` | `'popover' \| 'tooltip'` | `'popover'` | 否 | 'popover' 卡片弹层 \| 'tooltip' 文字气泡 |
| `title` | `string` | — | 否 | 浮层标题（popover 模式非空时展示标题行） |
| `trigger` | `'click' \| 'hover' \| 'focus'` | `'click'` | 否 | 'click' \| 'hover' \| 'focus' — tooltip 模式（有 text）时强制 hover |
| `text` | `string` | — | 否 | 纯文字快捷模式 → tooltip 行为 |
| `position` | `'top' \| 'bottom' \| 'left' \| 'right'` | `'top'` | 否 | tooltip 方向 |
| `zIndex` | `number \| string` | — | 否 | 浮层 z-index（数字或 CSS 变量字符串）；默认走 --vcl-z-dropdown 变量 |
| `arrow` | `boolean` | — | 否 | 指向三角（箭头）：浮层贴触发器一侧渲染 45° 菱形三角并自动对准触发器中心。 默认 false——2026-10-02 定案气泡无箭头；此开关为需要强指向场景的可选项。 |

### Slots

| 插槽 | 作用域参数 | 说明 | 兜底内容预览 |
| --- | --- | --- | --- |
| `default` | — | tooltip 模式为触发器内容；popover 模式为浮层主体内容 | — |
| `trigger` | — | 触发器元素（popover 模式必填）；不传则回退自带可访问名的纯图标按钮 | — |

## `NotificationCenter`

> 🔗 在线示例：`npm run dev` 启动 demo 站后访问 `#/notification-center`（Props 表与交互行为以 demo 页为准）

### Props

| 属性 | 类型 | 默认值 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `items` | `NotificationItem[]` | — | 是 | 通知列表（受控；`read` 由宿主维护） |
| `title` | `string` | — | 否 | 面板标题 |
| `maxHeight` | `string` | — | 否 | 列表最大高度（含滚动） |
| `unreadFilter` | `boolean` | `true` | 否 | 显示「只看未读」开关 |
| `showFooter` | `boolean` | `true` | 否 | 显示底部操作条（全部已读 / 清空） |
| `ariaLabel` | `string` | — | 否 | 无障碍触发器名 |

### Events

| 事件 | 载荷 | 说明 |
| --- | --- | --- |
| `'item-click'` | `item: NotificationItem` | 某条被点击（同时会 emit read，如果它未读） |
| `read` | `item: NotificationItem` | 某条被读 |
| `'read-all'` | `无` | 全部已读 |
| `clear` | `无` | 清空 |

## `Result`

> 🔗 在线示例：`npm run dev` 启动 demo 站后访问 `#/result`（Props 表与交互行为以 demo 页为准）

### Props

| 属性 | 类型 | 默认值 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `status` | `'success' \| 'error' \| 'info' \| 'warning' \| '404' \| 'empty'` | — | 是 | 结果类型（决定图标与配色） |
| `title` | `string` | — | 是 | 主标题 |
| `description` | `string` | `''` | 否 | 描述文案 |
| `actionText` | `string` | `''` | 否 | 操作按钮文字（非空才渲染按钮，点击抛 action） |
| `fullWidth` | `boolean` | `false` | 否 | 操作按钮占满宽度 |

### Events

| 事件 | 载荷 | 说明 |
| --- | --- | --- |
| `action` | `无` | 点击操作按钮 |

### Slots

| 插槽 | 作用域参数 | 说明 | 兜底内容预览 |
| --- | --- | --- | --- |
| `default` | — | 结果区底部扩展内容 | — |
| `extra` | — | 结果区底部追加操作按钮（与 actionText 按钮并存） | — |

## `Drawer`

> 🔗 在线示例：`npm run dev` 启动 demo 站后访问 `#/drawer`（Props 表与交互行为以 demo 页为准）

### Props

| 属性 | 类型 | 默认值 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `visible` | `boolean` | — | 是 | 显隐（v-model:visible） |
| `title` | `string` | `''` | 否 | 抽屉标题（标题栏；空串不渲染标题行） |
| `placement` | `'left' \| 'right' \| 'top' \| 'bottom'` | `'right'` | 否 | 滑出方位（默认右侧） |
| `width` | `string` | `'min(calc(380px * var(--vcl-scale)), 88vw)'` | 否 | 抽屉宽度（默认 'min(calc(380px * var(--vcl-scale)), 88vw)'） |
| `height` | `string` | `'min(calc(300px * var(--vcl-scale)), 60vh)'` | 否 | 抽屉高度（上下方位时生效，默认 'min(calc(300px * var(--vcl-scale)), 60vh)'） |
| `closable` | `boolean` | `true` | 否 | 显示右上角关闭按钮（默认开） |
| `maskClosable` | `boolean` | `true` | 否 | 点遮罩关闭（默认开） |
| `zIndex` | `number` | — | 否 | 遮罩 z-index 覆盖 |
| `destroyOnClose` | `boolean` | `true` | 否 | 关闭即销毁内容（默认开；关掉可保留表单等内部状态） |
| `internal` | `boolean` | `false` | 否 | 设为 true 时不参与全局弹窗互斥管理（组件内部弹窗用） |
| `mutexScope` | `string` | — | 否 | 弹窗互斥域。同一 scope 的弹窗"新开即关旧"，不同 scope 互不影响。 默认不传 → 全页面全局互斥（历史行为）。需要与其它弹窗共存（如 Drawer 内开确认框）时传独立 scope。 |

### Events

| 事件 | 载荷 | 说明 |
| --- | --- | --- |
| `'update:visible'` | `v: boolean` | v-model:visible——显隐 |
| `close` | `无` | 请求关闭（关闭按钮/遮罩/Esc） |
| `'after-open'` | `无` | 打开动画完成后（内容需要测量尺寸的场景接这个） |
| `'after-close'` | `无` | 关闭动画完成后 |

### Slots

| 插槽 | 作用域参数 | 说明 | 兜底内容预览 |
| --- | --- | --- | --- |
| `default` | — | 抽屉主体内容 | — |
| `footer` | — | 抽屉底部区域（仅传入时渲染，如按钮条） | — |
| `header` | — | 抽屉头部区域；不传则回退 title 属性标题 | &#123;&#123; title &#125;&#125; |

## `OfflineIndicator`

> 该组件无 props / events / slots API（纯展示组件）。

## `ReadOnlyOverlay`

### Props

| 属性 | 类型 | 默认值 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `visible` | `boolean` | — | 是 | 显隐 |
| `reason` | `string` | `''` | 否 | 只读原因（空串用内置 i18n 文案） |

## `ErrorBoundary`

> 🔗 在线示例：`npm run dev` 启动 demo 站后访问 `#/error-boundary`（Props 表与交互行为以 demo 页为准）

### Props

| 属性 | 类型 | 默认值 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `title` | `string` | `''` | 否 | 错误面板标题（空串用内置 i18n） |
| `retryText` | `string` | `''` | 否 | 重试按钮文字（空串用内置 i18n） |
| `watchKey` | `string \| number` | `undefined` | 否 | 监听值变化时自动重置错误状态（如路由参数、组件 key 等） |

### Events

| 事件 | 载荷 | 说明 |
| --- | --- | --- |
| `error` | `err: Error` | 子树抛错时通知（已捕获，不冒泡到全局；retry 或 watchKey 变化后恢复） |

### Slots

| 插槽 | 作用域参数 | 说明 | 兜底内容预览 |
| --- | --- | --- | --- |
| `default` | `key` | 正常态子内容（作用域：key，重置时强制重建） | — |
| `fallback` | `error, retry` | 自定义错误兜底 UI（作用域：error、retry）；不传则回退内置图标 + 标题 + 重试按钮 | ! &#123;&#123; title \|\| t('errorBoundary.title') &#125; |

## `ConfirmModal`

> 🔗 在线示例：`npm run dev` 启动 demo 站后访问 `#/confirm-modal`（Props 表与交互行为以 demo 页为准）

### Props

| 属性 | 类型 | 默认值 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `visible` | `boolean` | — | 是 | 显隐（v-model:visible） |
| `title` | `string` | — | 否 | 弹窗标题（空串用内置 i18n，语言切换实时跟随） |
| `message` | `string` | — | 是 | 正文消息 |
| `confirmText` | `string` | — | 否 | 确认按钮文字（空串用内置 i18n） |
| `cancelText` | `string` | — | 否 | 取消按钮文字（空串用内置 i18n） |
| `variant` | `'danger' \| 'warning' \| 'primary'` | `'danger'` | 否 | 语义色：danger 危险操作（默认）\| warning 谨慎 \| primary 常规确认 |
| `loading` | `boolean` | `false` | 否 | 确认按钮 loading（等待宿主异步操作期间防重复提交） |
| `closable` | `boolean` | `true` | 否 | 显示右上角关闭按钮（默认开） |

### Events

| 事件 | 载荷 | 说明 |
| --- | --- | --- |
| `'update:visible'` | `val: boolean` | v-model:visible——显隐 |
| `confirm` | `无` | 点击确认（loading 态由宿主控制） |
| `cancel` | `无` | 点击取消 / 关闭 |

