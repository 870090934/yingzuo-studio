# FE05 · PortraitLook 采用与回执

开发基线为已验收的 FE04 `31c122cddf48522f5659a180a5ff28d81e247924`。B 共享契约固定为 `4ab9cafd7b7412645b47b72bb431c1136cbd2716`，真实后端固定为 `7e380e311b3c85dd816cb6e52de326ac87b9e5d5`。联调提交的共享类型与固定契约一致。 [FE04 阶段验收](https://github.com/870090934/yingzuo-studio/pull/39#pullrequestreview-6063671149) · [B 契约核对](https://github.com/870090934/yingzuo-studio/pull/40#pullrequestreview-6063817387) · [后端 #40](https://github.com/870090934/yingzuo-studio/pull/40)

## 界面与调用

- 工作台入口沿用「生成参考 → 人像风格预览」。延续 FE04 的目录、差异和正文三栏，复用 FE03 的确认弹窗、独立回执和原请求核对。
- 只在实际 schema 2 能力握手通过后开放采用／撤销。用户确认的清单来自 `confirmationIds`，包含原值、新值和派生项。缺行、重复 ID 或组内派生数据缺失时停止确认。未保存编辑、已过期依据及待核对写入也会暂停确认。
- 采用绑定原 `approval`。撤销绑定被选中的回执 ID。当前有效来源和历史由权威读接口提供。取得回执后更新预览，通过既有工作台刷新逻辑重读保存状态。
- 传输失败进入待核对，界面只保留原创作键、请求号和操作种类。核对只查询原请求。回执落到原人物和指定参数；浏览风格或切换当前人物时仍查原操作。
- schema 1 保持只读，B 的 `lookGeneration:false` 在界面提示。

## 真实扩展联调

在隔离 Chromium 与合成资料中使用生产工作台、真实 service worker 和原始 RPC。禁用 native messaging、外部网站权限和远端请求。

| 验证 | 结果 |
| --- | --- |
| 确认及工作台更新 | 选择 Camera R02，确认清单包含主项与派生画幅。两个点击只发送一次。后台和工作台均显示已采用相机块及 3:4 画幅，手写正文保留。 |
| 回执、来源及撤销 | 相机和摄影色彩分别有回执和来源。指定撤销色彩回执，核对反向回执及被撤销的原 ID，原相机回执、3:4 和手写正文保留。 |
| 丢回包、重启和人物切换 | 真实提交完成后人为丢弃该响应。重启浏览器、切到人物乙，界面仍按原请求查得人物甲的原回执。查询期间发出 0 次写请求，人物乙的草稿文本保持一致。 |
| 过期与冲突 | worker 重启后旧确认被真实后端判定过期，同一原请求可查该终态。当前正文要求中性色彩时，色相候选回退并禁用确认。 |
| 双窗口写入 | 两个真实扩展窗口对同一草稿版本分别取得审批并并发提交。恰有一笔写入，另一笔因旧上下文被拒。另一窗口显示更新后的 3:4，任务数为 0。 |

B 后端当前为一份持久工作台草稿，切换人物保留同一个 `creationKey`。真实重启验收使用同一浏览器资料，恢复前端原请求查询键与后台持久结果。`open.pending` 在固定实现中返回空列表，跨不同创作键的隔离用受控夹具验证。空目录时历史需要独立的后端读取入口；这项接口缺口已记录在 #40。当前阶段的真实写入仅用合成资料。

## 复现及产物

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
$env:PLAYWRIGHT_CORE = '<playwright-core 包目录>'
$env:CHROMIUM_PATH = '<Chromium 可执行文件>'
node collaboration/verification/fe05-portrait-look/display.cjs
node collaboration/verification/fe05-portrait-look/host.cjs
```

- 类型检查、548/548 工程测试、构建通过。展示／失败夹具 6 组通过，覆盖焦点、窄窗、过期、未保存编辑、丢回包和跨创作查询。夹具回包限于可读预览、待核对和失败状态。 [夹具结果](display-results.json)
- 真实 B 宿主 5 组通过。 [宿主结果](host-results.json) · [采用确认截图](confirmation-host.png) · [桌面回执截图](receipts-host.png) · [375px 回执截图](receipts-narrow-host.png) · [结果待核对截图](unknown-host.png)
- 在仅有 A 后端的扩展候选上复跑过 8 组真实宿主兼容测试。 [A 兼容结果](readonly-compat-results.json) · [B 契约候选预检记录](host-preflight.json)
