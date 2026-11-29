# 映作前端后端适配台账

布局、浏览器状态和演示适配器位于独立样机。工程对应仓库交叉核对基线为 [#117 固定源码 2a818128](https://github.com/870090934/yingzuo-studio/tree/2a818128fce998df59d28e7345040f9e88cf5593)，[P00–P14 清单](https://github.com/870090934/yingzuo-studio/blob/2a818128fce998df59d28e7345040f9e88cf5593/collaboration/experience/PACKAGES.md)，[#115 分类反推](https://github.com/870090934/yingzuo-studio/tree/8bf95ec54420b1768bcda7d0d7d74dcc9cfc4560/collaboration/specifications/category-reverse-intake/v1)，[#116 创作体系](https://github.com/870090934/yingzuo-studio/tree/d94f389099186983d5a1be1bc0cc0d679adc3f9b/collaboration/specifications/creation-system-b/v1) 与 [#50 产品记录](https://github.com/870090934/yingzuo-studio/pull/50)。下表区分可复用宿主能力和建议扩展。建议字段不注册为 RPC；正式接线由共同契约确认。样机代码不加载正式类型和生产 RPC。

## 接入顺序与公共契约

1. **P0 范围和真实只读投影。** AppState 只在受信宿主解包，组件只接当前能力、对象稳定 ID/修订、展示名、授权原因与动作句柄。导览、折叠、配比、主题仅为前端状态。导演会话、当前草稿、选中分镜、对象来源各自由既有宿主供给同一份数据；历史显示其自己冻结的实体。结果只在原 `creationKey`、镜头或回执内落位。组件不依据显示名取对象。
2. **P0 预览与写入分开。** 重用对应 owner 的预览、确认及原请求查询。跨模块建议类型可按 `{scope:{creationKey,draftRevision,shotId?},source:{id,revision},targets:[{ownerId,fieldId,instanceId?,revision}],excludedIds}` 表示；宿主返回稳定行、派生组、原值/候选值、读写能力、阻断原因、可用期及预览令牌。确认沿已有权限入口传原令牌与独立操作号。服务端 CAS 复核当前目标、取值、版本、映射、授权、锁及依赖。只传锁与权限的展示投影给 Agent，授权仍在宿主。成功回执给出实际变更及撤销资格；操作者、操作号、版本及来源一起持久。
3. **P0 运行、账单、历史分开。** 预检只产生报价或未知、附件清单及提示词依据。冻结记录明确源草稿、快照版本、调用/尝试原号、按途径授权的资产与用途，费用区分报价、已结算与未知。提交重复由宿主幂等拦截。断开、超时、迟到先查原号；未知持续显示待核对。显式止损、重试、撤销分别按原 owner 能力开放。旧档缺证据显示缺失。
4. **P1 结构化发现与操作。** 仅使用宿主版本化命令。样机的 [studio-agent-adapter.d.ts](studio-agent-adapter.d.ts) 展示可描述的工具结构及所需字段，独立页面可检视，返回的权限恒为 `none`，不会执行按钮、读取私有正文、提交素材、授权或外发。查询与建议使用当前 `sessionId/scopeRevision`；写入共用人工的预览、授权和回执。

## 参数分层

| 类型 | 当前核实的映射 | 显示和提交规则 |
| --- | --- | --- |
| 模型原生 | `src/shared/evolink.ts` 及 `strictImageOptions`，任务输入 `CreateRequest`。Seedream 5.5 为 1K、1.5K、2K；GPT Image 2 为 1K、2K、4K，质量枚举单独；Seedream 4.5 为 2K、4K | 能力随真实通道和功能绑定读回；变更模型重新验证枚举、附件上限、数量与画幅。预览阶段冻结仅命中白名单的字段。 |
| 专业语义 | `src/shared/parameter-libraries/lighting.json` 中 CR、SD、SR；LH 等须指定原灯层实例 | 使用 owner、字段和离散选项 ID 由编译器决定长短正文。模版连续光量、角度和百分比仅作样机滑块，正式映射待定。保留名称解释、输入限界、恢复默认和锁；锁住的值不重置。 |
| 图像处理 | `src/ui/color-studio/GradeControls.tsx` 的现有本地动作与其真实资产输出能力需分别查询 | 参数必须绑定输入字节版本、处理器及输出资产。对无法核实的降噪、保真滑块不给出可执行命令。 |
| 纯前端 | 列宽、折叠、视图缩放、预览对照线、排序和筛选 | 只保存显示偏好；不进入 Agent 身份、不进真实模型参数或冻结正文。 |

## 页面接入条目

各行注明真实能力、建议接法、持久/权限机制与正反验收。续接按 P0 读回、P0 受信写、P1 丰富功能顺序。源文件均指项目仓库路径。

| ID / 界面入口 | 真实项目路径与能力 | 建议适配与状态、权限 | 正向和反向验收 / 优先级 |
| --- | --- | --- | --- |
| FEA-01 / 五栏与导演 | `src/ui/experience/ExperienceShell.tsx`、`src/ui/workbench-view.ts#selectWorkbenchView`、`src/shared/installed-agent.ts`；原 `agent.open/read/discuss/preview/confirm/check`；`job.prepare/job.create` | 壳注入 `{scopeRevision,currentCard,source,activeCount,latestReverse,capabilities}`，三主按钮分别调原动作；宽度仅显示偏好。Agent 预览用既有读/写契约及原创作边界。 | 同一草稿直切四空间可回原会话、输入、滚动；没资格/预算不给执行；迟到回执留原操作。P0，无新增调度器。 |
| FEA-02 / 参考素材及专业工具 | `src/ui/App.tsx#selectManualReference`、`GenerationReferences`、`ReferencePicker` 与 `asset.get/add`；#115 的引用处置独立 | 投影 `{assetId,assetRevision,slot,include,purpose,rights,allowed}`。选择、绑定与参与按范围各自确认；返焦恢复原触发。外部媒体逐图冻结授权和字节，单镜外部指针待映射。 | 加入后仅确有权限的图能单独参与；拒绝失效、无许可、关闭后迟到、重复粘贴；旧默认独立回归。P0，依赖资产权限和草稿 CAS。 |
| FEA-03 / 专业配置 | `src/ui/VerticalConfigurator.tsx`、`parameters.list/save/applyChoices`、`src/shared/parameter-libraries` | `{ownerId,fieldId,optionId,instanceId?,libraryVersion,expectedDraft}`，配置器保存与写草稿分开。滑块模拟区和真实离散语义不可互换；由 owner 明定连续映射。 | 锁住后保持、重排仍按灯实例、重名不会误写、版本冲突零写；已采用真实版本可回读。P0，依赖 owner / 参数编译。 |
| FEA-04 / 创作编辑 | `src/ui/experience/PromptLoadReview.tsx`、`ExperienceEditor.tsx`、`src/background/draft.ts`、`src/shared/domain.ts#makeSnapshot` | 正文建议携 `sourceJobId,sourceVersion,expectedDraft,scope,mode`、原文/候选原样，显示追加或替换。分离原稿、手改、自动来源块；已核的旧草稿 CAS 可接，所有者自动块覆盖范围需主开发定案。 | 明确采用后只动目标镜头；空正文、未参与却有正文、用户清空、迟到反推、撤原块及新写冲突均保持正确。P0。 |
| FEA-05 / 作品任务 | `src/ui/{Assets,JobDetail,Queue}.tsx`、`src/background/jobs.ts`、`src/shared/series-final.ts`；`job.cancel/reconcile/retry/hide` | 任务投影 `{jobId,attemptId,creationId,planRevision,shotId,archivedReferenceIds,confirmedDelivery?}`；归档附件、实际送达、估算及结算分别标义。派生、回焦复用既有路径。负结果保留原号查询。 | 当前草稿变化后旧记录仍显示原冻结；候选/收藏分列，未知、取消中、汇总统计不误报。P0。 |
| FEA-06 / 专业库 | `ExperienceLibraries.tsx`、`src/ui/Templates.tsx`、`template.adoptExact` 及服务端分支 | 搜索打开模板 `{id,kind,version}` 纯读；收藏走已有实体；“载入配置器”“应用到草稿”“方案另存”分开。混合进入 FEA-17。 | 检索命中后可读回，旧版/错误 kind 不代换；打开目录零变更。P0。 |
| FEA-07 / 人物卡 | `src/ui/Characters.tsx`、`card.save/confirm/trash` 与 `onPickForWorkbench` | 人物选择返回 `{id,revision,activeVersionId,referenceAssetIds}`，同一受信 App CAS；逐图参与及人物开关独立，旧冻结读旧身份。 | 入口回焦；确认换人后新任务读取新版本，旧任务保持；显式空参考集不补图。P0，依赖 FEA-15。 |
| FEA-08 / 我的资产 | `src/ui/Assets.tsx`、`asset.get/add/update/purge`、已有作品与分类来源读取 | `{id,revision,source,collection,rights,actions}` 驱动详情与批量预览。旧资产缺原号或正文不能重建。上传后是否作为参考单独选择。 | 搜索、收藏、取消、回收和恢复按授权；禁止越权、目的混用、回收项发送。P0 复用。 |
| FEA-09 / 系列 | `src/shared/storyboard.ts`、`StoryboardSharedTools.tsx`、`storyboard.preview`、`src/background/series-final.ts` | 统一草稿的 planId/planRevision 与稳定 shotId；单镜覆盖层预览、保存、正式片 `{variantId,knownRevision}` 沿专用事务，重排只改顺序，批量提交勾选快照。不同作用域 Agent 建议需明示。 | 重排不改选中镜和编辑，分镜开关进真实请求；确认某镜不会覆盖别镜的正式片；失效修订重读。P0。 |
| FEA-10 / 配方管理 | `src/ui/Templates.tsx`、`src/shared/domain.ts` 模板替换、`template.adoptExact`。F09 的镜头数据独立 | 读取 `{id,kind,version,variables,stages,capabilities}`；独立草稿/保存生成修订，变量只做白名单文本替换。能力/快捷/完整是否共用登记、编排与自动运行须复核。 | 保存一个新版本并保留旧任务冻结；禁注入求值、缺必填或历史页写入；旧反推设置不迁移。P0 读/复用，P1 聚合目录。 |
| FEA-11 / 设置 | `src/ui/Settings.tsx`、`EvolinkSettings.tsx`、`ProviderSwitch.tsx`、`prefs.save`、`evolink.status`、`src/shared/function-bindings.ts` | 查询 `{connection,authentication,lastChecked,models,functions,revision}`。连接、模型、功能绑定独立；用户点击检测，凭据仍留既有桥；选择主题和比例为本地 UI 偏好。 | 切模型只显示支持项；未知认证、断桥、竞态、错枚举不得显示已就绪，也不发请求。P0。 |
| FEA-12 / 分类反推 | `src/shared/category-reverse-host.ts`、`category-reverse-actions.ts`、`src/background/category-reverse-runtime.ts`、`categoryReverse.request` | 复用 `preview/start/list/check/query-operation/preview-retry-one/retry-one/output-read` 与同套 discover/preview/confirm/undo。保留 `sourceAssetId,batchId,childId,outputSetId,track,callId,attemptId`。历史、视图/复制/保存独立作用域；整体正文走 FEA-04。真通道和可验证报价缺失则阻断。 | 仅整体可零分类；图成功文失败刷新后仅按原号补文；已勾发送槽禁止被静默换图，回收/过修订零写。P0 本地核验，正式通道待授权。 |
| FEA-13 / 色彩工作室 | `src/ui/color-studio/Studio.tsx`、`src/background/color-studio.ts`、`studio.colors.list/save/delete/checkAdoption` | 色板 `{id,revision,sourceAssetId,swatches}`，采用与配置器引用通过原授权，原图处理另启原真实处理。色值/比例的采样方法须真实注明。 | 无效 HEX 拒绝；同源看原色组，锁/过期版本未写。演示色值不转原生模型。P0 复用，P1 新图像处理。 |
| FEA-14 / 画面结构分析 | `src/ui/VisualAnalysis.tsx`、`src/shared/visual-analysis.ts`、当前任务 `job.analysis` | 读 `{sourceAssetId,jobId,recipeId,recipeRevision,sections:[{id?,label,value}],prompt}`；单项/已选段采用复用旧能力。原样保存实际返回栏目；跨条批量与回滚权需定义。 | 证据随原样片和任务，不用当前样片补历史；去重、空段、断开和另一次返回不能覆盖。P0 读，P1 批量。 |
| FEA-15 / 人物制作 | `Characters.tsx`、`BodyViewReview.tsx`、人物原照片与确认任务 | 候选冻结 `{cardId,expectedVersion,sourceAssets,candidateJobId,referenceAuthorization}`。当前能力与可创建候选类型分别读回；未验三视图/临时全身不冒充可采用持久身份。 | 1–5 原照、检查内容类型、未确认前旧身份不变；取消/未产生真实图/候选过期拒绝。P0 现成流，P1 新形体写。 |
| FEA-16 / Agent 岗位 | `src/ui/global-creative-agent/DirectorProfiles.tsx`、`src/background/director-profiles.ts`、`installed-agent.ts` | 岗位 `{roleId,definitionRevision,enabled,knowledgeScopes,preferredModels,capabilityHints}` 分离定义与权限；内置只读，衍生禁用起步。工具发现由可信会话返回；浏览器从未授予预算、图像和写入。 | 展示原修订且衍生不扩权；撤权、断连、真实模型未知不放行。P0，依赖受信会话/角色目录。 |
| FEA-17 / 方案保存与混合 | 原专业配置及 `template.adoptExact`、PortraitLook 的稳定差异/来源、P12 方案库只读预检 | 组合候选 `{main:{id,revision},helper:{id,revision},scope,excludedIds}`，先判断 owner 重叠和锁，再返回 `rows,previewToken,versions`；另存是新版本，不自动用。跨 owner 事务范围需后端定案。 | 任一源改版或重复源阻断，用同一可核差异授权。派生能力不齐时不能把模拟结果当已写。P1，依赖 FEA-03/19。 |
| FEA-18 / 生成预检 | `src/shared/prompt-budget.ts`、`agent.budget`、`storyboard.preview`、`job.prepare/create` | 原 `CreateRequest` 预检给按镜/通道 `{selectedModel,ratio,orderedImages,measured,unknowns,stage,violations,quote?}`，产物资格由宿主。局改请求走 FEA-20；未知费用或权限阻断这里的实际发送。 | 检查零出站，改素材/模型/掩码重算；旧快照不会变；运行与费用各自读回，未知不重发。P0。 |
| FEA-19 / 冲突审核 | `src/shared/installed-agent.ts`、`global-agent-g2.ts`、`agent.undoPreview/undoConfirm/undoCheck`，#115 独立原处置回执 | 同一版本差异、排除项、派生组及 `operationId`。撤销按原操作和实际已写行，筛除未写、已变、跨范围内容；无法跨 owner 原子化不宣称部分成功。 | 确认一次，重复拿原回执；过期、换锁、后继依赖、无权限、重启或连接恢复按原号处理。P0。 |
| FEA-20 / 局部修改 | `src/ui/App.tsx#openContinue` 与原作品“修改这张”链、`src/shared/domain.ts#snapshotReferences`、`src/background/jobs.ts` | 以原 Creation/asset 及版本作为唯一底图，`{parentCreationId,baseAssetId,baseRevision,editText,referenceAssetIds,selector?}` 经过既有编辑冻结。原参考不自动重发。画笔、遮罩、更多处理器待 owner。 | 改图后新候选与父作分开；不带旧身份、正文或附件；缺权限、无图、未知结果时不生成/重发。P0 原链，P1 区域映射。 |

样机单独维护可回放的模拟动作、局部差异和样机回执。所有上述正式数据、权限、运行、费用、历史及持久化须再次在共同工程候选验证。

## 统一修正增量

| 条目 | 本轮前端行为 | 正式接入边界和验收 |
| --- | --- | --- |
| FEA-01/FEA-09 创作模式 | 同一壳内独立单张及系列正文、模型、画幅/分辨率等草稿。全局/单镜选择和轨道折叠独立于执行范围。 | 当前样机写内存。正式沿现有 draft 状态与 CAS。系列和单张须用稳定草稿身份，跨模式不覆盖正文、选镜、锁和方案。 |
| FEA-09 系列策略 | 全局及单镜继承/覆盖、明确锁定、一致性标志、视觉锚点、单镜/选中/全部的预检，按当前序读取稳定 ID。 | 复用 storyboard.ts 和正式片专用事务。真实契约需给每镜 owner/字段锁、锚点可用性和图权、冻结正文、配置版本、冲突原因。请求建议 `{planId,expectedRevision,scope,selectedShotIds,shotPatches,anchors,consistency}`，返回按镜已解析值、权限、冻结索引。复制镜头不继承旧正式片或旧操作号。 |
| FEA-02 明确保留 | 在创作编辑的提示词下直接勾选，五栏和展开编辑共用状态。按人物卡／样片是否实际参与过滤本轮保留项。 | 保留来源与输入勾选一起由宿主校验。既有分组不自动映射为逐图权利。需逐图时按真实资产 ID、修订和用途冻结；停用来源后相应字段不得进入执行。 |
| FEA-05 作品拟合 | 预览等比显示，原始尺寸以随包裁图解码尺寸为准。 | 正式读取图像固有宽高、缩略图和展示资产权利。本地控件不派发裁切；任务冻结不引用当前画面。 |
| FEA-10/18 执行栏 | 快捷配方、模型、画幅、分辨率、数量走统一草稿入口；执行预检由当前模式决定。 | 真实配方 ID 和修订、能力参数、每镜张数上限、报价由既有功能绑定和预算返回。界面保留确认输出、一键、生成与系列一键阻断。 |
| 显示偏好 | 三种密度、主题及栏宽为纯界面状态，通过样机本地存储保持。 | 正式宿主若保存偏好，用现有 UI prefs 范围，独立于系统 DPI、浏览器缩放、业务配置与 Agent 权限。 |


### FEA-18A 底栏拍摄单

- **入口与读取。** 工作台和右侧专业空间共用一个底栏。样机使用同一个 `makePreflightSnapshot` 供拍摄单、预检和执行确认读取。独立业务页面沿用各自布局。拍摄单展示当前计划中的输入、编译设置及范围。提交后的实际附件、提示词及计费仍按任务原号读通道回执。
- **复用与适配。** 正式实现挂同一工作台草稿，沿用 `src/ui/App.tsx` 的 `currentInputs()` 和 `changeInputs()`，通过 `src/shared/domain.ts` 的 `makeSnapshot` 抽取实际选图与正文；以 `src/shared/types.ts#GenerationInputs` 的 `useExtraPrompt` 和现有 `prefs.generationExtraPrompt` 读取及编辑附加提示词。专业栏按具体 owner 返回可切换项及锁定原因。样机只有光影编辑启用开关，专业参数在拍摄单显示当前值。正式能力以申明的参与字段为准。模型、分辨率、画幅和数量直接读当前预检。
- **建议只读投影。** 输入为当前宿主草稿、修订和单张／系列／局部修改范围。每项给出稳定 `id`、`included`、`readiness`、`summary` 及可选 `blockedReason`，按 owner 精确绑定已有修改命令。系列回读每镜目标；局部修改绑定唯一底图、当前修改参考和修改要求。
- **保存、Agent 与恢复。** 展开是纯界面状态。参与开关只使用原草稿写入口和预期修订，Agent 通过相同结构化宿主动作走权限、锁和差异确认。恢复沿用原草稿、操作号及回执，按原途径处理重复提交、冲突与撤销。网络中断时保留当前编辑并核原操作，未获确认前保持可重查。
- **优先级与验收。** P0，依赖 FEA-02、04、18。正向验证拍摄单、原栏和预检双向一致，冻结后旧记录独立。反向验证停用来源连同对应明确保留排除，未知费用呈现未知，换范围不串输入，权限或草稿版本失效时显示阻断与刷新入口。

## 冻结补充 · P06 来源与编译

真实段落来源尚缺共同契约。按正文整体的现有真实字段呈现来源；仅在宿主可返回段落 ID、来源及原版本、人工修改状态和当前草稿修订后，启用可信的逐段来源。旧纯文本保持原样并显示未知；专业编译结果与用户正文分别持有，进执行预检时再由原宿主组合。后续需核对同版本差异、锁、清空、反推迟到和历史回读。见 [参数映射](PARAMETER_MAPPING.md)。
