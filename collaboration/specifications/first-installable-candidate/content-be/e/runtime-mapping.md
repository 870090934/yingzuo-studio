# 真实入口

入口在 `.67` 和 #103 逐项核对。Git 路径以仓库根为准。

| 业务 | 源码与标识 | 验证约束 |
| --- | --- | --- |
| 帮助注册与呈现 | `src/shared/parameter-help.ts` 的 `variableHelp`、`optionHelp`、`presetHelp`、`matchesHelp`；`src/shared/parameter-catalog.ts` 的 `workspaceParameterLibraries`；`src/ui/ParameterHelp.tsx` 的 `VariableHelp`、`PresetHelp`、`LibraryHelp`，其中 option/preset 的详情也读取 `usage_tips`；`src/ui/VerticalConfigurator.tsx` 的 `photography.showParameterNotes` | 只改当前对象允许的现有帮助字段；`parameter_guide`、`color_intent_zh`、`observation` 仍为候选外映射。 |
| 已保存参数库 | `parameter-library:<id>` 存储在 `meta`；`src/background/parameter-upgrade.ts` 的 `currentProfessionalLibraries`、`enrichSavedLibrary`、`listParameterLibraries` | 检查自动补齐触发、用户原文优先、设置版本。 |
| 风格目录与库散列 | `src/background/look-owners.ts` 的 `readOwners`、`digest`、`catalog`；`src/shared/portrait-look-photography.json` 以卡 ID 取材 | `readOwners` 的相机、摄影色彩、灯光、肤质、身材、画质为全量散列输入；正式风格 revision 是自身 revision 拼六库散列。妆发注册库在这六库之外。 |
| 採用与撤销 | `src/background/look-write.ts` 的 `LookWriter.open/inspect/dispatch/check/history`；`src/background/look-draft.ts` 的 `LookDraft`，及 `src/background/draft.ts` 的 `DraftStore` | 保留现有 CAS、草稿、采用位置和回执。 |
| 实际生成预览与入队 | `src/background/index.ts` 的生成预览与入队 handler 调 `src/background/look-generation.ts` 的 `planLookGeneration`；`verifyFrozenSend` 核验冻结，`src/background/jobs.ts` 的 `recover/reconcile/retry` | 验证旧版采用、对照重预览、单次本地发送、身份引用、工作台默认、原任务 ID 及冻结字段。 |
| 单张与逐镜画幅 | `src/shared/camera-ratio.ts` 的 `blockRatio`；`src/shared/domain.ts` 的 `makeSnapshot/makeStoryboardSnapshots`；`src/background/portrait-look.ts` 的画幅派生；`planLookGeneration` 的工作台一致性门禁 | R02=3:4，R04=auto。用普通单张和逐镜分别验冲突与最后请求；已采用 Look 的生成入口保持原普通单张范围。 |
