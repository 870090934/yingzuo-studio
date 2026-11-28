# G-01/G-03 独立基线首验

受测 e6b8c3d16638d3c3c61b68e19d53a3e4e2b6c99e，批准规格 2238747f01465797f9586467369bffc606c18eee。固定源码独立构建，真实 Chromium 148、原 Agent 和工作台 RPC、真实 IndexedDB。仅用合成资料，外联和页面错误均为零。

## P1 G-01 目录投影遗漏分类当前许可

在 Agent 原目录放 24 项普通图、两项不应进入该查询的分类图。实际第一页含受限项目且 nextPage=1，第二页出现本应留在第一页的两项普通图。相同会话按名仍找到撤权、只可引用和引用专用素材。撤销原本可预览的分类权限后，同一会话仍返回旧名称和 metadata revision。证据为 src/background/global-agent.ts:185–204 的 search_assets/read_asset 原路径，实际影响范围仅为元数据及分页，浏览器测试期间没有图片出站、持久写或任务。

目录需在搜索和分页之前按每项当前用途过滤，read_asset 回执须重新核对目前可访问性。保留正常普通项和确实可预览的分类项的最小元数据。源图片、分类归档和模型许可继续独立，未验远端。

## G-03 基线生产契约

正式 draft.target.create 保存的现有 P06 主样片受实际 asset.purge 守卫保护，七表及存储零变化。非引用对照图可以永久删除，实际仅删对应元数据和图片行。RecordDraft 当期仅持久化 sourceId，核对 src/background/draft-targets.ts:22 与 :135–156。附加引用还没有已映射的持久字段，不能把任意字面字段当成已登记关系。下一步按固定实现判定其是接入真实映射，还是保持无写入能力并明示当前边界。

[浏览器矩阵](evidence-e6b8c3d/browser.json) · [复跑脚本](evidence-e6b8c3d/independent-browser.mjs) · [制品指纹](evidence-e6b8c3d/build-fingerprints.json)

## P1 G-03 实际工作台兼容副本的图片可以被误删

补验沿原「旧稿与兼容副本 → 另存兼容副本」真实界面。先用正式的草稿保存持久化样片、三个加工槽、追加数组及已完成加工任务，再由界面另存。确认副本 revision=1 后，用正常草稿保存换新样片并清空活跃稿全部旧引用，使这些关系只剩兼容副本及其原版。回收后逐项点击等价的 asset.purge 宿主入口。主图、附加样片、主白模、附加白模、主拆解、附加拆解、线稿及绑定加工任务的结果共八项都被实际删除，副本原关系仍显示旧 ID。文本同名的非引用图片是可删对照。原始 P06 专用单稿主源仍正确受保护。

基线路径 src/background/asset-retention.ts:70–94 的同一事务未读取 p06:legacy-copy:v1。修订须以事务内当前持久行核兼容副本和其原版的精确引用，含绑定任务的结果，不按名字推断。S1 专用稿保持现有主源字段和范围，未映射额外字段须明确拒绝，避免表面成功但实际没有存储。

[真实界面另存与逐项删除结果](evidence-e6b8c3d/compatibility-copy-browser.json) · [扩展脚本](evidence-e6b8c3d/full-browser.mjs)
