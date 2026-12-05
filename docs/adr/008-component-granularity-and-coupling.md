# ADR-008：组件颗粒度与耦合治理——按「职责边界 + 机械护栏」拆，不按「文件大小」拆

- 状态：已接受（2026-12-03）
- 决策人：维护者
- 关联：`scripts/check-constants.mjs`（行数止涨线）、`tests/unit/coupling-guard.spec.ts`（本轮新增）、
  `src/components/form-builder/renderer/richtext-toolbar-utils.ts`（本轮新增）、
  `docs/样式统一契约.md`（§6 组件级旋钮）、`docs/protected-files.md`（受保护面）

## 背景

样式统一化铺到 12 个域之后，组件库的**颗粒度**问题浮出水面：用户提出的原话是
「避免某个组件添加新功能导致紊乱出现异常和 BUG，所以稳定性和各个功能的耦合配合都要处理好」。

这句话拆成三件可判定的事：

1. **一个组件文件里塞了几类职责？** 职责混在一处，新增功能容易踩到别的职责。
2. **组件之间有没有隐式耦合？** 共享可变状态、样式穿透（`:deep`）、全局类名、事件契约过宽。
3. **以后怎么防止重新耦合？** 靠人记不住，必须有机器判据。

先量后判。下面每个数字都是 2026-12-03 实测（`wc -l` / 结构化扫描 / `scripts/check-constants.mjs` 输出）。

### 职责混合实测

| 热点 | 总行 | 逻辑 | 模板 | 逻辑占比 | 已外提 composable | 受保护 |
| --- | --- | --- | --- | --- | --- | --- |
| `data/DataTable.vue` | 2675 | 1547 | 414 | 58% | **17** | 是 |
| `form/Select.vue` | 997 | 695 | 199 | **70%** | 1 | 否 |
| `form-builder/FormBuilder.vue` | 683 | 468 | 191 | **69%** | 1 | 否 |
| `form-builder/FormCollect.vue` | 610 | 350 | 165 | 57% | **0** | 否 |
| `form-builder/FormRenderer.vue` | 671 | 326 | 316 | 49% | **0** | 否 |
| `form-builder/FormDesigner.vue` | 743 | 352 | 254 | 47% | 1 | 否 |
| `form-builder/designer/DesignerCanvas.vue` | 672 | 202 | 241 | 30% | 1 | 否 |
| `form-builder/designer/PropsPanel.vue` | 688 | 152 | 333 | 22% | 0 | 否 |
| `form-builder/renderer/RichtextToolbar.vue` | 492 | 111 | 275 | 23% | 0 | 否 |

读法：**模板占比高不是问题**（模板是声明式的、可读的）；**逻辑占比高且外提数为 0 才是信号**。
`DataTable` 已有 17 个 composable 外提（历次「第 N 刀」），是拆得最狠的；真正还没拆的是
`Select`（695 行逻辑只外提 1 个）、`FormBuilder`（468 行 / 1 个）、`FormCollect`（350 行 / 0 个）、
`FormRenderer`（326 行 / 0 个）。

### 样式耦合实测

| 指标 | 实测 | 判断 |
| --- | --- | --- |
| `:deep()` 穿透总数 | 41 处 / 6 个文件 | 其中 **40 处是穿透「元素名」**（给用户内容排版，富文本渲染占 32 处）—— 必要用法，不算耦合 |
| `:deep(.类名)` 穿透（**穿透组件内部结构**，真正的耦合味） | **1 处 / 1 个文件** | 2026-12-04 消解 17 处后剩 1 处：`form-target-collect-scoped.css` 1 处（穿 `Upload.vue` 的 `.card-wrap`）—— 拥有者是 ⛔ 保护文件，且目标位于**嵌套 Fragment** 内，普通选择器选不中。**它连「祖先覆盖 L4 旋钮」这条路也走不通**：Upload.vue 在 `.card-wrap` 自身声明了 `--vcl-upload-card-size`（`src/components/form/upload-scoped.css:9`），自定义属性「自身声明」赢过任何祖先声明（Chromium 实测：祖先普通覆盖与祖先 `!important` 覆盖均无效） |
| 全局生效的 CSS（JS 直接 `import '*.css'`，不受 Vue scoped 约束） | 4 个库内文件 | 全部已带专属前缀（`.dt-` / `.codecap-` / `.vcl-`） |
| 全局 CSS 里的裸通用类名（`.active` / `.disabled` …） | 0 处 | 没有「A 组件的样式误伤 B 组件」的历史债 |
| 全局 CSS 里未加前缀的历史类名 | 3 个（`.note-tooltip` / `.note-editor` / `.image-lightbox`） | **已消解**：前两个改名 `.dt-` 前缀、第三个是死规则已删；白名单已清空 |

结论先行：**CSS 侧的耦合历史上是被管住的**，真正的耦合在两处 —— 富文本渲染的 32 处 `:deep()`
穿透，以及上面几个「逻辑几百行、外提为 0」的组件。

## 决策

### 一、拆分的判据不是行数，是「职责边界」

行数只是**症状**。本轮不设「每个文件 ≤ N 行」这种粗暴规则，而是按下面的顺序判断一个组件该不该拆：

1. 文件里是否有**两类以上互不依赖的职责**（数据编排 / 交互状态机 / 布局 / 持久化 / 子组件编排）？
2. 拆出去的那部分能不能**独立存在**（不依赖组件的 `this`、props、注入的 ref）？
3. 拆完有没有被测试覆盖？没有覆盖的拆分，本轮不做。

### 二、只做「纯搬移」，不做「重写」

