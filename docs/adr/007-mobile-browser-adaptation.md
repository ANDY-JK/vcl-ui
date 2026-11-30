# ADR-007：移动端与跨浏览器适配——停止缩放，改用布局适配 + 触控热区下限

- 状态：已接受（2026-11-25；用户定案「全站缩放地板提到 1.0」）
- 决策人：维护者
- 关联：`src/components/tokens.css`（`--vcl-scale` / `--vcl-touch-target`）、`src/main.ts`、`scripts/check-responsive.mjs`、`tests/e2e/mobile-layout.spec.ts`、`playwright.responsive.config.ts`、`package.json`（browserslist）、`vite.config.ts`（build.target）

## 背景

用户诉求：「浏览器适配 + 移动端适配，最重要的是移动端的展示会导致换行变形」。

2026-11-25 的实测取证（`reports/mobile-audit/`，360/390/414 × 49 条路由）把「变形」拆成了三类可量化的东西：

| 实测项 | 改前 | 说明 |
|---|---|---|
| 正文中位字号 | **9.75px**（最小 7.5px） | 手机上读不动 |
| 触控目标 <24px | **2619 处** | 点不准 |
| 文字被挤成竖条 | 367 处 | 「表单输/入」式折行 |
| 横向溢出（文档级） | 0 条 | **假象** —— demo 站 `src/demos/site.css:38-43` 用 `overflow-x: hidden` 把溢出裁掉了 |
| 内容被 `overflow:hidden` 静默裁掉 | **769 处** | 用户看到的是内容凭空消失 |

根因收敛成两条：

1. **缩放路线本身在窄屏是死路。** `--vcl-scale` 的地板 0.75（`tokens.css`）让所有 ≤1152px 视口整体缩到 75%：32px 按钮变 24px、15px 正文变 11.25px（触屏又被 `@media (pointer: coarse)` 单独提到 16px，于是出现「16px 字塞进 31.5px 高输入框」的比例倒挂）。地板当初的立意是「再小就离谱」，但 0.75 本身就已经不可用了 —— 它托住了离谱值，却托到了不可用。
2. **组件几乎没有窄屏分支。** `src` 下 242 条 `@media` 里 **233 条是 `@media (hover: hover)`**（悬停守卫），按宽度分档的只有 **2 条**；`@container` 只覆盖 9 个组件族。DataTable、Modal、Tabs、Pagination、Steps 等重组件全无窄屏布局。

同时盘点出浏览器兼容面的空白：全仓**无 browserslist、无 autoprefixer、无 `build.target`**，唯一的目标浏览器说明散落在 ADR-003 的容器查询兼容下限里。

## 决策

### D1 `--vcl-scale` 固定为 1 —— 停止缩放，改为布局适配

`--vcl-scale: min(max(calc(100vw / 1536px), 0.75), 1)` → `--vcl-scale: 1`。

- 全站 1:1 渲染，窄屏靠**布局**（单列 / 卡片 / 横滚 / 竖排）而不是靠缩小。
- `--vcl-scale` **变量保留**：全站 `calc(Npx * var(--vcl-scale))` 的写法不动（`check:css-scale` 闸口按此判，且保留将来恢复曲线的单点开关），只是它的值恒为 1。
- demo 层（`src/main.ts`）的「物理视口驱动」JS 一并退役：它存在的唯一理由是抵消纯 `100vw` 等比导致的浏览器缩放失效；scale 恒 1 后那条抵消链不存在，浏览器 Ctrl+/- 天然生效。

**代价（明写）**：1024~1535px 的桌面窗口内容变少一档（此前按 0.75~0.89 缩放过）。≥1536px 逐像素不变（封顶 1.0 本就如此）。

**2026-11-30 后续（现行）**：按用户要求恢复「可视越小、按比率缩小」的纯等比曲线
`--vcl-scale: clamp(0.55, calc(0.9 * 100vw / 1920px), 0.9)`。

