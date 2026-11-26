# 复跑说明与已执行证据

Windows PowerShell，Node v24.16.0。未使用真实照片、模型、网络推理、Chrome 账户或当前安装。依赖使用 D:/YingzuoStudio/repo/node_modules 中已存在的包，已对比 package-lock.json 的全部非根条目一致。需要时在隔离树建立仅本地的 node_modules 目录链接，Git 忽略。

- node --import tsx collaboration/research/YZ-NIGHT-20261126-E/audit.cjs。输出 coverage-ledger.csv、candidate-patches.json 与 evidence/static-checks.json。
- node --import tsx --test tests/parameter-help.test.ts tests/makeup-styling.test.ts。8 通过，0 失败。包含帮助字段可搜索、生成文本边界、合成 IndexedDB 中的历史迁移保护和妆发写入边界。
- node --import tsx --test --test-name-pattern 'parameter help toggles' tests/requirements-ui.test.ts。1 通过，0 失败。这是 Happy DOM 合成条件，不涉及真实 Chrome 界面。它验证独立切换、面板数量、展开属性和关闭内联说明。开关前后草稿、锁、键盘及滚动验收仍待做。

脚本依次读取真实运行注册表、固定 Git 原件和稳定 ID。候选仅能修改原本就存在且在白名单内的字符串。原文散列覆盖该候选改动字段，按字段名排序再序列化并按 UTF-8 计算 SHA-256。应用至独立内存副本后再把帮助文字反向还原，深比较整个库对象。包括默认选择、选项值、预设、提示词、规则、引用和图片字段。

对镜头、画质、妆发和灯光的 824 组选择分别运行完整、精简两种编译，含全部预设、默认配置和逐项隔离选择。比较完整 preview 返回值，共 1,648 次相等。由于真人生成与跨模块混合可能有额外约束，结果按该合成范围报告。对两份风格数据只重放 description，反向还原后全部字段深比较相等。风格说明不是运行时采用测试。

24 个原研究夹具保留 NOT_RUN。上面的测试只证明列出的具体验证点。无真实 Chrome、实装、最终视觉质量或专业负责人批准回执。
