# 实际入口映射

下表按 `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d` 源码核对。各实现落点应继续使用既有入口；[结构记录](02_contract.json) 中的新增字段尚未注册。

| 范围 | .67 实际入口 | 本包要求 |
| --- | --- | --- |
| 专业库 | `src/shared/parameter-catalog.ts#workspaceParameterLibraries`；`src/shared/parameter-libraries/scene-styling.ts`；`src/shared/parameter-libraries/visual-effects.json` | 已注册 `scene_styling`、`visual_effects`。W01 为 `SC_W01` opening / `SCP_PINK`，M01 为 `SC_M01` reflection / `SCP_FITTING`。同类白名单增加 W02/M04；场景整个字段不等同于窗或镜。效果取 `window_mist` + window、`reflection_mismatch` + object。目录项标识和实例标识分别存取。 |
| 场景结构 | `src/shared/scene-styling.ts#SceneAdoption`、`readSceneAdoption`、`makeSceneBlock`、`applyScenePreset`、`sceneAnchors` | 复用场景锚点来源；采用时处理实例延续、替换和退役。浏览与既有姿态 `scenePoseIssue` 继续执行旧契约。 |
| 配置器 | `src/ui/VerticalConfigurator.tsx` 的 Scene、Visual Effects 采用分支；`src/shared/visual-effects.ts#previewVisualEffects`、`makeVisualEffectBlock`、`visualEffectEditorState` | 显式采用为唯一新绑定生产入口；回读、解锁和清除复用现有控件及选项规则。目标文字和绑定分别保存。 |
| 工作台写入 | `src/ui/App.tsx` 采用/移除、`actionError`、`workbenchRequest`；`src/background/index.ts` 的 `draft.save`；`src/background/draft.ts#DraftStore.save` 与 `src/background/look-draft.ts#LookDraft` | 用 `expectedDraft` 原子写入并校验冲突。无须新增公开 RPC、存储表或偏好。工作台显示同一校验结果。纯文字和旧场景使用原行为。 |
| 校验、编译 | `src/shared/preparation.ts#normalizeGenerationInputs` 调用 `src/shared/parameter-blocks.ts#parameterBlocks`；`src/shared/domain.ts#makeSnapshot`、`generationPrompt`、`snapshotReferences`、`jobFingerprint`；`src/background/index.ts` 的捕获路径、`job.create`、`job.prepare`；`src/background/jobs.ts#JobManager` 的 `createInner`、`prepare` 和发送路径 | 分离字段形状校验和参与本次提交的宿主存在校验。后者只看任务有效场景，按原顺序执行；快捷和一键也用实际冻结请求。任何渠道都不从自由文字恢复 ID。结构变化纳入既有快照与去重依据；附件顺序沿用。 |
| 分镜 | `src/ui/App.tsx` 的单镜预览与提交；`src/background/index.ts` `storyboard.preview`；`src/shared/domain.ts#makeStoryboardSnapshots`；`src/shared/storyboard.ts#storyboardInputs`、`storyboardShotIssue` | 按生效块校验，先应用镜头的 `omitAdoptedEffect` 与锁；现有选镜、按位置反馈、整套预检与冻结保留。 |
| 修改和历史 | `src/ui/Continue.tsx` 的 `editText`、临时 `VerticalConfigurator`、`requestsForContinuation`；`src/shared/domain.ts#creationContext`、`makeSnapshot` 编辑与继承分支 | 临时特效仍附加文字到 `modifications`；底图仍为父作品 `assetId`。在显式继承参数另开新组照的分支，才使用现有参数继承去核验实际生效组合。 |
| 兼容与请求守卫 | `src/background/backup.ts#validateManifest`、`readBackup`、`importBackup`、`exportBackup`；`src/background/look-generation.ts#planLookGeneration`、`verifyFrozenSend` | 兼容 v0.1.66/v0.1.67 无字段的归档；以当前校验器守住可选字段。人像风格现有六库忽略新非拥有字段的采用权限，已生效的输入、正文和冻结摘要仍一起参与校验。 |
| #103 离线联合 | 在 `81fd564dfb815d5b5f3ecb886a67d74540bf3383` 上，对照上述文件只有 `src/background/jobs.ts` 有变化，新增 `createBoundShots` 与同事务队列绑定。 | 原岗位联验以冻结输入为准；沿 #103 真实入口复测有绑定、无绑定及旧备份。不打开额外 Agent 自动采用通道，不独立改变事务、授权或队列逻辑。 |

现成回归入口有 `tests/visual-effects.test.ts`、`tests/scene-styling.test.ts`、`tests/storyboard.test.ts`、`tests/backup.test.ts`、`tests/preparation-backup.test.ts` 与 `scripts/verify-visual-effects.cjs`、`scripts/verify-scene-styling.cjs`、`scripts/verify-storyboard.cjs`。浏览器脚本使用隔离资料及本地 Native 捕获，可用 `PLAYWRIGHT_CORE`、`CHROMIUM_PATH` 指定本机工具；以候选构建的扩展为验收对象。
