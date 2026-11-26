# 映作｜三线并行研究与视觉交付规范 V1
负责人确认三个方向并行，统一配置包、独立成果及进度。云端 Agent 暂缓，摄影导演运行功能仍遵循 #84 V1.1 后置，不纳入本包。
参考基线 .66 / 1fb343f3b7f1e7a120f19ea91281453c54169df5；实际执行前核查最新 HEAD。#85/#86 等在途工程不因本包打断。本包只授权研究、免费离线核验及视觉交付规范准备，不直接授权新功能生产开发、收费模型测试、正式发布或迁移。
## 三线
- YZ-PB-01：多模型适配与提示词预算。主开发＋艺术研究，独立研究交付。
- 原 X 专项补充 X-EXT：专业库拓展与内容包生命周期。原 X owner＋主开发＋各专业 owner，沿 #76 与 #84 决策门，禁止重建独立平行内容库。
- YZ-VA-01：真实成片验收流程与报告规范。总控维护，开发 Agent 自查，专业 owner 复核，负责人终审；不单独开发软件系统、不另建 Agent。
先读 AGENTS.md、collaboration/REVIEW_PROTOCOL.md、完整本包及原专项资料，报告实际断点、职责、适用范围、阻塞与固定成果。各线独立关闭研究交付，不互相等待，不抢占当前重要任务。总控按负载使用独立工作树；已在途先安全断点，单树仅一位写入者。研究通过不等于产品实装。
## 文件
01_governance.md 共用准入；02_prompt_budget.md 与 model_profiles.json、budget_contract.json；03_library_extension.md 与 content_extension_contract.json；04_visual_acceptance.md 与 visual_report_template.md、visual_report_contract.json；05_agent_prompts.md；06_acceptance.csv；source_manifest.json。所有JSON为研究候选非运行配置，验收均未执行。
