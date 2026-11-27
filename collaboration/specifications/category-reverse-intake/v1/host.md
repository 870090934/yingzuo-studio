# 实装调用路径与缺口

基准 [82ec1f7](https://github.com/870090934/yingzuo-studio/tree/82ec1f7c88c88d96b453fc0f1deac2726a323784)。以下文件与符号在该提交取证。这里的“复用”指延续原实现，每个新入口的侧效应仍须独立验收。

|环节|现有源码|接入条件|
|---|---|---|
|统一按钮与四来源|App.tsx 的 GenerationReferences；ReferencePicker.tsx、api.ts 的 upload，StudioRail.tsx 的 RecentWorks|面板仅绑定一个明确来源。上传以 setDraft=false 导入，不改草稿。最近成片选择实际图像，不继承人物和配方。|
|整体配方与通道|App.tsx 的反推方案列表按 reverse 类型、删除状态与顺序读取；selectReverseScheme 还会写 quick 默认。VariableFields、variableDefaults 可复用；shared/preparation-snapshot.ts 的 preparationPlan 冻结模板与源图；jobs.ts 的 runReverse、reverseImages、connection、receiveReverse 读取实际通道与结果|在面板局部选择真实配方/版本/变量，不调用有默认写入副作用的选择函数。仅为整体项分配独立任务。原同组 reversePrompt 的缓存不能串用；确认后进入原画面配方字段，原专业参数反推保持独立。|
|图像子任务|JobManager.prepare/execute/finishInner；原 white/sketch 各要求一个有效图像。原 decompose 是拆解板|复用模板与加工链。八个其余图像类别目前没有分类处理 runtime ID。旧 finishInner 在成功时已写可见 asset/creation，不能直接满足待确认、仅引用的分类语义。|
|普通加工、旧监听|index.ts 的 job.prepare 会绑定当前草稿；App.tsx 的旧 reverse/quick 完成监听会按源图回填|新整体项必须有持久批次来源标识以避开这些副作用；旧流程继续使用旧动作。监听、草稿绑定和快捷入口均须有不误写回归。|
|整体原文及历史|Queue、JobDetail、Job.reversePrompt、analysis、冻结 template。visual-analysis.ts 可能从结构化响应取 prompt。|完整原文是该次对用户产生的整体配方全文，不等于保存供应商原始 JSON。另存结果修订需关联原 job、来源及配方；打开/放大/复制/编辑/保存均零工作台写入、零模型调用。|
|采用与撤销|App.loadPrompt 会改变 inputs、当前来源并 saveDraft，未提供整体正文专用撤销。App.useProfessionalPrompt、ProfessionalReverseResult 有来源/差异及 CAS。摄影色彩撤销仅归其原模块。|沿用原画面配方编辑和草稿 CAS，补本次整体正文采用收据及精确撤销。只恢复仍匹配收据的目标字段；过期拒绝、保留新编辑。跨源默认只读或另存，未决定安全采用策略前禁用。|
|预算与派发|jobs.ts 的 connection 选择冻结通道，prepareBudget 在生成链处理实际请求。src/shared/prompt-budget.ts 区分 UTF-16、UTF-8、通道和图数。|整体反推核对其实际包装；不要将生成预算直接当作视觉反推报价。本机创作助手 Codex 文字咨询不支持图像，不在本专项视觉通道内。|
|确认、备份|Store.write、saveAsset、draft.save、parameters.save、backup.ts；#112 A1 是有版本原编辑器保存；B1 三图暂存内存|分类确认不能以 asset.add(setDraft:false) 冒充仅引用。不同存储不能证明原子时禁用“两者”。不读内存三图，不借 parameters.list 弥补分类注册。|
|恢复|jobs.ts 的 recover/reconcile/retry；Queue 与 JobDetail 展示原记录|按原通道和 attempt 查未决结果；分类指纹不是数据库唯一操作收据。需要在同一写事务内保护并发与去重。|

### 分类图的三段溯源

每张有效分类图提供独立图像预览和只读「提示词查看」。资产详情与任务行共用同一宿主投影和读取组件，以 outputId、outputRevision、attemptId 和当前权限核对，**不需要启动模型**。

|字段|权威时间点|缺失与脱敏|
|---|---|---|
|originalInstruction|本次请求冻结时所选原始反推指令及模板版本|旧档无冻结指令标“未记录”；不能按当前模板回填。|
|submittedPrompt|该 attempt 实际提交给模型的文本，有准确派发回执或可证明的传输契约才记录|区分应用编译的 finalPrompt、通道包装、实际提交文本；不可证明时标“未记录/不可核实”。禁止把整个请求、内部指令、请求头或密钥作为正文。|
|returnedDescription|模型在同一图像回执中确实返回且校验过的可选分类说明|已记录本次未返回时标“未返回”；旧档未知则标“未记录”，不可伪造或为填补溯源而补发任务。|

段级结果按资产契约使用 available / legacy-missing / unverifiable / not-returned / restricted。每次查看、复制、随素材保存分别校验该段用途，敏感部分从受信投影剔除；无复制或归档权时禁用对应动作。只允许保存用户确认的投影，归档不自动继承未来发送许可。禁止绕开投影从剪贴板、DOM 隐藏文本或导出原始日志取数。

单独勾选的分类文字使用视觉模型真实提取，绑定独立输出及原调用。已有 V2 解析可用于校验有依据的映射，但现用专业反推不提供分类批次入口。三段溯源只用于说明相应尝试；它们不能顶替分类文字输出。
专业分片的 wholeRecipe.undoOwner 表示目标编辑器的归属。实际基线仍缺正文采用收据及其精确撤销，接入时须在原草稿 CAS 上补齐后再开放。
