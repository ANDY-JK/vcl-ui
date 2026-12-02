# Vue 通用组件库（vcl-ui）

> 一个面向企业级应用的 Vue 3 通用组件库，覆盖基础、数据展示、表单、反馈、导航、布局、图表、登录、存储、地图、路线规划与低代码表单平台。

[![Vue](https://img.shields.io/badge/Vue-3.5%2B-brightgreen)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4%2B-blue)](https://www.typescriptlang.org/)

> 🖥 **在线演示**（随 main 自动更新）：<https://andy-jk.github.io/vcl-ui/> —— 每个组件一页，含交互示例。
> 想帮忙改界面/布局？先看 [CONTRIBUTING.md](CONTRIBUTING.md)。

## ✨ 特性

分两层看：**标配**是主流 Vue 3 组件库普遍都有的（不构成选型理由）；**差异点**才是它存在的理由。

### 标配（主流库普遍具备，不构成差异）

- **13 个域 / 66 组件**：构建入口口径，`npm run gen:docs` 可复核
- **TypeScript 优先**：全量类型定义，`vue-tsc` 零错误
- **国际化内置**：`zh-CN` / `en-US` 双语，`setLocale()` 切换（⚠️ **只有这两门**，其他语言需宿主覆盖键值）
- **无障碍底线**：焦点陷阱、ARIA 语义、标签关联，axe 扫描值守（⚠️ **无第三方审计**；WCAG 2.2 的 24px 触控热区尚有登记例外；**RTL 未支持**）
- **主题与暗色模式**：CSS 变量（`--vcl-*` 统一前缀）+ `useTheme()` 运行时切换
- **按需导入**：支持全量或按域引入，ECharts 图表按需注册

### 差异点（这几条不是标配）

- **按域产物是真隔离**：不是 tree-shaking 结果，而是 13 份独立构建产物 —— 引 `vcl-ui/basic` 只加载 basic 与共享 core chunk
- **低代码闭环带数据接缝**：设计器 → 表单落宿主库 → 自动成导航项 → 填写 → 记录落宿主库，全程不改代码；接缝含 `FormStore`(9 方法) / REST 契约(4 组路由) / `useFormNav`(只产数据不渲染 UI)
- **跨框架出口**：Web Components 版与 Vue 版共用同一套令牌与行为基线，可在 React / 原生页面直接用
- **机械闸口（步数见 [事实清单](docs-site/guide/facts.md)）**：覆盖地板 / 行数止涨线 / 文档零漂移 / i18n 双侧对账 / 依赖健康 / 版本对齐 / 性能回归 / 噪音棘轮，每道都有负向对照证明它真会红（步数以 `docs-site/guide/facts.md` 为准）
- **可核验留痕**：每次跑链落 `reports/quality-check-latest.json` + 每步独立日志，且每次运行前清空

> 与主流库的客观包数据对照（含抓取日期与复现命令）见文档站 `docs-site/guide/comparison.md`。

## 🖼 界面预览

演示站里两个典型页面的实际样子（暗色主题，截图即上方在线演示）：

| Select 选择器 | DataTable 数据表格 |
| --- | --- |
| ![Select 选择器](docs/images/demo-select-dark.png) | ![DataTable 数据表格](docs/images/demo-datatable-dark.png) |

> 这两张图正是**想要改进的对象** —— 觉得哪里不好看、哪里布局别扭，欢迎按 [CONTRIBUTING.md](CONTRIBUTING.md) 直接改。

## 📦 安装

> ⚠️ **尚未发布到 npm**：`npm view vcl-ui version` 会失败（registry 无此包）。
> 当前按**本地 link 或直接引源码**使用；下方命令是发布后的形态。

```bash
npm install vcl-ui   # 发布后才可用
```

**peer 依赖**（按需安装）：

| 包                  | 版本                 | 说明                                                        |
| ------------------- | -------------------- | ----------------------------------------------------------- |
| `vue`               | `^3.5.0`             | 必需。3.5 起（3.4 已不支持，原因见下）                      |
| `echarts`           | `^5.0.0 \|\| ^6.0.0` | 可选 — 仅使用 `chart` 域时需要                              |
| `echarts-wordcloud` | `^2.1.0`             | 可选 — 仅使用词云图表（`wordCloud` 类型）时需要             |
| `vue-router`        | `^4.3.0`             | 可选 — 仅使用 `layout` / `login` / `route-planner` 域时需要 |

> ⚠ **SSR 场景请用 `vue ≥ 3.5.44`**：`@vue/server-renderer ≤ 3.5.41` 存在属性名黑名单缺 CR 导致的 XSS
> （[GHSA-g2v6-rqmx-r4w6](https://github.com/advisories/GHSA-g2v6-rqmx-r4w6)）。
> **最低承诺版本已于 2026-11-15 从 3.4 提到 3.5**：内置 i18n 依赖的 `vue-i18n` 9.x 有 4 个 high 级
> XSS 公告（[GHSA-8rc2-428q-7ww3](https://github.com/advisories/GHSA-8rc2-428q-7ww3) /
> [GHSA-83rm-6c8r-g728](https://github.com/advisories/GHSA-83rm-6c8r-g728)），9.x 已到顶无修复版，
> 唯一修复版 11.4.20 的 d.ts 引用了 vue 3.5 才有的 `GenericComponentInstance` —— 3.4 消费者下
> 开 `skipLibCheck: false` 必然报类型错。本库的 d.ts 现按 **3.5** 这一最低承诺版本验证（`vue35` 别名）。

> 词汇说明：**peer 依赖**（专业词）= 不由本库自带、需要你的项目自己装的那类依赖；**可选** = 用不到对应功能就不用装。

**⚠ 必须引入样式**：组件样式打包成独立 CSS 文件，不会自动注入。不引这一句，页面上所有组件都是没样式的裸元素。

```ts
import 'vcl-ui/css' // ← 一次性引入，放在 main.ts 里
```

## 🚀 快速上手

### 全量引入

```ts
// main.ts
import { createApp } from 'vue'
import App from './App.vue'
import { i18n, setLocale } from 'vcl-ui'
import 'vcl-ui/css' // 样式：必须引入

const app = createApp(App)
app.use(i18n) // 注册国际化
setLocale('zh-CN') // 可选，默认中文

app.mount('#app')
```

### 按需引入

```ts
import 'vcl-ui/css' // 样式：必须引入（一次即可）
import { Button, Input, DataTable } from 'vcl-ui'
// 或按域引入 —— 每个域子路径是独立构建产物（Q3 多入口），
// 引 vcl-ui/basic 只会加载 basic + 共享 core chunk，不带其他域的代码
import { Button } from 'vcl-ui/basic'
import { Input, Select } from 'vcl-ui/form'
```

> 样式默认「一次引入全量 `vcl-ui.css`」即可。按域引入且有打包依赖时，也可引域自包含 CSS
> （= 共享令牌 + 该域样式）：`import 'vcl-ui/dist/css/data.css'`——13 个域各有对应文件，
> 引了域 CSS 就不必再引全量。注意：全量 CSS 产物按 chunk 碎片组装于 build 后
> （`scripts/emit-css.mjs`），改动构建配置时留意该脚本的映射守卫。

### 主题定制（令牌覆盖 → 产物 CSS）

主题 = 设计令牌（`src/components/tokens.css` 的 `:root` / `:root[data-theme='dark']` 双块）

- `useTheme()` 运行时切换。定制主题走「覆盖令牌」，不碰库 CSS：

```bash
# 1) 生成配置模板（light/dark 双块，示例注释说明主色 4 联动令牌）
node scripts/gen-theme.mjs --init        # → theme.config.json
# 2) 填入覆盖（令牌名必须 ∈ tokens.css 声明集，打错直接报错并给近似候选）
# 3) 生成产物
npm run gen:theme                         # → dist/theme.css
```

宿主引入顺序（产物追加在库 CSS 之后才覆盖得动）：

```ts
import 'vcl-ui/dist/vcl-ui.css'
import 'vcl-ui/dist/theme.css' // 或本地开发路径
```

- 配置分 `light` / `dark` 双块：暗色块漏写时，切暗色后定制值会被库的暗色令牌盖回——工具按暗色块**单独**出 `:root[data-theme='dark']` 段，避免只改亮色的隐形失效
- 空配置也生成占位产物（`/* 空主题 */`），宿主可无条件引入，定制与否不改变引入代码
- 值含 `;{}"` 注入字符、键非 `--kebab-case`、令牌未在 tokens.css 声明——一律报错不出产物（`check:css-tokens` 只查库内引用，宿主侧靠这道闸）

可视化配置层：demo 站点 `#/theme-editor`（顶栏月亮按钮直达）——分组令牌面板（颜色走原生取色器、断点/z-index 只读）+ 按当前主题记录覆盖 + 全站实时预览（动态 style）+ 一键导出 `theme.config.json` / `theme.css`（导出与 CLI 同一套校验，`scripts/theme-pure.mjs` 单一真源）。草稿存 localStorage。

### 减弱动效（无障碍）

过渡与关键帧动画（弹层出入场、spinner/shimmer 等）跟随系统 `prefers-reduced-motion` 自动压停；
宿主也可在 `<html>` 上显式控制，优先级高于系统偏好：

```html
<html data-vcl-motion="reduced"> <!-- 全站关动效（投屏/晕动症场景，开关由宿主 UI 自行提供） -->
<html data-vcl-motion="full">    <!-- 逃生口：系统开了减弱也保持全动效 -->
```

机制：`--transition-*` 令牌域内重定义 + 关键帧时长/次数归零，不碰布局与终态透明度；
实现集中在 `tokens.css` 的减弱动效块（组件内不各留本地 `@media` 块，回归锁见 `tests/unit/motion-tokens.spec.ts`）。

### 运行时可观测性

库内警告/错误默认走 console（未注入时行为与从前逐字一致）；宿主可注入自有管道接进监控系统：

```ts
import { setRuntimeObserver } from 'vcl-ui'

setRuntimeObserver({
  warn: (...args) => myTracker.warn(...args), // 库内非致命警告
  error: (...args) => myTracker.error(...args), // 库内已捕获的组件级错误
})
```

- 参数语义与 `console.warn` / `console.error` 一致，原样透传；传 `null` 恢复默认
- observer 自身抛异常不会打断组件：向 console.error 报告一次后降级 console 输出
- 覆盖面：库内**全部** `console.warn` / `console.error` 点位（warnOnce 中央出口、ErrorBoundary / Upload / Input / DataTable 等内部隔离点、useErrorGuard、useBarcodeScanner、图表与地图服务层等 28 文件 83 处），`src/components` 内除 observer 自身实现外零 console 直调——新库代码一律走 `reportWarn` / `reportError`

### 基本使用

```vue
<template>
  <Button variant="primary" @click="handleClick">点击我</Button>
  <Input v-model="text" label="用户名" placeholder="请输入" />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { Button, Input } from 'vcl-ui'

const text = ref('')
const handleClick = () => console.log('clicked')
</script>
```

## 🧩 组件域总览

| 域              | 主要组件                                                            | 说明                |
| --------------- | ------------------------------------------------------------------- | ------------------- |
| `basic`         | Button / IconSvg / Tag / Kbd                                        | 基础组件            |
| `data`          | DataTable / Tree / Collapse / Image / ProgressBar / Skeleton …      | 数据展示            |
| `form`          | Input / Select / Group / SegmentedControl / IconPicker / Upload …   | 表单控件            |
| `feedback`      | Toast / NotificationCenter / Loading / Popover / Drawer / …         | 反馈                |
| `nav`           | Tabs / Steps / Pagination / Breadcrumb / Menu                       | 导航                |
| `layout`        | AppLayout / ModalBox / Flex / AccordionNav                          | 布局                |
| `chart`         | Chart / BaseChart / ChartTable / ChartLegend（20+ 图表类型）        | 图表                |
| `login`         | LoginPage / RegisterPage / ForgotPasswordPage / PortalLogin         | 登录                |
| `storage`       | storage\*（localStorage）/ db\*（IndexedDB）/ createBackend         | 存储                |
| `amap`          | AmapWidget + setAmapKey 等工具                                      | 高德地图            |
| `route-planner` | RouteMap / RouteResult / StorePanel …                               | 路线规划            |
| `form-builder`  | FormDesigner / FormBuilder / FormCollect / FormRenderer             | 低代码表单          |
| `wc`            | vc-button / vc-input / vc-toast 等 15 个 Custom Elements            | Web Components 封装 |

> 组件用法与可运行示例都在 demo 站点里：`npm run dev` 后打开 http://localhost:3721 ，每个组件一页，含 Props 表与交互示例。

## 📱 移动端与浏览器适配

组件库按「**等比缩放（0.55~0.9）+ 布局适配**」设计：手机上看到的不是缩小版桌面，而是按窄屏重新排过的界面。

### 尺寸体系

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--vcl-scale` | `clamp(0.55, calc(0.9 * 100vw / 1920px), 0.9)`；触屏（`pointer: coarse`）固定 **0.9** | 全站等比缩放因子（2026-11-30 恢复纯等比曲线）：1920px 视口 = 0.9，其余宽度按比例线性缩，1024px 及以下取地板 0.55；触屏不参与桌面窗口缩放，保持 0.9。想让整体再大/再小，只改本行的乘数 0.9 |
| `--vcl-touch-target` | 桌面 **24px**；粗指针设备（`pointer: coarse`，触屏）**44px** | 触控热区下限。**不与 `--vcl-scale` 相乘** —— 热区是实际渲染值（WCAG 2.5.8 要的是量出来的尺寸）。用法：`min-width` / `min-height: var(--vcl-touch-target)`（min-\* 优先级高于 width/height，桌面视觉尺寸不变） |

### 响应式的口径

组件内部响应式一律走 **`@container`（容器查询）**，视口断点只留给页面级布局 —— 详见 [ADR-003](docs/adr/003-container-queries.md)。因此同一个 `DataTable` 放在 1200px 主区与 400px 侧栏里，各自按容器宽度给布局，不会因为窗口宽度一样而表现相同。

断点档位固定为 **480 / 640 / 767 / 1023**（`npm run check:css-breakpoints` 卡住漂移）。

### 浏览器支持面

| 内核 | 最低版本 | 依据 |
| --- | --- | --- |
| Chrome / Edge | **105** | 容器查询、`color-mix()` 等能力的下限 |
| Safari（macOS / iOS） | **16** | 同上；WebKit 内核的移动端行为由 `playwright.responsive.config.ts` 的 `mobile-webkit` project 实测 |
| Firefox | **121** | `:has()` 的下限（Firefox 最晚） |
| iOS Safari | **16** | 同 Safari |

矩阵写死在 `package.json` 的 `browserslist` 与 `vite.config.ts` 的 `build.target` / `build.cssTarget`，**不是口头承诺**。CSS 厂商前缀由 esbuild 按目标浏览器补全（不装 autoprefixer）。

### 宿主接入时需要做的两件事

1. **`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />`**
   `viewport-fit=cover` 必加：库内 8 处依赖 `env(safe-area-inset-*)` 避刘海与 Home 条，不开这个开关，iOS 上这些 `env()` 恒为 0，安全区形同虚设。
   **不要**加 `user-scalable=no` / `maximum-scale=1` —— 禁缩放违反 WCAG 1.4.4（用户应能放大到 200%）。
2. **引入 `vcl-ui/css`**（或按域引入 `vcl-ui/<域>/index.css`），令牌与响应式规则都在 CSS 里。

### 已知边界（不是缺陷，是取舍）

- **触屏没有 hover 通道**：tooltip 类内容（Popover 的 tooltip 模式、表格单元格的溢出提示）在手机上需要点按触发，图片预览的翻页箭头在触屏下常显。见 [技术债台账 TD-130](docs/tech-debt.md)。
- **表格的右键菜单与列拖拽是桌面交互**：纯触屏用户暂不能打开行/列菜单、不能拖列改宽。见 TD-131。
- **表格的卡片视图按视口宽度判定**（不是容器宽度），塞进窄侧栏时不会自动转卡片视图。见 TD-132。

### 防回归

| 闸口 | 管什么 |
| --- | --- |
| `npm run check:responsive` | 静态：100vw 宽度溢出源、无上限的固定宽容器、<44px 的触控热区、`100vh` 缺 `dvh` 回退、`:has()` 缺 `@supports` 兜底 |
| `npm run test:e2e:responsive` | 真实浏览器窄视口：断言无横向静默裁切、无竖排文字、触控目标达标。Chromium(Pixel 7) + WebKit(iPhone 13) 双内核，2026-11-26 实测 **152/152 全绿**（UA 取证确认 WebKit 走的是 AppleWebKit/605.1.15 Safari 内核） |
| `npm run test:e2e` | 含 `tests/e2e/mobile-layout.spec.ts`：在桌面 Chromium 里切窄视口跑同一套断言（不额外下载浏览器） |

设计取舍与代价详见 [ADR-007](docs/adr/007-mobile-browser-adaptation.md)。

## 🌍 国际化

```ts
import { setLocale } from 'vcl-ui'

setLocale('en-US') // 切换到英文
setLocale('zh-CN') // 切换到中文
```

内置语言包按域组织，可通过 `useT()` / `useTm()` 在自定义组件中复用：

```ts
import { useT } from 'vcl-ui'
const t = useT()
t('common.confirm') // → '确认' / 'Confirm'
```

**新增文案键必须同时写进 `zh-CN` 与 `en-US` 的对应分块**（`src/components/_internal/locales/chunks/`）。
只补一边时运行时会回退成显示键名本身，类型检查和单测都发现不了，只有切到那门语言的用户看得到 ——
`npm run check:i18n` 逐分块比对键集，已接进 `quality-check` 与 CI。

### 与宿主应用自己的 i18n 共存

你的项目通常已经有一个 vue-i18n 实例。vcl-ui 与它并存的方式：

- **库组件不依赖全局安装**：组件库内部统一走 `useT()` 直读自己的实例，不读全局 `$t`。
  所以 `app.use(i18n)` 是**可选的**——只有当你想让**自己的代码**也复用这套内置文案时才需要装它
  （装了之后宿主里 `useI18n()` 拿到的是 vcl-ui 实例，注意与宿主实例区分）。
- **语言切换要手动同步**：宿主切换语言时，请同步调用 `setLocale(newLocale)`，两套实例不会自动联动。
  推荐在宿主封装一个统一入口：先切宿主实例，再 `setLocale`。
- **给库组件补/覆盖文案**：用 `registerMessages()`（见上），它合入的是 vcl-ui 实例，不影响宿主语言包。
- **反过来不成立**：不要用 vcl-ui 的 `i18n` 实例去承载宿主业务文案——它只对组件库文案负责，
  混用会让两套文案的升级与覆盖边界变得不可推演。

**RTL 硬边界**：当前不支持 RTL 布局。组件样式未做逻辑属性（`margin-inline` 等）收敛，
`setLocale` 也只接受 `zh-CN` / `en-US` 两个值——有 RTL 需求请先提 issue 讨论，不要假设可用。

## 🧱 Web Components（跨框架）

```ts
import { registerWebComponents } from 'vcl-ui/wc'

registerWebComponents() // 注册全部支持的标签，如 <vc-button>、<vc-input>
```

```html
<vc-button type="primary">按钮</vc-button>
```

- **覆盖面**：当前注册 15 个组件（Button / Input / Tag / Switch / Toast / Loading / Pagination / Breadcrumb / Steps / Tabs / ProgressBar / Divider / Empty / Skeleton / Result），**不是全量 60+**；其余组件请按 Vue 组件方式使用
- **属性**：仅支持字符串 / 数字 / 布尔值，复杂对象用 JSON 字符串传递
- **事件**：用 `addEventListener('click', ...)`，不能用 `@click`
- **样式与浮层**：自定义元素默认开启 Shadow DOM，库的 CSS 需由宿主注入该 Shadow Root（或 `adoptedStyleSheets`）；`vc-toast` / `vc-loading` 的浮层默认 Teleport 到 `body`，Shadow DOM 宿主里可传 `teleport-to` 指向宿主自身容器

## 🧭 说明与验证

- **用法示例**：`src/demos/` — 每个组件一页 demo，`npm run dev` 直接看效果与 Props
- **API 入口**：`src/components/index.ts` — 全部导出与类型，IDE 里可直接跳转
- **质量门禁**：`npm run quality-check` — 类型检查 + lint + 常量来源自检 + 设计令牌断档自检 + 语言包对账 + 单测（全局覆盖率地板 + **按域覆盖地板**）+ 构建 + **发包自检** + **文档漂移自检** + **文档说明完整性自检** + 真实浏览器 e2e
- **常量来源自检**：`npm run check:constants` — 八项：断点令牌与 JS 常量同值、JS 里不出现视口断点字面量、`@media` 宽度值均已登记、`setTimeout/setInterval` 的延时不写字面量、截断类必须登记判定且用户数据类要绑 `title`、原生 `color` 输入的值必须经归一、**各域单文件行数不超止涨线**、**原生 `<button>` 必须显式 `type`**
- **动作结果消费**：`npm run check:result-consumed` — `copyText` / `downloadScreenshot` / `downloadBlob` 这类"返回值表示做没做成"的函数，调用点必须消费返回值。同一缺陷曾犯过两次（复制假报"已复制"，下载假报"已下载"且把预览弹窗一并关掉），所以做成闸口而不是靠记性
- **测试强度回归（变异审计）**：`npm run mutation-audit [过滤词…]` —— 清单式「改一处实现 → 指定用例必须红」。**覆盖率回答"跑过没有"，这份清单回答"守住了没有"**：覆盖率高的地方最容易藏弱断言（`useTableFilter.applyFilter` 分支覆盖不低，但"全选 == 不筛选"曾经完全没断言，见 #298）。清单在 `scripts/mutation-audit.manifest.json`，每条要写 `note`（变异后用户会看到什么）；标 `equivalent` 的等价变异**故意保留**，避免后人重复调查。`npm run check:mutation-audit` 只校验清单没漂移（`find` 仍是唯一存在的源码字面量），进整链第 11 步
- **负向对照执行器**：`npm run mutation-control -- --file <path> --find <literal> --replace <literal> --cmd "<测试命令>" [--expect red|green|invalid]`
  —— 负向对照（删掉被测逻辑，用例必须红）是判断"断言真的守住了这行代码"的唯一可靠手段，但它有**两个反复踩中的假绿陷阱**：① 替换目标因**行尾符不一致**静默没落地 → 测试全绿 → 得出"没被测到"的**相反结论**；② 变异把代码改坏（模板标签不配对）→ vitest 报 `no tests` → 看着"红了"其实**根本没跑起来**。本工具在变异前后各做一次断言（目标必须恰好出现一次、写入后哈希必须变化、跑完必须还原回原哈希），并把 `no tests` / 语法错误判为 **invalid（无效对照）** 而不是红。`npm run check:mutation-tool` 用临时夹具自检四种分类（整链第 9 步）
- **图标名有效性**：`npm run check:icon-names` — 静态写法（`<IconSvg type="x">`、包装组件 `icon="x"`、字段映射 `icon: 'x'`）的名字必须在对应 provider 的名录里。`IconSvg` 遇到不认识的图标**不报错、只渲染兜底方块**，于是"名字写错"和"本来就没有"在构建里长得一样。**按 provider 分口径**：默认 lucide（`trash-2` 这类带数字的照常可用）、`provider="solar"` 必须带 `-linear` 后缀、`provider="morphicons"` 走注册表
- **跳过用例**：`npm run check:test-skips` — 扫描 `it.skip` / `describe.skipIf` / `test.skip` / `.fixme` / `.todo`，每个跳过点必须在 `scripts/check-test-skips.mjs` 的 `ALLOWLIST` 里**登记理由**；新增即失败、登记失效（源码已无该跳过）也失败。理由必须是"环境真的不可提供"，而不是"demo 数据恰好不满足"
- **循环依赖**：`npm run check:no-cycles` — 静态 import 图上的强连通分量检测。环在 ESM 下不报错，只在运行时让某一侧绑定变 `undefined`（本仓真实踩过 `toEpochMs is not a function`），而 tsc 与 eslint 都不报。判据**排除** `import type`（编译即擦除）与动态 `import()`（延迟求值），避免把无害的环报成缺陷
- **语言包对账**：`npm run check:i18n` — zh-CN / en-US 分块与键集一一对应，缺哪边点哪个键
- **发包自检**：`npm run verify:pkg` — 拦四类静默失效：组件缺 `.d.ts`（下游拿到 `any`）、`exports` 指向不存在的文件、构建期密钥被打进 `dist/`、**声明对最低承诺版本（Vue 3.5）不兼容**（下游开 `skipLibCheck: false` 时会报 TS2707）
- **第三方许可闸口**：`npm run check:licenses` — 产物里真进了哪些第三方件（构建期由 rollup 记录到 `dist/third-party-modules.json`），逐条双向对账：漏报、虚报、许可文本缺失、copyleft 命中、外部件没在 `dependencies/peerDependencies` 声明、进包件不在运行期依赖闭包内——任一即红。清单正文随包发布：`vcl-ui/dist/THIRD-PARTY-LICENSES.md`
- **随包第三方件的正源对账**：`npm run check:vendor-data` — rollup 的证据只记 `node_modules` 里的 JS 模块，两类件它看不见：① 仓内 vendor 的上游代码（SheetJS `xlsx@0.20.3`，见《依赖选型记录》）逐字节对 `VENDOR.json` 登记；② 随包分发的解码 wasm 二进制（`zxing-wasm`）按「登记＝base64 现场重算＝安装物正源＝上游 JS 自己声称的 `ZXING_WASM_SHA256`」四路对齐。搬进仓的东西一旦漂了没人会发现，所以这道放在整链前段（build 之前）先红
- **本库开发配置**：真实值只填根目录 `.env.local` 一个文件（已 gitignore，样例见 `.env.example`）。这些值只在开发模式生效，**不会被打进库产物**；生产环境请由你的项目在运行时调用 `setAmapKey()` 等接口注入
- **凭据不落盘**：库内唯一持久化云端存储配置的位置（form-builder 收集目标的存储面板，`storage-config-persist.ts`）已脱敏——`secretAccessKey` 只存会话内存、不写 localStorage，刷新后需在面板重填（endpoint/bucket/AK 等其余字段照常恢复）；Supabase 的 `anonKey` 属公开密钥，按设计照存。下游应用自建配置持久化时，凭据字段请照此口径自理
- **密钥扫描路径**：仓库无 `scan:secrets`/`scan:deps` 本地脚本（历史上是跑不起来的死入口，已删除）。真实扫描走三条：CI 的 gitleaks 官方 action（阻断级，见 `.github/workflows/ci.yml`）、`npm run report:audit`（官方源 npm audit）、`npm run check:vendor-vulns`（vendor 落仓的 xlsx 不在 npm audit 依赖图内——对 OSV 做单件全量查询，npm 生态对 SheetJS 永无修复版事件，两条已知 CVE（上游 0.19.6/0.20.2 已修）走登记豁免，新 id 即红）

### 依赖选型记录（评估过的，不是没看）

- **`xlsx`（SheetJS）— 0.20.3 已搬进仓（vendor），不再装机制品取件；也不迁 exceljs**（2026-09-20 评估登记 Q6，2026-09-28 改判落仓）：
  - 现状：SheetJS 自 2023 起停止向 npm registry 发布新版本（registry 停在 0.18.5），官方唯一新版本通道是 `cdn.sheetjs.com` 的 tarball。**0.20.3 的发布物已逐字节搬进 `src/components/_internal/xlsx/`**（`xlsx.mjs` 1,008,308 字节 + 类型 + Apache-2.0 全文，登记在 `VENDOR.json`），`package.json` 里那条 tarball URL 已删除。
  - 改判理由：搬进仓之后 ① `npm install` 不再需要能访问 `cdn.sheetjs.com`（离线/内网可装机）；② 原来"绕过 registry 审计"的盲区从**每次装机**收敛成**一次换版**（换版时由人装一次并跑 `scripts/vendor-sheetjs.mjs`，仓内字节从此固定可审）。
  - 代价如实记录：仓库多 1.0MB 上游代码；升级 SheetJS 要人工重搬（`node scripts/vendor-sheetjs.mjs` + 跑整链），不会再被 `npm update` 自动带到。
  - 缓解（防漂移）：`npm run check:vendor-data` 逐字节核对仓内件与 `VENDOR.json` 登记（含代码内 `XLSX.version` 标记），已进 `quality-check`、`ci.yml`、`release.yml`；`check:licenses` 另按内容判定键证明这份代码确实打进产物，并保留 Apache-2.0 全文声明。
  - 打包位置不变：只动态 `import`，落 `vendor-heavy` 惰性块（受体积预算闸口管），不进首屏。
  - 为何不迁 exceljs（2026-09-20 PoC 实测，结论仍成立）：① **exceljs 读不了 legacy `.xls`**（load 直接报 `Can't find end of central directory`），而 form-builder / route-planner 的导入面明确收 `.xls`（FormCollect 的 `accept=".json,.csv,.xlsx,.xls"`）——迁移 = 用户可见的能力损失；② exceljs 4.4.0（2024-12 最后发布）并非高频维护项；③ 读出口径要把 `sheet_to_json({ header: 1, raw: false })` 换成逐格 `cell.text` 遍历（写侧 `addRows`/`writeBuffer` 双向互通已验证可行）。
- **`html2canvas`（截图）— 维持，不迁 modern-screenshot**（2026-09-20 实测，登记 Q11）：
  - 现状：html2canvas 1.4.1（2023-07 后无发布），本库经 `_internal/useScreenshot.ts` 的 `captureElement` **动态** `import`（惰性，不进首屏 chunk）。该函数当前无库内调用方，能力随库保留。
  - modern-screenshot（4.7.0，2026-04 活跃维护，MIT，186KB）实测更快（同元素 27ms vs 4175ms，约 154 倍），亮色主题下与 html2canvas 渲染目视等价。
  - **阻断项：暗色主题渲染错误**。本库全套令牌走 CSS 自定义属性 + `:root[data-theme]` 切换，modern-screenshot 的 foreignObject 克隆丢失该上下文 —— 真实页面实测暗色截图 60.87% 像素偏差、卡片底/标题/按钮颜色全错（地面真相 `rgb(26,29,36)` 底 vs 截图白底）。html2canvas + 现有 `onclone` 复制自定义属性的方案渲染正确。
  - 结论：1.0 维持 html2canvas（+ 既有 onclone hack）；re-evaluate 条件：modern-screenshot 能正确捕获 `:root[data-theme]` 令牌主题（如经其 `style` 注入选项把解析后的变量写进克隆文档），或截图能力改为不再依赖变量令牌。
  - **[2026-09-30 复评执行] 结论维持，且阻断项比原判更深一层**：以 Playwright 元素截图为地面真相、逐像素比对暗色 `/#/data` 主内容区（1440×1200）——modern-screenshot 裸跑偏差 **23.9%**；README 假设的修复通道实测**走不通**：其 `style` 选项的语义是「拷贝到 node.style」（`Partial<CSSStyleDeclaration>` 赋值通道），而自定义属性必须走 `setProperty`，116 个解析后令牌注入后输出与裸跑**逐位相同**（选项结构上装不进 `--*` 键）；同口径下 html2canvas 不带 onclone hack 也有 24.27%，说明偏差来自「foreignObject 克隆丢失样式表选择器上下文」这一机制本身，与库快慢无关。复评条件改写为：① modern-screenshot 支持经 `setProperty` 通道注入自定义属性，或 ② `useScreenshot` 改为内联化全量计算样式（代价：丢失伪元素/继承链），二者任一落地再重启评估。

## 🛠 本地开发

```bash
npm install         # 安装依赖
npm run dev         # 启动开发服务器（http://localhost:3721）
npm run docs:dev    # 文档站（VitePress，http://localhost:5173）
npm run typecheck   # TypeScript 类型检查
npm run lint        # ESLint
npm run test:unit   # 单元测试 + 覆盖率
npm run build       # 构建产物到 dist/
```

文档站的组件 API 页由 `npm run gen:docs` 从源码自动生成（`docs-site/components/`，提交入库），
改 props/events 后必须重新生成——`check:docs` 闸口（已串入 quality-check 与 CI）会卡漂移。
API 表「说明」列不允许空缺（`check:doc-completeness` 闸口）：props/事件写 `/** */` JSDoc
（**内联单行 JSDoc TS 不建节点、提取不到，必须独占一行**），slot 写模板注释
`<!-- @slot name: 说明 -->`（无名槽写 default，同名取最近一条）。

## 📐 开发规范（改代码前先看）

### 常量与断点

1. **数值常量只有两个合法来源**：实测度量（`getBoundingClientRect`、行高、可视区高度这类真实量出来的数）或已声明的设计令牌。不接受"看着合理"的字面量。
2. **视口断点单源**：CSS 用 `tokens.css` 的 `--vcl-bp-sm/md/lg`；JS/TS 引 `src/components/_internal/breakpoints.ts` 的 `BP_SM/BP_MD/BP_LG`。两处必须同值，`check:constants` 会卡。
3. **CSS `@media` 走登记制**：`@media` 里不能用 `var()`，所以宽度值必须出现在 `scripts/check-constants.mjs` 的登记集合里并注明用途。加新断点前先确认既有断点不能复用。
4. **上限/阈值默认自适应**：容量类上限按真实度量动态算（上传并发取同源连接数的一半、虚拟化只在"窗口行数确实小于总行数"时启用），同时给调用方留覆写口（`maxConcurrent`、`pageVirtualMin`、`cardBreakpoint`）。
5. **同一哨兵值不抄两份**：跨文件复用的判定值收进共享常量或共享函数（如列拖拽顺序排序 `sortColumnsByOrder`），改一处全库生效。
6. **静默截断要能被发现**：按长度截断/省略的地方必须留下完整值（`title`、`aria-label`、导出原文、点击复制），不能让用户只看到被裁掉的那截。带 `text-overflow: ellipsis` 的类都要在 `scripts/check-constants.mjs` 的 `ELLIPSIS_VERDICTS` 里给一个判定（`title` / `covered` 说明已有兜底通道 / `not-user-data` 说明为什么不需要），新增截断类不登记就红。闸口只扫 `src/components`（demo 的展示文案由写 demo 的人当场判定）；`-webkit-line-clamp` 那类多行截断目前靠人判（现库内 2 处都在"点击即复制完整值"的按钮里）。
7. **延时要有名字和用途**：`setTimeout` / `setInterval` 的毫秒数写成带注释的 `*_MS` 常量，`check:constants` 拦住直接写数字的写法（`0` 表示让出一个任务，不算时长）。它只管调用里的延时位：三元表达式与默认参数里的时长（如 Toast 的 `duration` 缺省值）它不报，见到同样要命名。数值相同的两个延时不一定同一件事（如"失败退避重试"与"逐天请求的配额间隔"都是 800ms），确认同因才合并成共享常量。`src/demos/` 豁免：示例里 `模拟 1.5s 网络` 就是给读者看的字面值。
8. **喂给原生控件的值按控件的格式现交**：`<input type="color">` 只认 `#rrggbb`，绑 `var(--token)`、`red`、`#abc`、`transparent` 会被浏览器**静默**拒收——刷 `does not conform to the required format` 警告、取色块退成默认黑。库内统一走 `_internal/utils.ts` 的 `toNativeColorValue()`：`#abc` 简写展开，令牌与命名色挂离屏节点让真实 CSS 引擎算出实际色再转十六进制，算不出的（非法串、缺 `#` 的裸十六进制、`oklch()` 这类新记法）落黑而不是猜色。归一只发生在交给控件那一刻，`v-model` 与回传值仍是调用方原串。`check:constants` 扫 `src/components` 里每个 `<input type="color">`：值绑定没写 `toNativeColorValue(` 又没在 `COLOR_VALUE_VERDICTS` 登记"值从哪儿归一"就红。与第 6、7 条同口径只管库代码——demos 不引 `_internal`，示例页的取色器由写 demo 的人负责，真跑出问题由全站浏览器审查兜；`h()` 渲染函数或动态 `:type` 绑成 color 的写法闸口扫不到，新增取色器照现有 5 处的静态写法即可被拦。

9. **demo 的 Props 表必须与组件真实 `defineProps` 对账**：每张表是手抄一遍的属性清单，抄错、抄漏、组件早删了表还留着，浏览器一声不响——`AvatarDemo` 曾列过 `Avatar` 根本没有的 `color`，`StepsDemo` 给必填无默认的 `current` 写了默认值 `1`。`check:demo-props` 扫 `src/demos` 里表头含 `Prop`/`属性` 的表，按"该表的行被哪个组件覆盖 60% 以上且无并列"把整张表判给那个组件（不这么判，多列一个同 demo 顺手 import 的组件真有的名字就会溜过去），再卡两档谎报：① 表里列了该组件没有的 prop；② 组件里必填且无默认、表里却给了默认值。确实没有默认就写 `—`，需要点明可写 `—（必填）`。**闸口不管"漏写"**：组件有、表里没列只算文档欠账，不拦——32 张表一次性要求列全会变成没人维护的死表。**已知扫不到**：`Events`/`Slots`/`函数` 那类表头不是 Prop 的表不在判定内；一张表混写两个组件的 props 时归属退回并集宽判，此时"多列一个别组件真有的名字"会漏过；`v-bind` 展开或运行时拼出来的 prop 名扫不到。一条表行都没扫到时闸口直接报红，不允许因为正则没命中而假绿。

10. **CSS 设计令牌不许"无声明又无 fallback"**：`var(--x)` 引用一个全库从未声明的令牌时，浏览器会静默求值为继承/初始值——亮色下常因继承背景碰巧看着正常、切暗色才暴露。`check:css-tokens` 全仓收集两处「有主」信号：① 任何 `.css/.vue/.ts` 里出现的 `--name:` 声明（含 `:style` 内联键、`setProperty('name',…)` 字符串字面量）；② 引用带了 fallback（`var(--x, 默认)`）即视为显式降级、放行。两者都不满足才判红。新增局部变量照第 1 条走「同文件声明 + 引用兜底」即可，全局令牌加进 `tokens.css`。

11. **form-builder 域单文件 ≤800 行**：该域交互密度高，设计器/渲染器/收集端三块各自曾长到近千行。09-04 收官过一次（PropsPanel 五页签、useTableEdit 式拆分），09-20 复查发现 `FormDesigner 979 / DesignerCanvas 881` 已回潮——**靠人工守必然回潮**，所以 `check:constants` 第 [7] 项直接扫该目录（含子目录）的 `.ts/.vue` 行数，超限即红。正确拆法：纯函数归 `.ts`（如 `canvas-utils.ts`）、有状态逻辑归 composable（如 `useDesignerPanels`）、可独立交互的 UI 归子组件；能不拆就别拆——拆错地方比不拆更糟。

12. **原生 `<button>` 必须显式声明 `type`**：HTML 里 `<button>` 的默认 `type` 是 `submit`——宿主把库组件（表格工具栏、筛选面板、列设置、图片预览工具条……）放进自己的 `<form>` 里时，点其中任何一个按钮都会把**宿主表单**提交掉，症状（页面刷新、已填数据丢失）离"组件库"很远，排查成本极高。所以库面一律 `type="button"`，确需提交语义才写 `submit`（现库内只有 `StoreFormModal` 的保存按钮）。`check:constants` 第 [8] 项扫 `src/components` 下所有 `.vue` 的 `<button>` 标签（跨行标签算一个），缺 `type=` 即红并点名 `file:line`。与第 6/7/8 条同口径只管库代码：`src/App.vue` 与 `src/demos` 是演示壳、不随包发布，其中的裸 button 不构成该风险，扫它只会制造噪音。

13. **可点的元素要有触控热区下限，窄屏要有窄屏分支**：`min-width` / `min-height: var(--vcl-touch-target)` 是触控热区的唯一写法（桌面 24px、粗指针设备 44px，且**不与 `--vcl-scale` 相乘** —— 热区是实际渲染值）。视觉尺寸很小、放大就会撑坏行高的图标（关闭 ×、展开箭头）用**伪元素扩热区**（仓库先例：`src/components/form/input-scoped.css` 的 `.f-toggle-pwd::before`），别把视觉放大。确实是装饰而非控件的，在声明前写 `/* touch-exempt: 理由 */` 豁免。窄屏布局走 `@container`（ADR-003），阈值只用 480/640/767/1023。`npm run check:responsive` 卡这四类（100vw 溢出源、无上限固定宽容器、<44px 热区、vh 无 dvh 回退、`:has()` 无兜底）；`npm run test:e2e:responsive` 在真实浏览器窄视口里断言「无横向静默裁切 / 无竖排文字 / 触控目标达标」。**注意「文档级横向溢出」这个判据不可信** —— 页面若设了 `overflow-x: hidden`，溢出是被裁掉而不是没有，用户看到的是内容凭空消失，所以要看裁切而不是看滚动条。

### 闸口的本地执行者（2026-10-18 补）

本仓 `git remote` 为空 → `.github/workflows` 里的 ci / release **从来没有执行过**。质量链因此长期只靠"人记得手动跑"，出现过「整链已红 10 天没人知道」（R5-C14）。现在分两档：

1. **快链**：`npm run quick-check` —— **28 步 / 约 5 分钟**（`typecheck` + `lint` + 快速闸口 + `test:unit`）。
   完整清单以 `scripts/quality-check.mjs` 的 `QUICK_STEPS` 为准，`npm run quick-check -- --list` 可打印。
   > 上面这两个数字（27 / 55）是**手写**的，历史上漂过两次（"18 步""43 步"）。**要数字就查真源**：
   > 快链看 `QUICK_STEPS.length`，整链看最近一次留痕 `reports/quality-check-latest.json` 的 `executedSteps`。
   留痕写 `reports/quick-check-latest.json`（与整链**分开写**，否则跑一次快链就把整链的权威证据覆盖成半份）。

   **2026-11-02 补 `check:docs`（#349）**：它只要 1.0s，却是连续六批给组件加 prop 之后**唯一**
   能抓到「API 文档没重新生成」的闸口 —— 单测、类型检查、lint 全绿都覆盖不到这一层。
2. **整链**：`npm run quality-check` —— **56 步 / 约 24 分钟**（最近实测 1455s，含 e2e **210 例跑产物** 9.4 分钟），**唯一权威**，含 `build`、`e2e`、许可清单、**版本三件套对齐**、文档构建。留痕 `reports/quality-check-latest.json`。逐步输出落 `reports/quality-check-logs/<NN>-<name>.log`（失败时直接回看，不随终端滚掉）。

`.husky/pre-commit` 现在跑「`lint-staged`（暂存区格式化）+ 快链」，把显然会坏的提交挡在落库之前。跳过方式：`git commit --no-verify`，或 `SKIP_QUICK_CHECK=1 git commit ...`。

3. **判据抽纯函数**（2026-11-03 固化为手法）：闸口/棘轮的**判定逻辑不要埋在会跑重活的宿主里**。已三次踩同一个结构问题并三次用同一手法解决 —— `scripts/rtl-judge.mjs`（#368，宿主要起 dev server + 浏览器）、`scripts/bench-env.mjs`（#371，宿主顶层跑十几秒基准）、`scripts/silent-error-judge.mjs`（#372，判据原本写在 spec 内部）。

   抽出来的好处是具体的：**秒级单测** + **稳定的负向对照**（证明判据失效时用例真会红）。埋在宿主里时这两件事都做不了，判据坏了没人知道。

   判断标准：**这个判据需要浏览器 / 服务 / 全量基准 / 十几秒才能跑一次吗？** 需要 → 抽。反之（纯文本、纯文件）不必拆。

**钩子生效的前提**：由 husky 安装，**新 clone / 新 worktree 必须先 `npm install`**（本仓 `.husky/` 已入库，但真正生效依赖 `prepare` 脚本设置的 `core.hooksPath`）。

**为什么放 pre-commit 而不是报告建议的 pre-push**：本仓没有远端，`git push` 一次都不会发生，pre-push 等于永不触发。将来若加了远端、觉得每次提交 2 分钟太久，把快链那段从 `.husky/pre-commit` 挪到 `.husky/pre-push` 即可——**挪的时候同步改这段说明**，别让文档和事实脱节。

### 低代码平台：宿主只搭外壳，其余交给用户（2026-10-18 补）

本库低代码域面向的产品形态是：**宿主只提供一个导航外壳 + 一个低代码入口，其余导航项由用户自助创建、并对接自己的数据库**。三处接缝已经打通，宿主各接一次即可：

| 环节 | 接缝 | 宿主做什么 |
|---|---|---|
| **数据存哪** | `FormStore` 接口 | `setActiveFormStore(createRestFormStore({ baseUrl: '/api/lowcode', headers }))` —— 后端按约定实现几条 REST 路由即可（契约见 `designer/rest-form-store.ts` 顶部注释：`GET/POST /forms`、`GET/PATCH/DELETE /forms/{id}`、`GET/POST /records/{key}`、`PATCH/DELETE /records/{key}/{id}`）；也可直接实现 `FormStore` 的 9 个方法 |
| **表单怎么提交** | `submitConfig.saveUrl` | 指向自己后端的接收端点。**表单设计里不放死地址**，地址由宿主在渲染时注入 |
| **导航项从哪来** | `useFormNav()` | 外壳里 `const { items, refresh } = useFormNav({ basePath: '/f' })` —— 用户在设计器里存下的**每个表单自动成为一个导航项**；新建/改名/删除后调 `refresh()` |

串起来就是完整闭环：**用户在设计器里建表单 → 表单落进宿主的库 → 自动出现在宿主的导航里 → 用户填写 → 记录落进宿主的库**。全程不改代码、不重新构建。

两条边界（如实声明）：

- `useFormNav` **只产出数据、不渲染导航 UI**——用什么导航组件是宿主的选择；`path` 只是建议值，宿主有自己的路由约定时按稳定锚点 `formId` 自行映射。加载失败时 `error` 有值但 **`items` 保留上一次结果**（导航不该因一次网络抖动整条消失）。
- **权限过滤与分组不在库内实现**：`useFormNav({ filter })` 由宿主按自己的权限模型提供——库不知道谁该看到哪个表单，硬编码一套反而会挡住宿主真实的权限体系。

### defineExpose 公开契约（Q18，2026-09-20 盘点 · 2026-09-21 v2.0 收敛）

`defineExpose` 是组件实例的**公开**方法面（`ref.value.xxx()` 能调到即契约）。分两类，动以前先在这里对账：

**公开 API（消费方 ref 可调，只增不改语义）**：

| 组件                                                      | 暴露动词                                                                                                            | 用途                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `Chart` / `BaseChart`                                     | `chart`(getter) / `getOption()` / `setOption(opt, opts?)`                                                           | ECharts 实例与 option 读写（setOption 自动注入 toolbox） |
| `AmapWidget`                                              | `getMap()` / `setZoomAndCenter()` / `clearMarkers()` / `renderMarkers()` / `openInfoWindow()` / `closeInfoWindow()` | 地图实例与标记/信息窗控制                                |
| `Toast`                                                   | `show(msg\|opts)` / `remove(id)`                                                                                    | 手动 toast（duration≤0 常驻需手动 remove）               |
| `Select`                                                  | `openMenu()`                                                                                                        | 程序化展开面板                                           |
| `Upload`                                                  | `retryFile()` / `triggerFileInput()`                                                                                | 重试失败上传 / 手动打开文件选择                          |
| `FormBuilder`                                             | `stopSubmit` / `setSubmitting` / `submitting` / `getFormData()` / `validate()` / `errors`                           | 表单提交与校验全家桶                                     |
| `LowCodeNav`                                              | `refresh()`                                                                                                         | 宿主存完新表单后重取导航（「用户自建表单」派生导航项时必须） |
| `InputOTP`                                                | `focusFirstEmpty()`                                                                                                 | 聚焦到第一个空格子（模态打开 / 校验失败后）              |
| `Carousel`                                                | `next()` / `prev()` / `goTo(i)`                                                                                     | 程序化翻页（宿主做「下一条公告」按钮时）                 |
| `login` / `portal_login` / `register` / `forgot-password` | `resetForm()`                                                                                                       | 清表单                                                   |

**内部区块 expose（⛔ 非公开 API，仅 DataTable 主文件经 ref 驱动，消费方勿依赖）**：
`DataTableBatchDialog`（`show` / `open` / `close`）、`DataTableColumnSettings`（`show` / `toggle` / `close` / `unfixFromMenu`）、`CaptureFallbackPanel`（`reset`）、`TimeColumns`（`scrollToValue`）。契约类型在 `data/composables/context.ts` 的 `*Expose` interface，随区块拆分演进。

**v2.0 已收敛项（原 v1 破坏性改名/删除，从 1.x 升级需对照）**：

1. ~~`FormBuilder` 的 `validate` / `validateForm` / `validateAndGet` 三个近义入口收敛为单一动词~~ —— ✅ 已删后两个，只留 `validate()`；要数据用 `getFormData()`、要错误明细用 `errors`。
2. ~~`login` 的 `notifyFailed` / `recordFailedAttempt` 是宿主回写钩子而非组件行为~~ —— ✅ 已删两个暴露方法，改 `authResult` prop（`{ ok, message? }`，watch 驱动同一套锁定计数）。
3. 早期一版扫描口径曾把 `DataTableBatchDialog` / `DataTableColumnSettings` 的暴露面数成「BatchDialog 六近义名 / ColumnSettings 八名」——那是正则把 `show: _batchShow` 的键与源标识符重复计数所致，实际暴露面就是上表 3/4 个动词，以本条为准。

## ⬆️ 从 1.x 升级到 2.0（破坏性变更清单）

2.0 是一次「契约卫生」大版本：回调 prop 归位事件、多词事件名统一 kebab、expose 近义入口收敛。**模板里的 `@事件` 监听一律不用改**（Vue 编译期会把 `@row-click` 和 `@rowClick` 都归一成同一个处理器键，两种写法都收得到）；需要动的只有三类：传过被删 prop 的、用 JS/TS 直接调过被删方法的、以及在测试里按 camelCase 断言过事件名的。

**1. DataTable 宿主联动回调 prop 删了，改事件（Q5）**

| v1                        | v2                                                                       |
| ------------------------- | ------------------------------------------------------------------------ |
| `:on-export="fn"`         | `@export="fn"`（语义不变：挂了监听=服务端导出，内置 CSV/Excel 整个跳过） |
| `:on-toggle-sidebar="fn"` | `@toggle-sidebar="fn"`（没挂监听仍降级 `inject('toggleCollapse')`）      |

**2. 多词事件名统一 kebab-case（N8）** —— 模板监听无需改，仅文档/测试断言口径变化：

- `DataTable`：`rowClick`→`row-click`、`rowAction`→`row-action`、`rowContextAction`→`row-context-action`、`cellChange`→`cell-change`、`cellNote`→`cell-note`、`batchChange`→`batch-change`、`pageChange`→`page-change`、`selectionChange`→`selection-change`、`fullscreenChange`→`fullscreen-change`
- `Select`：`visibleChange`→`visible-change`；`ToggleList`：`itemClick`→`item-click`、`buttonClick`→`button-click`；`Drawer`：`afterOpen`/`afterClose`→`after-open`/`after-close`
- `StorePanel`（route-planner）：`toggleSkip`→`toggle-skip`、`skipCity`→`skip-city`、`removeCity`→`remove-city`
- form-builder 内部子组件（`DesignerCanvas` / `RichtextToolbar`，仅经 FormDesigner/RendererRichtext 消费）：`insertAt`→`insert-at`、`insertIntoContainer`→`insert-into-container`、`sortNode`→`sort-node`、`assignSlot`→`assign-slot`、`updateContainer`→`update-container`、`inlineCode`→`inline-code`、`togglePreview`→`toggle-preview`、`toggleFullscreen`→`toggle-fullscreen`
- **`update:*` 家族同口径（2026-10-31 补齐，此前 R5-A14 指出例外未成文）**：多词的 `update:` 事件同样 kebab 化——`Tree`/`Menu` 的 `update:selectedKey`→`update:selected-key`、`DataTable` 的 `update:currentPage`→`update:current-page` / `update:selectedKeys`→`update:selected-keys`、`IconPicker` 的 `update:bgColor`→`update:bg-color`。**这一类是 breaking**：模板里手写的 `@update:selectedKey="…"` 与 `v-model:selectedKey="…"` 都要改成 kebab 写法（`v-model:selected-key` 照常生效）；`update:modelValue`、`update:visible`、`update:open`、`update:filters`、`update:nodes` 等单词/单形名事件不变。

**3. expose 近义入口收敛（Q18）** —— `FormBuilder` 删 `validateForm()` / `validateAndGet()`（只留 `validate()`，数据用 `getFormData()`、错误用 `errors` 拼装）；`login` 删 `notifyFailed()` / `notifySuccess()`，改传 `:auth-result="{ ok, message? }"` prop。

**4. 设计令牌全量加 `--vcl-` 命名空间（2026-09-30，随未发布的 2.0.0 一并生效）** —— 1.x 升级者若在自己的 CSS 里覆盖过库令牌，改名规则只有一条：**旧令牌名前加 `vcl-`**（`--color-primary` → `--vcl-color-primary`、`--space-4` → `--vcl-space-4`、`--z-modal` → `--vcl-z-modal`……tokens.css 声明的全部设计令牌无一例外；`gen-theme` / 主题编辑器的配置键同步换名）。组件内部旋钮（`--fb-*`、`--nav-*` 等声明在组件文件里的）不属公开契约、未改名。升级口诀：宿主 CSS 里 `grep -- '-\-color-\|-\-space-\|-\-fs-\|-\-z-'` 一遍，命中的令牌引用按前缀规则改名即可。

## 🚀 发版（维护者）

发布交给 GitHub Actions（`.github/workflows/release.yml`），本地只需打标签：

```bash
git add -A && git commit -m "chore: 本次改动"   # 工作区干净才能打版本
npm run changelog                                # 从 conventional commits 重生成 CHANGELOG.md
git add CHANGELOG.md && git commit -m "docs: changelog for $(node -p "require('./package.json').version")"
npm version major                                # 或 minor / patch，会自动提交并打 v2.0.0 标签
git push --follow-tags
```

流水线会先跑类型检查、lint、构建、发包自检和「密钥是否被内联进产物」检查，全绿才发到 npm；**标签与 `package.json` 的 version 不一致会直接拒绝发布**。

> **CHANGELOG 是生成的，不是手写的**：`npm run changelog` 扫全部 conventional commits
> 按 Keep a Changelog 分组（Added/Changed/Fixed/…），审查过程记录（`docs(audit)`）折叠成
> 汇总行不逐条列——那些是内部流程而非消费方可见变更。`type(scope)!:` 带感叹号的提交另进
> **BREAKING CHANGES** 段（2.0 的破坏性清单就是这么来的）。有版本 tag 后可用
> `npm run changelog -- --since v2.0.0` 只生成增量段。不符合 conventional 格式的提交进
> Other 段（不静默丢弃），见到就去把那条提交信息补齐。

首次使用要做两件事（各一次）：

1. 仓库推到 GitHub —— 需要公开仓库（npm 来源证明 `--provenance` 要求）
2. 仓库 `Settings → Secrets and variables → Actions` 添加 `NPM_TOKEN`（npmjs.com → Access Tokens → 选 **Automation** 类型）

手动触发（`Actions → Release → Run workflow`）默认只做预演 `npm publish --dry-run`，不会真的上传。

**本地预演注意 npm 源**：本机 `npm config get registry` 多半指向 npmmirror（装依赖快），
但发布/预演必须显式指向官方源，否则 dry-run 也会打到镜像上去：

```bash
npm run release:dry-run    # = npm publish --dry-run --registry https://registry.npmjs.org
```

> 远端仓库：<https://github.com/ANDY-JK/vcl-ui>（2026-11-15 起启用）。
> 打标签并 `git push origin --follow-tags` 即触发 Release 流水线。

## 📄 License

本库本体：**MIT**（见 `LICENSE`）。

本库会把一部分第三方代码与图标几何数据**打进产物一起分发**，它们的许可不是 MIT，因此随包附一份声明清单：

- 人读：`dist/THIRD-PARTY-LICENSES.md`（含每件许可全文、进包模块数、上游地址）
- 机读：`dist/third-party-licenses.json`（SBOM 片段：包名/版本/SPDX/许可文件/模块清单）
- 构建期证据：`dist/third-party-modules.json`（rollup 记录的产物模块归属）

要点（清单里逐条有出处）：

| 随包分发 | 许可 | 备注 |
| --- | --- | --- |
| `xlsx` | Apache-2.0 | 0.20.3 的发布物已搬进仓（`src/components/_internal/xlsx/`，随包 vendor 件），按 §4 保留许可全文；上游发布物无 NOTICE 文件，故无额外 NOTICE 义务 |
| `jszip` | **MIT**（择优） | 上游是 `(MIT OR GPL-3.0-or-later)` 双许可，本库明确按 MIT 条款分发，不用 GPLv3 |
| `vue-i18n` + `@intlify/*` + `@vue/devtools-api` | MIT | 语言包能力，打进 core chunk |
| `@vuemap/vue-amap` 系 + `lodash-es` | MIT | 高德地图组件；JS SDK 本体仍由浏览器运行时从 CDN 取，不在包里。标记图钉不取高德主题图——2026-09-28 起为本库自绘内联 SVG（`_internal/map-marker.ts`，官方 `mark_g.png` 已 404 下线） |
| `qrcode` + `dijkstrajs` | MIT | 二维码生成 |
| `zxing-wasm` 的解码 wasm 二进制 | MIT | 953,527 字节的 `zxing_reader.wasm`（base64 内联，独立懒加载 chunk）；上游 JS 仍是外部件，见下方说明 |
| Solar 图标几何数据 | CC BY 4.0 | 集合作者 **480 Design**，本库取 `linear` 变体子集未改图形；许可页 <https://creativecommons.org/licenses/by/4.0/> |
| Lucide 图标几何与名录数据 | ISC | 经 `@lucide/vue` 的 `__iconNode` 导出抽取 |

`vue` / `vue-router` / `echarts` / `echarts-wordcloud` / `@lucide/vue` / `@iconify/vue` / `morphicons` / `zxing-wasm`
在产物里保持裸 `import`，**代码不进本包**，由宿主安装，许可义务归宿主。

> **扫码不联网（2026-09-28 改）**：`zxing-wasm` 的 JS 是外部件，但它的解码 wasm 二进制**不在 JS 里**——
> 该包默认 `locateFile` 会在首次识别时向 `https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.4/.../zxing_reader.wasm`
> 取约 950KB，CDN 一抖界面就是「识别中…」长挂（根因就是这条上游默认的联网取件路径：
> `locateFile` 指向 CDN，取件失败时解码器一直停在等待态，既不报错也不回落）。
> 本库把那个 wasm 按原字节内联进产物（`scripts/gen-zxing-wasm-data.mjs` 生成，正源＝安装物里那份，
> sha256 三方对账由 `check:licenses` 守），**扫码全程零跨源请求**——e2e 用例
> `capture-fallback.spec.ts`「扫码零外发」把全部非本机请求拦死仍要求出结果。
> 唯一例外：宿主装的 `zxing-wasm` 版本与本库内联的字节不配套（sha256 对不上）时，
> 解码器**不喂**这份 wasm、退回上游默认的联网取件方式——宁可联网也不用错 ABI 的二进制。
> 这条不会悄悄失效：`check:licenses` 逐条核对「登记＝base64 现场重算＝安装物里正源」三个 sha256，
> 对不上整链即红；升级 `zxing-wasm` 后重跑 `node scripts/gen-zxing-wasm-data.mjs` 再提交。
