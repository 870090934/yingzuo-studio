# B · 48 套人像风格与 PS13 版式审查

2026-11-26，映作艺术风格研究，任务 YZ-NIGHT-20261126-B，[Issue #71](https://github.com/870090934/yingzuo-studio/issues/71)。以 [#69 夜间任务原件](https://github.com/870090934/yingzuo-studio/tree/397caba527ed6292c025d077a9ddbbd24eac5792/collaboration/research/Yingzuo_Night_Research_Package_v1_2_1_20261126) 的 B 量表审查 [#49 研究目录](https://github.com/870090934/yingzuo-studio/tree/01da7c7efb63e892bb26aae012ffdea54a67e7a9/collaboration/specifications/s03-art-direction/portrait-first/portrait-library-v1) 与 [0.1.66 产品源码](https://github.com/870090934/yingzuo-studio/tree/1fb343f3b7f1e7a120f19ea91281453c54169df5)。现用安装状态引用[主开发的安装核验](https://github.com/870090934/yingzuo-studio/pull/68#issuecomment-7179834927)。

## 怎样查一套风格

从[中文索引](48套审查索引.csv)找研究坐标，在[逐项审查](逐项审查.json)查看产品 ID、摄影判据、同族两个近邻、控制变量的反例、实际参数、保护与优先级。在[原始编译记录](evidence/本地编译.json)用同一产品 ID 查实际长短文本、限制、图例和各库字段。[部分支持和跨族重复分析](gap_and_decision.md)另列 PS13。[成片疑点表](真人成片待判.md)列出需要真人摄影样片或经授权实拍对照才能判断的差异。

| 实查项目 | 结果 |
|---|---|
| 8 家族摄影目录 | 48 条，34 条 available，14 条 partial。PS13 是第 49 条目录记录，单列为输出版式参考 |
| 同族对照 | 96 个方向性近邻，另比较全部 1,128 对实际选项集合 |
| 参数采用 | 239 个卡内模块组合、427 行变量、437 个选项引用。7 组身材建议另须对象和修订确认 |
| 表达 | 478 次完整或精简编译，所选 ID 一致。保护与条件仍须分别阅读简报和适用限制 |
| 静态图源 | 8 幅原理示意、3 张馆藏参考，仅展示。48 个主视觉位均待补；49 条目录的生成引用集合均为空 |

本轮由参与过研究的内容负责人核查。评分描述证据的具体程度。能写出两个可辨认特征并不能证实真人照片已经呈现它们。高优先级表示可能误用既定人物或媒介边界。逐项标注与债项供产品和独立审核使用。

## 离线复现

在该提交的仓库根目录，以已有 tsx 和项目依赖执行以下命令。脚本使用出厂数据和内存合成上下文，输出覆盖本文件夹内的同名证据。Python 核验需要本地 Git 对象库具备上述三个固定提交。

~~~powershell
node D:/YingzuoStudio/repo/node_modules/tsx/dist/cli.mjs collaboration/research/night-20261126/B-style-audit/evidence/replay.mjs
python -B -X utf8 collaboration/research/night-20261126/B-style-audit/evidence/verify.py
~~~

本地编译 JSON 的 SHA-256 为 `3368522dd28cb0888231638683032d97827ebbba46a7d3d163596740fc6aa8f0`。实跑同时覆盖同目标高光互斥、摄影和服装锁、黑白与固有色冲突、灯位、区域及角色锚点的原文回读。真人成片质量仍待判断。
