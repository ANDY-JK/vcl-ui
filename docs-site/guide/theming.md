# 主题与设计令牌

## 令牌体系

全套视觉参数集中在 `tokens.css`，组件样式只引用 `var(--token)`，不写死颜色/间距/层级：

```css
:root {
  --vcl-color-primary: #4f6ef7;        /* 品牌色 */
  --vcl-color-primary-hover: #3b56e0;
  --vcl-color-bg: #ffffff;             /* 页面底 */
  --vcl-color-bg-soft: #f1f5f9;        /* 次级面 */
  --vcl-color-text: #1e293b;
  --vcl-color-border: #d8dee9;
  --vcl-z-top: 1000;                   /* 浮层层级单源 */
  --vcl-bp-sm: 640px;                  /* 断点（CSS 侧） */
  --vcl-bp-md: 768px;
  --vcl-bp-lg: 1024px;
}
```

> 引用未声明的令牌时浏览器会静默求值为继承值——亮色下常碰巧正常、暗色才暴露。库内有 `check:css-tokens` 闸口扫描全仓（含 demo 与内联 `:style`）。

## 暗色主题

在 `<html>` 上挂 `data-theme="dark"` 即切换（库内 `useTheme` 的 `auto` 模式跟随系统）。

**最省事的做法是纯 CSS**（不需要 JS，宿主的 JS 完全不参与）：

```html
<html data-theme="dark"></html>
```

**需要在 JS 里读写/切换时**用 `useTheme()`（返回值以 `src/components/_internal/useTheme.ts:94-107` 为准）：

```ts
import { useTheme } from 'vcl-ui'

const { theme, effectiveTheme, setTheme, toggleTheme, getSystemTheme } = useTheme()
// theme          'light' | 'dark' | 'auto'（用户选择值，ref）
// effectiveTheme 'light' | 'dark'（auto 时跟随系统，computed）
// setTheme('dark') / toggleTheme() / getSystemTheme()
setTheme('dark')
```

> 别名提醒：这两个字段叫 `theme` 与 `effectiveTheme`（不是 `mode` / `setMode`）。`setTheme` 接受 `'light' | 'dark' | 'auto'`。

暗色不是「反色」，是另一套令牌值：提亮语义色配白字会不可读，涉及 `-solid` 变体的对比度已按 AA 校准。

## 品牌色定制

覆盖令牌即可全库生效（组件无硬编码色，暗色硬编码色有闸口清零）：

```css
:root {
  --vcl-color-primary: #7c3aed;
  --vcl-color-primary-hover: #6d28d9;
}
```

`Button`、`Tabs`、`Pagination`、`ChartLegend` 等主色文字场景自动跟随；`-solid` 档（主色底白字）的对比度由令牌值决定，换色后建议跑一次 demo 站暗色巡检。

## L3 界面标尺（间距 / 字号 / 行高 / 边框 / 动效）

L3 是「组件直接消费」的一层：组件只引令牌，不写裸值。默认档（密度 1）的令牌值、间距、字号、圆角、边框、动效与改造前一致；**唯一例外是行高配对**——原本「有字号无行高」的规则块会补一条 `line-height: var(--vcl-text-*-line)`（契约 §3.1 要求的成组声明）。

### 间距

名字里的数字 = **像素值**（不是序号）。`4 / 6px` 只乘 `--vcl-scale`；`8px` 及以上同时乘 `--vcl-density`；`0 / 1px / 2px` 恒定不缩。

| 令牌 | 值 |
| --- | --- |
| `--vcl-space-0` | `0px` |
| `--vcl-space-1px` / `--vcl-space-2px` | `1px` / `2px`（亚像素线，恒定） |
| `--vcl-space-4px` / `--vcl-space-6px` | `calc(Npx * var(--vcl-scale))` |
| `--vcl-space-8px` … `--vcl-space-64px` | `calc(Npx * var(--vcl-scale) * var(--vcl-density))` |

可用档位：`0 / 1px / 2px / 4px / 6px / 8px / 10px / 12px / 14px / 16px / 20px / 24px / 28px / 32px / 40px / 48px / 64px`。表里没有的值就近取档，不要自己加一档。

