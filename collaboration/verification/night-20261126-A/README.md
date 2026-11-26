# YZ-NIGHT-20261126 · 任务 A

主开发，2026-11-26，Windows / Node v24.16.0 / npm 11.13.0 / Chromium 148。产品基线 `1fb343f3b7f1e7a120f19ea91281453c54169df5`，原始输入 [#69 @ 397caba](https://github.com/870090934/yingzuo-studio/tree/397caba527ed6292c025d077a9ddbbd24eac5792/collaboration/research/Yingzuo_Night_Research_Package_v1_2_1_20261126/01_A_CROSS_MODULE_TEST)。本目录只含研究夹具与执行记录。[结果](./A_result.md) · [完整矩阵](./test_matrix.csv)。

## 从研究分支根目录复跑

使用仓库锁文件的依赖。将 `PLAYWRIGHT_CORE` 和 `CHROMIUM_PATH` 分别指向本机已有 Playwright 和 Chromium。所有浏览器场景都用临时资料。用例按所属层次分别覆盖库编译、内存 IndexedDB、工作台界面或本地模拟 Native。

```powershell
$r = 'collaboration/verification/night-20261126-A'
npm.cmd run verify
& ./node_modules/.bin/tsx.cmd "$r/probe.ts"
& ./node_modules/.bin/tsx.cmd "$r/transactions.ts"
node "$r/plan.cjs"
foreach ($s in 'verify-professional-reverse','verify-storyboard','face-morphology-browser','verify-scene-styling','verify-art-style') { node "scripts/$s.cjs" }
```

`probe.ts` 运行所有用例才返回状态，存在产品断言失败时预期退出 1。其余两个专用脚本通过。原有 check/test/build 全过，640 项，跳过 0。[全量日志](./evidence/verify.log) · [浏览器回执](./evidence/browser-status.txt)。脚本的数据库记录、图片和人物均为合成夹具。原包矩阵列保留；evidence_url 为目录内证据定位，probe JSON 用 case_id 索引。
