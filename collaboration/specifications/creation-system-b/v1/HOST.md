# 实装宿主与共同审核清单

本表在 0.1.67.4 的固定对象 82ec1f7 上读取。状态分为有真实入口、既有入口需限域、待映射、依赖联合契约。候选名见 [接口](CONTRACT.md)。

| 能力 | 实际文件和符号 | B 的边界与待决 |
| --- | --- | --- |
| 专业编辑、两种承载 | `src/ui/App.tsx:234,247` 的 `commitSpecialistBlock/openParameters`，`src/ui/VerticalConfigurator.tsx:52,331`，`src/ui/common.tsx#Modal` | 公用原选择和按 owner 编译。两个独立挂载不能同时写同一草稿；侧展、放大与独立页由前端核实真实容器及焦点。 |
| 当前专业库和版本 | `src/shared/parameter-catalog.ts#workspaceParameterLibraries`，`src/background/parameter-upgrade.ts#currentProfessionalLibraries/listParameterLibraries`，`src/background/look-owners.ts#readOwners` | 12 个手动工作台库，Look 只有相机、摄影色彩、光影、肤质、身材、画质六 owner。前者包括妆造、姿态、脸型、服装、场景、特效，其写能力各归原宿主；ArtStyle 独立授权。参数列表含升级能力，不能当零写投影。版本显示标签以外还要核定义摘要。 |
| 单选、锁、预设和选择 | `src/shared/configurator.ts`、`parameter-locks.ts`、`parameter-blocks.ts`，`src/background/index.ts:225,237` 的 `parameters.applyChoices/save` | 可复用 owner 正常编译、锁与条件可见性。后两接口写的是现有配置域，禁止借用来替代当前草稿的批量原子采用。多变体比例或强度以真实 owner 通道为准。 |
| 摄影组合与历史 | `src/background/look-context.ts#readLookContext`、`look-write.ts#LookWriter`、`look-draft.ts#effectiveBlocks`、`look-generation.ts#planLookGeneration` | 已有 Look 自己的 preview/approval/receipt。schema 2 的打开、检查可能创建账本或收据。不能以此实现 B05/B11 零写接口，不能把 Look 收据当跨域收据。 |
| 现有方案存储 | `src/ui/Templates.tsx`、`src/background/index.ts:318` 的 `template.save`、`src/shared/types.ts#Template` | reverse／continue／generation／body 已分域，保存更新版本。generation/body 有真实版本 CAS，但现有模板同 ID 更新当前定义，完整多修订方案库、封面权限和局部派生均待映射。旧快照保存原版本，不由模板当前值倒推。 |
| 草稿与媒体权限 | `src/background/draft.ts#DraftStore`、`src/background/look-draft.ts#LookDraft`、`src/background/store.ts#Store.write`，`src/background/index.ts:286–292` 资产入口 | 写前核对预期草稿、owner 和目标修订；旧 Chrome storage 与 IDB 不跨域承诺原子。普通 `asset.add(setDraft:false)` 已写库，不能当草稿或授权操作试跑。新域存储和落库由 A 独写。 |
| 从分镜或成片读冻结 | `src/shared/domain.ts#makeStoryboardSnapshots/snapshotReferences/generationPrompt`，`src/shared/storyboard.ts#readFrozenStoryboard`，`src/background/jobs.ts#storyboardPreview/finishInner`，`src/ui/JobDetail.tsx`、`src/ui/Assets.tsx` | 从获准查看的 Creation 和关联 Job 读快照。逐镜键为 `planId/revision/shot.id`。`finishInner` 以 `snapshotReferences(j.snapshot)` 写入 `actualReferenceIds`，该数组只证归档选图。逐图上传和通道用途须有同一原请求的发送证据，否则分别标未知。旧记录缺项保留未知。 |
| 分类反推双向 | #115 固定包，`src/ui/professional-reverse/Result.tsx`，`src/background/professional-reverse-adoption.ts#ProfessionalReverseAdoption`，原 `App.selectReference/loadPrompt` | 现有原图专业反推已可独立预览采用。#115 的分类三动作当前未注册于基线，A 的 A05–07 实现与八类图片槽映射均依其审核。B 传候选和入口意图，不能隐式启用发送开关。 |
| 参考素材与局改 | `src/ui/GenerationReferences.tsx`、`ReferencePicker.tsx`、`ModificationEditor.tsx`、`Continue.tsx`，`src/shared/domain.ts#makeSnapshot` | 当前素材用途与勾选由宿主，局改底图唯一为本作品。局改表单是局部状态，未核可写宿主的建议只用于审阅；不能写父记录或生成。 |
| 外部资产源 | 现有 `App.openParameters`、`ReferencePicker`、`App.selectManualReference`、`draft.save(expectedDraft)` | 当前选择器读本地素材，外源适配、同一目录/Agent 限域读、新字节暂存和按槽原子采用待接。原资产岗裁决权利和冻结，前端核七类实际入口。详见 [B17](B17-external-assets/README.md)。 |
| 生成参数 | `src/ui/App.tsx#workbenchRequest`、`src/shared/camera-ratio.ts`、`src/shared/prompt-budget.ts`、`src/background/index.ts#job.create` | 控件显示与真正有效参数分开。画幅由既有 camera 派生，通道／模型分属已有选项；可预览范围不等于可原子混写。预算分 UTF-16、UTF-8、附件和通道，当前拍摄需独立确认。 |
| 导演现有会话 | `src/ui/global-creative-agent/WorkbenchCreativeAgent.tsx`、`src/background/global-agent.ts#readonlyAgentReader/createAgentSession`、`global-agent-g2.ts/global-agent-g3.ts` | 已有本地计划与只读投影；#90/#91 五个接口是独立研究，不默认注册；已有 G2/G3 机制并不自动授予新卡写入和运行权。 |
| 导演文字试点 | 基线提交 `82ec1f7`、`collaboration/verification/workbench-native-consultation/README.md` | 现有隔离 Codex 登录文字咨询，用户问句与渠道边界沿原入口。无图片出站许可；自动建议不能借试点隐式发请求或换通道。 |
| 持久对话、会话租约与项目 | `src/background/installed-agent.ts#createInstalledAgent`、`global-agent.ts#AgentScope`、`draft.ts#DraftStore`、`store.ts#TABLES`、`preferences.ts` | 临时 Map 会话按窗口、标签和文档，常规对话 React 内存，暂无持久项目／关联。通道 URL 与本地项目区分。保留工作台、对话上下文与授权长期偏好独立，恢复使用公共差异。 |
| 任务、结果和撤销 | `src/background/jobs.ts#JobManager`、`#job.reconcile`、`src/background/look-write.ts#LookWriter` | 采用和生成分开。回执未知只查原号。撤销按目标后值、代次、来源和当前锁，冻结作品和任务仅查看。旧 Look 撤销不能跨存储用。 |
| 备份 | `src/background/backup.ts#exportBackup/readBackup/importBackup`，`src/shared/draft-comparison.ts#draftSignature` | 既有 ZIP/草稿比较可参照。新版本、封面、来源和关联需要实际闭包与冲突口径。copy 重映射外部关系；镜内 ID 按同源保存，拒绝跨原作／副本拼接。 |
| 主导航、五栏与草稿 | `src/ui/main.tsx`、`App.tsx#DialogState/refresh`、`DraftStore.save`、`ReferencePicker`、`global-agent.ts#search_assets`、`Queue`，#114 前端研究 | 当前一个 App、一条现用草稿和原后台队列。四项主导航、三种启动偏好、多草稿目录、跨域搜索和五空间承载见 [B15](B15-workspace/README.md)。属宿主待接，不以现有单条 CAS 或局部搜索冒充支持。业务采用、冻结和调度保持原路径。 |
| Series Studio 和全局执行 | `App.activeStoryboard/workbenchRequest/submit`、`Continue`、`Storyboard`、`domain.makeStoryboardSnapshots`、`JobManager.createInner/finishInner` | 原「拍一套」及单镜沿旧入口，后端接受真实选镜数组。多选、候选与正式片、锚点依赖、系列方案和资产详情入口待审。[B18](B18-series-studio/README.md) · [共享底栏](B15-workspace/底部全局生成控制栏.md) |

