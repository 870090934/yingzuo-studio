# 人物与素材组件迁移验证

[资产准入包](../../experience/assets/README.md) · [总控固定规格 b38c2b4](https://github.com/870090934/yingzuo-studio/tree/b38c2b462de24feef23c8db26ff7324179468fae/collaboration/experience/spec) · [P02 交接 8a6e478](https://github.com/870090934/yingzuo-studio/blob/8a6e47862fbac1af2fb761f9850274c170fe86e8/collaboration/experience/frontend/P02/experience-contract.d.ts)

## 交接

- `Assets` 接收可选的 `surface={context}`，使用 `context.getScrollHost()`。旧弹窗不传该参数，继续使用最近的弹窗滚动容器。详情返回时按真实 assetId 恢复列表滚动和焦点，原格失效回搜索。分类原图下载不向仅有查看许可的资料开放。普通素材仍使用旧动作。
- `Characters` 接收可选的 `onPickForWorkbench(cardId)`。新承载仅在用户明确点击「用于创作」后把真实 ID 交给原 App 当前稿选择。原组件不在回调前后再次写偏好。旧弹窗没有回调时继续原 `prefs.save + onClose`。内页的返回恢复到原触发按钮；全身预审关闭、身份变化或有效选择清空时释放临时图与依据。
- `CategoryReversePanel` 继续由同一 App 实例挂载，原模型、队列、权限、资产三动作与收据沿 #115。面板标题使用各实例的可访问名称 ID。三动作和权限收据在本增量中无改动。主开发单写 App/RPC/任务；P02 最终新壳和外层返回触发器由其联调。

## 已执行

使用独立 Chromium 148.0.7778.96、合成资料、禁外联及 Native Messaging 的扩展副本。验证夹具保留实际生产构建的后台与 IndexedDB，把原组件装入旧 Modal 或独立滚动容器。新承载的返回 ID 由夹具读回，候选 App 最终消费该 ID 并处理草稿 CAS 的联合场景另验。

| 总规格用例 | 本岗 AR 用例或主开发宿主用例 | 本增量证据与限制 |
| --- | --- | --- |
| P10-01 | AR-P10-01/02/03/08 | 实际 `card.save` 换主原照并保持显式空参创，已有版本保持。独立承载的进入/取消零写，明确选择只返回原卡 ID。旧弹窗的实际 `card.confirm` 与原 prefs 选择通过。历史身份请求及局改继承由旧专项覆盖。 |
| P10-02/04 | AR-P10-07/10 | 复跑 face-morphology 和 identity-purpose，保留显式原候选采用及原历史身份行为。浏览器三视图为合成已存版本，由真实确认入口确认。新增制作及体件导入保持待映射，本轮无真实制作。 |
| P10-03 | AR-P10-05/06 | 三张合成图解码显示；核对当前 Store 与人物备份 ZIP 不含三图。关窗释放 3 个 Blob URL。再次打开后清空有效身份，临时依据、图片及 Blob URL 立即清理。 |
| P11-01 | AR-P11-01/02/03 | 使用 16 个实际入库的合成素材，测试检索后旧弹窗/独立容器返回同一资产与滚动，原项进回收站后回焦搜索。未将夹具计为 B15/P02 三栏整体验收。 |
| P11-02/03/04 | AR-P11-06/07/08/09/10/11/12、H-P14-03 | 复跑原普通与分类 ZIP、keep/copy、坏包零写与权限闭包。新资产宿主批量永久删除和外部下载/冻结待另证。没有取得新许可、导出和迁移。 |
| P03-01/02/03/04 | AR-P03-01–10、H-P03-05 | 在独立组件承载实际打开原面板、原库选图和取消零写。另跑 #115 原 App 的离线 Chromium 脚本验证仅整体、刷新只重试失败文字、三动作不自动勾发送、回执、撤销及原配方不改。新壳入口和正式远端通道仍待对应阶段。 |

定向 Node 回归 48/48，类型检查和构建通过。固定主开发 H-P14-03 的版本切换、旧作冻结和全包安装回退由主开发联验。本页不回填统一矩阵的产品状态。

### 原始证据

- 组件浏览器结果位于 `D:/YingzuoStudio/verification/full-experience-assets-implementation/surface-8rCTcs/result.json`，SHA-256 `574b2ea61923831e5eaaeabe5b7d480ccd88303754a2fd9a2d34ef7fcc45ae7a`。外联及页面错误均为零。
- 原 App 的分类反推回读位于 `D:/YingzuoStudio/verification/category-reverse-panel/full-experience-assets-a8037e77271946bfb9d267af154bf4c8/runtime/installed-browser.json`，同目录含关键请求现场图。整体 1 条、分类 0 条。失败文字补发后仍仅有一条原图尝试，合计 3 个合成单位。外联及页面错误均为零。

## 复跑

在独立源码树用现成 Node 24 及隔离 Chromium。脚本每次建立新测试扩展和 profile，拒绝在现用安装目录操作。

```powershell
npm ci --offline --no-audit --no-fund
npm run check
npm run build
$env:PLAYWRIGHT_CORE = (Get-Content (Get-ChildItem "$env:LOCALAPPDATA/ms-playwright/.links" -File | Select-Object -First 1 -ExpandProperty FullName) -Raw).Trim()
$env:CHROMIUM_PATH = "$env:LOCALAPPDATA/ms-playwright/chromium-1223/chrome-win64/chrome.exe"
node collaboration/verification/full-experience-assets/surface-browser.mjs D:/YingzuoStudio/verification/full-experience-assets-implementation
node --import tsx --test --test-concurrency=1 tests/body-view-review.test.ts tests/identity-purpose.test.ts tests/face-morphology.test.ts tests/category-reverse-actions.test.ts tests/category-reverse-runtime.test.ts tests/backup.test.ts tests/preparation-backup.test.ts
```

分类旧入口复跑方式沿 [#115 联合验证](../category-reverse-integration/README.md)。