外提的标准动作是：把**无状态、无副作用**的纯函数/常量搬到同目录 `.ts`，原文件 import 回来。
函数体、模板、对外 API 一律不动。这样拆分的风险面只有「搬错了」，且能被类型检查与既有单测当场抓住。

### 三、护栏用棘轮（只许降不许涨），并且必须能红

本轮新增 `tests/unit/coupling-guard.spec.ts`，四道判据各带反向对照：

- **`:deep()` 穿透棘轮**：分两种口径分别棘轮 ——
  · `:deep(.类名)`（**穿透组件内部结构**）才是危险面：父组件开始依赖子组件的内部类名，
    子组件改结构就会悄悄打断父组件。当前 1 处 / 1 文件，逐文件棘轮。
  · `:deep(元素名)`（给用户内容排版，如富文本正文的 h1/p/table）属必要用法，只做总量棘轮。
- **全局 CSS 类名前缀**：被 JS 直接 import 的 CSS 必须全部登记，且其类选择器必须带本文件专属前缀；
  新增全局样式未登记即红。理由：全局 CSS 里的裸类名是跨组件误伤的入口。
- **同名函数分叉**：全库有 **39 处**「跨文件同名函数」。其中大部分是各组件自己的事件处理器
  （`close` / `toggle` / `onKeydown` …），同名不同实现是正常的；但有一类特别危险 ——
  **看起来是通用工具**的名字（`formatValue` / `keyOf` / `posToValue` / `validate` …），
  它们长得就像「同一件事写了两遍」，将来有人「顺手合并一下」就会静默改掉一边的语义。
  实测例子：`formatValue` 在 FormCollect（空值显示 `-`）与 FormRenderer（空值显示 i18n 空文案）里
  同名不同义；`keyOf` 在 ChartLegend（返回字符串）与 SegmentedControl（返回原始值）里同名不同义。
  判据只锁这 8 个「通用形状」的名字，不做全量扫描 —— 全量会把正常的 `close` / `toggle` 卷进来，
  变成噪声后被绕过。
- **已消解的分歧不得复活**：`formatValue` 这类已拆成语义明确的具名函数的名字，若再次同时出现在
  多个文件即判红。
- **悬空令牌**：`var(--没声明的名字)` 在浏览器里**不报错**，只是让那条声明静默失效 ——
  「加了新功能 → 变量拼错 → 样式不生效」，肉眼与类型检查都发现不了。判据要求每个
  `var(--vcl-*)` 必须是①全局令牌（tokens.css / type-scale.css）②本文件声明的 L4 旋钮
  ③带兜底值的可选覆盖写法（`var(--x, 50%)`）。本轮实测悬空 0 处。

「反向对照」是硬要求：每道判据必须能用一份合成违规输入证明它会红，否则闸口可能永远绿。

### 四、行数止涨线收紧到「实测峰值 × 5%」

原止涨线普遍留 15%~22% 余量（`form` 域甚至允许从 996 涨到 1140），等于默许单体继续膨胀。
本轮把 14 个域的止涨线压到实测峰值的 5%（`data` 域保持 2760 不变 —— 它已低于 5% 上限，
再压会误伤；`_internal` 域有意不收紧 —— 它的峰值是 i18n 语言包分片，随词条自然增长，
收紧成 5% 会误伤日常加文案）。

### 五、受保护文件只出方案，不自动改

`DataTable.vue` / `Input.vue` / `Upload.vue` / `CameraCapture.vue` / `DataTableColumnSettings.vue`
受 `docs/protected-files.md` 约束，拆分必须先经人工确认与 ADR。本轮对它们只做审计与路线图，
不改代码。

## 后果

**正**：

- 新增功能时，「能不能放进这个文件」有了客观答案：职责不同就外提，外提要有测试覆盖。
- `:deep()` 与全局类名两条耦合入口被棘轮锁住，越往后越难重新耦合。
- 行数止涨线收紧到 5%：下一个要往 `Select.vue` 加 60 行的人会先撞线，然后被迫拆，而不是继续堆。

**负 / 代价**：

- 5% 余量偏紧：正常加功能会频繁撞线，止涨线需要人工抬（抬线必须带新实测值，见 `check-constants` 的注释约定）。
- 本轮只落了 1 处外提（富文本工具条），因为其余热点的「可外提项」经复核后**多数不满足纯搬移条件**
  （依赖组件内的 `ref`/`props`/注入状态）。这是刻意的：宁可少拆，也不拆出不稳定的中间层。
- 富文本渲染 32 处 `:deep()` 穿透是**已存在的**最大耦合源，本轮只棘轮住、没有根治
  （根治要改渲染器的 DOM 契约，属于行为改动，另立 ADR）。

## 已落地清单

### 2026-12-03

| 项 | 内容 |
| --- | --- |
| 新增文件 | `src/components/form-builder/renderer/richtext-toolbar-utils.ts`（7 个纯常量/纯函数外提）<br>`src/components/form-builder/_internal/format-value.ts`（`formatRecordValue` / `formatFieldValue` 两个口径） |
| 新增测试 | `tests/unit/coupling-guard.spec.ts`（13 条：6 道判据 + 6 条反向对照 + 1 条「已消解分歧不得复活」） |
| 止涨线收紧 | 14 个域压到实测峰值 ×5%（`data` 不变、`_internal` 有意不收紧） |
| 清单同步 | `scripts/mutation-audit.manifest.json` 的 `wc-line-ratchet-loose` 变异点跟到新行 |

### 2026-12-04（穿透消解）

`:deep(.类名)` 从 **18 处 / 7 文件** 降到 **1 处 / 1 文件**。判据是「**样式跟着元素所有权走**」——
谁渲染这个元素，样式就在谁那里声明；父组件不再穿透子组件的内部结构。

