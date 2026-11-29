# 单 Owner 作用域参照的待复核负例

总控整包固定前的只读探测。下列结论以正式固定版复跑为准，暂不作准入签署。

以 `scope/scope-fixtures.json` 的 `single-good` 为输入，单独变更字段列表。其中三项通过包内 Schema，且 `scope/verify-scope.ps1` 的原 `Resolve-Fixture` 返回 `ready-for-owner-review`。

| 变化 | 当前参照实际 | 预期 |
| --- | --- | --- |
| 在相机画幅后加一个已映射的光比字段 | 同一个 `confirm-single` 得到待 Owner 审 | 单 Owner 硬约束失败，不能让多 Owner 请求进入这一片 |
| 同一相机目标叶键同时送不同值 | 两行各自合法，结果待 Owner 审 | 冲突与重复有效目标须被拒绝，或者要求真正显式择一后重建计划 |
| 相机 owner 声称使用光影库 | 叶键可映射，结果待 Owner 审 | 核宿主映射的 owner 与真实库身份，错库拒绝 |

最小修订是在候选参照中同时核字段非空、唯一 owner、目标坐标去重、登记库绑定，并加入三个负例。若允许同 owner 多叶，保留真实同源且不同叶的正例。 `ready-for-owner-review` 仅是未来宿主的含义明确的前置状态，不能代表产品批准执行。探针只审合成数据。

[独立参照探针](replay/独立作用域探针.ps1)
