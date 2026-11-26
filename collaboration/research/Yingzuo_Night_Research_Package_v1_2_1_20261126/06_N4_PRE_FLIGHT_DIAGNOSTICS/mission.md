# N4｜生图前专业诊断研究

**定位：** 现有工作台已有owner验证、锁/CAS/参考保护/专业反推字段校验；N4只研究“统一可解释诊断体验”和跨模块缺口，先不要重写已有校验。

## 核心约束
- `BLOCK`只用于当前已有安全、数据一致性、必需目标/授权等硬约束；摄影美学的风格冲突只能优先`WARN`或`SUGGEST`。
- 检测只生成待用户选择的建议，不能未经同意自动改草稿/锁/参考/人物卡，也不触发模型任务。
- 不宣称用自由文字100%识别语义冲突。遇到无法确定的角色、道具、灯源归属标`NEEDS_USER_CONFIRMATION`。
- 对现有已实现的检查，应引用实际函数/界面证据并标为`ALREADY_COVERED`，不要再立项开发。

## 夜间交付
1. 本包24条候选规则逐项对照v0.1.66实际代码，标`COVERED / PARTIAL / MISSING / NOT_RECOMMENDED`。
2. 记录真实owner与适用范围，并标注只有静态研究的风险。
3. 至少8组结合A失败证据的诊断输出示例，包括阻断原因、用户可理解的修改建议、是否有无损返回途径。
4. 一个轻量UI交互草案：诊断列表、点击查看来源/差异、用户手动修复、再运行确认。

## 验收
不新增默认硬阻断审美选择，不自动改用户材料，不增加新的收费调用，不伪造不存在的实际API。


## V1.2 增补（优先于旧等级描述）
读取 three_tier_diagnostics.md、diagnostic_rule_candidates_v1_2.json、diagnostic_fixtures_v1_2.json 和 diagnostic_agent_contract.json。原24条编号不变；按实际证据区分 BLOCK / CONFIRM / WARN。完成真实覆盖矩阵、56条拟议案例的可执行性核对、至少8组实际证据诊断示例、只读Agent边界及UI建议。原始规则及 sample_diagnostic_response.json 为历史研究输入；后者旧字段不代表三级输出契约。新版以 diagnostic_agent_contract.json 的 issues/level/subtype 为准，均不应直接当作运行时规则。与 E 专项共享诊断用户文案规范，不移交规则所有权。
