# P06、P11、P03 统一候选工作台复验

业务源码固定为 `93dc2ba3f39c624a601c460f892b40f306f2c070`，统一候选起点为 `16b5e911c2cb02cf1a98df67f66703a47a4dc755`。两者的产品源码、Native、构建脚本、依赖锁和测试无差异。原样扩展、分类免费替身、受控分类尝试替身和执行本地桥分别留存散列。工作台在 Chromium 148 独立资料目录中运行，读取按真实 IndexedDB 和公开工作台操作核对。 [制品和运行指纹](evidence-93dc2ba/artifact-provenance.json) · [原始回执 SHA-256](evidence-93dc2ba/SHA256.txt)

| 范围 | 同源结果 | 证据 |
| --- | --- | --- |
| P06 S0 | 旧读端为 `05decb897db999839a080b9d74c151b0b2b22ef6` 源码构建的 0.1.67.4。新旧测试副本共用一个隔离资料目录，实际启动旧→新→旧→新。四份合成旧档的原字节、未知字段、缺输入历史和显式另存保留。旧端改原稿后产生分叉，中止不留下副本。 | [四阶段](evidence-93dc2ba/four-stages.json) |
| P06 S1 | 10 项通过。单张同图另稿、稳定镜重排和局改父作独立。旧修订与切稿迟到拒绝，已提交的原号只核对原操作，旧窗手写缓冲保留。 | [草稿目标](evidence-93dc2ba/draft-targets.json) |
| P06 S2–S6 | 14 套、41 项通过。S2 验明确清空、移除、排除、恢复、全文、锁和跨窗；S3 验四域、主辅贡献、同源去重和撤回；S4 验双入口、限域、确认和按原号撤销；S5 验本地执行票、实际冻结输入和原 attempt。S6 验被用模板和人物卡 CAS、无关写入、迟到和撤权。 | [套件索引](evidence-93dc2ba/p06-summary.json) · [四域和贡献](evidence-93dc2ba/product-s3-scope-live.json) · [限域导演](evidence-93dc2ba/product-s4-director-live.json) · [被消费对象守卫](evidence-93dc2ba/bridge-s6-catalog-guards.json) |
| P03 A/B/C/D1 | A 10/10、B 12/12、C 19/19、D1 16/16。原样扩展另跑 B/C/D1 共 5 项，证实无接入通道时正常历史仍可读、不会派发分类或整体任务。 | [A](evidence-93dc2ba/p03-a.json) · [B](evidence-93dc2ba/p03-b.json) · [C](evidence-93dc2ba/p03-c.json) · [D1](evidence-93dc2ba/p03-d1.json) · [B 原样](evidence-93dc2ba/p03-b-stock.json) · [C 原样](evidence-93dc2ba/p03-c-stock.json) · [D1 原样](evidence-93dc2ba/p03-d1-stock.json) |
| 同一批次跨模块 | 5 项通过。同一张合成样片同时产生服装、白模、妆容及整体结果；服装图成功、文字失败，只补跑文字，原图输出 ID 与实解码字节相同。白模保存和引用、妆容叶采用有独立回执，引用没有自动勾选发送。整体 v2 副本按同一输出采用到一个显式选定的 P06 草稿，修订 1→2→3，撤销后恢复原文及编辑状态，同图另稿和先前分类采用保留。再回收原样片、拒读和拒绝物理清理，七表零变更；还原后按原结果和 v2 读取。 | [同批操作与真实回执](evidence-93dc2ba/combined-workbench.json) |

### 保留首验

P03 A 原探针有一条按 D1 之前的接口读取整体正文，当前 `output-read` 返回身份和追溯投影，正文由 `read-overall` 按确切版本及用途读取。首验留存 9/10。仅调整本岗复跑探针，验证无痕迹旧结果的授权正文仍与原文相同、三段痕迹留未知、前后数据库相同，10/10。连续路径的迭代中，证据脚本将工作台目标读取安排在另一标签页，避免观察动作替换执行标签的受信目标；最终以真实点击及独立观察读取通过。 [A 首验](evidence-93dc2ba/p03-a-first-pre-d1-test.json) · [兼容复跑入口](replay-p03-a.mjs)

### 逐项矩阵

75 行维持原编号、行顺序、历史字段和整项等级，产品 60 行及联动 15 行。新列记录 43 行的子合同、证据及剩余，32 行沿用原证据。整项历史等级仍为 20 通过、48 部分、7 阻塞。既有 P00、P02、P04、P05、P07、P08、P12、P13 各关联系统只按本轮覆盖的实际子合同记证。P10/P11 的资产证据引用同候选原资产岗回执。 [75 行矩阵](原60产品与15联动验收矩阵.csv) · [结构校验](matrix-validation.json) · [联合宿主证据](../host/联合宿主验收.md)

### 复跑

使用上列固定制品和已隔离的 `CHROMIUM_PATH`、`PLAYWRIGHT_CORE`、D 盘 `TEMP` 和 `TMP`。旧档和草稿沿用 [S0 正常入口](../../p06-s0/browser.mjs) 与 [S1 正常入口](../../p06-s1/browser.mjs)，P06 专项沿用 [工作台批量入口](../../unified-backend-p06/scope/run-workbench.mjs)。分类 B 使用本岗既有 [可控制返回替身](../../p03-b/scope/offline-adapter.ts)。D1/A/C 和跨模块连续路径共用标准离线分类制品。

```powershell
$spec = ([uri](Resolve-Path 'collaboration/verification/unified-p06-p11-p03/scope/combined-workbench.mjs').Path).AbsoluteUri
node collaboration/verification/p06-s2/scope/s2-browser.mjs $offlineExtension $jointEvidence 93dc2ba3f39c624a601c460f892b40f306f2c070 $spec
python -B collaboration/verification/unified-p06-p11-p03/scope/collect-evidence.py $isolatedRun $jointEvidence
```

本轮测试资料为合成样本，收录的计量来自本地夹具。送审范围为统一后端隔离候选。真实供应商和费用、VIKO 私有十二栏、正式安装和发布均待各自准入。
