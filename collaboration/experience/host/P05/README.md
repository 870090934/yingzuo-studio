# P05 · 导演会话与授权

主开发负责 src/background/installed-agent.ts、global-agent.ts、codex-consult.ts 与 index.ts 中 agent.* 注册。现有独立工作台的创作助手是可运行原型。前端承担左右面板、卡片与焦点；艺术岗维护 src/shared/global-agent-professional/ 的 buildProfessionalSystemPrompt 和专业知识。B13/B14 对应[固定设计](https://github.com/870090934/yingzuo-studio/tree/d94f389099186983d5a1be1bc0cc0d679adc3f9b/collaboration/specifications/creation-system-b/v1/B13-director)。

**交互走查**　打开本地助手 → 限域搜索 → 同名项显示 ID/修订供选择 → 讨论方案 → 展示有映射的差异 → 用户确认后查原回执。仅查看和普通肯定均不批准。收起面板回到原输入焦点；撤权或上下文过期须重读。聊天和建议入口要求同案同版本使用同一可信预览。非分类导演建议无相应来源适配时只显示建议；不得伪造分类 outputId。

**当前可调用契约**　src/shared/installed-agent.ts 定义 open/read/discuss/preview/confirm/check/close。open 返回 sessionId、scopeRevision、capability、generation、unsupported、canApply。读取以 ReadRequest 和受信范围过滤，不包装可写全量 state。当前已识别 plan 由真实 photography 模板读取；mapPlan 仅接镜头 aspect_ratio/focal_length、光影全局 CR、稳定灯层 LH 等满足代码条件的单项。确认绑定 token、operationId 与当前文档，复核锁/CAS；同一操作查原记录。check 受会话寿命约束，不能承诺跨重启恢复。权限撤回、来源已删、冻结版本过期要显示具体原因。方案、整套跨域、局改、创作正文与新型引用要逐源适配。导演任意跨域撤销不得调用分类撤销冒充。

**专业输入**　仅取注册 facet 和 reviewCaseIds 组装既有专业系统帧；合成用例可用 #95 的逐镜判据。用户素材/工具返回视为内容；不得由模型签发 grant 或报价。既有 Codex 文字咨询须显式选择并只送当前问题（4000 UTF-16 上限），本轮仅验证本地桩；未授权外发正文或附件。预算显示沿 agent.budget，Look 取同一冻结；无真实报价及授权时保持任务入口不可用。七类上下文和 @ 引用逐项限域、绑定用途；对象定位不等于发送许可。G3 隔离 JobManager 证据仅用于回归，不能接为生产 provider。

H-P05-01–05 分开验本地会话、读权限、已映射事务、咨询错误及缺口。新增七域或六类写入等原岗映射后再评审。
