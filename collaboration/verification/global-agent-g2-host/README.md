# G2 整套配置的隔离事务

基于 [G1 联合候选 #97](https://github.com/870090934/yingzuo-studio/pull/97) 的 b374bb9a0c1b5384609d9c9ec77d07b7345d77f0。G2 接口在 src/shared/global-agent-g2.ts，事务实现在 src/background/global-agent-g2.ts。可复跑代码固定于 7694955eefd56bc149b06e3a28330be41ab03600。隔离夹具创建新命名数据库，沿用现有 Store、专业库、编译器和 schema 2 草稿。常用扩展没有新增入口。

## 运行结果

在 Chromium 148.0.7778.96 的两个页面打开同一个合成数据库，分别获取预览，竞争提交相同的草稿修订。一次成功，一次返回 STALE。实际写入 Camera R02、Lighting CR03，画幅从 1:1 到 3:4。两个配置器记录分别升至 3，草稿从 3 升至 4，第二窗口能按原操作 ID 读到完整回执。另一次在第一笔 put 成功后对第二笔注入错误，前后所有 meta 记录相同，回执为空，作业数量为零。[浏览器实测 JSON](browser-results.json)

| 用例 | 已验范围及结果 |
|---|---|
| GA15 | 一次可信确认绑定精确 token 和 operationId。预检两库编辑值与实际采用值，写入前再核授权和全部版本；事务内重读草稿、两个配置记录和回执，提交事件完成后才返回成功。存储过程中撤权的负例全部回滚。 |
| GA16 | 仅采用用户明确留下的行。明确排除第二个 owner/不支持项后，回执记录排除 ID，第二个配置器版本保持不变。未知排除 ID 拒绝。 |
| GA17 | 已锁的 CR 在预览时拒绝。其他窗口在预览后加锁使整套请求过期。 |
| GA18 | 两盏同名灯在编辑器和草稿中的顺序相反。仅改稳定 ID 为 A 的 LH，保留 A 的 RGB 实值 #3162C4 与 target_id，B 的内容及两种顺序逐项相同。缺灯拒绝。此次覆盖已有灯的光质，RGB 改写及增删/重排灯未开放。 |
| GA19 | 两个 Chromium 窗口的并行请求只提交一次；Node 回归也核对预览后修改手写草稿时完整保留后一窗口内容。 |
| GA20 | 包含未映射 owner 则预览整体拒绝。当前白名单为 Camera 的 focal_length、aspect_ratio，以及 Lighting 的 CR、具名灯 LH。 |
| GA21–22 | 注入中途存储失败、撤权。原子中止后无持久改动，稍后编辑能保留，旧操作不能重放。跨库补偿没有实施，此种组合返回 BLOCKED_MAPPING。 |
| GA23 | 重复点击两个并发 apply 返回同一原回执；同一操作 ID 配不同 token 拒绝。 |
| GA24 | 丢弃回包后，关闭并重新打开数据库，以新实例按原号查询实际回执。查询无持久行时仅表示查询当时未见提交；传输异常和 INTERRUPTED 后由前端保留原号核对。 |
| GA25 | 真实超广角/远距离/极近景冲突产生可见警告，仍可确认采用。自由文字留在草稿原处，未新增文本推断禁令。 |
| GA26 | 原工作台和专业反推测试与事务测试同跑，含原反推只发送样片及回收正文。未修改反推实现或默认模式。 |

## 接线

前端注入 createAgentTransactions(db, getAuthority, getApproval)。db 是当前隔离工作空间现有的 IDBDatabase。getAuthority 包含会话、空间、创作、方案修订、当前 scope 和到期时间。预览仅存于该宿主内存；过期或重启后，未采用的方案须重新预览。整套预览的只读视图可比较编辑器原值、草稿原值、拟写值、派生画幅及排除项。只有受信确认入口设置 getApproval 返回的精确二元组；模型及方案文字均无签发入口。

一个本地 readwrite 事务覆盖同一 meta 表中的 parameter-library:<owner>、portraitLook:workbench:v2 和独立操作回执。先读全部目标并比较，再编译和写回。每次 put 等待 IDB 请求成功，任一失败中止整个事务。需要读旧结果时用 check(operationId)，保留实际历史，不依据此时编辑器值重建旧回执。

## 边界和回退

需要现有权威草稿及已保存的两库配置。缺失数据、带活动 Look 来源的目标、活动分镜、不可重建旧块、不同定义的自定义库或跨存储的操作目前不支持。配置器与草稿分别从各自原选择生成局部差异。专业锁与用途不扩展。缩小确认范围需要新的预览。该工程只在隔离资料实测；授权回调由测试宿主注入，生产身份验证、备份迁移、真实 UI 挂载、生成任务、远程调用及费用属于后续门。可切回 #97 运行原应用。未接触个人资料，未安装或发布。

## 复现

在本分支用 Node 24 安装锁定的项目依赖。Chromium 脚本使用本机已有 playwright-core 和 Chromium，启动无账号且断网的临时浏览器。工程证据文件夹还含 validate 的具体断言通过清单。[定向结果](targeted.txt)

~~~powershell
npm ci
npm run check
node --import tsx --test tests/global-agent-g2.test.ts tests/workbench-actions.test.ts tests/professional-reverse-jobs.test.ts tests/professional-reverse-protocol.test.ts
node --import tsx --test --test-concurrency=2 "tests/*.test.ts"
npm run build
# 设置 PLAYWRIGHT_CORE 和 CHROMIUM_PATH 为本机已安装的库和可执行文件
node collaboration/verification/global-agent-g2-host/browser.mjs
~~~
