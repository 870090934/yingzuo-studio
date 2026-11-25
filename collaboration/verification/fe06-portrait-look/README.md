# FE06 · PortraitLook 生成联调

任务跟踪见 [#36](https://github.com/870090934/yingzuo-studio/issues/36)。共同开发基线为 `5bd26dd1b7fb1807f2a06821ea3af98d490d88d7`，见 [FE05 收尾审核](https://github.com/870090934/yingzuo-studio/pull/43#pullrequestreview-6064347473)。

## 本地联调

在 Node 24 上执行 `npm ci`、`npm run check` 和 `npm run build`。将 `PLAYWRIGHT_CORE` 指向本机的 Playwright Core 模块路径，将 `CHROMIUM_PATH` 指向支持加载解包扩展的 Chromium。执行 `node collaboration/verification/fe06-portrait-look/host.cjs <证据目录>`。省略证据目录时，结果写入系统临时目录的 `yingzuo-fe06-evidence`。

脚本复制构建产物并创建独立 Chromium 资料。工作台、扩展消息、服务工作线程、队列及存储均运行真实工程。复制件的本机通道替换为请求捕获，唯一输出是固定生成的 48 × 64 合成色块。脚本验证实际发送的请求与样图入库，不连接本机桥、外网、用户资料或模型。

## 接入前基线

Chromium 148.0.7778.96 已验证普通生成进入真实任务队列、固定样图入库并可从现有相册打开作品记录。浏览候选和确认采用期间捕获请求数保持为 1，来自此前的普通创作。输出 `results.json` 与 `ordinary-work-record.png` 记录此次验证。

在 FE05 固定基线复测了 `tests/preparation-background.test.ts`，末尾 3 项后台用例超时。在 FE06 准备阶段的限时全量运行中同样出现这 3 项超时，其余 555 项通过。此结果与后续 D 联调分开记录。

## 验收点

- 普通创作仍可通过工作台的「生成」提交到既有任务队列。采用人像风格只写创作草稿。
- 候选方案与已采用方案分别展示。切换浏览内容或正文预览模式时，已采用的状态及发送参数与当前草稿记录一致。
- 已采用流程展示权威的可生成状态和阻断原因。普通创作及独立加工保持原入口。
- 发送请求与实际采用的正文、画幅及参考用途可逐项复核。迟到或过期反馈按既有任务及草稿机制处理。
- 任务详情和作品记录读取各自的冻结快照。草稿、预览或人物切换后，历史记录仍能按原采用回执与参数来源展示；旧记录沿用原界面。
