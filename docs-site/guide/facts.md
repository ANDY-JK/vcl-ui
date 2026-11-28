---
title: 事实清单（自动生成）
---

# 事实清单

> ⚠️ **本页由 `npm run gen:facts` 生成，请勿手改。**
> 漂移会被 `check:facts` 拦下；正文里硬编码的数字与这里冲突也会被拦下。

可核验事实的**单一真源**。文档正文只应引用本页，不要手写这些数字。

## 结构规模

| 事实 | 值 | 怎么算的 |
| --- | --- | --- |
| 域入口数 | **13** | `package.json` 的 `exports`，去掉 `./css`/`./i18n` 等辅助子路径 |
| 组件数 | **71** | `gen:docs` 解析 `defineProps`/`defineEmits`/`defineSlots` 得到 |
| 命名导出数 | **183** | 同上，含类型与 composable |
| demo 组件演示页数 | **51** | `src/demos/ComponentDemo.vue` 的 `demoMap` 顶层键数（一个键一页，页面含 Props 表） |
| 解析失败组件 | **0** | 应为 0；非 0 时 `check:docs` 直接红 |

域入口清单：

- `vcl-ui/basic`
- `vcl-ui/data`
- `vcl-ui/form`
- `vcl-ui/feedback`
- `vcl-ui/nav`
- `vcl-ui/layout`
- `vcl-ui/chart`
- `vcl-ui/login`
- `vcl-ui/storage`
- `vcl-ui/wc`
- `vcl-ui/form-builder`
- `vcl-ui/amap`
- `vcl-ui/route-planner`

## 语言包

| 语言 | 键数 | 分块文件 |
| --- | --- | --- |
| zh-CN | **1544** | 16 |
| en-US | **1544** | 16 |

两侧键数一致（1544）。`check:i18n` 逐块比对键集，不只是数量。

内置语言**只有这两门**。其他语言需宿主通过覆盖键值实现，库不提供官方包。

## 质量闸口

| 事实 | 值 |
| --- | --- |
| 整链步数 | **56** |

步清单（顺序即执行顺序）：

1. `typecheck`
2. `lint`
3. `check:constants`
4. `check:result-consumed`
5. `check:no-cycles`
6. `check:icons`
7. `check:test-skips`
8. `check:icon-names`
9. `check:mutation-tool`
10. `check:mutation-audit`
11. `check:hover-guard`
12. `check:tab-sequence`
13. `check:edit-single-writer`
14. `check:esc-consume`
15. `check:public-surface`
16. `check:async-assert`
17. `check:debt-evidence`
18. `check:canwrite-usage`
19. `check:i18n-usage`
20. `check:event-codes`
21. `check:demo-routes`
22. `check:gate-wiring`
23. `check:css-tokens`
24. `check:contrast`
25. `check:css-breakpoints`
26. `check:responsive`
27. `check:css-fonts`
28. `check:css-scale`
29. `check:type-tokens`
30. `check:offline`
31. `check:i18n`
32. `check:demo-props`
33. `check:error-demo`
34. `check:template-statements`
35. `check:vendor-data`
36. `check:vendor-vulns`
37. `check:deps`
38. `test:unit`
39. `check:console-noise`
40. `bench:check`
41. `check:coverage-domains`
42. `build`
43. `smoke:entries`
44. `verify:pkg`
45. `check:licenses`
46. `check:release-consistency`
47. `docs:build`
48. `check:docs`
49. `check:doc-completeness`
50. `gen:facts`
51. `check:facts`
52. `check:chain-doc`
53. `check:tech-debt`
54. `check:rtl`
55. `check:rtl-semantics`
56. `test:e2e`

## 测试规模（读自最近一次整链留痕）

| 事实 | 值 |
| --- | --- |
| 单测文件数 | _未测（最近没有整链留痕）_ |
| 单测用例数 | _未测（最近没有整链留痕）_ |

::: info 这两个数会随每次提交变化
它们来自 `reports/quality-check-logs/*-test-unit.log`（按后缀匹配，**不依赖步骤序号**；每次整链运行前清空），
所以只反映最近一次整链。闸口**不拦**这两个数的漂移，只拦结构规模与语言包键数。
:::

## 为什么要有这一页

因为「手写的数字」会**安静地过期**——它不会报错，只是慢慢变成谎话。实测过的三次：

1. 文档站首页写「14 个组件域」，实际 **13**（把手 `_internal`/`shared` 也算成了域）
2. README 写「60+ 组件」，实际 **65**（三年前的口径，之后没人回头改）
3. 「行数止涨线」注释里 4 处手写快照，**3 处**已与实测不符（H#51 改成脚本算才收口）

所以这里的规矩是：**能算的绝不手写；必须手写的，用闸口对着真源查。**
