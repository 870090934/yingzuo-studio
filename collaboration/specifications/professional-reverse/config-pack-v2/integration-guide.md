# 接入与兼容指导

基准 c1d03c1410fe48c99f9146c1ad06572309ba626d（v0.1.64），实际源码已核对。先读 AGENTS.md 和 collaboration/REVIEW_PROTOCOL.md，开发启动时核对最新集成分支，协调现有面部任务的接口，不重置工作树。新模式独立，不修改用户现有反推模板、配置、默认、提示词、解析协议及原版自动载入逻辑。建议新模块/函数名仅为设计，不冒充当前 API。

| 现有入口/文件 | 当前事实 | V2 最小接入 |
|---|---|---|
| src/shared/visual-analysis.ts | ANALYSIS_FORMAT/INSTRUCTION/RESPONSE，parseVisualResult 识别 prompt + sections/旧 breakdown + variant；applyReverseResult 写 reversePrompt/analysis | 保持原契约及测试；新增独立 schema/解析、模式分派，不让旧 parser 吞新协议或反之 |
| src/shared/domain.ts / types.ts | makeSnapshot 读取原 reverseTemplateId 与 variables、reversePrompt(snapshot) 生成原指令、jobFingerprint 含旧模板快照；原 reverse 仅源图 | 新可选 mode/profile/registry revision 字段冻结，缺省原版；新分支不引用或改写原模板；保持既有通道选择，快照/任务指纹区分模式；原模式 fingerprint 与 prompt 字节不变 |
| src/background/jobs.ts | create/retry/cancel/query/recover/resume/sibling/依赖通过 reversePrompt/applyReverseResult；provider 原路由含 EvoLink Gemini 4 Neon | 独立专业模式结果字段及 mode-aware 完成判定；仅 standalone reverse，不作为旧 quick 或 preparation dependency，不自动填 legacy reversePrompt；所有回执/重试/取消/换通道按冻结模式解析。结果未知仅核对原任务，禁止隐式重发或额外收费匹配 |
| src/background/draft.ts | recoverVisualResults 旧反推结果迁移和草稿更新；DraftStore CAS | 新模式结果不参与旧恢复或自动载入；采用走现有 CAS 与色彩 revision，不建独立草稿事务 |
| src/ui/App.tsx / PreparationControls.tsx / JobDetail.tsx / VisualAnalysis.tsx | 原反推自动填提示词、结构收录、当前工作台模式/变量、job.prepare/旧一键链路 | 二选一 + 独立专业结果页/确认采用；原 quick、反推模板选择、混合加工、历史画面结构完全保留；新结果不自动回填文本。单独显式复制/载入提示词。现有配置器按实际 owner 采用 |
| src/background/preferences.ts / backup.ts | 现有 preferences 默认、存储及备份 | 独立可选设置，默认原版；不改 quick.reverseTemplateId/variables，不覆盖旧模板。支持新字段读写、旧备份无损兼容；不做不可逆迁移 |
| src/shared/parameter-catalog.ts / configurator.ts / parameter-blocks.ts | 真实 workspaceParameterLibraries，Choice、专用采用结构、libraryVersion/presetId 仍有色彩专用限制 | 动态读取真实库，新增小型 adapter/合并预览。art_style 不在普通 registry，用专用 catalog/recipe；不把外部 proposal 直接写普通块。当前 Look owners 仅六摄影库，不扩展 Look owner 作为首版前置 |

## 运行时协议细节
Snapshot 可选 professional mode 及新配置/编译协议 revision，冻结当前源图与实际字段目录（或足以恢复该目录的固定快照）和保留规则；普通 reverse 快照不增加改变指纹的默认字段。新结果单独持久化（如 professionalAnalysis），保留原始响应及结构化 evidence/candidates 和匹配时的目录版本；不得用旧 reversePrompt 作为新模式完成标志。结果历史读取安全、不可回写旧模板；旧程序回退前按正常流程让任务结束/核对，旧版未支持新结构则不宣称能完整展示；不可为回退破坏新结果数据。新模式不能通过缺字段默认为旧协议自动重发。

模型输出限制：按 schema 和额外唯一 ID/语义检查，超限、无效 JSON、未知 schema、恶意字段按错误处理；可显示原始有界文字供用户手工复制，不能自动 fallback 或再次调用。只处理合法数据；不采信图片/模型中的代码或 URL，不拉取外部附件。模型候选 value 不等于正式 ID。采用前当前注册表复查。

现有工作台的参数应用和保存路径已经有 expectedDraft/expectedCharacter/摄影色彩 revision，沿真实接口；同一次多字段选择只落盘已确认合法差异，避免把完整旧草稿或未采用建议覆盖当前数据。若现有字段没有可靠局部合并能力，先保留建议并跳转对应配置器明确采用，不声称全部自动支持。无真实掩码、三维推断或设备识别保证。

## 工程验证
先保存基线旧反推行为夹具，不编辑用户实际模板；用合成自定义模板、原结构模板及真实旧快照测试 exact prompt 与引用、原偏好、原版一键、网页快速反推、备份恢复。新模式跑真实 UI→后台→隔离请求捕获→解析→结果保存→预览→显式采用；确认一份输入、一次反推、零自动生图/付费补分析，原配置完全相同。test_fixtures.json 是语义合同，不是已执行的测试。正常 check/test/build 与必要浏览器验证，主开发依原流程集成/本机更新、程序回退。用户真实使用验证另记，不自动提交付费测试、正式发布或不可逆迁移。
