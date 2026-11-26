# 映作提示词预算 · 工程与艺术联合研究

基线 v0.1.67，提交 `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d`。研究输入 [#87 固定版](https://github.com/870090934/yingzuo-studio/tree/164b246deb924aeb4bacba6f478896eb7b97b12a/collaboration/specifications/next-research/2026-11-27/v1)。核对日期 2026-11-27。艺术专业侧来自 `db67d354cb3caec1055e47b9efc0c80ec43e7de6`，逐例判读及实际编译输出见[专业复放](../visual-semantics/README.md)。

**建议在生成前对每镜的最终通道消息计量，保留原配方，并单独展示候选改动。** 同一份正文经不同通道包装后长度不同。在有两个附件、画幅 3:4 的工程夹具中，EvoLink 包装增加了 102 个码点、288 个 UTF-8 字节。旧版 4.5 的 1,898 个 ASCII 字符正文刚好可以通过本地检查，增加一个 ASCII 字符就会被拒绝。这个数只适用于该夹具。

## 能力与来源

下表中本地值由 .67 代码读取。三条 EvoLink 路径还共同检查最终 prompt 的 60,000 个 UTF-8 字节。各图片大小按 MiB 计，1 MiB = 1,048,576 字节。范围仅涉及当前工作台允许的设置。[可机读登记](模型与计量.json)

| 通道及实际选择 | 本地图片与分辨率 | 本地文本 | 服务端证据及限制 |
|---|---|---|---|
| EvoLink · Seedream 5.5 | 10 张，每张 20 MiB；1K / 1.5K / 2K | 32,000 码点，再查字节 | 接口文档公布 4,000 tokens，超限返回 HTTP 400 并说明不计费。没有核实相符的 tokenizer。中文字符或英文词数只能作提示。 [官方接口](https://evolink.ai/docs/en/api-manual/image-series/seedream-5.5/seedream-5.5-image-generate) |
| EvoLink · GPT Image 2 | 16 张，每张 20 MiB；1K / 2K / 4K | 32,000 码点，再查字节 | 官方明确同时限制 32,000 个 Unicode 码点和 60,000 个 UTF-8 字节。文档中的 8,000 tokens 是质量建议，单次实际理解程度未知。 [官方接口](https://evolink.ai/docs/en/api-manual/image-series/gpt-image-2/gpt-image-2-image-generation) |
| EvoLink · Seedream 4.5 | 14 张，每张 10 MiB；2K / 4K | 2,000 码点，再查字节 | 5.5 接口现列 4.5 别名。旧资料与现行路由有差异，当前 CLI 实际服务端版本、阈值及单位保留 UNKNOWN。 [官方模型别名](https://evolink.ai/docs/en/api-manual/image-series/seedream-5.5/seedream-5.5-image-generate) |
| Codex 本机桥 | 宿主最多 99 张，桥上传每张至多 20 MiB；远端实际数量和分辨率 UNKNOWN | 测得到本地用户消息 | 还有 runner 指令、附件路径、localImage 和会话开销。实际渲染模型、tokenizer 和远端预算 UNKNOWN。 |
| ChatGPT 网页 | 工作台总上限 99 张；网页实际可传数量、每图大小与可生成分辨率 UNKNOWN | 测得到含本次任务编号的网页输入正文 | 网页既有会话、工具和实际选模影响服务端上下文，单条消息可用预算 UNKNOWN。 |

画幅选项为 auto、1:1、3:4、4:3、9:16、16:9。通道支持的宽高与工作台可选项需分开登记。5.5 的 2K 经 CLI；低档位在已配置直连时走 API，否则须由 CLI 目录证实支持。注册表初始值为 5.5 / 2K，任务沿用用户所选档位。模型 ID、档位与本地桥版本能留档；远端部署版本和模型注意力均无实测。

## 预算应该在哪个环节计算

| 实际环节 | 可复核的位置 | 对设计的影响 |
|---|---|---|
| 工作台生成、继续创作、局改、组照、采用 Look 后生成 | `src/shared/domain.ts` 的 makeSnapshot、makeStoryboardSnapshots、generationScene、generationPrompt 和 snapshotReferences | 配方拼接阶段还有 48,000 UTF-16 单元的检查。普通生成与局改各有不同的逐图用途和保护语。组照每镜单列。反推与准备任务继续走原分支。 |
| 模块正文、人物卡与附件 | `src/shared/configurator.ts`、`src/background/look-owners.ts`、`src/shared/domain.ts` | 长短输出使用同一组实际有效值。当前身份快照带 omitCardDescription；无标记的旧记录可复现其历史原文。预算候选不能向旧快照补写标记。 |
| 各通道包装前 | `domain.checkedPrompt`、`native/protocol.ts` | .length 是 UTF-16 单元数。最终业务正文 32,768 单元；Native 收件也查正文。包装后仍可能超出各模型限制。 |
| Look 核对与入队发送 | `src/background/look-generation.ts`、`src/background/jobs.ts`、`src/shared/generation-envelope.ts` | 冻结校验比较正文、画幅、角色与顺序。网页预览使用待分配编号，发送时以真实 attemptId 形成 effectivePrompt。预览可预留编号预算，发送前仍应以最终编号复算。 |
| EvoLink Native | `native/evolink.ts` 的 prepare/accept/query，`src/shared/evolink.ts` | 最终角色、画幅、正文一起送 evolinkInput；实际 URL 生成前先检查数量、长度与单图大小，上传后用原顺序重建 payload。字节检查针对 prompt 本身。 |
| 网页与 Codex | `src/shared/web-task.ts`、`src/shared/native-prompt.ts`、`native/codex.ts` | 可以精确量出可见文本；系统上下文、二进制图片和 HTTP JSON 编码均应分别记录。 |
| 作品与重启 | `src/background/jobs.ts` 的 effectivePrompt、actualReferenceIds，`native/evolink.ts` 的原任务回读 | 候选版本不能改变旧任务。未知时凭原任务或报价回执核对；等不到可查询 ID 时保留未知状态。 |

## 建议的候选契约

1. 输入固定原配方引用和修订、人物卡版本、原手写句、各 owner 的选项与版本、逐字段锁、已授权目标/叶区、镜号、选图的 ID/顺序/用途、provider/model/档位、最终包装器版本。每个镜头独立编译。改模型、画幅、图序或保护状态后重新读这组输入。
2. 输出并列保留原配方摘要、未改原文、可供用户比较的有效稿、完整逐项差异（来源、镜号、区域、前后文本及理由）、保护覆盖、附件计划和计量。每个指标含值、单位、范围、算法及证据等级。只对有把握的单位给结论；未知 tokenizer 的 token 值为 null。一个稿可以同时“本地码点通过”和“服务端 token 未知”。
3. 首选**确定性规则**。同一 owner、修订、选项、镜头、对象和用途的可选重复句才去重。用户手写、已锁项和逐图用途原样保留。转用专业库短版时列出消失的事实；锁定事实须逐项保留。无法证明等价时保留长版供用户调整。必要项本身已经超限时返回 essential_over_budget，展示受限单位与相关来源。
4. **可选模型辅助**仅用于有独立授权的候选提议。可将已同意的可选文字作为输入，返回逐项提议，由同一套确定性保护检查重新验证；失败、超时或无法定位原文即放弃该提议。本轮模型调用为零。优点是能提出跨句改写，代价是语义漂移、额外费用与新的图文出站授权。
5. 预览只读。用户确认采用时核对原修订与实际依赖，再冻结明确批准的有效稿、保护集合、图片次序和来源；发送前核对最终通道正文。没有已批准版本时应回到编辑。确认、失败及结果未知分别留存，按既有队列核对原操作。这里是后续实施接口，研究分支没有注册运行功能。

## 实测与差异

| 用例 | 工程回放及判断 |
|---|---|
| PB01–04 中文、英文、混合、组合字符 | 从真实 makeSnapshot 和 generationPrompt 出发，比较三个通道包装，分别记录 UTF-16、Unicode 码点、UTF-8 字节与字素。文件哈希覆盖整段正文，ZWJ、肤色修饰、组合重音和旗帜构成的样本为 4 个可见字素。 |
| PB05 重复摄影描述 | 七次同字面描述只有一项符合来源、修订和作用域完全重合。不同部位、修订、手写与逐图用途均保留。 |
| PB06 长短档 | Camera F10 / S05 编译后由 782 降至 742 码点；“主体从头到脚完整入镜”及自然比例的说明不再明写。专业复验还发现 PS01 短文省略 f/2.8；这类具体要求若已确认必须保留。 |
| PB07 身份与锁 | 合成两图分别作样片与身份，区域、袖口、构图和两图次序保留。.67 与旧无标记快照的自由描述行为按各自规则重播。专业侧另有 9 个删除保护项的负例。 |
| PB08 附件数 | 三个 ID 各测上限及上限加一，超量均收到明确错误且输入列表保留。减少文字不能解决图片超量。 |
| PB09 独立九镜 | 真实粉房九镜各有镜号、正文摘要、画幅、图序；第三镜改 4:3 并省去样片，仍保留身份图。另附专业侧 AR02 的逐镜检查，不能将前一镜的文字预算复用于后一镜。 |
| PB10–11 超预算和切换模型 | 含必要手写要求的同一正文在 4.5 本地被拒、切到 5.5 本地通过，原快照与原稿逐字不变。服务端 token 结论仍未知。 |
| PB12 拒绝及结果未知 | 真实 Native 服务配本地假 CLI，从实际 input 文件读取并比较 prompt、模型和画幅。明确未提交的拒绝在重启后仍为 failed；未知提交保持 interrupted，按原报价找回同一任务。两者各只产生一次模拟提交。 |
| 边界与既有回归 | 两张有序附件，实测包装后 2,000 / 32,000 码点、60,000 字节均刚好通过，加一即拒。另测 32,768 UTF-16 宿主界限。已有 Native、身份与分镜测试 21/21 通过，覆盖含旧任务的备份往返。 |

## 复现与下一步

在具有项目依赖的 .67 研究工作树根目录使用 Node 24。专业回放从本地 Git 读取 AR02 固定证据，浅克隆须先取得 PR #80 的固定提交 `738c03c4ccf3481d3d0391c62fc218784922cf08`。两个脚本均可用临时目录运行，Native 使用本地替身。

```powershell
node --import tsx collaboration/research/prompt-budget-01/engineering/replay.mts
node --import tsx collaboration/research/prompt-budget-01/visual-semantics/evidence/replay.mjs
node --import tsx --test --test-concurrency=2 tests/evolink-native.test.ts tests/identity-purpose.test.ts tests/storyboard.test.ts
```

[工程逐项证据](evidence.json)对应 SHA-256 `fc566e5ae328911eb49395d73132e82874d0f3706af4f79845ecd209f5ee241c`（UTF-8/LF）。专业侧复放摘要及解释见[专业证据](../visual-semantics/README.md)。另行进入产品实施时，优先验证生成前差异预览、新旧身份冻结、过期预览拒绝及各通道实际发送前复算。服务端接收、实际费用、真人成片和视觉质量尚未实测，后续视觉验收须有单独实拍授权。
