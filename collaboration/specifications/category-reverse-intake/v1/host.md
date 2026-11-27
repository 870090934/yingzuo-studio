# 固定调用链与实施差异

实装源码 [82ec1f7](https://github.com/870090934/yingzuo-studio/tree/82ec1f7c88c88d96b453fc0f1deac2726a323784)。[原专业规范 #63](https://github.com/870090934/yingzuo-studio/pull/63) 与 [#68 实现](https://github.com/870090934/yingzuo-studio/pull/68)负责全图专业观察。[#109](https://github.com/870090934/yingzuo-studio/pull/109) 和 [#112](https://github.com/870090934/yingzuo-studio/pull/112)负责原库扩展预检及临时三视图。[#104](https://github.com/870090934/yingzuo-studio/pull/104)的预算是本地计量。以上均有可复用的部分，均未注册本包处理器。

|环节|基线实际符号与行为|新增或限制|
|---|---|---|
|来源选择|src/ui/ReferencePicker.tsx、api.ts 的 upload，可库选或上传；asset.add 默认可能改变草稿|分类入口只绑定一个显式 ID；上传指定 setDraft=false。人物卡、当前勾图、上次反推缓存不自动补入。|
|选项与确认|App.tsx 的 submitProfessionalReverse、PreparationControls，job.prepare 走 freezePreparation/JobManager.prepare|不改变 prefs.reverseMode。建立独立批请求，允许单项，先展示选中项的访问、用途、预算。确认前重读来源，不能从 UI 传冻结快照代替宿主校验。|
|独立图像|shared/preparation-snapshot.ts 与 background/jobs.ts 的 prepare、execute、finish，原 white/sketch 各需一个有效图像输出；原 decompose 是拆解板|新增“待确认”输出归属。原 finish 已持久化 asset/creation 并写幂等 marker，不可当作尚未入库的分类暂存，也不能静默改变旧加工的保存语义。|
|文字反推|jobs.ts 的 runReverse、receiveReverse，shared/professional-reverse.ts 的 parseProfessionalResult；专业结果有独立冻结 schema；普通反推可复用同组现有 reversePrompt|每类一份完整独立指令，响应先用原 V2 JSON 解析器，再按分类校验 group、实际观察范围、字段、证据和候选。category-observations.v1 是宿主绑定输出与冻结来源的版本，模型正文保留 schemaVersion=2。分类不能走旧同组复用逻辑或仅凭通过 V2 外形校验即采信。不得从一份整体结果假拆为八次独立处理。|
|通道|JobManager.connection(j) → 由快照选择的通道 → submit/query/cancel；图片和文本走不同分支|每类分别验证该通道读图、返回结构文本或返回图片的实测证据。Codex 文字咨询是纯文本；不可传图或用它代表专业视觉能力。网页操作必须保留专用标签页的去重和失联保护。|
|持久写入|Store.write 的多表 IDB 事务、saveAsset 写 metadata 与 blob；draft CAS、professionalReverse.preview/apply、parameters.save 的版本保护|资产和引用在确认时按处置写入。应用专业参数仍由原 owner 做逐键差异与确认；保存观察不等于应用参数。确认、撤销和导入都要有原操作收据。|
|恢复|JobManager.recover/reconcile/retry、Queue 与 JobDetail；实际 EvoLink 回执区分预留和结算|新增持久分类键、批摘要及尝试链；原准备任务的 preparationKey 不是分类账本。整批未知不触发重发。|
|兼容|backup.ts 与旧快照、#112 A1 已打开原编辑器内的有版本保存，B1 为临时内存图|不通过 parameters.list 预检触发写入。B1 图不作为来源或持久记录。新关系的备份与旧版本处理须逆向测试。|

### 权威冻结与派发

来源取用户选中本地资产 ID，宿主读取实际字节、校验 MIME 与大小并计算摘要。上传、远程发送和后续用作生成参考是不同授权。任务冻结完整展开正文、模板/分类修订、输出格式、模型与提供者（可知范围）、顺序、尝试号和单图用途。分类能力/授权/费用不完整，在派发前给出具体原因。冻结后换图、换卡、改模板不改旧任务。撤权先于派发领取时取消；已交接的远端内容只记实际状态。

本地编译上限按实现分别计 UTF-16、UTF-8 和图像大小。src/shared/prompt-budget.ts 的 measureShotBudget 以生成包装为准，不可直接拿来代表 runReverse 的视觉分析请求。文字分类新增适配时以实际通道包装后的正文与单图清单重新计量。每项预算须带来源、时间、计量单位、有效期、最大调用数、最多允许重试和价格状态。相同报价的两项仍各耗用一项次数。未知结算在待核对时保留占用；仅从确定回执登记实际费用，缺实收信息留 UNKNOWN。没有无条件零元通道。
