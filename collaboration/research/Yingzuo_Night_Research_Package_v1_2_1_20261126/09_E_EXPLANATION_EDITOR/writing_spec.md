# 专业说明写作规范 V1.2
## 实际工程依据
固定参考 `1fb343f3b7f1e7a120f19ea91281453c54169df5` 的 `src/shared/parameter-help.ts` 已定义 `control_content`, `description`, `visual_effect`, `recommended_usage`, `technical_notes`, `usage_tips`, `core_combination`。`variableHelp` 使用 control_content/description/technical_notes/usage_tips；`optionHelp` 使用 description/visual_effect/recommended_usage/technical_notes；`presetHelp` 使用 core_combination 加 optionHelp。`matchesHelp` 同时检索 ID、name、prompt、short_prompt 和所有help字段；`validateHelp` 验证字段类型。实际显示与覆盖仍须检查当前 UI。新字段非默认授权范围。专用 owner 不能假设同一 JSON 格式，先核对实际承载结构。

## 分层写法
| 对象 | 字段 | 写法 |
|---|---|---|
| 变量 | control_content | 直接说明改变的画面维度，先区分其不控制的近邻项 |
| 变量 | description | 通俗定义与原理，首次出现的术语解释 |
| 变量 | technical_notes | 物理/模型/视觉适用边界、所属owner |
| 变量 | usage_tips | 如何按目标选、怎样与其他项搭配 |
| 选项 | description | 独有特征，与相邻选项对比 |
| 选项 | visual_effect | 具体可见结果：轮廓、明暗、纹理、空间、色彩、对比或叙事；注明依赖 |
| 选项 | recommended_usage | 具体拍摄对象、景别、场景、目标 |
| 选项 | technical_notes | 常见误区、限制、相关参数 |
| 预设 | core_combination | 真实参数组合与选择逻辑，不伪造新增选择 |
| 预设 | description / visual_effect | 解释整体美术方向及可见结果，不只复述参数名 |
| 预设 | recommended_usage / technical_notes | 适用拍摄、何时改用另一套、可调整维度 |

默认短说明一至两句，详细说明按现有字段展开，总量按内容必要性；不是固定字数考核。建议变量80–180字、选项60–180字、预设120–280字（所有相关字段合计，复杂项目可增）。简短说明不等于完整提示词。不要重复同一句、同义词循环、价值判断、虚假精确数值或无意义的“按需求选择”。如字段缺失而实际UI不支持，先报告，不私增schema。用专业词时给可见判据；例子应为合成情境，不能误作已生图效果。

## 入口研究（不擅改界面）
核对全库现有“详细解释”开关、每选项的帮助折叠、预设详情、搜索可读文本；目标是默认界面简洁、需要时展开。记录移动/桌面可读性、键盘/滚动、当前选择和锁状态不受解释切换影响。每个owner记录实际入口与缺口：已有且清楚/已有但欠清楚/字段不齐/无入口/不适用；提案可由主开发/前端统一改进，不能新建孤立编辑器。解释切换不触发任务、不修改配置、不使历史内容迁移。新旧说明可有版本化审查记录，不更改历史冻结语义。

## 诊断说明
用户看到的问题按“发生什么、为什么、影响谁、可以怎么做、是否能保持当前选择”写。BLOCK说清真实硬约束；CONFIRM陈列可选动作与缺失证据；WARN说明审美取舍而非错误。文案编辑不能改变实际等级或触发条件。