### 字号

文字只有**一个**旋钮：`--vcl-font-scale: var(--vcl-scale)`，改这一行全身跟随。

| 令牌 | 值 | 说明 |
| --- | --- | --- |
| `--vcl-font-9` / `--vcl-font-10` | `9px` / `10px` | 可读性下限，恒定不缩 |
| `--vcl-font-11` … `--vcl-font-28` | `calc(Npx * var(--vcl-font-scale))` | 11 / 12 / 13 / 14 / 15 / 16 / 18 / 20 / 22 / 28 |

复合角色 `--vcl-text-*`（caption / label / body / control / subtitle / title / heading）的 `-line` 一律乘 `--vcl-font-scale`，不再乘 `--vcl-scale`。

### 行高比例

`--vcl-leading-tight|snug|normal|relaxed|loose` = `1.2 / 1.4 / 1.5 / 1.6 / 1.7`。非角色文本只从这五档取值；`1.25 / 1.3 / 1.35 / 1.55` 属离格值，由域组判断后再归一。

### 边框宽度与圆角

- 边框宽固定不缩放：`--vcl-border-w`（1px）、`--vcl-border-w-control`（1.5px）、`--vcl-border-w-strong` / `--vcl-border-w-focus`（2px）。
- 圆角七档：`--vcl-radius-xs|sm|md|lg|xl`（4 / 4 / 8 / 12 / 16px × scale）+ `--vcl-radius-pill`（999px）+ `--vcl-radius-circle`（50%）。药丸/圆形一律引令牌，不裸写。

### 动效

`--vcl-duration-fast|normal|slow` = `150ms / 200ms / 300ms`；`--vcl-transition-fast|normal|slow` = `var(--vcl-duration-*) ease`。禁止 `transition: all`，请列出真正变化的属性。

## 密度档（compact / comfortable）

默认档 `--vcl-density: 1`。在 `<html>`（或任意子树）上挂 `data-vcl-density` 切换：

```html
<html data-vcl-density="compact"></html>
<!-- 或 -->
<html data-vcl-density="comfortable"></html>
```

| 档位 | `--vcl-density` |
| --- | --- |
| 默认 / `data-vcl-density="default"` | `1` |
| `compact` | `0.875` |
| `comfortable` | `1.125` |

- 只影响**间距（≥8px）与控件盒高 / 横向内距**：`--vcl-space-*`、`--vcl-ctrl-height`、`--vcl-ctrl-padding-x`、`--vcl-control-*`。
- **不影响**字号、圆角、边框宽度、断点、z-index、触控热区 `--vcl-touch-target`（WCAG 2.5.8 量的是实际渲染值）。
- 间距/控件令牌声明在 `:root, [data-vcl-density]` 选择器组里：属性挂在哪个元素，令牌就在那个元素重算 —— 根级切换与子树局部切换都成立（不依赖继承重算）。
- 紧凑档定位「大屏信息密集后台」；窄屏保持默认档（`--vcl-scale` 在 1024px 已到 0.55，再乘 0.875 正文会偏小）。

## 组件级旋钮与宿主覆盖

**命名约定**（契约 §6）：有根类名的组件在根规则里声明自己的旋钮，命名 `--vcl-<组件短键>-<度量>`，默认值指向 L3 令牌。下面是写法示例（`card` 为示意，各组件按域逐步落地；覆盖前先用 `grep -- '--vcl-card-pad' src/components` 确认该变量确有声明，**未声明的变量覆盖不会生效**）：

```css
/* 示例：组件的根规则 */
.card {
  --vcl-card-pad: var(--vcl-space-16px);
  --vcl-card-radius: var(--vcl-radius-lg);
  --vcl-card-gap: var(--vcl-space-12px);

  padding: var(--vcl-card-pad);
  border-radius: var(--vcl-card-radius);
  gap: var(--vcl-card-gap);
}
```

宿主在自己的作用域覆盖即可，不必改库（`--vcl-ctrl-height` 是已存在的 L3 令牌，可直接覆盖；组件旋钮以该组件实际声明的为准）：

