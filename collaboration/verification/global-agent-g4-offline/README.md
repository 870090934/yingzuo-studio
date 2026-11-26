# 全局创作 Agent 的离线联合验收

验收对象为 [#101 固定提交](https://github.com/870090934/yingzuo-studio/commit/3d6a613b536c8d60d61469df50d05799184b3759)。它的唯一父提交是 [#100](https://github.com/870090934/yingzuo-studio/commit/be405a68320d00c954cb79ff71082735ead40d7b)。本目录记录离线交付范围。所有计量来自合成通道；供应商费用未产生。浏览器使用临时测试资料。

## 同一候选上的复跑

| 阶段及固定输入 | 本次操作和结果 | 原始记录 |
| --- | --- | --- |
| G1 专业输入 [#95](https://github.com/870090934/yingzuo-studio/commit/d722e3e4d9bcfd493699af2d4ca55552b340d3ae)，宿主 [#96](https://github.com/870090934/yingzuo-studio/commit/069c0218e3d19aaca0b33cf632870feb21176989)，界面 [#97](https://github.com/870090934/yingzuo-studio/commit/b374bb9a0c1b5384609d9c9ec77d07b7345d77f0) | 宿主 22 轮判断，含另一个方案的消歧；前端另跑 10 轮，6 个只读事务，0 写入。 | [宿主](replay/g1-host.json) · [界面](replay/g1-ui.json) |
| G2 宿主 [#98](https://github.com/870090934/yingzuo-studio/commit/6177ea593a0ecf5e7f0ee93bdff6f8b9a5209a4f)，界面 [#99](https://github.com/870090934/yingzuo-studio/commit/f0bb087c4585f86fa4a5ba43bb273b0ad5aac413) | 两窗竞争相同草稿修订，一次提交、一次过期。Camera R02 和 Lighting CR03 在一个事务生效，画幅从 1:1 改为 3:4。故障注入后的草稿、参数和回执均回滚，0 作业。 | [宿主](replay/g2-host.json) · [界面](replay/g2-ui.json) |
| G3 宿主 #100、界面 #101 | 两次独立九镜试验各建立 9 个真实本地作业、回收 9 张可解码合成 PNG。宿主试验 2 单位/镜，用 18；界面试验 3 单位/镜，用 27。图像与身份版本、镜号和参考用途逐一核对。无授权/超限/缺报价分别拒绝；丢回执时核对原号，全程一次提交。 | [宿主](replay/g3-host.json) · [界面](replay/g3-ui.json) |

使用 Node 24.16.0 和 Playwright Chromium 148.0.7778.96。在仓库根目录设好 `PLAYWRIGHT_CORE`、`CHROMIUM_PATH`，运行以下命令。提供输出目录可保留 stdout、stderr、原始 JSON 和每份回执的 SHA-256。每次创建新的测试资料，作业 ID 会变化。

```powershell
node collaboration/verification/global-agent-g4-offline/replay.mjs "$env:TEMP/yingzuo-g4-rerun"
```

[本次复跑索引与 SHA-256](replay/replay-index.json)

## 原功能与数据兼容

| 验收项 | 本次核验 |
| --- | --- |
| GA39 旧创作流程 | 原反推仅发送样片，白模可用于下一次生成，作品局改只用当前底图，继续创作按父作冻结身份。另从父作界面进入六镜预览。见[四项实测和原脚本命令](legacy/README.md)。 |
| GA40 窄窗与键盘 | #101 原界面在 375、570、900、1280 像素宽度均能容纳授权框，Esc 取消恢复焦点且不入队。专项全键盘由前端独立验证。 |
| GA41 合成备份副本升级与回退 | 在三个独立库中用 .67 与 #101 两个固定版本读写。核对原人物卡版本、图像字节、模板、任务、作品与父子关系。重复导入的 keep / copy 和损坏备份均有实际断言。详见[双版本备份验收](backup/README.md)。 |

类型检查与扩展构建均成功，工程测试 677/677 通过，无失败、取消或跳过。[工程日志摘要与原文件哈希](engineering-results.json)

普通作品备份可保留 G3 已完成作业、图像和冻结快照。G2 的 Agent 操作回执、G3 的授权及预算账本都不在普通 ZIP 的导出范围。回退验证针对合成数据库副本，不能据此恢复执行权限、继续原 Agent 会话或证明 Chrome 安装已升级。

## 验收边界

G2 只覆盖同一 IndexedDB 内的 Camera、Lighting 和关联草稿。G3 只在隔离页运行；没有连接普通开发会话。实际网页、Codex 或 MCP 通道能力、供应商取消/退款、真实账单及视觉生成质量均未验证。跨浏览器重启后前端重新定位历史 Agent 任务、通用新资产操作仍有缺口。GA42 真实成片、GA43 真实账户及通道、GA44 安装均待单独授权。
