# 全局创作 Agent · 前端 G2 隔离事务

依据 [#94 固定配置包](https://github.com/870090934/yingzuo-studio/tree/fc4d1c458c4377bfa7ef5ae4f2ef3f16246f0ae0/collaboration/specifications/global-creative-agent/2026-11-27/v1) 的 G2 分工。前端接续 [#97 固定提交](https://github.com/870090934/yingzuo-studio/commit/b374bb9a0c1b5384609d9c9ec77d07b7345d77f0)，联合宿主为 [#98](https://github.com/870090934/yingzuo-studio/pull/98) 的 `6177ea593a0ecf5e7f0ee93bdff6f8b9a5209a4f`。0.1.67 产品基线及现用入口保持原样。工程范围限镜头、光影和同一 IndexedDB 中的 schema 2 草稿。

## 用户路径与边界

1. 接续同一会话。普通肯定保持讨论态。明确配置意图关联当前受信计划的 ID 与修订，再显示整套配置入口。
2. 按需排除项，主动预检。宿主确定锁、映射、字段、实例、修订和关联画幅。前端分别展示草稿原值、配置器原值及拟采用值。缺失映射或锁冲突会阻止确认，用户可以调整本次范围。
3. 一次确认全部选中差异。确认前可按 Esc 或按钮取消。确认由受信隔离宿主绑定预检 token 和新操作号，收到已写入并读回验证的回执才显示成功。重复点击不重复送出。
4. 回执展示原方案、操作号、草稿修订、模块修订、实际差异及用户排除。选用子集的成功仍是该事务的全部成功。#98 单库事务没有部分提交状态。
5. 双窗冲突明确拒绝，保留另一窗口刚保存的文本，用户主动重新预检。中断或传输结果未知时，只提供原操作号查询。查不到记录仍待核对，重连和查询都不重发。尚未接入跨浏览器重启的前端会话恢复、跨库补偿、自动采用或生成。

## 复跑

标准 Node 24 和仓库原有依赖。隔离页复用 #98 的 `createG2Fixture`，使用 Chromium 原生 IndexedDB，每个案例新建随机命名的合成库。并发案例在两个可区分的 Chromium 窗口打开同一合成库。实际扩展资料、账户、远端连接及支付均不参与。

```powershell
npm ci --offline --no-audit --no-fund
npm run check
node --import tsx --test --test-concurrency=4 tests/*.test.ts
npm run build
$study = 'collaboration/verification/global-creative-agent-fe-g2'
Start-Process (node "$study/build.mjs")
$env:PLAYWRIGHT_CORE = '<本机已有的 playwright-core 包目录>'
$env:CHROMIUM_PATH = '<本机 Chromium 可执行文件>'
node "$study/verify.mjs"
```

脚本默认写入本目录 evidence，也可附外部输出目录。研发本地完整日志在 `D:/YingzuoStudio/verification/global-creative-agent-fe-g2`。旧 G1 联合浏览器脚本另在该证据目录复跑。

## GA15–GA26 实测与缺口

[浏览器证据](evidence/browser-results.json) · [桌面一次确认](evidence/桌面-一次确认.png) · [实际回执](evidence/桌面-事务回执.png) · [窄窗原操作待核对](evidence/窄屏-结果待核对.png)

| ID | 结果与边界 |
| --- | --- |
| GA15 | 预检和取消零写入。一次确认使镜头、光影与草稿画幅 3:4 在同一事务中变更，浏览器按数据库实际读回复核。 |
| GA16 | 明确排除镜头后只写光影，原画幅与镜头版本保留，回执列出排除项。 |
| GA17 | 宿主拒绝锁定画幅，界面无法打开确认，数据库快照保持。 |
| GA18 | 编辑器与草稿中同名灯分别以相反次序保存。按 `lamp-A` 应用光质，锁定 RGB 实值 `#3162C4`、目标及 `lamp-B` 保持。 |
| GA19 | 第二窗口保存草稿后，原确认被拒，双方原参数未被覆盖。显式重预检后可采用并保留手写文字。 |
| GA20 | 未映射肤质使整套预检受阻，用户明确排除后只采用已映射项。 |
| GA21 | 真实 IndexedDB 首笔 put 成功事件后注入中断，草稿、配置器及回执均回滚。 |
| GA22 | 对已回滚原号查询为只读，另一窗口之后编辑保留。本阶段为原子事务，无跨库存储补偿路径。跨库补偿未验。 |
| GA23 | 确认按钮连点只送出一次。测试夹具向宿主送同一原信封，返回原回执，修订不增加。 |
| GA24 | 宿主已提交但交付回执被模拟丢弃时先显示待核对。重连无重发，按原号读回同一回执才显示成功；查无记录仍待核对。 |
| GA25 | 宿主光学警告在预检、确认与回执可见，自由文本语义不成为硬阻断，手写原文保留。 |
| GA26 | 原反推模式、默认选择、已保存反推正文和手写草稿均保持。旧流程另经全量回归。 |

Chromium 148 的 375/570/900/1280px 无横向溢出，页面错误和外部 HTTP/WS 请求均为零。截图使用合成资料。无真实模型、账户、费用、生产数据、安装、发布或 G3 挂载。本交付不修改配置包验收矩阵。需撤回时只撤下前端提交，历史数据无需迁移。
