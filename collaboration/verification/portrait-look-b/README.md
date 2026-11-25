# PortraitLook B 后端验收

集成基线为 FE04 的 `31c122cddf48522f5659a180a5ff28d81e247924`。写接口定版于 `4ab9cafd7b7412645b47b72bb431c1136cbd2716`，共享类型的 Git blob 为 `aa49234a513cfed8b41da1902f6bd1687de51d8c`。[前端字段确认](https://github.com/870090934/yingzuo-studio/pull/40#pullrequestreview-6063817387) · [FE05 前端实测及其测试提交](https://github.com/870090934/yingzuo-studio/pull/41)

## 前端调用

消息通过现有工作台 RPC 发送，类型定义见 [portrait-look-b.ts](../../../src/shared/portrait-look-b.ts)。schema 1 继续提供 FE04 原有只读体验。schema 2 的 open 声明 dispatch、check、persistentReceipts、undo，并报告 lookGeneration=false。

|操作|调用和使用结果|
|---|---|
|打开|portraitLook.open 传 schema 2。读取持久 creationKey、草稿修订、目录及未决请求。当前工作台为单个持久草稿；换人物或主样片会推进上下文代次。|
|预览|portraitLook.inspect 传 schema 2 与 choice。勾选主项后以 confirmationIds 展示整组差异。相机比例和实际任务画幅共用确认。完整和精简文本分别重编所选模块，再由工作台编译候选草稿。|
|采用|把 inspect 返回的 approval 与新的 requestId、原 creationKey 一起作为 operation 发送给 portraitLook.dispatch。确认绑定所选键、模式、正文和宿主资料版本，限时五分钟。写回之前再次编译，并在提交事务内复核资料。|
|撤销|同一 dispatch，action 为 undo，传原采用的 receiptId 和本次独立 requestId。只反转仍由该次回执拥有的键，保留其他模块、后续文字及同模块可还原的其他参数。|
|查询|portraitLook.check 传原 creationKey/requestId。已提交和确定拒绝的结果可在重启后查询。同编号不同负载返回 REQUEST_MISMATCH。unknown 时保留查询键，避免重新派发。|
|刷新|持久提交后广播 changed；工作台通过 state 重读。采用回执不携带整份草稿。普通编辑使用 draft.save 的 expectedDraft，原摄影色彩路径额外比较人物和 colorRevision。|

## 存储与恢复

- 第一次使用版本 2 时在 IndexedDB 的 meta 中建立 `portraitLook:workbench:v2`，导入原工作台草稿、快捷设置及色彩修订。旧 Chrome Storage 记录保留。其后工作台、摄影色彩、源图变更、加工结果回绑和 Look 写入均读取同一份权威数据。
- 首先登记持久操作意图。采用或撤销的草稿、逐键来源及世代、前后模块数据、正文、附件名册、回执和操作终态在同一事务提交，同时移除待处理标记。旧进程在最终事务前停止时，新宿主将孤立意图记为 expired。已提交的原操作仍可按编号查到。
- schema 2 的 open.pending 提供持久登记后仍在处理的请求；已终结的请求用 check。没有发生登记的请求返回 unknown。当前目录有一条联调 Look，历史列表由 inspect.receipts 提供。空目录下可用原编号核对单笔结果，尚无独立的历史列表端点。
- 全量备份包含权威草稿和操作记录。无未决操作时可导出；空资料恢复传 backup.import 的 `restoreLookDraft: true`。目标保留原始素材编号，新上下文代次使备份中的旧回执仅供核对。已有权威草稿或需另存素材副本时拒绝覆盖。在目标资料首次打开版本 2 窗口之前恢复。已有备份导入界面使用原有默认选项；本 PR 的恢复演练通过真实后台 RPC 执行。

## 验收结果

|场景|实测结果|
|---|---|
|原稿 1:1，仅采用 R02|两个窗口读到 3:4。回执同时包含相机参数及派生画幅。|
|随后采用摄影色彩、修改手写文字、撤销色彩|摄影色彩块被移除，Camera 和 3:4 保留。重新打开后手写文字逐字一致。两次采用及一次撤销均可查询。|
|同编号双击、旧预览及跨窗口争用|同次点击复用原结果；同版竞争只成功一笔，拒绝也有终态。更换负载不能复用原编号。|
|单键撤销|采用 R02 后在原模块加入 F04，撤销 R02 后保留 F04。S02 同值重新采用或主样片切走再切回，旧撤销权限失效。|
|语义与来源|检查中性色冲突、显式肤色保护、短模式实际正文、合法 presetId 及无法识别的旧预设来源。|
|中断与恢复|离线测试覆盖登记后进程中断。真实浏览器关闭重启后查回三张回执及一笔拒绝；导出 ZIP、另建空资料、分块导入，恢复草稿和原操作查询。|
|生成边界|两个模块只写草稿。浏览器尝试提交带 Look 的任务被 B 门禁拦下，队列为零，未连接 Native 或模型服务。|

[本次真实浏览器结果](browser-results.json) 包含回执 ID、修订与最终状态。测试使用两个真实工作台页、临时 Chromium 资料和合成图片。模型出图、正式用户资料和多人物／多镜场景均不在该结果范围内。对于不能可靠从原参数块重建的内容，界面返回原编辑器重建提示。自由文本冲突检测限于当前两个模块已实现的规则。

## 复现

在独立工作树运行下列命令。浏览器脚本需要现有 Playwright Core 和支持扩展的 Chromium，可分别用 PLAYWRIGHT_CORE、CHROMIUM_PATH 指定位置。

```sh
npm run verify
node scripts/portrait-look-b-host.cjs
```

工程回归 548 项通过，其中 8 项为本次新增的 B 测试。类型检查和构建通过。前端核对使用的首个真实写入版本为 `7e380e311b3c85dd816cb6e52de326ac87b9e5d5`。本页浏览器证据对应本 PR 随报告提交的最终后端。
