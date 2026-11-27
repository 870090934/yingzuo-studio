# 操作与回执

```mermaid
stateDiagram-v2
  [*] --> planned
  planned --> queued: 本批明确确认并一次落盘
  queued --> dispatching: 排他领取尝试
  dispatching --> cancelled: 可证未交接且取消先完成
  dispatching --> cancelling: 已交接或交接不明
  dispatching --> running: 回读原请求
  running --> awaitingReview: 实际输出通过类型与内容校验
  running --> cancelling
  cancelling --> pendingCheck: 外部取消不确定
  dispatching --> pendingCheck: 交接不确定
  running --> pendingCheck: 丢回包或重启
  pendingCheck --> running: 原号仍在运行
  pendingCheck --> awaitingReview: 原号已完成
  pendingCheck --> failed: 权威终态失败
  pendingCheck --> cancelled: 权威终态取消
  awaitingReview --> accepted: 处置事务成功
  awaitingReview --> dismissed: 明确放弃本结果
```

完整允许边见 processors.json。队列尚未交接时取消可直接落盘；交接之后只记录取消意图，回到原通道核对。供应商已完成时仍展示实际结果供确认。图中的 accepted/dismissed 针对一次已审核的处置。输出、每个动作/目标的回执分别登记，单独保存后仍可按新预览引用或采用。

**幂等与恢复。** 预览不排队。调用方为本批生成稳定 operationId；宿主按唯一索引在一次事务内写操作摘要、批次、全部子项。相同 ID 同内容返回原号，同 ID 异内容拒绝。两个窗口即使用不同 operationId，同一可信预检批准在创建批次的事务内最多消费一次，落回原回执或明确拒绝。新请求需要新的预检批准。分类的摘要纳入来源字节、冻结指令、分类、模型、版本与权限；选项顺序只决定显示顺序，不重复建项。每项在外呼前先持久写派发意图及原通道关联号；若通道不能按稳定键去重或核对，遇到交接窗口崩溃须停在 pendingCheck，不臆断未提交。查询及重开详情不会启动新调用。

**失败后的单项重试。** 权威失败、确认取消或可证未发出才允许重试；新尝试显式关联旧尝试与新授权，保留旧快照和费用，不触碰成功兄弟。输出校验错误只记失败轨；保留同次合法兄弟输出和原作业记录，不自动再请求。重试沿用旧冻结；需换图、模型或模板时建新预览。重启后分别读子项，聚合完成/失败/待核对/取消计数；部分完成可先审阅，不把整批纳入重试。接受回执丢失查询原处置号。任何承诺的批量处置须同成同败；不能证明跨存储原子性即禁用相关组合。

图文部分完成按 outputSetId、track 和版本聚合，父项显示已完成、失败及待核对轨道数。已成功的轨道可先审阅；失败只影响具体尝试，回读原 attemptId，禁止把缺失的文字以原指令或其他尝试的返回补齐。