| 改动 | 内容 | 依据 |
| --- | --- | --- |
| `chart-table-scoped.css`：`.chart-canvas-area` 穿透消解 | 删掉 2 条 `:deep(.chart-canvas-area) { min-height: 0 }`，改为在 `.ct-body.has-table .ct-chart > * > *` 与 `.ct-body.vertical .ct-chart > * > *` 上设 `--vcl-chart-canvas-min-h: 0` | **关键**：Chart.vue 在 `.chart-canvas-area` **自身**声明了该旋钮（`Chart.vue:415`），自定义属性「元素自身声明」赢过任何祖先声明 → 祖先覆盖**覆盖不到**。所以必须把旋钮声明落到**消费元素自己身上**：`.ct-chart > *`（Chart 的根 `.chart-root`）`> *`（`.chart-canvas-area`）。**特异性实测**：ChartTable 规则 (0,4,0) > Chart.vue 的 `.chart-canvas-area[data-v-chart]` (0,2,0) → 无论 CSS 加载顺序都赢。**命中面**：`.chart-root` 的直接子元素只有 `BaseChart`（带 `class="chart-canvas-area"`）与 `ChartLegend`（不消费该旋钮，无影响） |
| `form-target-collect-scoped.css`：`.card-label` 穿透消解 | 删掉 `:deep(.card-label)` 两条规则，改为在 `.ftc-td-upload` 上覆盖 L3 令牌 `--vcl-text-subtitle-size: var(--vcl-font-10)` / `--vcl-text-subtitle-line: var(--vcl-leading-snug)` | `.card-label` 吃的是**继承来的** L3 令牌（`src/components/form/upload-scoped.css:56-57`），祖先覆盖即生效，不必穿内部类名。**等价性**：原穿透写的是 `font-size: var(--vcl-font-10)`（=10px）+ `line-height: var(--vcl-leading-snug)`（=1.4），覆盖后渲染出 `font-size:10px / line-height:14px` —— Chromium 真挂载实测。**误伤面实测**：`FormTargetCollect.vue:498` 写死 `variant="card"`，该格里只渲染 card 变体，`.upload-hint`/`.upload-limit`/`.upload-file-name`/`.upload-file-meta`（吃同一令牌的 4 个元素）**不在 DOM 里** → 连带变化为 0。⚠ 这是「当前恰好成立」而非「结构上保证」：将来若改渲染 default 变体，会被连带变小，那时应由拥有者新增专用 L4 旋钮 |
| `FormBuilder.css` → `FieldList.vue` | 5 条 `.fb-field` 规则搬进 `FieldList.vue` 自己的 `<style scoped>` | 实测 `.fb-field` 只带 FieldList 的 scope id（`data-v-f8d28314`），**不带**父级的 —— FieldList 是多根片段，不继承父 scope id，父级 scoped 本就选不中它。**机理**：旧规则 `.fb-fields :deep(.fb-field)` 编译后是 `.fb-fields[data-v-父] .fb-field`，靠的是「容器带父 scope id + 后代不限」；搬过来后是 `.fb-fields .fb-field[data-v-FieldList]`，挂 scope id 的对象从「容器」换成「.fb-field 自身」，命中集合与层叠结果不变 |
| `data-table-scoped.css` → `DataTableBatchDialog.vue` | 4 条 `.dt-note-editor-*` 规则搬进弹层组件自己的 `<style scoped>` | 实测弹层内部元素全带自己的 scope id（`data-v-ba521594`）；且 Teleport 到 body **不影响** scoped（元素上仍带 scope id） |
| `designer-canvas.css` 删 3 条 | `.ldc-card-body :deep(.input-field)` / `(:deep(.fb-renderer) > *)` / `(:deep(.fb-title))` | 该文件由 `FormDesigner.vue` 的 `<style src>` 引入，**没有 scoped**；Vue 编译非 scoped CSS 时 `:deep()` 原样保留，浏览器不认这个伪类 → **选择器非法，从未生效**。其中 2 条的规则体还是空的（只有注释）—— 即「空规则」+「选择器非法」双重无效，另 1 条（`.fb-title`）有实际声明但选择器非法。**三条都没产生过视觉效果**，属长期潜伏的无效代码（不是本次改动引入） |
| `SavedFormsDrawer.css` 删 1 条 | `.ld-forms-table :deep(.dt-wrap)` + 随之无人引用的 `--vcl-forms-table-radius` 旋钮 | 全库搜索 `.dt-wrap` 与 `--vcl-forms-table-radius` **均为 0 处**（模板、样式、测试、文档全无）→ 死规则 + 死旋钮 |
| `AmapWidget.vue` | `.amap-widget :deep(.el-vue-amap-container)` → `.amap-widget > *` | 第三方 `ElAmap` 的根元素带 `class="el-vue-amap-container"`，是本组件模板里唯一的子组件 → `> *` 命中的就是它；特异性 (0,2,0) 仍高于第三方的 (0,1,0)，压得住 |
| `data-table-scoped.css` 修死规则 | `.note-editor :deep(.dt-note-editor-title)` 的祖先类漏改（改名 `.note-editor` → `.dt-note-editor` 时只改了被穿透的一半），改成 `.dt-note-editor .dt-note-editor-title` | 这条**不是**死代码，是**真 bug**：弹窗里的 select/input 一直退化成浏览器默认控件、13.33px 字号触发 iOS 放大 |