## 请主开发与 A 资产岗共同裁决

| 决策 | 实装差异 | 本稿落点 |
| --- | --- | --- |
| 三种分类动作与跨入口六目标 | #115 的产物行有 outputId/track。导演、方案和局改没有同形产物。 | A 审核同一发现／预览／确认／撤销内核的来源适配。B 不伪造 outputId。当前不支持的目标维持说明或可明确确认的文字编辑。 |
| 目标代次与按 owner 解析 | Look、普通草稿、方案、临时表单现有修订来源不同。 | 统一展示定位键与目标修订，宿主按本域实读。旧无代次和跨存储组合不提供精确逆操作。 |
| 可信确认与跨域原子 | 旧慢路径及多存储不等于批量原子。 | A 定唯一公共凭据、摘要、事务和回执。不可原子目标组合预览即告知，用户可另选可执行子集重新预览。 |
| 方案发布和封面授权 | 现只有四类模板当前版本和资产引用，暂无通用计划版本库。 | B08/B11 可先做纯读。A 对 B09/B12 的 schema 分域、备份与封面用途联审后才允许持久化。 |
| 导演触发与状态关联 | 文字试点并无后台自动触发许可。 | 先接本地可计算建议。自动远端、报价、工具、用途由既有通道审核，反馈原样保留用户选择。 |