```css
.my-toolbar {
  --vcl-ctrl-height: calc(32px * var(--vcl-scale));
  /* --vcl-card-pad: var(--vcl-space-12px);  仅当 Card 根规则已声明该旋钮时有效 */
}
```

> 覆盖值也**应**乘 `--vcl-scale`（例如 `calc(32px * var(--vcl-scale))`），否则大屏上比例失配。度量词表见契约 §6。

### 已落地的组件旋钮（按域）

| 域 | 组件（根类） | 旋钮 |
| --- | --- | --- |
| 基础 | Button（`.base-btn`） | `--vcl-btn-height-sm/md/lg` |
| 基础 | Tag（`.tag`） | `--vcl-tag-pad-x/pad-y/font-size/radius` |
| 基础 | Kbd（`.kbd`） | `--vcl-kbd-size-sm/md` |
| 表单 | Input（`.input-field`） | `--vcl-input-height/pad-x/radius/gap` |
| 表单 | Select（`.select-dropdown-root`） | `--vcl-select-height/pad-x/radius/tag-height/tag-radius` |
| 表单 | Select 面板（`.dropdown-panel`） | `--vcl-select-panel-min-w/max-h/radius/row-min-h` |
| 表单 | InputOTP（`.otp-group`） | `--vcl-otp-cell-w/cell-h/gap/radius` |
| 表单 | SegmentedControl（`.seg`） | `--vcl-seg-height/gap/radius/btn-radius` |
| 表单 | Group 单选/复选（`.group-radio` `.group-checkbox`） | `--vcl-choice-gap/box-size/font-size` |
| 表单 | Group 开关（`.switch`） | `--vcl-switch-gap/label-size/track-h-md` |
| 表单 | Group 滑块（`.slider-root`） | `--vcl-slider-thumb-size/track-h` |
| 表单 | Upload 卡片（`.card-wrap`） | `--vcl-upload-card-size/card-radius/arrow-size` |
| 表单 | Upload 拖放区（`.upload-wrap`） | `--vcl-upload-area-pad/area-radius/item-radius` |
| 表单 | Upload 面板（`.up-sheet`） | `--vcl-upload-sheet-max-w/sheet-radius` |
| 表单 | IconPicker（`.picker-root`） | `--vcl-iconpicker-trigger-radius/icon-size/pad-x` |
| 表单 | IconPicker 面板（`.picker-panel`） | `--vcl-iconpicker-panel-w/max-h/radius/cell-min` |
| 表单 | DatePanel（`.dp-grid`） | `--vcl-datepanel-cell-h/cell-radius/gap` |
| 表单 | CameraCapture（`.camc-mask`） | `--vcl-camera-btn-size/shutter-size` |
| 反馈 | Toast（`.toast-container`） | `--vcl-toast-gap/max-width/pad/radius/shadow` |
| 反馈 | NotificationCenter（`.nc-panel`） | `--vcl-notification-width/radius/pad/indicator-size` |
| 导航 | Pagination（`.pagination`） | `--vcl-pagination-gap/btn-min/btn-h/radius/jumper-w` |
| 导航 | Tabs（`.tabs`） | `--vcl-tabs-pad-x/pad-y/radius/track-radius` |
| 导航 | Steps（`.steps`） | `--vcl-steps-num-size/gap/line-min/text-min-w` |
| 导航 | Menu（`.menu`） | `--vcl-menu-item-pad-x/pad-y/gap/radius/submenu-min-w` |
| 导航 | Breadcrumb（`.breadcrumb`） | `--vcl-breadcrumb-gap/font-size` |
| 图表 | BaseChart（`.base-chart-frame`） | `--vcl-chart-tool-btn-size/toolbar-gap/empty-radius` |
| 图表 | Chart（`.chart-canvas-area`） | `--vcl-chart-canvas-min-h`（⚠️ 在 ChartTable 的纵向堆叠态下不可覆盖 —— 该态是布局硬约束，ChartTable 用 `!important` 锁死归零） |
| 图表 | ChartLegend（`.cl-root`） | `--vcl-legend-max-h/dot-size/text-max-w/radius` |
| 图表 | ChartTable（`.ct-root`） | `--vcl-ct-min-h/chart-min/table-min-w/toggle-radius` |
| 布局 | AppLayout（`.vcl-app-layout`） | `--vcl-app-content-pad/topbar-pad-y/topbar-pad-x/bar-radius/bottombar-pad-y` |
| 布局 | NavItem（`.nav-level`） | `--vcl-navitem-radius/pad-x/pad-y/gap` |
| 布局 | AccordionNav（`.accordion-nav-wrap`） | `--vcl-accordion-nav-pad-y/search-radius/leaf-radius/clear-radius` |
| 布局 | ConfirmContent（`.confirm-body`） | `--vcl-confirm-gap/pad/radius/btn-pad-x` |
| 布局 | ModalBox 明细/选择（`.detail-wrap` `.select-wrap`） | `--vcl-modalbox-detail-pad-y` / `--vcl-modalbox-select-gap/radius/pad-y` |
| 登录 | Login/Forget/Register（`.login-page`） | `--vcl-login-card-radius/card-max-w/left-pad-y/left-pad-x/right-pad` |
| 地图 | AmapWidget（`.amap-widget`） | `--vcl-amap-radius/min-h` |
| 存储 | StorageConfigPanel（`.scp-panel`） | `--vcl-storage-gap/pad/radius/label-w/input-min-w` |
| 路线 | RouteMap（`.route-map`） | `--vcl-routemap-spinner-size/legend-max-w/legend-dot` |
| 路线 | RouteResult（`.route-result`） | `--vcl-routeresult-spinner-size/hint-gap` |
| 路线 | StoreForm（`.store-form`） | `--vcl-storeform-pad/row-gap/input-radius/btn-pad-x` |
| 路线 | StorePanel（`.store-panel`） | `--vcl-storepanel-actions-pad/add-pad-x` |
| 路线 | ImportProgress（`.import-progress`） | `--vcl-import-progress-pad/radius/bar-h/bar-radius` |
| 数据 | Avatar（`.avatar`） | `--vcl-avatar-width/height/radius` |
| 数据 | Divider（`.divider-h` `.divider-v`） | `--vcl-divider-border-w/text-pad-x/text-font-size/min-height/width` |
| 数据 | Empty（`.empty`） | `--vcl-empty-pad/gap/min-height` |
| 数据 | Image（`.v-image`） | `--vcl-image-gap/font-size/max-width` |
| 数据 | Card（`.grid-card` `.stat-card`） | `--vcl-card-radius/pad-x/pad-y` / `--vcl-statcard-gap/pad/radius` |
| 数据 | Carousel（`.carousel`） | `--vcl-carousel-radius/arrow-width/arrow-height/indicator-size` |
| 数据 | Collapse（`.collapse`） | `--vcl-collapse-radius/pad-x/pad-y` |
| 数据 | ImagePreview（`.ip-backdrop`） | `--vcl-ipreview-width/height/radius/header-height/toolbar-height/scrim/surface/hairline` |
| 数据 | ProgressBar（`.progress-wrap` `.progress-slider`） | `--vcl-progress-gap/radius/text-min-width` / `--vcl-progress-indicator-size/track-height/slider-gap` |
| 数据 | Skeleton（`.skel`） | `--vcl-skel-gap/body-gap/line-height/title-height/avatar-width/avatar-height` |
| 数据 | ToggleList（`.toggle-list`） | `--vcl-toggle-list-radius/pad-x/pad-y/gap` |
| 数据 | Tree（`.tree`） | `--vcl-tree-node-pad-x/pad-y/gap/min-height/radius` |
| 数据 | DataTable（`.table-wrap`） | `--vcl-dt-surface/radius/shadow/header-pad-y/cell-pad-y/cell-pad-x` |
| 数据 | DataTable 筛选浮层（`.dt-filter-dropdown`） | `--vcl-dt-filter-surface/radius/shadow` |
| 数据 | DataTable 右键菜单（`.dt-context-menu`） | `--vcl-dt-context-min-w/radius/item-pad-y/item-pad-x` |
| 数据 | DataTableColumnSettings（`.dt-col-settings`） | `--vcl-dt-colsettings-width/pad/gap/radius` |
| 数据 | DataTable 备注/批量弹层（`.note-editor`） | `--vcl-dt-note-editor-width/pad/radius/gap` |
| 数据 | DataTable 选项下拉（`.opt-drop-panel`） | `--vcl-dt-optdrop-radius/item-pad-y/item-pad-x` |
| 数据 | DataTableToolbar（`.table-top-bar`） | `--vcl-dt-toolbar-min-h/pad-y/pad-x/gap/btn-h` |
| 数据 | DataTablePagination（`.table-pagination`） | `--vcl-dt-pagination-pad-y/pad-x/gap/radius/btn-h` |
| form-builder | FieldError（`.fb-field-error`） | `--vcl-fielderror-gap/pad/font-size/indicator-size` |
| form-builder | FormBuilder（`.fb-builder`） | `--vcl-form-builder-max-width/header-gap/gap/step-width/actions-gap/actions-pad-y` |
| form-builder | FormCollect（`.ldc`） | `--vcl-ldc-pad/radius/border-w/border-color` |
| form-builder | FormShareView（`.fsv`） | `--vcl-form-share-max-width/pad-y/pad-x/state-pad-y/radius` |
| form-builder | FormRenderer（`.fb-renderer`） | `--vcl-form-renderer-radius/gap/pad-y/pad-x/border-w` |
| form-builder | FormTargetCollect（`.ftc-wrap`） | `--vcl-ftc-pad/max-width/gap/radius/border-color` |
| form-builder | LowCodeNav（`.lcn`） | `--vcl-lcn-gap/min-height/nav-width/item-gap/item-pad-x/item-radius` |
| form-builder | FormDesigner（`.ld` `.ld-body` `.ld-toolbar` `.ld-btn` `.ld-tb-btn`） | `--vcl-designer-radius/border-w` / `--vcl-designer-body-height/min-h` / `--vcl-designer-toolbar-pad/min-h/gap` / `--vcl-designer-btn-pad/radius/gap/font-size` |
| form-builder | OutlineTree（`.ldo-panel`） | `--vcl-outline-width/radius/row-pad-y/row-pad-x/gap` |
| form-builder | DesignerPanel（`.ldp-panel`） | `--vcl-palette-pad/border-w/item-pad/item-radius/icon-size` |
| form-builder | PropsPanel（`.ldp-props` `.ldp-prop-page`） | `--vcl-props-width/header-pad/header-gap/row-pad/row-gap/control-radius` / `--vcl-props-card-pad/card-radius/rule-pad/rule-gap` |
| form-builder | DesignerCanvas（`.ldc-canvas` `.ldc-container`） | `--vcl-canvas-pad/min-w/fields-max` / `--vcl-container-radius/head-pad/gap` |
| form-builder | DesignerChildCard（`.ldc-card`） | `--vcl-dcard-body-pad/body-min-h/actions-size/head-gap` |
| form-builder | FormDataSummary（`.ld-data-summary`） | `--vcl-data-min-height/table-max-height/cell-max-width/page-btn-size` |
| form-builder | DesignerSettings（`.ld-set-group`） | `--vcl-set-group-head-pad/head-gap/settings-pad/settings-gap/row-min-w/textarea-pad` |
| form-builder | DesignerShortcuts（`.ld-shortcuts`） | `--vcl-sc-width/pad-y/radius/row-pad/row-gap` |
| form-builder | SavedFormsDrawer（`.ld-forms`） | `--vcl-forms-actions-gap/act-pad/act-font-size/act-radius` |
| form-builder | FormReview（`.frv`） | `--vcl-review-min-height/state-pad-y/font-size` |
| form-builder | 设计器步骤编辑器（`.ld-settings-steps`） | `--vcl-steps-editor-pad/radius/item-pad/radius-sm` |
| form-builder | RendererAddress（`.fb-address`） | `--vcl-address-gap/pad/radius/font-size` |
| form-builder | RendererDisplayChart（`.fb-display-chart`） | `--vcl-dispchart-width/max-width/min-height` |
| form-builder | RendererDisplayChartTable（`.fb-display-chart-table`） | `--vcl-charttable-height/width/min-height` |
| form-builder | RendererDisplayLoading（`.fb-display-loading`） | `--vcl-disploading-width/max-width/min-height` |
| form-builder | RendererDisplayMap（`.fb-display-map`） | `--vcl-dispmap-width/max-width/min-height` |
| form-builder | RendererDisplayResult（`.fb-display-result`） | `--vcl-dispresult-width/max-width/min-height` |
| form-builder | RendererDisplayTable（`.fb-display-table`） | `--vcl-disptable-width/max-width/min-height` |
| form-builder | RendererIdcard（`.fb-idcard`） | `--vcl-idcard-gap/type-width/pad/radius/font-size` |
| form-builder | RendererMatrix（`.fb-matrix`） | `--vcl-matrix-radius/pad/font-size/indicator-size` |
| form-builder | RendererSerial（`.fb-serial`） | `--vcl-serial-gap/pad/radius/font-size` |
| form-builder | RendererSignature（`.fb-signature-wrap`） | `--vcl-signature-radius/min-height/clear-pad/clear-font-size` |
| form-builder | RendererToggleList（`.fb-toggle-list`） | `--vcl-togglelist-width/max-width/min-height` |
| form-builder | RendererRichtext（`.fb-richtext`） | `--vcl-richtext-radius/min-height/pad/font-size/max-width` |
| form-builder | RendererSubform（`.fb-subform`） | `--vcl-subform-radius/width/head-pad/row-pad/row-gap` |
| form-builder | RichtextToolbar（`.fb-rt-toolbar`） | `--vcl-rt-toolbar-pad/btn-width/btn-height/btn-radius/btn-font-size` |

