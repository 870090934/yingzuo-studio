# P06 宿主契约与准入夹具

本目录以 #117 的 `2a818128fce998df59d28e7345040f9e88cf5593` 为源码依据。#118 的 `10bf366d8b6cd8df11a50e4bfa61ad4ee6f35ddf` 仅用于核需求。以下数据及操作是拟新增的宿主合同，状态为 **待独审、待开发授权**。人工、Agent、结构化编辑和全文编辑均由同一个后台写入者裁决。

- [数据 Schema](draft-data.schema.json) 定义一个作用域的稿件或五层证据投影。[字段字典](字段字典与证据.md) 定义来源、锁、参与、版本和证据强度。
- [操作 Schema](draft-operations.schema.json) 定义请求与成功或失败回包。它通过相对引用依赖同目录的数据 Schema。[操作、事务与回退](操作与回退.md) 定义跨记录约束；单条 JSON 形状通过不能证明 CAS、授权、事务或实际发送。
- [请求与回复正反例](wire-examples.json) 及 [四份旧档原件](legacy-examples.json) 全为合成数据。[校验脚本](verify-contract.ps1) 从本目录加载两份 Draft 2020-12 Schema，以本地引用解析验证，无网络、数据库或产品启动。运行 `pwsh -NoProfile -File ./verify-contract.ps1`。该脚本另以 Python 3 标准库运行 [独审回归](verify-review.py)，32 个执行、7 个费用、14 个同任务/同尝试用例、13 个分层元数据权限用例、5 个摘要向量及 9 个依赖释放用例均通过。修订的调用映射和证据权限见 [执行绑定与历史投影](执行绑定与历史投影.md)。本次 74 个合法载荷获接受、39 个非法载荷被拒绝；四份旧档逐一核对原始 UTF-8 摘要和字段。另检查排除段、冻结不变、原收据与撤销关联。产品回归仍按上级 ED-01～20 登记。
- 工作流与合成规则由[作用域原岗](../scope/README.md)及[专业编译原岗](../professional/专业编译与来源.md)维护。原始引用、免费/收费授权及实际发送的权限分别取自相应宿主。本合同提供稳定地址与读取结果，不接管专业配置、模板、人物卡、生成或计费。

## 固定源码定位

下列行数以 #117 的上述 SHA 为准。可在仓库根目录运行 `git show 2a818128:路径` 核对。

| 路径及符号 | 当前行为 | 本轮提出的差量 |
| --- | --- | --- |
| `src/shared/types.ts:24 WorkbenchDraft`；`src/background/index.ts:405 draft.save`；`src/background/draft.ts DraftStore.save` | 单键草稿保存 prompt、promptEdited、promptSourceId、输入/输出掩码、加工任务与分镜。normalize 对正文按 48,000 UTF-16 截取；expectedDraft 比较当前值。换源会清原加工绑定并分别处理自动与手写正文。 | 多稿身份、作用域、单调修订和段落账本。旧 normalize 不能用来搬运完整旧对象；新正文超限应明确拒绝及读回，保留输入。 |
| `src/background/look-draft.ts LookDraft.current/get/start/set`；`src/background/store.ts:23 Store.write` | `portraitLook:workbench:v2` 可保存 creationKey、revision、epoch、promptEditRevision；未创建时 get 可读旧 storage，start 会建账。Store.write 在声明的 IDB 表内同事务检查/更新。 | creationKey 是现有账本的标识，只可有据关联；不能当所有历史任务已有的 draftId。读取 P06 不调用 start/带副作用的初始化。 |
| `src/ui/App.tsx:180,182,601–618`；`src/background/draft.ts recoverVisualResults` | 独立工作台保护手改/显式清空，手动载入前比较任务与草稿；同源追加可保手写，旧路径及恢复仍用单槽。 | 迟到结果带原稿、范围、修订与原任务号，先归档再决定是否可采用。无定位的旧任务只按原任务查看。 |
| `src/background/category-reverse-overall.ts:57`；`src/background/global-agent-g2.ts` | 已有同源整体正文或限定专业字段的专项回执、代次保护。 | P06 按段落/全文层拥有独立写代次；类别回执不能授权通用段落写入。 |
| `src/shared/domain.ts:27,125,204,232,245,341`；`src/background/jobs.ts:98,173,297,306` | snapshotReferences、makeSnapshot 与 generationPrompt 处理真实掩码、父作、预检、冻结、最终文本；现有 Job 的输入没有 P06 的段落来源闭包。 | 保留编译器和原任务协议，在原权威预检和建 Job 处冻结版本闭包；旧任务无新字段仍按原快照核对。 |
| `src/background/jobs.ts:555–569,581–596`；`src/shared/prompt-budget.ts:20` | 按实际有序素材准备预算、上传；调用 submit 之前已落 nativeId/effectivePrompt。完成时复制 snapshot 并由 snapshotReferences 算 actualReferenceIds。 | 用同一次 attempt 的独立交接/供应商证据核实已知发送字段。Job 成功也不能补造逐图收据。 |
| `src/background/backup.ts:33,157,173,194–212,428` | ZIP 使用 schema 1/2/3 和既有可选账本；恢复及新建副本有专用约束。 | 本包没有升级 ZIP 或 IDB 版本。旧 1/2/3 没有新草稿闭包；新闭包需新读者、显式适配、隔离往返和版本门。 |

## 下一准入门

依次验证单键无副作用读取及旧程序副本回退，单稿/单作用域原子事务，四域联动与原号恢复，原三入口的编译和冻结，最后验证各通道的同尝试发送证据。每步都需正常入口和真实存储的正反回执。远端按项证据缺失时显示未知；独审以及业务实施不由本目录的夹具签发。