## A 线隔离联测对照

隔离分支 `codex/category-reverse-offline` 固定在 `d103224fa59f3f82f665ad370b152d3fc6cca951`。此版本的受信工作台入口为 `categoryReverse.request`，可做按类别派发预检、启动、查原操作、列出批次、检查、取消或重试分类子任务，以及按原资产、输出修订和用途读取结果。分类专业映射复用 A03 的已冻结注册表，B 只提供调用方合约和夹具。

同源整体正文另有 `save-overall`、`preview-apply-overall`、`apply-overall`、`preview-undo-overall`、`undo-overall`。适配器绑定发起文档、草稿代次、原图、输出修订及正文采用权限。采用和撤销通过同一草稿事务写正文及回执，撤销校验正文修订和后值，保留其余草稿改动。其预览会签发临时确认凭据，因此不能直接用作 B 的纯读差异。

隔离版本仍需联合审核批量动作发现与预览、导演候选来源适配、素材/专业配置/创作编辑/局改/生成参数/整套方案六目标的能力登记，以及跨目标的原子性与定向撤销规则。主开发唯一写共享 RPC、冻结快照和调度。A05–07 唯一写动作、目标、回执、资产关系及其共享类型。A03 唯一写专业映射。B 不挑入 A03 补丁。

总控回执记录三套定向测试共 20/20（`category-reverse-preview`、`category-reverse-professional`、`category-reverse-runtime`）及 TypeScript 检查通过。B 本轮对照上述提交中的入口和撤销代码。该结果归 A 线隔离候选，不作为 B 线或现用工作台验收。

主开发联合审核对照 `568780139f39c0c33709bdd4f1013bae90c0911c`。该隔离提交已接分类输出的三动作，`discover-actions` 读取真实输出 ID 和修订，`preview-actions` 可创建带 `previewId/previewDigest` 的待确认状态。六类目标中的非分类导演方案仍待来源适配。B08/B11 只用已授权纯读宿主。B11 浏览纯差异期间禁调 `LookWriter.open/inspect`、`parameters.list` 和 `preview-actions`。受信工作台的用户主动进入确认流程后，才重新读取当前状态并独立取得正式预览。