- `1920px 视口 = 0.9`，其余宽度线性等比：1760→0.825、1600→0.75、1440→0.675、1366→0.64、1280→0.6，≤1024 取地板 0.55。
- 2026-11-30 上午曾先试 `clamp(0.8, 100vw / 1600px, 0.9)`（只在 1280~1440 之间动），被用户否掉：
  主屏 1912 与 1024 以下都是常数，拖窗口「一点变化没有」。等比幅度必须可见。
- 触屏设备（`pointer: coarse`）保持 0.9，不参与曲线 —— 手机需要的是可读字号，不是更小的字。
- 触控热区继续与 scale 分家（D2），地板 0.55 对应正文 ≈8.3px，是安全绳不是目标值。

### D2 触控热区与排版尺度分家 —— 新增 `--vcl-touch-target`

- 新令牌 `--vcl-touch-target`：桌面 **32px**；窄屏（≤767px）**或**任何粗指针设备（`pointer: coarse`）**44px**。
- 它**不与 `--vcl-scale` 相乘** —— 触控热区是**实际渲染值**（WCAG 2.5.8 要求 ≥24 CSS px 是量出来的尺寸，不是设计尺寸）。
- 用法：交互元素写 `min-width` / `min-height: var(--vcl-touch-target)`。**min-\* 的优先级高于 width/height**，所以桌面视觉尺寸不用改，窄屏/触屏自动撑到 44px。
- 触屏专属的放大允许写成 `@media (max-width: 767px), (pointer: coarse) { … }`，这样桌面视觉逐像素不变（闸口认这种写法）。

### D3 响应式的口径不变：布局跟容器走

沿用 ADR-003：组件内部响应式一律 `@container`，视口断点只留给页面级布局；阈值只用已登记档位 **480 / 640 / 767 / 1023**。

新增闸口 `scripts/check-responsive.mjs`（`npm run check:responsive`）把「窄屏适配」变成机械判据：

| 规则 | 判什么 |
|---|---|
| R1 | 宽度用 `100vw`（iOS 大视口 → 横向溢出）且无 `max-width: 100%` |
| R2 | 固定宽容器（≥240px）无上限，且未在容器/媒体查询里改成相对宽度 |
| R3 | 尺寸 < 44px 的可点元素没用 `--vcl-touch-target` 下限 |
| R4 | `height: 100vh` 同文件无 `dvh` 回退 |
| R5 | `:has()` 无 `@supports selector(:has(*))` 兜底 |

豁免须写明理由（`touch-exempt` / `responsive-exempt` 注释标记）。

### D4 浏览器支持面写死并可验证

