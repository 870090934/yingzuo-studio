# PortraitLook B/C 功能收尾

统一候选起点为 `33154a5f0859e2ee93ea63820560e9dd791c1961`。前端和后端已核对 schema 2 的可选能力，接口提交为 `3dd8361821401d4c83d1ad10bd517f649afa2b7d`，本候选包含前端 #43 的固定提交 `5bd26dd1b7fb1807f2a06821ea3af98d490d88d7`。[接口核对记录](https://github.com/870090934/yingzuo-studio/pull/42#pullrequestreview-6064141447)

| 功能 | 验收方法 | 实际结果 |
| --- | --- | --- |
| 原请求恢复 | 在发送到后台之前丢弃请求，重启后核对；另一次正常提交后在调用端丢弃回包，通过另一窗口及重启后的后台核对 | 未登记的请求可由用户明确结束，后台在登记使用的同一 IndexedDB 记录上原子封存编号，迟到提交获得同一终态。已登记的在途请求保持待核对。已提交的请求返回原回执。切换人物后仍能取回原操作的归属。 |
| 独立历史 | 将测试相机库切换为无法提供目录项的版本，实际打开预览并展开历史 | 无需选择 Look 即可读取已保存的标题、原人物、回执和画幅。当前上下文无法核对时，旧记录仍可查看。 |
| 草稿与回执恢复 | 在设置下载完整 ZIP，分别在空资料、已有权威草稿、预检后出现新草稿的隔离资料中导入 | 默认只导入普通资料。在空工作台勾选「恢复人像风格草稿及回执」后，读回原正文、原画幅与原回执。已有草稿显示原因；预检后发生写入也会在提交时被拦住。恢复会建立新编辑代次，历史回执可查。 |
| 普通创作与继续创作 | 在实际后台中保留 3:4 的 Look 相机设置，分别提交普通请求及从已存在的合成作品继续创作的两个方案 | 本地队列生成普通 1:1、历史 1:1、历史 16:9 三个快照，继续创作继承前作人物，三个快照都没有当前 Look 参数块。工作台仍为 3:4。带有效 Look 参数的请求继续受 D 阶段冻结门禁约束。 |

已通过 `npm run check`、`npm run build` 及下列 62 个定向测试。两套浏览器脚本分别覆盖设置页面交互和真实扩展 RPC；使用 Chromium 148.0.7778.96 临时资料，移除测试副本的 Native Messaging 权限、阻断外部网络。普通创作的验证止于本地入队和冻结快照。两次采用与一次撤销的回执代次分别为 1、2、4，撤销期间编辑的手写正文读回一致。[后台实测记录](rpc-results.json) · [界面结果与截图](../fe05-closeout/README.md)

## 安装前的版本兼容说明

B 版首次打开可写人像风格功能时，将旧工作台草稿和偏好复制到当前资料的 IndexedDB。原来的旧存储仅保留迁移时的状态。后续编辑、采用、撤销与回执保存在新记录中。正式切换或回退前应从当前可读版本导出完整 ZIP，并用支持该草稿格式的版本在空资料中核对。直接换回 B 以前的扩展只能读取旧存储，不能显示升级后的 Look 记录。早期 B 存档缺少 `pending` 字段可正常读取；仍有已登记待决操作的存档需要先核对原操作并重新导出。

## 复现

在本候选运行下列命令。两个脚本分别创建自己的临时资料。浏览器脚本可通过 `PLAYWRIGHT_CORE`、`CHROMIUM_PATH` 指向已有的 Playwright 和 Chromium 安装。

```powershell
npm run check
npm run build
node --import tsx --test tests/portrait-look-b.test.ts tests/portrait-look-ui.test.ts tests/backup.test.ts tests/preparation-backup.test.ts tests/jobs-races.test.ts tests/background.test.ts
node scripts/portrait-look-b-host.cjs
node collaboration/verification/fe05-closeout/host.cjs
```
