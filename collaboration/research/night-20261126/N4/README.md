# N4 · 生图前专业诊断研究

在 v0.1.66 已有宿主行为上，区分何时应拒绝一次具体操作、何时需要问用户、何时只值得提醒。输入是 [#69 固定包](https://github.com/870090934/yingzuo-studio/tree/397caba527ed6292c025d077a9ddbbd24eac5792/collaboration/research/Yingzuo_Night_Research_Package_v1_2_1_20261126/06_N4_PRE_FLIGHT_DIAGNOSTICS)。研究代码仅由 Python 手工运行。

## 结果

| 映射范围 | 数量 | 如何理解 |
|---|---:|---|
| COVERED | 2 | PF04 专业反推旧预览被拒、PF23 专业反推观察与确认采用分离。以这两个实际入口为限。 |
| PARTIAL | 19 | 有已核实的字段、校验或宿主证据，但正反例、跨模块或跨入口机制不完整。 |
| MISSING | 1 | PF10 已有同镜右手持扇与双手插兜共同编译的反例，未见跨库归属确认。 |
| NOT_RECOMMENDED | 2 | 不宜仅凭发型名称或全身和特写两词发出默认警告。明确同镜、同目标要求时可选提示。 |

[逐规则现状与代码位置](coverage.tsv)列出固定宿主文件、函数、覆盖边界与证据编号。[逐案例输入与实际结果](evidence/cases.json)给出 24 对正反输入与 8 个补充案例；56 条均执行了研究谓词或只读行为检查，统一产品诊断器 56 条均保留 NOT_RUN。[9 组诊断示例](evidence/examples.json)读取已执行宿主探针的具体字段后才产生；其中的等级、文案及选项是建议，research-view 是离线视图修订。[交互草案和决策](gap_and_decision.md)。

## 证据路径

- [宿主固定源码](https://github.com/870090934/yingzuo-studio/tree/1fb343f3b7f1e7a120f19ea91281453c54169df5)。源符号在重放时逐项检查，能定位符号本身不代表对应功能已经全覆盖。
- [A 实际 30 项矩阵及命令](https://github.com/870090934/yingzuo-studio/tree/97a38039cca8e92d614f3f6b02f11b14289300d0/collaboration/verification/night-20261126-A)。A03 及 A11 的正文、A14/A15 残留目标、A06/A07 的明确错误均可查。A19、A29 的事务读回、A21 的浏览器旧预览回执分别在 evidence/transactions.log 和 verify-professional-reverse.log。
- [N2 案例结果](https://github.com/870090934/yingzuo-studio/blob/b64b4f3cd01f5d0bd37691147b3414979561328a/collaboration/research/YZ-NIGHT-20261126/N2/results.json)。N2-10 补充右手冲突，N2-17 为结构化物件对照，N2-19 与 A03 同类。按同一缺口汇总。
- [M13 组合重排后的实际保存](https://github.com/870090934/yingzuo-studio/blob/1a42274b1c38973d41b35f1beb02bb4dfd8bdd20/collaboration/research/night-20261126/M/evidence/combination-chromium.json)。A10 单灯直接映射正确与 M13 组合保存错误同时成立。

## 复跑

环境为 Git 和 Python 3.10 或以上，用仓库根目录执行。已有对应 Git 对象的工作树可完全离线；新克隆先取得下列研究分支对象。

```powershell
git fetch origin refs/pull/69/head refs/pull/72/head refs/pull/74/head refs/pull/75/head
python -B -X utf8 collaboration/research/night-20261126/N4/replay.py
```

脚本只读取固定 Git blob，向本研究的 evidence 目录写三份 JSON。可用 `--out <空目录>` 重放并比较文件。[输入 SHA-256](evidence/sources.json)覆盖实际打开的包、宿主代码及外部探针；[重放哈希](evidence/replay.log)记录最终输出。对 A、M、N2 的证据是读取固定执行产物，复跑宿主探针请分别使用其来源分支命令。此报告没有成片、在线模型消耗或当前用户资料读数。
