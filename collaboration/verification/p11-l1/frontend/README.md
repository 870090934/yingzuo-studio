# P11 L1 前端正常入口回归

分支 `codex/p11-l1-mixed-reference`。起点 `7d7afdd99895e871c243093692f8d0fa22fddff6`，运行制品 `7d69266d3ef91f69202c357e263e1cb260e668a2`，规格 `2238747f01465797f9586467369bffc606c18eee`。起点与运行制品的 `src/`、`scripts/` 无差异。真实 Chromium 148.0.7778.96、扩展 0.1.67.4、1440×980，普通独立工作台。加载副本仅移除 Native Messaging、站点权限与内容脚本，读回 worker 和 UI 的实际字节并和候选哈希比对。

| 检查 | 正常入口及实测结果 | 证据范围 |
| --- | --- | --- |
| 资产搜索与归类 | 「我的资产」按名同时找到两张不同字节的同名图；从其中一格编辑关键词、集合和收藏，返回恢复原格焦点及搜索。标签、集合和收藏分别支持筛出准确资产。 | 直读独立 IndexedDB 的资产与图片表。仅目标 ID 更新，另一张同名图及其字节独立。覆盖 AR-P11-01/02/06 在该夹具中的路径。 |
| 参考选择与批次 | 普通样片选择器按标签找到正确同名图 ID；白模本机资产按勾选顺序写入主图与追加图；拆解、线稿各进入相应槽。关闭只暂存未提交的白模多选后，已保存草稿逐字段相同。 | 从普通工作台原入口操作，读真实后台 `state.draft`。覆盖 AR-P11-04/05 的本机资产入口。 |
| 关闭及迟到 | 实际导入一张图片，待后台保存后延迟回复，在原选择器关闭后才交付。资产与原图字节可从 IndexedDB 读回，草稿逐字段相同。 | 只控制真实 RPC 回复的交付时机，无伪造后台响应。覆盖 AR-P11-05。 |
| 跨窗 CAS | 第一窗从正常线稿选择器发出保存，在请求抵达宿主前暂停。第二窗用实际 `draft.save` 保存新正文；释放第一窗的真实请求后返回 `saved:false`。界面提示冲突，载入最新后保留第二窗正文及原线稿 ID。 | 第一窗真实 UI，第二窗经真实扩展的原 CAS。覆盖该普通草稿路径的 AR-P11-04/05。 |
| 可删／受保护项混批 | 将两张同名图移入回收站。取消确认时零个清除请求，两个资产和原图均保留。再次确认按原 ID 先请求受保护项并拒绝，再请求无引用项并成功。受保护项恢复时同一 ID、图像 SHA、收藏及集合仍在。 | 浏览器发出的逐 ID 请求、真实 IndexedDB 资产／图片表与草稿闭环。覆盖 AR-P11-07 的普通草稿保护组合，多种关系组合仍由原资产／宿主分片验收。 |

五组均通过。扩展后台状态中任务和作品为 0；外联及页面异常均为 0。所有图片是 Canvas 生成的几何色块。此次未覆盖加工历史入口、分类权限、外源、既有 ZIP 或 G-01/G-03；本结果只签前端实测分片。无需修改产品源码。

## 复跑

候选路径及哈希来自 [L2 的同版构建清单](../../p11-l2/scope/evidence-7d69266/candidate-build.json)。命令从仓库根目录执行，需指向本机 Chromium、playwright-core 和同 SHA 的独立扩展制品。

```powershell
$env:TEMP = 'D:/YingzuoStudio/cache/tmp'
$env:TMP = $env:TEMP
$env:PLAYWRIGHT_CORE = '<现有 playwright-core 目录>'
$env:CHROMIUM_PATH = '<现有 Chromium 可执行文件>'
node collaboration/verification/p11-l1/frontend/browser.mjs collaboration/verification/p11-l2/scope/evidence-7d69266/candidate-build.json D:/YingzuoStudio/verification/p11-l1-frontend collaboration/verification/p11-l1/frontend/browser-7d69266.json
```

[机器记录](browser-7d69266.json) · [可复跑脚本](browser.mjs)