> 面板类组件（Select / IconPicker / Upload 面板）会 Teleport 到 `body`，吃不到触发器上的旋钮，
> 所以在面板自己的根规则里单独声明一组 —— 覆盖时挂在面板选择器上，不要挂在触发器上。
> 私有颜色令牌（如 `--vcl-input-error-ring`、`--vcl-camera-scrim`）同表可覆盖，但它们是**颜色**不是尺寸，
> 不需要乘 `--vcl-scale`。

## 旧名 → 新名

一次性改名、不留别名；迁移器 `scripts/apply-style-contract.mjs` 单遍替换，第二遍不会再命中。

### 旧序号式间距名（9 个）

| 旧 | 新 |
| --- | --- |
| `--vcl-space-1` | `--vcl-space-4px` |
| `--vcl-space-2` | `--vcl-space-8px` |
| `--vcl-space-3` | `--vcl-space-12px` |
| `--vcl-space-4` | `--vcl-space-16px` |
| `--vcl-space-5` | `--vcl-space-20px` |
| `--vcl-space-6` | `--vcl-space-20px`（与 5 同值，合并） |
| `--vcl-space-8` | `--vcl-space-24px` |
| `--vcl-space-10` | `--vcl-space-32px` |
| `--vcl-space-12` | `--vcl-space-40px` |

