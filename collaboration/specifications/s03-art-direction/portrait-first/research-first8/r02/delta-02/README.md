# S03 PR #24 · R02 独立增量 02

本轮只收紧 F05、F08 的合成授权夹具。父提交为 `09076ee39e859c7b19020ca947a12bb837d90efc`。沿用 delta-01 已关闭的 Cosplay、产品承诺分层和 F11 高光冲突。F05、F08 原有主例的有效键、长短正文和摄影兜底继续沿用。[独立审核意见](https://github.com/870090934/yingzuo-studio/pull/24#pullrequestreview-6061314719) · [delta-01 原件](../delta-01/review-delta.proposal.json) · [本轮夹具](authorization-fixtures.proposal.json)

## 判定输入

每条合成批准都列出 17 项精确坐标。

| 范围 | 坐标 |
| --- | --- |
| 草稿 | `draftId`、`draftRevision`、`draftEpoch` |
| 镜头 | `shotId`、`shotRevision` |
| 人物 | `personInstance`、`personInstanceRevision` |
| 人物卡和服装 | `characterCardId`、`characterRevision`、`wardrobeRevision` |
| 叶区 | `leafRegionId`、`leafRegionRevision` |
| 操作与语义 | `operation`、`owner`、`semanticProperty`、`optionId` |
| 通道 | `channel` |

复核时由阶段的 `currentTargetIds` 取宿主当前目标，由 `grantIds` 取独立合成批准。把 `requests` 的目标元组与操作、所有者、属性、选项、通道组装为完整请求键。先检查所有坐标齐全且为确定值，再检查请求的目标仍属当前宿主，最后查是否有一条批准记录逐项完全一致。选项适用性对照固定研究原件独立查验。完成实际判定之后才与 `expected` 对账。通道值只用于隔离测试。

## 通过与失败证据

本轮实际以独立参照谓词复核 4 个阶段，24 次请求判定均与预期一致。

| 阶段 | 通过 | 拒绝 |
| --- | --- | --- |
| `F05-MAIN` | A 左外颊的基础媒介、柔转边和薄层叠铺共 3 键 | 4 条。同叶区半硬转边与已准柔转边同属 `edgeHardness`，仍因未批准该 `optionId` 被拒。A 发块、衣身及 B 左外颊仍被拒 |
| `F05-PROPERTY-ISOLATION` | 同一目标的基础媒介和薄层叠铺共 2 键 | 1 条。单独移除边缘软硬的批准后，原本通过且适用该叶区的柔转边请求被拒 |
| `F08-BEFORE` | S03 的原卡 r1 与原批准匹配，2 键通过 | 0 条 |
| `F08-AFTER` | 重排并换卡后只有 S01 的 2 个原有效键 | 10 条。S01 同叶区未批准属性及替代选项各 1 条，同镜另一人物和另一叶区各 1 条，S02 跨镜 2 条，S03 当前 r2 对旧批准及旧 r1 请求重放各 2 条 |

关键请求如下，可按 ID 与完整批准记录、当前目标和失败原因交叉核对。

- F05 的 `F05-A-CH-FIRM` 使用 `V13.ps37-cheek-firm-band`。原批准仅列该属性的 `V13.ps37-cheek-soft-band`。同一个柔转边请求 `F05-A-CH-E` 在主例通过，在缺少该属性批准的独立账本中拒绝。
- F08 的 `F08-S01-CH-FIRM` 申请未批准的 `edgeHardness`，`F08-S01-CH-PLANAR` 申请已批准属性 `colorApplication` 的另一选项 `V24.ps37-planar-tone-bridge`。两项都是 R01 可用于外颊的候选。S01 的右外颊、同镜另一人物和 S02 均无有效批准。
- S03 在重排前的 r1 与现存批准匹配。重排后 S03 仅人物卡修订变为 r2，账本不变。r2 无匹配批准，重新提交旧 r1 请求也因目标已过期被拒。已冻结的历史输出由原规则继续保护。

坐标探测以同一合法键为阳性对照，从请求或批准分别删除 17 个坐标中的任意一个，共 34 次失败。另逐项改变请求的 17 个坐标，属目标坐标时同步调整合成宿主以隔离授权判定，共 17 次失败。把参照谓词改回旧的目标范围加操作比对，会在 4 个同叶区属性／选项断言上误放。恢复完整键比对后 4 个反例全部拒绝。两项主例的有效键向旧结构投影后与 delta-01 一致。

本包为 `DISCUSSION_ONLY`。验证只覆盖研究夹具及无副作用的独立参照判定。生产授权、运行时接入和正式 Look 登记未验收。
