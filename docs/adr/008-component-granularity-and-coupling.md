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
