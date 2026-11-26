# X-EXT 专业库扩展与内容包生命周期

本研究延续 [X #76](https://github.com/870090934/yingzuo-studio/pull/76)，按 [#87 固定配置](https://github.com/870090934/yingzuo-studio/tree/164b246deb924aeb4bacba6f478896eb7b97b12a/collaboration/specifications/next-research/2026-11-27/v1) 完成。实际基线为本机 0.1.67 对应的 `3a055f6a107a3521d0fa33ff3f2b60f87009fa1d`。配置参考是 0.1.66 的 `1fb343f3b7f1e7a120f19ea91281453c54169df5`。准入及权限依据见 [#50](https://github.com/870090934/yingzuo-studio/pull/50#issuecomment-7202933368)。

| 交付 | 内容 |
| --- | --- |
| [能力与生命周期](findings-and-lifecycle.md) | 实际注册层级、可扩展性、版本与锁，#76 schema 能力和缺口，采用、删除与回退边界 |
| [三类合成样例](fixtures/samples.synthetic.json) | 摄影组合、妆造方案、姿态预设，含来源、许可、实际字段、适用条件、手动检查、保护项与反例 |
| [实际编译与核验证据](evidence/offline-results.json) | 全量注册库版本与摘要、三类长短正文、XEXT01–08 的实际结果与 13 个结构判断 |
| [声明式正反输入](evidence/declarative-cases.synthetic.json) | 从已核实 owner 和固定合成样例生成的 #76 结构输入。包含故意失败和结构通过但缺映射的对照 |
| [新增案例](results.csv) 与 [原 51 例逐项对照](original-case-crosswalk.csv) | 原 X01–X35／PE-01–PE-16 全部保留编号与产品状态，新增 8 项标记离线实测层级 |
| [恢复点](resume_checkpoint.md) | 独立工作树、实际边界、遗留事项与复跑路径 |

## 复跑

在本研究分支使用 Node 24 和 PowerShell 7.6。依赖位置只需本研究工作树。适用时用缓存执行 `npm ci --offline --no-audit --no-fund`。本地 Git 须已有 #76 固定提交对象，验证脚本直接读原 schema，不复制或更新它。

```powershell
$study = 'collaboration/research/YZ-NIGHT-20261126/X-EXT'
pwsh -NoProfile -File "$study/run-offline.ps1"
# 明确写入重新生成的证据时才传入 -EvidenceDirectory
```

实际执行为 8/8 个离线用例与 13/13 个结构预期。部分预期正是拒绝、缺失映射或旧 schema 无法表示。现有源码函数与隔离 fake IndexedDB 备份验证有实际执行记录；X 包导入、正式产品、浏览器、真实成片均为 `NOT_RUN`。P01–04/P08 维持待决定。