**护栏同步**：`DEEP_CLASS_BASELINE` 改为实测值（1 文件共 1 处）；新增 `KNOWN_UNFIXABLE_DEEP` 白名单
（逐条写明「谁拥有 / 为什么改不动」）+ 「白名单条目不得消失」断言——拥有者的 DOM 契约一变，
这条记录就必须同步清理，不会变成没人注意的死记录。详见 `tests/unit/coupling-guard.spec.ts`。
消解 `.card-label` 时同步从白名单删掉该条目，并把 `.card-wrap` 的理由补成「选择器层 + 旋钮层」
两重原因（后者是本轮实测新发现：旋钮由元素自身声明，祖先覆盖覆盖不到）。

### 2026-12-05（旋钮化替代穿透的独立复核）

复核员用**两套真实构建**（当前 HEAD vs `HEAD~1`，各自 `git worktree` + 构建 demo）
跑 Playwright 遍历 **11 个布局场景**，逐像素对照 `computed min-height` 与
`getBoundingClientRect().height`：

| 场景 | 新 | 旧 | 判定 |
| --- | --- | --- | --- |
| 并排（容器 > 640） | 81px（= 120px × 0.675 scale） | 81px | 同 ✓ |
| 纵向堆叠（JS vertical） | 0px | 0px | 同 ✓ |
| 强制 `.vertical` | 0px | 0px | 同 ✓ |
| 表格关掉 | 81px | 81px | 同 ✓ |
| 容器 641（刚不命中 `@container`） | 81px | 81px | 同 ✓ |
| 容器 640（刚命中 `@container`） | 0px | 0px | 同 ✓ |
| 容器 500 + 表格开 / 关 | 0px / 81px | 0px / 81px | 同 ✓ |
| 表格重开 + 容器 1000 | 81px | 81px | 同 ✓ |
| 初始态（容器 597） | 0px | 0px | 同 ✓ |

**11/11 完全相同，差异场景数 0** —— 并排时 120px 保底确实保留，没被旋钮覆盖误伤。

但复核抓出 **4 个问题**（主改动行为正确，问题都在「未来条件」与护栏缺口上）：

1. **🔴 宿主 `!important` 覆盖旋钮时，新旧行为相反**。
   `--vcl-chart-canvas-min-h` 是 `theming.md` 列出的**公开可覆盖**旋钮，宿主写
   `.chart-canvas-area { --vcl-chart-canvas-min-h: 250px !important }` 就能把保底塞回堆叠态，
   让当初要修的「画布顶进表格区」问题复现。实测（Chromium）：加 `!important` 前
   宿主覆盖后 min-height 变 250px（契约被破），旧实现则始终是 0px。
   **修法**：ChartTable 的旋钮声明加 `!important` —— 这是**布局硬约束**，不是可选样式；
   并在 `theming.md` 注明该旋钮在 ChartTable 堆叠态下不可覆盖。
   **护栏**：`chart-table.spec.ts` 新增一条断言「旋钮覆盖必须带 `!important`」。

2. **🔴 DOM 深度硬编码，`Chart.vue` 内部结构调整会静默失配**。
   旧写法 `:deep(.chart-canvas-area)` 是**后代选择器**，对 DOM 深度不敏感；
   新写法 `.ct-chart > * > *` 把「画布恰好是 `.chart-root` 的孙元素」这个**当前事实**
   固化进了选择器。实测：给 `Chart.vue` 多包一层 div 后，堆叠态的 120px 归零**静默失效**
   （不报错、没测试失败、布局悄悄坏掉）。
   **这是「消解穿透」换来了「新的隐性耦合」** —— 原来是对内部类名的显式依赖，
   现在是对 DOM 深度的事实依赖，**而且没有任何护栏能发现它**。
   **修法**：新增 `tests/unit/chart-table-dom-depth.spec.ts` —— 真挂载一次 Chart，
   断言 `.chart-canvas-area` 仍是 `.chart-root` 的直接子元素、且图例不消费该旋钮。
   **这条护栏已实证有效**：给 `Chart.vue` 注入额外层后立刻判红。

3. **🟡 同一 commit 混入了另一个组的改动**（Chart 组与 Upload 组共用一次护栏同步）。
   产品代码两组可拆、护栏文件拆不开 —— 已在提交信息里写明分组边界。

4. **🟡 `DEEP_CLASS_BASELINE` 没有「基线不得高于实测」的过期检查** ——
   上一轮只给 `DEEP_BASELINE` 补了，漏了类名这一张表。
   **修法**：补上（`findStaleBaseline` 同源判据，独立复核抓出来的缺口）。

> **教训**：消解穿透时不能只看「当前行为是否一致」——还要问「**契约在什么条件下会变**」。
> 旧实现依赖「内部类名」，新实现依赖「DOM 深度」+「旋钮可覆盖性」，
> 两个新依赖都比旧依赖更隐蔽：一个静默失配、一个被文档鼓励的用法就能打破。

### 2026-12-05（工具链侧的连带发现）

复核与闸口交互时连带发现几个**工具链**问题，都已修：

