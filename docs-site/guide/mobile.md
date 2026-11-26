---
title: 移动端与浏览器适配
---

# 移动端与浏览器适配

组件库按「**1:1 渲染 + 布局适配**」设计：手机上看到的不是缩小版桌面，而是按窄屏重新排过的界面。

## 尺寸体系

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--vcl-scale` | **恒为 1** | 全站等比缩放因子（2026-11-25 取消） |
| `--vcl-touch-target` | 桌面 **32px**；窄屏（≤767px）或粗指针设备（`pointer: coarse`）**44px** | 触控热区下限 |

### 为什么不再等比缩放

此前 `--vcl-scale` 有个 0.75 的窄端地板：视口越窄，整站等比缩小。2026-11-25 的实测取证证明这条路在窄屏是死路 ——

| 实测项（360 / 390 / 414 × 49 条路由） | 缩放下限 0.75 |
| --- | --- |
| 正文中位字号 | **9.75px**（最小 7.5px）—— 手机上读不动 |
| 触控目标 < 24px | **2619 处** —— 点不准 |
| 文字被挤成竖条 | 367 处 —— 「表单输/入」式折行 |

地板当初的立意是「再小就离谱」，但 0.75 本身就已经不可用了 —— 它托住了离谱值，却托到了不可用。字和按钮一起缩，谁也没变小。

现在全站 1:1 渲染，窄屏靠**布局**适配（单列 / 卡片 / 横滚 / 竖排）。

### 触控热区：与排版尺度分家

```css
/* 你的组件里这样写 */
.my-icon-btn {
  width: calc(28px * var(--vcl-scale)); /* 视觉尺寸照旧 */
  height: calc(28px * var(--vcl-scale));
  min-width: var(--vcl-touch-target);   /* 热区下限 */
  min-height: var(--vcl-touch-target);
}
```

**`min-width` / `min-height` 的优先级高于 `width` / `height`**，所以视觉尺寸那两行不用动：桌面 32px 只兜底不放大，窄屏与触屏自动撑到 44px。

热区**不与 `--vcl-scale` 相乘** —— WCAG 2.5.8 要求的 24px 是**实际渲染值**，不是设计尺寸。

视觉本身就很小的图标（关闭 ×、展开箭头）别放大，用伪元素扩热区：

```css
.my-close {
  position: relative;
  width: calc(14px * var(--vcl-scale)); /* 视觉不变 */
  height: calc(14px * var(--vcl-scale));
}
.my-close::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--vcl-touch-target);
  height: var(--vcl-touch-target);
  transform: translate(-50%, -50%);
}
```

## 响应式的口径：布局跟容器走

组件内部响应式一律用 **`@container`（容器查询）**，视口断点只留给页面级布局。详见 [ADR-003](https://github.com/ANDRY-JK/vcl-ui/blob/main/docs/adr/003-container-queries.md)。

这意味着同一个 `DataTable` 放在 1200px 主区与 400px 侧栏里，会各自按**容器**宽度给布局 —— 而不是因为窗口宽度相同就表现相同。

断点档位固定为 **480 / 640 / 767 / 1023**（`npm run check:css-breakpoints` 卡住漂移）。

## 浏览器支持面

| 内核 | 最低版本 | 依据 |
| --- | --- | --- |
| Chrome / Edge | **105** | 容器查询等能力的下限 |
| Safari（macOS / iOS） | **16** | 同上 |
| Firefox | **121** | `:has()` 的下限（Firefox 最晚） |
| iOS Safari | **16** | 同 Safari |

矩阵写死在 `package.json` 的 `browserslist` 与 `vite.config.ts` 的 `build.target` / `build.cssTarget`，不是口头承诺。CSS 厂商前缀由 esbuild 按目标浏览器补全。

> 容器查询在老浏览器上降级为「永远最宽布局」—— 这是已接受的代价，见 ADR-003。

## 宿主接入：两件必须做的事

### 1. viewport 元数据

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

`viewport-fit=cover` **必加**：库内 8 处依赖 `env(safe-area-inset-*)` 避刘海与 Home 条，不开这个开关，iOS 上这些 `env()` 恒为 0，安全区形同虚设。

**不要**加 `user-scalable=no` / `maximum-scale=1` —— 禁缩放违反 WCAG 1.4.4（用户应能放大到 200%）。

### 2. 引入样式

```ts
import 'vcl-ui/css' // 全量
// 或按域：
import 'vcl-ui/basic/index.css'
import 'vcl-ui/form/index.css'
```

令牌与响应式规则都在 CSS 里。

## 已知边界

这些是**取舍**，不是缺陷（细节见仓库的[技术债台账](https://github.com/ANDRY-JK/vcl-ui/blob/main/docs/tech-debt.md)）：

- **触屏没有 hover 通道**：tooltip 类内容（Popover 的 tooltip 模式、表格单元格的溢出提示）需要点按触发；图片预览的翻页箭头在触屏下常显。
- **表格的右键菜单与列拖拽是桌面交互**：纯触屏用户暂不能打开行/列菜单、不能拖列改宽。
- **表格的卡片视图按视口宽度判定**（不是容器宽度），塞进窄侧栏时不会自动转卡片视图。

## 怎么验证自己的页面没变形

```bash
# 静态闸口：100vw 溢出源 / 无上限固定宽容器 / <44px 热区 / vh 缺 dvh / :has() 缺兜底
npm run check:responsive

# 真实浏览器窄视口断言（Chromium/Pixel 7 + WebKit/iPhone 13，152 例）
npm run test:e2e:responsive
```

::: tip 有一条判据不可信
「文档级横向溢出」测不出问题 —— 页面若设了 `overflow-x: hidden`，溢出是被**裁掉**而不是没有，用户看到的是内容凭空消失。判断变形要看**裁切**（内容被 `overflow:hidden` 切掉）与**竖排文字**（容器窄到每行只放得下 1~2 个字），不是看滚动条。
:::
