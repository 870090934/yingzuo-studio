# 映作｜静态人像制作专业模块深化指导 V2.0

日期：2026-11-26。编制：GPT 产品艺术顾问。适用对象：场景布景与道具、视觉特效、分镜叙事三个独立专业全栈 Agent，Codex 总控及主开发。

## 1. 本轮性质与执行顺序

负责人已确认深化三个模块的指导。本文档是在 [原 V1 指导](https://github.com/870090934/yingzuo-studio/tree/d75ad539bb0032b4a58cd646b683ebd1f68000d8/collaboration/specifications/portrait-production-modules) 基础上的专业设计扩展，不重建工程、不另立同名模块、不要求停下已经进行的正常开发。V1 原件、#48 共用指导、#50 总控协作及用户最新开发授权继续有效。V2 负责提供更深的专业内容、设计方法和验证样例。候选字段、预设及案例是实施建议，实际库的稳定编号、具体交互和选项数量由专业 Agent 根据真实研究确定。不要把文档里示意值标成已安装能力。超出原确认范围的新功能，记录为待产品决定。

- [场景布景与道具 V2](场景布景与道具-专业深化-V2.0.md)
- [视觉特效 V2](视觉特效-专业深化-V2.0.md)
- [分镜叙事 V2](分镜叙事-专业深化-V2.0.md)
- [现有专业模块指导与深度核对](现有专业库深度核对与改进建议.md)：诊断和后续建议，不是重开九库的开发命令。

先读本文件、对应 V1 及 V2 专业稿。已完成 V1 的实际实现可以增量吸收；未启动的对话以 V2 指导作为研究起点。三模块并行，成熟即交付，分镜不强制等待其他两库上线。需要的尚未支持属性可保留为明确人工方案，待专业库支持后再映射。只研究静态图片，不打开动作运镜视频，不开发视频、动态运镜、三维人体编辑、通用图形渲染或完整 ArtDirection。

## 2. 真实基线与已有能力

固定参考提交 [9ef1bc01352bf2812226f2a81a07b3df4ddecf7a](https://github.com/870090934/yingzuo-studio/tree/9ef1bc01352bf2812226f2a81a07b3df4ddecf7a)（v0.1.62）。总控在 [#50 项目状态](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7176364902) 报告 D 盘安装、583/583 测试、三专业模块已集成、个人 Chrome 本轮内存版本未另核对。真实成片仍由使用者验证。执行时确认当前集成 HEAD，不让已有 Agent 回退到旧固定提交。

- D:\YingzuoStudio\repo 为主仓，worktrees 为独立工作树，packages 为安装包，runtime 为本机安装和 Native 桥。具体目录由总控分配；不能在同一工作树并行写入。C 盘兼容入口不再作为新项目工作区。
- [#48 共用指导](https://github.com/870090934/yingzuo-studio/blob/0312571a12cef88f4e34add3562ca55413074093/collaboration/specifications/portrait-specialist-modules/共用并行开发指导-V1.0.md) 与 [#50 接管指导](https://github.com/870090934/yingzuo-studio/pull/50)。
- [#28 人像方法](https://github.com/870090934/yingzuo-studio/blob/437bdfa573c6bdd97100239b3e6ccb4f87668aca/collaboration/PORTRAIT_METHODS_AND_VISUAL_EVIDENCE_2026-11-26.md)；[#46 原完整风格指导](https://github.com/870090934/yingzuo-studio/pull/46)；[#49 48 套研究](https://github.com/870090934/yingzuo-studio/tree/01da7c7efb63e892bb26aae012ffdea54a67e7a9/collaboration/specifications/s03-art-direction/portrait-first/portrait-library-v1)。
- [#52 妆造](https://github.com/870090934/yingzuo-studio/pull/52)、[#53 服装](https://github.com/870090934/yingzuo-studio/pull/53)、[#55 姿态](https://github.com/870090934/yingzuo-studio/pull/55)。已有真实手动采用路径。
- 工程：src/shared/configurator.ts、parameter-catalog.ts、parameter-blocks.ts、parameter-help.ts、domain.ts、camera-ratio.ts、src/background/jobs.ts、look-owners.ts、look-generation.ts、src/ui/VerticalConfigurator.tsx、App.tsx。当前 Look owners 仍是原六库；妆造、服装、姿态是工作台手动专业模块，不能因已安装就认为 Look 可逐键自动采用。服装有 wardrobe adoption；姿态有专用来源和支撑物校验。复用实际数据通路，不另建队列、资产、配置器框架或模型通道。

现有 ParameterBlock 的 libraryVersion/presetId 限于 photographic_color；lookChoice 有实际存取；不得随意增加专有字段后只在内存中显示成功。当前 Choice 的重复层机制仅 skin/lighting，场景多物件、特效多层如确需扩展，主开发协调最小真实结构。优先实现有明确编辑槽、单项采用和稳定来源的可用版本，避免为了理论上完整的模型重做系统。

## 3. 艺术研究方法

本轮实际查询 VSC 风格图谱：environmental-portrait、minimal-interior、liminal-space、dreamcore、surrealist-photography、digital-double-exposure、light-painting、fashion-editorial、surrealist-fashion、goth-fashion 的定义、可见特征及部分近邻区分。此前也已实际读取 early-ccd-camera-look、soft-focus-photography、hard-flash 等条目。三份指导引用具体条目链接，案例和参数分解为映作原创研究方案，不等于 VSC 的原作品或精确复刻。VSC 是专业二级参考，不是物理真实性、摄影史或某个模型效果的自动证明。研究有需要时可继续核对原作者、机构和技术资料。

VSC 资源遵守会员只读与额度限制；不遍历、导出、镜像整库；只记录必要概念、来源、独立分析和自拟参数。短期媒体地址不做生产资源路径；不把未获复制或模型发送权限的图片放入仓库、安装包或生成请求。本次只取文本定义，未打开样图或生成真实图片，不用动态视频库。后续视觉示例按许可获取；原创示意、实际成片、机构参考、待补状态分开。

专业设计每项需回答：它控制什么？成片中哪两处能看见？与最相近项区别在哪？改动一项如何保留其余？哪个模块拥有最终值？采用后长短正文如何改变？哪些效果只是一种生成意图而非精确物理/像素控制？同条件对照比多堆风格名字更有用。

## 4. 属性归属与共同交付

| 最终属性 | 负责模块 |
| --- | --- |
| 原始人脸结构和身份、当前参考角色 | 人物卡与显式输入 |
| 衣物/饰件本体、肤质与妆发、身体比例、手势和承重 | 服装、肤质、妆造、身材、姿态各自拥有 |
| 场景布局、建筑、地面、真实陈设、道具的存在及固有色 | 场景布景 |
| 镜头、画幅、景别、拍摄距离、机位、透视 | 镜头 |
| 实际照明、灯位、体积光、水波焦散、薄雾扩散（既有 FX） | 光影 |
| 柔焦、光晕、镜头内部鬼影、普通运动模糊、曝光及颗粒 | 相机画质；不由特效重复控制 |
| 摄影全局/分区色彩、实体色板的明确采用 | 摄影色彩/Color Studio |
| 额外视觉元素、指定区域的幻想叠影/悬浮/折射意图 | 视觉特效 |
| 画法、媒介、载体纹理和人物/背景艺术化 | ArtStyle；其既有授权约束仍有效 |
| 逐镜顺序、共享事实、局部例外、独立结果 | 分镜；不另造各专业参数的真相 |
| 综合风格建议与以后跨模块艺术指导 | PortraitLook / 后续 ArtDirection |

UI 必须支持按需选项、保存、锁定、清除、沿用原设定、完整精简预览、显式采用；特殊模块可增加专用交互，不强行三栏容纳所有东西。各新字段有清楚可见的专业区别与来源。用户锁/参考选择与明确当次修改优先，浏览图例不改变草稿、不启动生成；合法取消后旧语句完全消失。全局配方、用户手写、已有任务快照及历史作品保留。实际附图仅来自本次勾选，绝不自动带研究示例。专业 Agent 自主完成艺术设定和实现，必要时提出技术依赖，普通技术决策不用请示负责人。

采用现有任务和备份机制，真实本地请求捕获检验最终文字与附件，保留旧工作台兼容；不得将合成回执宣传为真实模型效果。使用 Node 24 和现有 check/test/build，实际相关流程可做隔离浏览器验证。各 Agent 交付专业说明、结构化数据、必要图例、可用入口、已知限制和固定 SHA，直接报告总控与主开发；主开发统一构建、集成和本机更新。默认不做完整备份，保留必要程序回退；不可逆数据迁移、删除用户资料、额外费用及正式发布须单独授权。无额外阶段审批，不重复唤醒正在工作的 Agent。

## 5. 共享通信与使用反馈

只复用 [PR #50](https://github.com/870090934/yingzuo-studio/pull/50) 项目状态与待讨论事项，沿用两项顾问研究问题的原记录。场景、特效、分镜三稿已是获准的深化指导；附带的九库改进建议尚未成为新的开发任务。总控与 DOT 只转达已确认事项，收到后复用原任务和分支，避免因新增文档重复创建对话。用户仍手动创建未建的三个长期 Agent；其余消息、技术交接及安装由总控协调。
