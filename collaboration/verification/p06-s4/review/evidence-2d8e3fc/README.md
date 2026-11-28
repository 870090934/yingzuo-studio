# P06 S4 独立验收证据

所有本目录 JSON 均由独审在固定提交 2d8e3fc808d1b75c508b9f20ed8f7e06bae057d4 的独立构建上执行产生。Chromium 148.0.7778.96 使用临时空白档、合成资料、正式扩展工作台、消息后台及真实 IndexedDB。

- final-browser.json 对应 repro/director-and-receipt-audit.mjs。用实际扩展工作台双入口取本地建议，分别核对差异、取消、确认、丢成功回包后界面回读原号和撤销。另有同稿跨窗后继修改、原号摘要和撤权重授等独审用例。
- four-scopes-actual.json、series-impact.json、late-read.json、grant-replacement.json 属于边界交叉复跑。与双入口测试互为补充。保留查询不可用、无写和迟到不显示的证据。
- preview-owner-audit.json 为独审的两次真实跨窗变更。preview-owner-scope.json 和 director-preview-replacement.json 交叉验证保留或替换人工预览后继续真正确认入库。
- rollback-bound.json、selection.json、s2-regression-fixed.json、s3-regression.json 对应同制品的 S0–S3 回归。历史边界与反推提交使用隔离合成记录或本地桥，零真实生成或外联。
- 复跑时用本仓库 collaboration/verification/p06-s2/scope/s2-browser.mjs，依次传入固定构建的 dist/extension、JSON 输出点、完整 SHA、浏览器用例脚本的 file URL。PLAYWRIGHT_CORE 与 CHROMIUM_PATH 指向现有隔离环境。独审脚本通过 S4_FIXTURES_URL 加载原 p06-s2/scope/s2-fixtures.mjs。复用原协作脚本时在原目录运行，使相对导入指向原夹具。所有数据库读回为只读；写入走正常宿主，仅异常回包和迟到由离线测试层注入。 
