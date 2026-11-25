# PortraitLook D · 工作台生成与任务冻结

基线为 `5bd26dd1b7fb1807f2a06821ea3af98d490d88d7`。从工作台采用 Camera R02 后再采用摄影色彩，点「生成」可查看本次实际正文、画幅、逐键来源和附件用途。点「确认生成」进入既有 JobManager。任务详情与作品创作记录均可展开「人像风格生成记录」。适用单人物、单镜头、普通单张。

## 共享接口

类型定义见 [portrait-look.ts](../../../src/shared/portrait-look.ts)。沿用原扩展消息封装、错误和 Job[] 返回形式。

|入口|输入|输出与约束|
|---|---|---|
|工作台 state|当前工作区|lookGeneration.supported / active，active 由权威草稿的现存逐键来源决定|
|portraitLook.open|已有 B/C 接口|features.lookGeneration 为 true。打开目录、浏览 Look、采用和撤销均不触发生图|
|portraitLook.generationPreview|schema 为 1，request 为普通工作台 CreateRequest|无有效 Look 来源返回 null。可生成时返回 binding 与 frozen。校验失败返回原扩展错误|
|job.create|同一 request 和 lookBinding|后台重新读取与编译，匹配 creationKey、expectedDraftRevision、expectedPreviewDigest，事务中复查草稿及读取的宿主记录，再入队。客户端不提供任务快照|
|job.reconcile / cancel / retry|已有 jobId|使用已保存任务。重启恢复先查询原通道编号，显式重试使用新尝试编号并复用原快照|
|job.regenerate|已有 creationId|按作品冻结快照再生成；更换通道或改用当前 Look 时需在工作台重新预览|

`Snapshot.frozenLook` 是任务与作品共用的可选字段。schema 1 记录人物卡版本、镜头、专业库版本、逐键实际值与采用回执、来源 Look、各键采用的正文模式、附件顺序/用途/通道/内容 SHA-256，以及最终画幅。已采用候选色板时保留其资产修订。full 和 short 是当前有效配置的两种编译结果；selectedText 是实际提交的创作正文，其摘要按原始 UTF-8 字节计算。不同模块可沿用各自采用的正文，mode 可为 mixed。

channelText 由对应通道的现有提示词编译函数生成。网页通道在最后追加本次尝试的追踪编号，预览显示「提交时分配」，实际编号随 effectivePrompt 写入任务与作品。EvoLink 的最终模型选项在原任务的 snapshot.evolink 中。队列在首次上传前核验本次所有参考图的内容。修改草稿、另选 Look 或重启均不重编已入队任务。普通创作仍可使用原有 job.create；历史上没有 frozenLook 的作品直接使用原有创作记录。

## 可复现验证

运行 npm run check、npm test、npm run build。设置 PLAYWRIGHT_CORE 为已安装的 Playwright Core 模块路径、CHROMIUM_PATH 为可加载扩展的 Chromium 路径，然后运行：

```sh
node scripts/portrait-look-d-host.cjs collaboration/verification/portrait-look-d
node scripts/portrait-look-b-host.cjs
node collaboration/verification/fe05-closeout/host.cjs
```

D 脚本在系统临时目录复制本次构建并创建浏览器资料。样片、人物参考和回收 PNG 均由本地画布生成。临时扩展移除原生消息权限和网络图源权限，接入本地 Native Messaging 捕获端。脚本再用浏览器捕获的同一条 EvoLink 请求和同一批图片字节，运行真实 native/EvolinkService 至 CLI 输入文件，比较模型、正文、画幅、图片散列顺序和分辨率。该 CLI 与网络传输均由测试端接管。任务编号和回执编号由运行时产生，复跑时会变化。

|验收项|实测结果|
|---|---|
|连续采用与工作台生成|初始 1:1。R02 写入 aspect_ratio 与 task.ratio，色彩写入 PC_A01_HUE_BIAS。工作台点击确认后捕获 3:4、两张附件，样片在前，身份参考在后|
|来源与正文|三个键分别指向对应采用回执。相机按完整模式采用，摄影色彩按精简模式采用。核对最终创作正文、UTF-8 摘要及通道包装；旧人物卡描述未自动进入正文|
|原任务恢复与历史|在首个任务回收前修改手写正文、撤销色彩、重启。核对原任务时提交计数仍为一，32 × 24 测试 PNG 经解码、逐字节校验并回收到相册，作品的 frozenLook 等于原任务|
|撤销后生成、取消、重试|新任务只含相机回执和新手写正文，保持 3:4。取消后显式重试使用新尝试编号，保留该任务的冻结值|
|并发与附件|过期绑定无法入队，人物修订在事务前变化则不写任务。同一资产 ID 对应的字节变化会阻断发送。对正文、通道和附件顺序不一致均有拒绝断言|
|普通任务与历史备份|独立 1:1 普通任务完成且没有 Look 快照。通过正式 ZIP 入口导出后导入空资料，恢复的任务与作品快照等于原始快照|
|既有功能|重跑 B 后端及 FE05 浏览器脚本。修复了纯样片加工持有草稿串行锁导致并发编辑等待的问题，既有 preparation-background 回归随全量运行通过|

[本次浏览器与通道捕获数据](capture.json)记录实际正文、逐键来源、请求字段与图片摘要。[工作台确认窗](generation-preview.png)来自同一轮浏览器运行。

## 验收边界

本地通道验证涵盖 Codex 提交协议及 EvoLink 的模型输入文件。截图和测试图片用于核对交互、请求及回收。真实模型成片、服务商计费及已登录 ChatGPT 网页发送仍留待单独验收。跨人物、多镜、多张和其他专业模块沿用现有范围限制。恢复备份若需重映射冻结的人物或参考资产 ID，会提示使用空资料库，以保存原始回执坐标。