1. **闸口假设了「端口是空的」，而环境会变**（第三轮加固，最隐蔽的一类）。
   三个闸口都自己起 dev server / 静态服务，都**写死了端口**，也都假设「这个端口没人占」：

   | 闸口 | 端口 | 症状 | 真实原因 |
   | --- | --- | --- | --- |
   | `check-rtl-semantics` | 3722 | 报「dev server 未就绪」，等满 60 秒 | vite 在端口被占时会**自动退到下一个端口**（3725），但脚本只探写死的 3722 |
   | `check-rtl` | 3721 | 同上（且更糟：会**复用**端口上碰巧有的服务） | 同上 |
   | `test:e2e`（产物形态） | 3722 | `EADDRINUSE`，webServer 起不来 | `serve-demo-dist.mjs` 用 Node http server，**没有端口退让**，直接崩 |

   触发条件真实发生过：本机 3722/3723/3724 上有手动起的 `vite preview --outDir dist-demo` 僵尸，
   质量链第 55、56 步连续踩中。

   **更隐蔽的一层**：Playwright 的 webServer 会先探 `url` 是否 200，200 就**复用**。
   而 `vite preview` 同样返回 200 —— 于是 Playwright 会拿**服务旧产物**的 preview
   当成自己的 server，**e2e 测的根本不是刚构建出来的 `dist-demo`**，
   测绿了也不知道测的是哪一版。这比崩掉更糟：崩掉至少会报错。

   **修法**（三层）：
   - ① 起服务的一方**报清楚**：端口被占时给出可操作提示（怎么查、怎么换端口）；
   - ② **身份标记**：`serve-demo-dist.mjs` 提供 `/__serve-demo-dist`，
     复用方据此确认「这个服务确实是本脚本起的」，而不是别人的 preview；
   - ③ **端口退让**：探测到端口被占就自动换一个空闲端口，并把「换了」说清楚；
     vite 那边则改成**读 vite 自己打印的实际端口**（输出带 ANSI 颜色码，必须先剥掉再匹配）。

   端口占用必须用 **socket 直连**判断，不能用 HTTP 请求 ——
   本机那个半死的 `vite preview` 僵尸**socket 还在监听、HTTP 层已不响应**
   （fetch 报 `UND_ERR_SOCKET`），用 HTTP 探会把它判成「端口空闲」→ 撞 EADDRINUSE。

   **还有一条更隐蔽的**：剥 ANSI 颜色码的正则必须包含 **ESC 字符**（`\x1b`）。
   vite 的输出真实字节是 `\x1b[32;1mLocal\x1b[22m:   \x1b[36mhttp://127.0.0.1:\x1b[1m3725\x1b[22m/`，
   只写 `/\[[0-9;]*m/g` 会吃掉 `[32m` 却**留下前面的 ESC** →
   剥完变成「ESC + Local:」→ 正则匹配不到 → **探不出实际端口**。
   （eslint 的 `no-control-regex` 不允许字面量写 ESC，所以要用
   `new RegExp(\`${String.fromCharCode(27)}\\[[0-9;]*m\`, 'g')` 动态构造。）

   这条实测踩到时最难受的地方是：**端口空着的时候这条代码路径根本不触发** ——
   我先手动跑了一次「通过」就以为修好了，直到端口真被占才暴露。
   *教训*：**手动跑一次通过 ≠ 这条路径被验证过**。
   条件性代码（只在异常分支才走）必须**造出那个条件**再验。

   *教训*：闸口的环境假设（端口空闲、服务形态正确）也是契约的一部分。
   「端口没人占」这种假设在干净 CI 上永远成立，在**长期用同一台机器开发**时会失效 ——
   而失效的方式既可能是**崩**（好），也可能是**测错对象**（坏）。

2. **「配置加载」不是纯函数 —— 有副作用的探测放在配置里会自相矛盾**（同轮踩到）。
   修端口退让时，我把探测写在 `playwright.demo.config.ts` 的**顶层 await** 里。
   结果 e2e 跑出 **109 passed / 104 failed**，失败全是 `ERR_CONNECTION_REFUSED`。

   原因：Playwright 会**多次加载**配置（主进程 + 每个 worker 各一次）。
   每次加载都重新扫一遍端口：第一遍扫出 3725（此时还空着），webServer 就在 3725 起了服务；
   第二遍（worker 进程里）再扫，3725 已被**自己起的服务**占着 → 扫出 3726 →
   worker 拿 3726 去连，webServer 却在 3725 → 集体连不上。

   修法：**探测只在真正的入口做一次**（`scripts/e2e-prod.mjs`），
   结果通过环境变量 `E2E_DEMO_PORT` 传给配置；配置**只读不算** →
   所有进程（主进程、worker、webServer 命令）看到的端口一致。

   *教训*：配置模块被加载多次是常态。凡是「加载时会改变外部状态」的逻辑
   （探测、起服务、分配端口、写文件），都不能放在配置里 ——
   要放在**只跑一次**的入口，并把结果用环境变量/参数传递下去。
   这条比「端口被占」更深一层：端口被占是**环境**问题，配置有副作用是**结构**问题。

