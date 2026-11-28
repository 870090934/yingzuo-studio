# P06 S1 草稿身份与目标验收

源码分支 `codex/p06-s1-draft-target`，受测源码 `70a7d0db98ea2e9134d8fd9ceddcd2a022d687c6`。原始 S0 源码为 `400bfb1eadd90234e695c94fe3cf270e16c01f8a`。普通入口在独立工作台「创作编辑 → 画面配方 → 创作草稿」。各项验收使用临时浏览器资料和合成样片。

|原编号|正常入口与反例|证据|
|---|---|---|
|ED-01|同一张图建立两份草稿，两个真实窗口预览甲相同修订。旧窗保存被拒。刷新、切换到乙再返回、重载标签均保留旧窗输入；出现原稿、当前值和显式重预览选项。|[浏览器记录](browser-result.json)；[定向测试](../../../tests/p06-draft-target.test.ts)|
|ED-02|从甲显式发起反推，在结果回来前打开乙。实际 JobManager 向隔离传输替身提交一次，结果留在甲的原 Job，乙及原单键正文不变。明确回到甲可采用。原 Job 无草稿归属、同图其他稿或绑定修订失效均不能代用。|[浏览器记录](browser-result.json)；[定向测试](../../../tests/p06-draft-target.test.ts)|
|ED-10|从后台实际保存的计划读稳定镜号，换序后只能在新计划版读该镜。真实 JobManager 用固定合成图片回复形成作品，工作台由该 Creation 进入局改草稿，错底图被拒。同步锁保留，显式手改仍经 CAS。|[浏览器记录](browser-result.json)；[目标身份与锁测试](../../../tests/p06-draft-target.test.ts)|
|ED-14|采用后仅撤销原回执实际拥有的修改。异号抢占、同号换载荷、后继修改、锁和无变更回执均有拒绝用例。错稿查号与不存在的原号均为 unknown。|[浏览器记录](browser-result.json)；[宿主接口与数据字典](宿主接口与数据字典.md)|
|ED-20|原生 IndexedDB 收据 put 成功事件内 abort，重开后原正文、修订和原号一致。后台确认回滚后用户可用保留的手稿重新预览；另一次实际提交成功仅人为丢弃回包，标签重载后按原号查回，修订只增加一次。在首次原号查询回包前切到另一稿再返回，原确认和反推都失效，零修订、零任务、零提交；重复读同稿可确认一次。已成功的原号经授权重放，回执逐项一致。用正常按钮发起后关闭并重开面板，后台明确拒绝时，新面板解除对应原号的挂起并显示原因；另一个待核对原号继续保留。|[浏览器记录](browser-result.json)；[定向测试](../../../tests/p06-draft-target.test.ts)|
|S0|旧版、候选、退回旧版、再读候选依原探针运行。四种旧档保留原文、缺省、未知字段和副本，覆盖并发、中断及分叉。|[四次启动及回读](s0-roundtrip.json)|

工程结果和原日志位置见 [工程运行记录](engineering.json)。后台的文档/窗口身份、同步锁、原作业/收据、错误和恢复方式见 [宿主接口与数据字典](宿主接口与数据字典.md)。全量 TAP 原文保存在 [压缩运行日志](full.tap.gz)。独立四域复核及早版反例由对应岗位在 `scope/`、`review/` 另行归档。

本提交类型检查与构建通过，串行全量 819/819、零跳过，定向 18/18。独立验收在同一源码完成 32/32 项定向测试，关闭三项 P1 和一项 P2。前一提交有一项任务详情 UI 用例在固定等待后未找到控件，保留原始失败日志；在本提交单跑及整套复跑均通过。

## 重跑

在上述固定提交的独立工作树中使用 Node 24 和锁文件依赖。两个浏览器探针均先复制已构建的扩展，保留扩展 ID、UI 和后台脚本字节。测试副本去掉 Native Messaging 权限，Chromium 使用临时 profile 与离线 DNS。反推和合成作品用本机测试替身返回固定值，产品 App、后台、原 JobManager 和 IndexedDB 真实运行。S0 回退探针的第一个参数为原基线已解包扩展。

```powershell
npm run check
npm run build
node --import tsx --test --test-concurrency=1 tests/p06-draft-target.test.ts tests/p06-legacy.test.ts tests/storyboard.test.ts
node --import tsx --test --test-concurrency=1 --test-reporter=tap 'tests/*.test.ts'
$env:PLAYWRIGHT_CORE='D:/CodexInstalls/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core'
$env:CHROMIUM_PATH='C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe'
$evidence='D:/YingzuoStudio/verification/p06-s1/replay'
node collaboration/verification/p06-s1/browser.mjs dist/extension $evidence
$baseline='D:/YingzuoStudio/verification/p06-s0/ebefe426b50d4cde9e1f79f8eb7c61f6/old'
node collaboration/verification/p06-s0/browser.mjs $baseline dist/extension "$evidence/s0"
```

本次验收覆盖 S1 的整篇正文、同步锁和精确草稿目标。浏览器实际连模型、真实收费、现用安装及 S2–S6 均在此次交付范围之外。程序保持在 S1 独立分支。
