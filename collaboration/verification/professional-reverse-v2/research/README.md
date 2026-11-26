# YZ-REVERSE-02 专业参数映射核对

供主开发与前端采用。依据为 [#63 固定规范](https://github.com/870090934/yingzuo-studio/tree/380fe105badced48161c61e4aaca1ae55d11c758/collaboration/specifications/professional-reverse/config-pack-v2) 和 [v0.1.64 集成源码](https://github.com/870090934/yingzuo-studio/tree/c1d03c1410fe48c99f9146c1ad06572309ba626d)。本目录记录合成样例的匹配与真实 owner 的离线结果。模型视觉准确率、生产存储事务和真实 UI→后台请求次数需各自取证。

## 运行时差异

- 实际从 `workspaceParameterLibraries` 读到 10 个 JSON 库及 TypeScript 构建的 `scene_styling`。10 库共 248 个字段，逐字段 ID、名称、选项数与规范一致。37 条种子的三元组、现行名称及字段内别名在此基线全部唯一命中。候选字段范围由任务冻结的目录决定，采用前再与当前库版本核对。
- **Scene 两个示例要修正**。源码构造函数给选项加前缀。摄影棚最终是 `scene_styling/type/SC_T_STUDIO`，居住室内是 `scene_styling/type/SC_T_HOME`。裸 ID 均被真实验证器拒绝。姿态引用的场景对象却使用对象域的编号，如边椅 `S04`。场景字段选项是 `SC_S04`，两种坐标不能互代。只选场景类型产生一项选码、零锚点。
- ArtStyle 独立 catalog 中 `screenprint/V25/dots` 是有效的印版痕迹组合。背景丝印推荐需绑定 mode=background、primary.target.kind=background。让用户在真实编辑器看完整效果，包括 preset 自带的媒介和强度。照片上的规则点径与明暗相关才能支持丝印外观，重复点状墙纸只够描述图案。叠加到具名叶区需实际 baseId，人物、整幅或具名区域还需 owner 当前审批。看到网点不会生成授权。
- 窗后薄雾与印刷网点可同时观察。前者属于空间介质，后者属于图面印痕。特效 owner 的 window 区域还需要具体对象文字、相容景深层与强度，使用一个效果槽。当前目录没有 `face_morphology`。单独开发的面部库不进入此版映射。
- `LA`、`LH` 是指定灯源的字段；`SD`、`FX` 是全局多选。肤质的本批四项均为全局字段；材质覆盖层另走真实层结构。选项属于库不代表可以在全局 selections 下写入。

## 从视觉证据到可采用项

[逐项判据](seed-criteria.json) 以 `libraryId/variableId/optionId` 回连规范，含每项的最低可见证据和近邻反例。`match` 表示证据充分时存在可供选择的唯一词义；`review` 表示即使词义唯一仍需确认机位、归属、目标或其他上下文。界面默认全不勾选，逐项采用时以真实 owner 能否保留其他字段为准。

| 结果 | 判定和界面动作 |
|---|---|
| 已匹配 | observed，字段获准，名称或经审定的同字段别名唯一，证据支持。只显示候选与差异；有锁或专用 owner 条件时仍受以下门禁约束。 |
| 需确认 | inferred、同字段多义、同属性跨库冲突、来源或作用层待核实。列理由与可选方向；用户在当前配置器确认真实目标。多张人物脸未指定目标时只观察。 |
| 仅观察 | candidate=null、unknown、目录外、无匹配、歧义无法解决，或单图只见外观而无足够证据。已有卡的面部只展示描述。unknown 携带候选属于协议错误，不能降级为可采用。 |
| 受保护 | 卡的保留发型、肤质、身体、角色服装、既有参数锁或不兼容 owner 限制。保留可见证据，显示阻断原因；样片不能解锁。身份、锁、修订或 source 变动使旧采用预览失效。 |

## 逐库采用边界

| owner | 核对对象与采用限制 |
|---|---|
| camera_variation | 从可见身体裁切及占幅判景别；S05 须人物是主要主体。“全身景”只有头脚证据时留待确认。R03 的“上半身”只用于词义匹配基准，实图需区分胸口 S10 与腰髋 S09。单独采用 S10 应保已有 F10 和 C01；画幅传输、物理焦距均另行确认。 |
| lighting | LA02/LA04 要确认画面与人物左右、坐标和现有灯实例，LH05 只说明半影过渡。SD02/FX01 按当前多选规则处理；同槽替换或冲突须展示实际差异。 |
| skin_surface / female_body | 明确所指人物、卡修订、保留项。毛孔需要可辨纹理；受光微光不等于固有肤色。BT03/WA02 需要明确适用身材对象与可见轮廓；不执行基础模板联动填充，遮挡只观察。 |
| image_quality / photographic_color | SH03 也出现在肤质库。颗粒只能建议外观。SA03 与低彩度常指同一成片属性，出现重叠由用户选 owner。保留已有调色、色板及其 revision，通过 colorAction 更新；不从文字虚构色卡。 |
| makeup_styling | eyeliner 的“短上扬眼线”与 hair_form 的“齐颌短Bob”分别是字段内别名。发型保留时阻断发型，独立眼线候选仍可预览；妆、发、肤质和身份分开。 |
| wardrobe_styling | 确认外搭、父衣件、角色锚点及子项锁。只看见配色不能补一件开衫，改衣件若牵连已锁颜色或明细须提示冲突。经 wardrobeFieldVisible / changeWardrobeField / makeWardrobeBlock。 |
| pose_expression | 确认人物、动作、左右和参考姿势保留项。闭唇微笑或自然睁眼只属于表情。previewPose 检查必须填写的接触目标；已有绑定经 scenePoseIssue 验证真实场景锚点及可承受的动作。 |
| visual_effects | 经 previewVisualEffects / makeVisualEffectBlock 校验窗后薄雾的目标、区域、层次和强度。已有另一槽效果时展示替换差异。 |

自定义正文、旧参数块缺结构、owner 无法安全合并时，仅列候选并引导进入现有编辑器。用户采用前保留源图、人物卡及其修订、字段锁、草稿签名、注册表和层/对象绑定。确认时复核后仅写选中项；多选项不得默删相邻合法选择。即使词义已匹配，缺目标或审批也不能塞入普通 Choice。

## 重放与交付范围

仓库根目录使用项目已有 tsx 运行 `node --import tsx collaboration/verification/professional-reverse-v2/research/verify.mjs`。本机独立树实测使用共享项目依赖 `node D:/YingzuoStudio/repo/node_modules/tsx/dist/cli.mjs collaboration/verification/professional-reverse-v2/research/verify.mjs`。需本地具有固定 #63 Git 对象；首次可用 `git fetch --no-tags origin refs/pull/63/head` 取得。重放直接加载工作树的 TS 注册表、Scene、姿态、ArtStyle 与效果 owner，读取固定规范中的输入。详情见[20 条验收判据](验收矩阵.md)。工程端可据此录制独立单图、一次现有通道的离线请求捕获。