3. **闸口把注释里的「用法示例」当成了真声明**。
   `check:css-scale` 的尺寸扫描在**未剥注释**的文本上跑，
   于是注释里写 `` `.x { --vcl-chart-canvas-min-h: 250px !important }`` 这种「别这么写」的示例，
   会被报成「尺寸没走缩放体系」。
   实际代价不是多报一次，而是**逼着人不敢在注释里写示例** ——
   重要背景只能删掉或塞进别处。
   **修法**：`scanDeclarations` 跳过落在注释区间内的匹配。
   注意不能简单地「先剥注释再扫」——`hasA11yTargetMark` 依赖声明在**原文**里的位置，
   剥完位置就错位了。所以标区间、按原文索引跳过。
   配套：fixture + 自测用例 + 变异点（去掉跳过逻辑 → 判红，已实证）。

4. **变异审计被中断会留下被改坏的工作树**。
   `mutation-control.mjs` 变异期间会**真的改源码**（如把 `value < 0 && cents > 0`
   改成 `value < 0`），跑完命令再还原。若进程在还原前被杀，工作树就留着那个
   「看起来完全合理的 bug」——代码能编译、测试只差一条，
   下一轮 `check:mutation-audit` 会报「清单漂移」，**排查方向被完全带偏**
   （2026-12-05 实测踩到：以为清单过期，实际是工作树被改坏了）。
   **修法**：
   - 变异期间把「目标文件 / 备份路径 / 原始哈希」登记到 `%TMP%/vcl-mutation-ledger.json`，
     **下一次任何一次运行**先扫登记表自愈还原；
   - `finally` 保证异常路径也还原；
   - 信号 handler 只在 POSIX 平台有效 ——
     **Windows 上 `SIGTERM` 不可捕获**（Node 直接以 143 退出，handler 从不运行，实测确认），
     所以真正兜底的是「登记 + 下次运行自愈」。
   配套：自测文件 `tests/unit/mutation-control-restore.spec.ts`（4 条）+ 变异点
   （去掉自愈 → 判红，已实证）。

5. **登记表自愈本身会在并发下弄坏工作树**（第二轮加固，2026-12-05）。
   上面那条「登记 + 下次运行自愈」修的是「进程被杀 → 工作树脏」，
   但**自愈机制本身**有 5 个真缺陷，每一个都能把工作树弄得更脏：

   | 缺陷 | 后果 | 修法 |
   | --- | --- | --- |
   | 自愈不判断「主人是否还活着」 | 并发运行时**偷走活进程正在做的变异**并提前还原 → 那个进程随后拿**未变异**的源码跑测试 → 负向对照变成假绿 | 登记里记 `pid` + 心跳时间戳，两个都有效才算活着 |
   | 自愈结尾无条件写空表 | 把**别人**正在用的登记、以及「有人手工改过、只报告不覆盖」那条**连同备份路径**一起抹掉 → 那个文件再也还原不了 | 只写剩下的，没还原的登记保留 |
   | 登记表读-改-写无锁 | 并发丢条目，登记凭空消失 | 加锁（owner.json 即锁，用 `flag:'wx'` 独占创建） |
   | `rename` 到被占用的目标会失败 | Windows 上并发写时有一个进程直接死在 `binding.rename` 上，那条登记凭空消失 | 写入重试；到顶必须**报错**而不是假装成功 |
   | 释放锁时递归删整个锁目录 | 会误删**别人**的 `owner.json` → 别人正在持有的锁变成无主 → 第三个进程直接进来 | 锁模型改成「owner.json 即锁」，释放只删自己那份且先校验主人 |

   配套：`scripts/mutation-ledger.mjs`（登记表实现从 `mutation-control.mjs` 抽出，
   便于单测直接调用）+ `tests/unit/mutation-ledger-lock.spec.ts`（6 条）+
   `tests/unit/mutation-control-restore.spec.ts`（7 条）+ 6 个变异点
   （去掉任一保护 → 对应用例判红，7/7 已实证）。

   **实测记录**（都是这一轮真实踩到的，不是推演）：
   - Windows 上 `SIGTERM` **不可捕获** —— Node 直接以 143 退出，handler 从不运行；
   - `process.kill(pid, 0)` 在 Windows 上是**纯存在性检查**（不会误杀进程），
     可以用来判断「登记的变异还有没有主人活着」；
   - `mkdirSync` 是原子的，但**「目录即锁」有删除竞态** → 改用独占创建文件当锁；
   - `renameSync` 覆盖已存在目标在 Windows 上**不总是成功**（目标被别的进程持有句柄时抛 EPERM/EBUSY）。

6. **修「主人是否还活着」的判据时，又引入了两个新缺陷**（第三轮加固，2026-12-05）。
   起因：快链（pre-commit 跑）里「被杀后自愈」那条用例**偶发红**，而单跑不复现。
   查下去发现判据本身有洞：

   | 缺陷 | 后果 | 修法 |
   | --- | --- | --- |
   | 判活只看「pid 还在不在」 | 进程被杀后到**真正退出**之间 pid 仍存在（Windows 实测约 100ms 延迟）→ 判成「活着」→ 自愈跳过 → 脏树留着。而那次被杀恰恰发生在「进程最可能马上死」的时刻 | **心跳是主判据**，pid 只是辅助：心跳一旧就是失联 |
   | 缩短心跳窗口后，心跳刷新与登记写入**抢同一把锁** | 锁被别人占着时心跳刷不上 → 心跳看起来旧了 → 登记被误判为死亡并**清掉** → 那条变异再也还原不了。实测：8 进程并发登记只剩 **7** 条 | 心跳走**独立的 per-file 文件**，刷新**不拿锁**（登记里留 `beatFile` 路径 + 内嵌 beat 兜底） |

   配套：`mutation-ledger-lock.spec.ts` 增 2 条（心跳旧了必须判死 / 锁被占时刷新心跳必须不阻塞），
   变异点增 1 条（把心跳改回写登记表 → 判红，已实证）。

   *教训*：**修复机制的修复也会引入新缺陷**，而且往往在原缺陷的现场暴露。
   这轮的时间线是：修「偷走活进程的变异」→ 缩短心跳窗口 → 「丢登记」冒出来 →
   改成独立心跳文件 → 才真正收敛。
   *推论*：给兜底机制改判据时，不能只验证「原来那个 bug 好了」，
   还要**重跑该机制的全部用例** —— 这里的并发用例就是在那一步被打破的。

7. **🔴 锁本身修不好 —— 最终解法是「删掉锁」**（第四轮加固，本轮最重要的一次转向）。
   上面那条「登记表读-改-写要加锁」在 Windows 上修起来越修越复杂：
   单文件 + 锁的方案，实测 **40 轮里 40 轮都丢条目**（8 条只剩 4~7 条）。
   一路踩到的锁竞态（全部实测复现，不是推演）：

   | # | 竞态 | 后果 |
   | --- | --- | --- |
   | ① | owner 文件名带 pid | 每个进程创建自己的文件 → **各自都成功** → 锁彻底失效 |
   | ② | owner 内容非原子写 | 别的进程读到半截 → 误判「主人不明」→ 接管 → 两个进程同时写 |
   | ③ | 「检查归属」与「删除」之间无法原子化 | 释放方在「读到自己 pid」与「删」之间，另一个进程恰好接管 → **删掉了别人的 owner** → 那个进程的临界区形同无锁 → 第三个进程进来 |
   | ④ | 接管方删除时可能删掉刚建好的新主人 | 同③，发生在接管路径上 |

   每一修一个，就冒出另一个 —— 因为**「读-改-写共享文件」这件事本身就需要一个无缺陷的文件锁**，
   而跨进程文件锁在 Windows 上有这些无法根除的中间态。

   **最终解法：改成追加式，把共享状态消掉。**
   · 登记 = 写一个**独立文件**（名字含目标路径 hash）→ 不碰别人的条目
   · 自愈 = 扫目录逐条处理 → 不需要互斥
   · 清除 = 删一个文件 → 删的是自己那一条
   · 心跳 = 自己的独立文件 → 刷新不碰任何共享状态
   · 唯一的并发点：同一目标被两个进程登记 → 文件名相同 → 独占创建（`flag:'wx'`）保证只有一个成功

   **没有共享状态，就没有锁的必要** —— 那 4 个竞态从根上消失，不是被绕开。
   实证：压力测试 40 轮**全绿**（旧实现 40/40 必败）。

   *教训*：当一个并发问题的修复方案连续引入新缺陷时，
   要退一步问「**这个共享状态是必要的吗**」——
   而不是继续给锁打补丁。**消除共享比修锁更可靠。**
   这是本轮最值钱的一条：前面几轮都在「怎么让锁更对」，
   最后一轮才发现「**锁本来就不该存在**」。

> **教训**：闸口本身也是被审对象。判据「该报的报」不够，还要问「**会不会误报**」——
> 一个误报率高的闸口，最终会被绕开或被无视，那时它连「假绿」都不如。

8. **🔴 演示用的「坏 URL」依赖网络 → 整链第 56 步随机红**（同轮踩到两次）。
   `demo-images.ts` 的 `demoBrokenUrl` 原本是 `https://invalid.example.com/broken.jpg`，
   注释写着「example.com 是 IANA 保留域名，永不解析」—— **这个假设是错的**：
   `example.com` 有真实 IP，会被正常解析；本机还有代理软件把 DNS 劫持到
   fake-IP 段（实测解析到 `198.18.0.x`），于是请求**真的走了网络** →
   失败形态随网络/代理状态变化（`ERR_CONNECTION_CLOSED` / `ERR_NAME_NOT_RESOLVED`…），
   而 site-audit 的豁免是**按错误码**匹配的 → 整链随机红。
   实测：第 56 步先后以两种不同错误码各红一次。

   两处一起修：
   - **URL 改成确定失败的**： `http://127.0.0.1:1/broken.jpg` ——
     本地 TCP 立即 RST，不出网、不依赖代理/网络（实测 309ms 返回，域名版要 3 秒）；
   - **豁免按页 + 按 URL 点名**（不按错误码）：`image: [/requestfailed.*broken\.jpg/]`。
     点名 URL 而非整页放行 → 同页若请求了**别的**坏地址，仍判红。

   *教训*：**闸口里任何依赖外部网络的「预期失败」，都是随机红的来源**。
   要么把它变成**确定失败**（本地地址），要么让豁免不依赖环境相关的错误码。
   注释里的环境假设（「某域名永不解析」）也要验 —— 本例的注释**自己就是错的**。

