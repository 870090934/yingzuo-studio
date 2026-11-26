# 基线差距核对｜SOURCE_FACT vs DESIGN_PROPOSAL

基线：集成提交 `1fb343f3b7f1e7a120f19ea91281453c54169df5`（总控记录的v0.1.66）。本次是读取GitHub源码的**静态核对**，不能推断用户个人Chrome已载入新版。

| 需求 | 仓库已证实的基础 | 现状判断 | 深化需要解决的缺口 |
|---|---|---|---|
| 参数选项自定义文字 | `src/shared/configurator.ts` 含 `custom_values`、`allow_custom`及校验 | PARTIAL | 这不是任意新字段和新库可热插拔 |
| 参数预设、收藏、锁定 | `ConfigState` 含`favorites`、`lockedVariables`；现有专业库按真实ID注册 | PARTIAL | 统一可移植内容包、冲突/复用和稳定版本契约待设计 |
| 自定义创作模板 | `src/shared/types.ts` `Template` 带版本、变量和`kind`；2026-10-31原规格有新增编辑复制导入导出 | PARTIAL | 不能等同任意用户新增专业库或摄影风格自动转化为已注册选项 |
| 人物卡原照与面部三视图 | `CharacterCard.sourceIds/mainSourceId/versions/activeVersionId/referenceAssetIds`，`CardVersion` 一版一资产 | IMPLEMENTED_BASE | 当前面部三视图与独立全身三视图不相同；需多组版本模型 |
| 身材配方 | `Template.kind='body'`、`GenerationInputs.bodyTemplateId`、`Snapshot.bodyTemplate`和`female_body` | IMPLEMENTED_BASE | 身材配方尚非角色卡持久化可选的全身参考组；需明确两者来源权 |
| 全身正/侧/背三独立图 | `types.ts` 的 `CharacterCard` 当前无 fullBodyViewSet 结构 | NOT_CONFIRMED_IN_PRODUCTION | 版本、独立任务、三视资产、确认/选择、重做及能力限制 |
| 角色卡拥有多套妆发、服装、饰品 | 现有 `makeup_styling`、`wardrobe_styling` 独立 | PARTIAL | 需要引用绑定集，不可直接混为人物身份永久属性 |
| 任意用户内容包导入并注册 | 内置库由 `parameter-catalog.ts` `builtinLibraries/workspaceParameterLibraries`构成 | NOT_CONFIRMED_IN_PRODUCTION | 需安全声明式注册、owner匹配、命名空间与schema迁移；不要先支持任意可执行代码插件 |
| 同一角色跨镜锁定与引用 | #59已有镜号和逐镜继承/例外，#53已支持角色忠实还原 | PARTIAL | 角色造型包/全身视角/服装锚点跨镜引用需统一 |
| Agent程序化建议 | 历史ArtDirection规划首期Agent读取与建议，非默认执行 | DESIGN_STAGE | typed工具能力、最小权限、dry-run、用户确认、CAS、审计 |

## 重要风险
1. **不是“角色卡锁死一切”**：卡默认只约束面部身份结构；肤色、身材、服装、妆容按当次文本、参考与明确锁/方案决定。全身组是新增可选来源，不得默认为永久身份属性。
2. **全身三视图不是身材模板的可视化副本**：两者来源、版本、授权分离；不能用未确认模板自动更换人物比例。
3. **内容导入≠可用新owner**：未知libraryId / optionId只能显示为未映射/人工检查；用户方案可复用现有合法owner，不允许导入JSON跳过运行时授权。
4. **图像参考显式勾选**：人物卡有新增图片不意味着这些图片自动进入任何模型任务。
5. **素材权利/隐私**：外部图库、用户人像、角色设定图的展示、模型输入、分发权限分开；不复制真实用户资产进GitHub。
6. **不覆盖历史**：移除一个角色造型集或更新库，不得重写已冻结历史创作。

## 静态来源
- [2026-10-31人物卡首版原规格](https://github.com/870090934/yingzuo-studio/blob/dev/collaboration/specifications/archive/docs/superpowers/specs/2026-10-31-%E4%BA%BA%E7%89%A9%E5%8D%A1%E6%8F%92%E4%BB%B6%E8%AE%BE%E8%AE%A1.md)
- [v0.1.66 types.ts](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/types.ts)
- [v0.1.66 configurator.ts](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/configurator.ts)
- [v0.1.66 parameter-catalog.ts](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/parameter-catalog.ts)
- [v0.1.66 domain.ts](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/domain.ts)
- [v0.1.66 face-morphology.ts](https://github.com/870090934/yingzuo-studio/blob/1fb343f3b7f1e7a120f19ea91281453c54169df5/src/shared/face-morphology.ts)
- [#53 wardrobe](https://github.com/870090934/yingzuo-studio/pull/53), [#59 storyboard](https://github.com/870090934/yingzuo-studio/pull/59), [#63 reverse](https://github.com/870090934/yingzuo-studio/pull/63)
