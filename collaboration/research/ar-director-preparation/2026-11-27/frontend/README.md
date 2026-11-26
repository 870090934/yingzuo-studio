# AR-PREP 前端研究 · 导演侧栏

在独立示意工作台验证一条最短路径。用户打开可收起侧栏，阅读有来源的差异，选择一个专业模块中的部分建议，再由该模块的独立确认承接。侧栏和确认窗均使用合成受信边界，刷新页面即重置。

- 研究授权 [#50 负责人确认](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7203226344)，收口于 [#90 固定配置包](https://github.com/870090934/yingzuo-studio/tree/8b36233395c14604fdb1643c3962e277638d422a/collaboration/specifications/ar-director-preparation/2026-11-27/v1)。
- 参考 [0.1.67 固定实现](https://github.com/870090934/yingzuo-studio/tree/3a055f6a107a3521d0fa33ff3f2b60f87009fa1d)，启动时本机 manifest 为 0.1.67，集成分支 `codex/night-selective-20261127` 为同一 SHA。沿用 [#80 四例](https://github.com/870090934/yingzuo-studio/tree/738c03c4ccf3481d3d0391c62fc218784922cf08/collaboration/research/night-20261126/AR)、[#77 诊断研究](https://github.com/870090934/yingzuo-studio/pull/77)、[#84 V1.1](https://github.com/870090934/yingzuo-studio/tree/91d9edc22c42a516d3371b16f54f6fa386e85cff/collaboration/specifications/night-implementation/2026-11-27/v1)、[#87 PB/VA](https://github.com/870090934/yingzuo-studio/tree/164b246deb924aeb4bacba6f478896eb7b97b12a/collaboration/specifications/next-research/2026-11-27/v1) 与 [FE03](https://github.com/870090934/yingzuo-studio/tree/a7b123a577309b08f54359f2be7cdb0808cd3b58/collaboration/specifications/fe03-portrait-look) 的差异、过期和回焦模式。项目内的草稿与接入代码未改动。
- 本次止点为前端状态和操作研究。合成值、示意稿版本和结果仅存在页面内存；零生产 RPC、零模型/通道调用、零用户数据。当前阶段没有批准导演运行、通道选择、安装或者全局设计变更。

## 复现

直接用 Chromium 打开 [index.html](index.html)。也可在独立工作树根目录执行，下列浏览器脚本使用本机已有工具，无需新增依赖。

```powershell
$study = 'collaboration/research/ar-director-preparation/2026-11-27/frontend'
Start-Process (Resolve-Path "$study/index.html")
$env:PLAYWRIGHT_CORE = '<已安装的 playwright-core 包目录>'
$env:CHROMIUM_PATH = '<Chromium 可执行文件>'
node "$study/verify.cjs"
```

脚本默认写入本目录的 evidence，也可在命令后追加一个输出目录。浏览器以离线配置打开本地 HTML，记录外部 HTTP/WS 请求与页面错误。连接按钮只改变合成状态。工作台按钮、任务状态文字、应用回执均为研究控件。

1. 展开侧栏，连接合成通道，主动读取建议。查看本轮范围、当前镜头、草稿版本和参考图数量。
2. 勾选同一模块的差异。确认窗显示实际所选行、镜号及预览修订。取消或 Esc 回到原触发点。确认将差异写入示意草稿中该镜头的内存参数，手写正文保持。
3. 在侧栏展开「离线情境控制」模拟延迟、读取失败、其他窗口先保存或宿主拒绝。草稿变化会使旧预览只读。断开后可看旧建议，重连需主动重新读取。同一次回复切换镜头、取消或断开后迟到，结果丢弃。
4. 桌面侧栏并排，窄窗置于工作台后方。窄窗可跳回工作台标题，侧栏可用 Esc 收起并回到入口。原型的示意任务状态独立于侧栏生命周期。

## 对照真实宿主

| 需求 | 0.1.67 可定位的现有能力 | 研究与接入边界 |
| --- | --- | --- |
| 授权范围、上下文摘要 | `src/background/index.ts` 的 `getState` 面向受信工作台，读取资产、卡片、方案与任务集合。 | 导演只能读取本轮已授权元数据。全量 `state` 作为导演入口为 `BLOCKED_MAPPING`。默认无参考，页面仅展示附件数和用途。 |
| 参数目录与有效值 | `parameter-catalog.ts` 有实际 owner，`parameter-upgrade.ts` 中 `parameters.list` 分支通过读写事务初始化/丰富配置器。 | 导演纯读能力未注册。仅读应重新明确范围与无副作用的投影，不能将此 RPC 直接暴露给建议层。 |
| Look 与批准标识 | `portraitLook.open/inspect` schema 2 经 `LookDraft.start`；可初始化账本，`inspect` 可能签发 approval，`check(settleMissing=true)` 可封存请求号。schema 1 仍读取整组上下文。 | Look 原有采用和回执归原界面。两版均不可直接作为导演的限域纯读接口。保留真实结论与未知状态。 |
| 差异、采用及复核 | `parameters.applyChoices` 校验记录与库版本，写配置器；`draft.save` 拥有实际 `expectedDraft`，按需检查 `expectedColorRevision` 和 `expectedCharacter`；`professionalReverse.preview/apply` 绑定原任务与 token。 | 复用分项差异和原宿主的确认模式，接口各自专用。任意建议的通用跨 owner 采用为 `BLOCKED_MAPPING`。原型约束每次确认一归属，确认不由候选文本决定。 |
| 灯层和镜头 | M13 按 `Choice.layers[].instanceId` 校验 RGB 绑定 `target_id`。 `src/shared/storyboard.ts` 已有 `readStoryboardPlan`、`freezeStoryboard`。 | 合成 RGB 展示实值与实例。CR02/CR03 真实含义为 2:1/4:1 光比，与案例中的软硬光叙事分开。系列按稳定镜号展示和保留单镜选择。 |
| 诊断与生成 | 真实结构化失效引用归原 owner 校验；现有 `job.create` 和任务队列接管冻结和状态。 | 宿主结果和建议态独立。持物等自由文字仅供澄清。通道与生成完全分开；原型不启动任务，网页/MCP/API/Codex 待主开发单独验证。 |

原型四例保留 #80 的原 ID 和全部镜号。验收 CSV 的 AR02–05 分别对应 #80 原 AR01–04。展示层缩减建议数以便走查，完全复用艺术结论的核对仍由艺术研究负责。背部素材未知时保留未知，不自动挪动左胸徽章或补取附件。

## 浏览器证据

[桌面差异](evidence/桌面-建议差异.png) · [逐项确认](evidence/桌面-逐项确认.png) · [375px 过期预览](evidence/窄屏-过期差异.png) · [机器记录](evidence/browser-results.json)

| 关联验收 ID | 本次离线覆盖 |
| --- | --- |
| AR02–09 | 四例与镜号、当前范围、锁、未知、手动建议、带实例的自定义 RGB 以及部分采用的展示。 |
| AR11–14 | 采用前和确认时过期、原草稿保留、选择后取消、错误状态，语义建议不阻塞示意工作台。 |
| AR21–23、AR25–26 | 默认断开、重连不重试、取消与迟到结果、收起回焦、单独的工作台入口、用户文本按纯文本显示。 |
| 窄屏和键盘 | 375/570/900/1280px 无横向溢出。Tab、Enter、Space、Esc，原生确认窗焦点与返回原触发点。 |
| 生产 `NOT_RUN` | #90 的 28 项运行验收均保持原状。纯读端点副作用、真实权限、真实附件过滤、Channel/MCP 适配、跨窗 CAS、图像结果、新手与全局 UI 仍不在本交付验证范围。 |

建议采用前需要宿主提供最小范围投影、真实 owner 与版本、确认及故障返回。当前研究只确定交互路径，正式实现等待独立实施包。