### 旧字号名（12 档）

| 旧 | 新 |
| --- | --- |
| `--vcl-fs-9` | `--vcl-font-9` |
| `--vcl-fs-10` | `--vcl-font-10` |
| `--vcl-fs-11` | `--vcl-font-11` |
| `--vcl-fs-12` | `--vcl-font-12` |
| `--vcl-fs-13` | `--vcl-font-13` |
| `--vcl-fs-14` | `--vcl-font-14` |
| `--vcl-fs-15` | `--vcl-font-15` |
| `--vcl-fs-16` | `--vcl-font-16` |
| `--vcl-fs-18` | `--vcl-font-18` |
| `--vcl-fs-20` | `--vcl-font-20` |
| `--vcl-fs-22` | `--vcl-font-22` |
| `--vcl-fs-28` | `--vcl-font-28` |

> 契约 §9.1 的 `--vcl-fs-*` 是 12 档全量；上表按实际存在的档位逐条列出。

## 断点

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--vcl-bp-sm` | 640px | 手机 |
| `--vcl-bp-md` | 768px | 平板（卡片视图切换点） |
| `--vcl-bp-lg` | 1024px | 桌面 |

JS 侧引用 `src/components/_internal/breakpoints.ts` 的 `BP_SM/BP_MD/BP_LG`，与 CSS 同值由 `check:constants` 机械对账。