9. **🔴 登记表的落点没做绝对化 → 相对路径把登记目录留在仓库根**（提交前清残留时才发现）。
   `mutation-ledger.mjs` 的 `ledgerDir()` 原本是 `` `${ledgerPath}.d` `` ——
   路径是**相对名**时（如 `--ledger register`），目录就落在**当前工作目录**下。
   跑测试时 cwd 是仓库根 → 仓库根凭空多出一个 `register.d/`：
   实测 8 条登记，其中 7 条的 pid 已死、备份文件已被删 —— 纯僵尸，
   但它污染 `git status`，还让人以为「有活人在跑变异」。

   修法：**绝对化做在 `ledgerDir()` 里**（`resolve(ledgerPath)`），
   不靠调用方自觉 —— 靠自觉的约定迟早会有人忘，这一处就是这么漏出来的。
   配套：新增 1 条用例断言「相对名生成的登记目录必须是绝对路径且在调用方基准目录下」，
   并配 1 个变异点 `mutation-ledger-append-abs-path`（去掉 `resolve()` → 该用例判红，
   **已实证**：1 failed / 6 passed，红的正是新增那条）。

   *教训*：**「路径归谁管」要写在实现里，不能写在约定里**。
   一个工具函数接路径参数，就该自己保证落点可预期；把这件事推给调用方，
   等于把「会不会污染仓库」这件事交给运气。
>
> **第二条教训**：「兜底机制」本身也要审。**修复机制和被修的东西一样会出错**，
> 而且错起来更隐蔽 —— 自愈把活进程的变异偷走、把备份路径抹掉，
> 造成的破坏比「工作树脏」更难查。给兜底机制写用例，和给业务逻辑写用例同等重要。

**独立复核抓出的两个真问题**（施工方自己没发现，由三个独立复核员实测发现）：

