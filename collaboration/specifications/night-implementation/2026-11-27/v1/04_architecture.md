# 统一架构候选（需产品批准）
## 基础层 X/N2/M
复用 Variable、Template、PreserveEditor、现有摄影组合与 owner 注册表；内容包仅可添加已注册 owner 的合法选项/预设/说明或声明人工步骤，不允许执行代码、任意路径或凭据。固定 package/revision/digest/source/license；重复 ID 拒绝；同名不等于同对象；旧版本缺失显式 unknown，禁止以最新版替换历史。新增 owner 需独立工程审查。导入预览、差异、事务确认、删除引用保护、备份闭包和恢复先验证。
人物卡现有面部三视图白底白衬衫正面/45/90及默认参考不变。全身正/侧/背作为独立附属版本，每张独立生成/导入/确认，标身份 revision、来源与使用权限，不自动选作参考，不从脸推身体尺寸；缺背面保 unknown。造型组明确妆发/衣装/配饰/体态来源、用户确认、逐镜可见性（visible/occluded/out_of_frame/removed/unknown）；不可见不等于删除角色事实。角色事实与镜头呈现分开。
M 首版候选复用已支持六库，不扩大为任意 owner。确认前展示目标（配置器、草稿、模板）与逐项差异，保持现有“使用这套”与“确认写回”不同语义。模板版本、配置器版本、expectedDraft、expectedColorRevision、expectedCharacter 按宿主分别校验；不造通用 draft 主键。旧版本检出、继续创作完整还原及跨镜组合另待选择。
## N4 与 AR 分阶段
当前仅修复可确定的宿主问题：锁、显式引用、版本、权限、输入选择及事务。N4 的24条与56案例原样保留，逐条标注 HOST_EXISTING / HOST_GAP / AGENT_SEMANTIC / UNKNOWN，不将语义规则编译成入队硬门禁。未来导演统一承担摄影建议和语义审核，用户可选择不启用；没有Agent时原工作流正常。现阶段各owner仅预留稳定地址、只读描述、证据与现有确认采用接口，不注册导演或诊断RPC，不引入模型调用。LookWriter.open/inspect 可能写账本或签发 approval，不作为纯读入口。
待底层成熟再专门设计产品内导演、系统提示词、知识库、独立侧栏及 MCP 与网页/API/Codex 执行适配；具体接入待独立配置包与批准。#80 四例继续作为后续验收输入，不自动采用、不自动生图。详见 10_agent_boundary.md。