- `package.json` 新增 `browserslist`；`vite.config.ts` 新增 `build.target` / `build.cssTarget` = `chrome105 / edge105 / safari16 / firefox121`。
- 这条矩阵**由库实际用到的能力下限倒推**，不是拍脑袋：容器查询（105/16/110）、`:has()`（105/15.4/**121**）、`dvh`（108/15.4/101）、`color-mix()`（111/16.2/113）、`aspect-ratio`（88/15/89）—— 取各下限的最大值，Firefox 121 是短板。
- `cssTarget` 交给 esbuild：它按目标浏览器补 CSS 厂商前缀，**等于不装 autoprefixer 也拿到前缀补全**（iOS 老版本的 `backdrop-filter` 需要）。因此**不新增 postcss/autoprefixer 依赖**（ADR-001 的依赖打包策略不为此开口子）。

### D5 视口元数据补 `viewport-fit=cover`

库内 8 处依赖 `env(safe-area-inset-*)` 避刘海与 Home 条，但页面若不声明 `viewport-fit=cover`，iOS 上这些 `env()` **恒为 0** —— 安全区就是摆设。demo 站（`index.html`）与文档站（`docs-site/.vitepress/config.mts`）都补上；不写 `user-scalable=no`（违反 WCAG 1.4.4）。

## 后果

**正**：窄屏（360 / 390 / 414）全站 51 条路由复测，五项判据从红到绿：

| 判据 | 改前 | 改后 | 说明 |
|---|---|---|---|
| O1 文档级横向溢出 | 0 | **0** | 一直是 0 —— 但那是 `overflow-x:hidden` 把溢出吞了，不是没问题 |
| O5 触控目标 <24px | **2619 处** | **21 处** | 剩下 21 处全在 Icon 演示页的 8 个色板圆点（22×22），见 TD-134 |
| O6 文字被挤成竖条 | **367 处** | **0** | 「表单输/入」式逐字折行全部消除 |
| O7 内容被静默裁掉 | **769 处** | **10 处** | 剩下 10 处全在 `src/demos/**` 的展示层（浮动装饰 / 地图 SDK 控件 / 4px 亚像素），不在组件里 |
| 正文中位字号 | **9.75px** | **13px** | 缩放到 1:1 的直接收益 |

另有两条可复算的指标：

- 触控目标落在 24~44px 区间（"过了 WCAG AA，未过 HIG 44"）的从 **8089 处** 降到 **661 处**（≈220 处/档）。
  这 220 处集中在密排控件：图例项（32~43 宽 × 44 高）、评分星 24×24、分段控件短档 24×24、
  列设置面板里的复选框 24×24。再往 44 推会把这些控件所在的整行/整列撑开 ——
  **取舍**：密排控件停在 WCAG 2.5.8 AA 的 24px，并用 `a11y-target` 注释登记理由；
  独立按钮（分页钮、行操作、工具栏、图标钮、OTP 格、下拉触发器）一律 44px。
- 桌面 1440 / 1920 逐页复测：文档级横向溢出 0、内容区溢出 0 —— D1 的代价只落在 <1536px 的窗口，大屏逐像素不变。

- 触控热区有单一令牌与单一来源，闸口卡住回退。
- 移动端从「没有回归保护」变成有：静态闸口（`check:responsive`）+ 真实浏览器窄屏断言（`tests/e2e/mobile-layout.spec.ts`）+ 跨内核配置（`playwright.responsive.config.ts`，Chromium + WebKit）。
  2026-11-26 双内核实跑 **152/152 全绿**；UA 取证确认 WebKit 确为
  `AppleWebKit/605.1.15 ... Version/26`，且 `pointer:coarse` / `hover:none` 命中、
  `--vcl-touch-target=44px`、汉堡钮 44×44 —— 不是被设备配置悄悄退回桌面的假绿。
- 浏览器支持面从「散落在 ADR-003 的一句备注」变成可执行配置。

**负**：

- **桌面 1024~1535px 的窗口内容变少一档**（scale 0.75→1）。这是 D1 明确接受的代价。
- `check:responsive` 是**新闸口**，首次接入会红（存量命中）—— 存量项分批修，未修完的以 `touch-exempt` / `responsive-exempt` 注明理由。
- esbuild 的 CSS 前缀补全覆盖面有限（不像 autoprefixer 那样全），个别前缀仍需手写。
- 容器查询的老浏览器降级仍在（ADR-003 已记的代价），本次未变。

## 复核触发条件

- 需要支持 Firefox < 121 或 Safari < 16 的宿主 → 矩阵要下调，届时 `:has()` 的 6 处用法与容器查询的 9 个组件族要重新评估（或加 `@supports` 回退）。
- 宿主反馈「1024~1535px 的窗口太挤」→ D1 的桌面代价坐实，需给出「桌面保 0.75、窄屏保 1」的分档方案（届时只需改 `--vcl-scale` 一行 + 一个断点）。
- 出现「触控热区 44px 在桌面密集工具栏里挤爆布局」的案例 → 把该类元素改为触屏专属放大写法（闸口已支持）。
- 引入 autoprefixer 的必要性被证实（esbuild 前缀覆盖不足）→ 需新开 ADR 并更新 ADR-001 的依赖口径。