1. **护栏的「基线过期」回退缺口**。棘轮判据是 `now > was` 判红，基线 5 / 实测 0 时，
   有人重新加回 **5** 处 `:deep()` **不报红**（加到第 6 处才报）—— 恰好把「重新引入」放过了。
   修法：`DEEP_BASELINE` 改为实测值（两个文件条目删掉，未登记默认 0），并**新增一条判据**：
   基线高于实测值即判红（`findStaleBaseline` + 反向对照）。这条判据本身已实证：
   把基线改回 5 → 立刻报「基线 5 > 实测 0」。
   *教训*：新增「白名单条目不得消失」的机制，却没把同一原则应用到基线值本身 ——
   **新增机制时要问「同类的问题还有没有别的出口」**。

2. **穿透原因的表述写歪了**（结论对，理由错）。原写「`.card-wrap` 在多根片段里，
   片段根拿不到父 scope id」。实测三条对照：
   | 子组件根形状 | 根元素是否带父 scope id |
   | --- | --- |
   | 真·多根片段（两个并列根） | 否 |
   | 扁平三元链（v-if/v-else，每分支单根） | **是** |
   | 嵌套 Fragment（分支内多根） | 否 |
   `Upload.vue` 属于第三种：编译产物是
   `_Fragment[ _error?div : (card? _Fragment[...div.card-wrap...] : div.upload-wrap) ]`，
   内层 Fragment 不是组件的 `subTree` 根，`setScopeId` 的 `vnode === subTree` 判定不成立。
   *教训*：**理由写歪比结论写错更危险** —— 照错误理由去改别的组件会改错。
   已在护栏白名单、TD-144、ADR 与 `style-scope-ownership.spec.ts` 全部改正，
   并把「扁平三元链 vs 嵌套 Fragment」的区分补成机器判据。

## 路线图（按「收益 × 风险」排序，需人工确认后逐条做）

| # | 目标 | 切点 | 风险 | 备注 |
| --- | --- | --- | --- | --- |
| 0 | `formatValue` 同名不同义（**已消解**） | 拆成 `formatRecordValue` / `formatFieldValue` | 低 | 2026-12-03 已落地，第四道护栏锁住不复活 |
| 1 | 1 处 `:deep(.类名)` 穿透组件内部结构（2026-12-04 从 18 处消解到 1 处） | 逐个改为「子组件自己暴露 BEM 级类名 + 父组件只引公共类」；富文本那 32 处 `:deep(h1)` 属内容排版，**不在此列** | 中高（改 DOM 契约） | 剩下这 1 处的拥有者 `Upload.vue` 是 ⛔ 保护文件，且目标位于**嵌套 Fragment** 内，普通选择器选不中 —— 要解掉须先解冻拥有者或让拥有者暴露公开类名，属改 DOM 契约，另立 ADR。它还多卡一道：旋钮 `--vcl-upload-card-size` 由 `.card-wrap` **自身**声明（`src/components/form/upload-scoped.css:9`），祖先覆盖覆盖不到（实测普通覆盖与 `!important` 覆盖均无效）—— 除非拥有者改为不在自身声明 |
| 2 | `Select.vue` 695 行逻辑 | **本轮复核后不拆**：剩下的 combobox 块同时依赖 open / comboText / highlightIdx / triggerRef / floatingRef / blurTimer 等 **15 个共享状态**，抽成 composable 只是把复杂度搬进参数表（与 ADR-004 里 `FormBuilder` 提交链同一判断）。已被 `useSelectFiltering` / `useSelectKeyboard` 收走的部分不再动 | — | 待有覆盖面板状态机的单测后再议 |
| 3 | `FormBuilder.vue` 468 行逻辑 | 提交链 `handleSubmit` 是自然切点（历史上评估过：17 个外部依赖，下沉会把复杂度搬到参数列表） | 中 | 需设计参数对象 |
| 4 | `FormCollect.vue` / `FormRenderer.vue` 逻辑 300+ 且外提为 0 | 先补纯函数外提，再谈结构拆分 | 低 | 非受保护 |
| 5 | `DataTable.vue` 1547 行逻辑 | 已外提 17 个 composable，剩的是编排层；建议继续按「一段交互一块」外提 | 中 | **受保护**，需人工确认 |
| 6 | 全局 CSS 三个历史类名 | **已消解**：`.note-tooltip` / `.note-editor` 改名 `.dt-` 前缀（模板 + scoped 样式 + 全屏选择器串同步更新）；`.image-lightbox` 是死规则，已删 | 低 | 2026-12-03 已落地，白名单清空 |

## 复核方式

```bash
node node_modules/vitest/vitest.mjs run tests/unit/coupling-guard.spec.ts   # 两道护栏
node scripts/check-constants.mjs                                          # 行数止涨线
node scripts/quality-check.mjs                                           # 整链（56 步）
```

护栏的判据源码与反向对照都在 `tests/unit/coupling-guard.spec.ts` 里，改判据时必须同时更新反向对照，
否则等于把闸口改成永远绿。

**白名单的维护口径**：
- `DEEP_BASELINE`：只在确有必要时上调，且要在提交里说明穿透的是哪个子组件的哪部分内部结构。
- `GLOBAL_CSS_PREFIXES` / `GLOBAL_CSS_LEGACY`：新登记的全局 CSS 必须同时给出专属前缀；
  白名单里的历史类名只许减不许增（改名后从白名单移除）。
- `WATCHED_DIVERGENT`：确认两个同名函数语义确实一致后，从白名单移除并把合并后的实现放共享工具；
  语义不同就保持登记，**不要为了消重而合并**。
