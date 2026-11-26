# 说明入口与待复核问题

| 发现 | 固定源码依据 | 后续验收 |
| --- | --- | --- |
| 「显示参数讲解」有独立开关，更新展开状态和 localStorage。另有「参数帮助」搜索面板。 | src/ui/VerticalConfigurator.tsx 的 showHelp、explain、photography.showParameterNotes。 | 合成 DOM 已验证镜头帮助面板反复开关。真实 Chrome 的焦点、滚动、锁与两种正文联动由前端验收。 |
| 行旁 ⓘ 可读变量和选项。部分变量的「控制内容」在主标签或独立详情中显示，内联讲解会去重。 | src/ui/ParameterHelp.tsx 的 VariableHelp 与 ParameterNotes。 | 复核键盘能否到达选项说明、关面板后焦点是否恢复。窄屏 CSS 已定义，长文本及滚动待测。 |
| 当预设已选中时，可展开「预设说明」。预设列表点击会载入该预设，也可在参数帮助搜索面板单独读说明。 | src/ui/VerticalConfigurator.tsx 的 pick(p)、PresetHelp；src/ui/ParameterHelp.tsx 的 LibraryHelp。 | 测试用户能否从预设列表发现独立阅读路径。 |
| 「搜索参数说明」检索 ID、名称、完整／精简提示词及帮助字段。 | src/shared/parameter-help.ts 的 matchesHelp；src/ui/ParameterHelp.tsx 的 LibraryHelp。 | 实际函数验证候选可命中「投影弯曲」。长结果、重名和历史自定义库仍需前端复测。 |
| 说明和完整／精简提示词在同一编辑卡。 | src/ui/ParameterHelp.tsx 的 ItemDetails.commit。 | 后续采用保持提示词，复查色彩语义上的 editedFull、editedShort。 |
| 只改镜头、画质或灯光的帮助字段就会改变对应库的散列，从而影响 PortraitLook 风格 revision。 | src/background/look-owners.ts 第 25 行对整个库计算散列，第 97 行把各库散列拼入风格 revision。候选对比已复现散列变化与正文相等。摄影色彩同属此逻辑，未单独复现。 | 主开发先复跑隔离草稿、历史回执、冻结预览、备份回放及已采用状态。版本处理经审阅后再采用。 |
| CAM14 只有焦距和高度。CAM10 缺俯仰与景别。CAM15 缺拍摄距离。 | src/shared/parameter-libraries/camera.json 的对应 selections。 | 文案注明相应手动动作。需要修改绑定时，由镜头负责人另提实现议题。 |
| 2:3、4:5、3:2、21:9、2.39:1 当前通过文字表达，任务级映射回到自动。 | src/shared/camera-ratio.ts 中 blockRatio 的比例白名单。 | 采用说明后核对实际通道输出尺寸。如需扩展显式比例，逐个通道验证。 |
| 部分妆发对象只有描述，场景选项多由 TS 直接生成提示字段。 | src/shared/parameter-libraries/makeup-styling.json、scene-styling.ts。 | 已有描述字段可承载短文。其余缺项由对应负责人确认承载方式。 |
| 艺术技法预设有 observation，变量与选项主要用标签或运行值。 | src/shared/art-style/catalog.ts、src/ui/ArtStyleEditor.tsx。 | 白名单未包含 observation。继续采用独立候选和入口差距记录，作用区和原字段分别复核。 |
| 人像风格目录有短说明、可展开拍摄简报、使用限制及参数差异和采用回执。 | src/ui/portrait-look/PortraitLookReadOnly.tsx 的 StyleDetails；src/background/look-owners.ts。 | 48＋1 条候选保留原限制，部分可用条目由专业负责人复核。B 的专项深审引用其正式固定结果。 |
| 色彩工作室五个标签页分别承载配色、分析、调色、色库与采用。有单独的摄影组合保存入口。 | src/ui/color-studio/Studio.tsx、LinkPanel.tsx。 | 用 M 的固定交付核对实际串联。逐页分清本地像素处理、设计色板和生成提示词。 |
| 专业反推分观察、候选与采纳；分镜区分主题、镜头与逐镜例外。 | src/shared/professional-reverse.ts、src/background/professional-reverse-adoption.ts、src/shared/storyboard.ts。 | 说明分清图像可见信息、推断值和手动确认，单图不认证具体焦距、ISO 和灯数。 |
| N4 的三级说明仍按候选规则读。 | 原包 06_N4_PRE_FLIGHT_DIAGNOSTICS/three_tier_diagnostics.md。 | BLOCK 指出真实硬约束与处理动作。CONFIRM 解释所缺证据和选择。WARN 描述可保留的效果取舍。等级由 N4 和已有校验提供。 |

现用安装及真实 Chrome 的界面未参与本轮研究。复核发现争议时，记录稳定 ID、原文与固定源码位置。
