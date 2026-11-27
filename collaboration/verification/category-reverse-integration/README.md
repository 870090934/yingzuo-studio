# 分类反推 A 线联合验证

工程固定于 `995d39cb90b8c38b671df6196be4d47d9259954b`，对应 #115 规格 `92c80263e280354f0f4edff02f02c6fe0e065a25`。运行入口为独立工作台的「生成参考 → 分类反推」。生产构建读取真实来源和能力，当前没有登记可验证价格与使用权的远端分类执行器。下面有执行结果的浏览器使用专门构建的隔离扩展副本和合成资料。

| 场景与规格用例 | 实际结果与证据 |
| --- | --- |
| CR01–04、CR23–25、CR30、CR31、ACI36–38、ACI54 | 真实 App 与合成只读 RPC 检查四种来源、五档宽度及输出覆盖。独立扩展确认本地选图零写，明确保存后仅关联当前面板并重预检。镜头配置器预选与回焦已走真实入口。其他专业分区按映射实现，未逐入口完成同等级浏览器验收。 |
| CR02、CR06–08、CR17–19、ACI24–28 | 实际 IDB 和后台复用原整体配方编译，一张合成源，0 分类、1 个整体文字尝试。回读使用时的来源、配方和修订。原文与已存编辑副本可分开读回；确认后采用，按原回执撤销。相同批准两窗异操作号最多建一个批。 |
| CR05、CR09–11、CR22、CR26–28、ACI07、ACI39–41 | 十类 × 三模式经过实际调度和解析。服装图片成功、文字明确失败；刷新后保留原批和已解码图片，仅新建一次文字尝试。图片调用 1 次、文字 2 次，3 个合成计量单位。未知结果按原尝试查，不再派发。真实供应商的取消竞争、返回画面质量和拼图识别未验证。 |
| CR12–16、CR29、CR32–37、CR39–44、ACI45–52 | 从受信工作台实际发现目标、预览、确认、查收据、撤销。图像只绑定已支持的白模／线稿目标，加入参考不会勾选发送。专业文字只写经现有库匹配和确认的键。Store 测试覆盖旧预览/撤权零部分写、锁、同键冲突、同值共同归属及整组撤销。结果页和已有分类素材详情分别实读三段追溯。 |
| CR20、CR38、ACI18–21、ACI35、ACI53 | 专项测试验证已处置分类素材的新格式 ZIP、原件与副本映射、损坏数据拒绝以及恢复后没有新的发送授权。完整批次队列、所有审批及整体编辑历史未作为可移植 ZIP 恢复；旧版读者继续使用旧格式备份。 |
| CR21、ACI14 | 本地合成通道按实际尝试逐笔计量，正式构建缺可验证报价时阻断。真实收费、跨供应商计费域汇总和真实供应商用量均未运行。 |

精确断言见 `tests/category-reverse-{preview,professional,runtime,actions}.test.ts`。表中用例编号用于定位覆盖范围，每一行末尾保留未覆盖部分。作品像素、真实模型和专业创作质量留待单独验收。

## 浏览器及程序回读

- [独立扩展与真实 IndexedDB 结果](installed-browser.json) 的 SHA-256 为 `e9d976d29d96331c3f33e5f63b208031741bd3fde6ce58b78e24348478eca55a`。
- [五宽与来源选择结果](read-only-browser.json) 的 SHA-256 为 `3799c8743071829229779f8cf3d6ff5fc31d634b69d4321aabd09c7de911c304`。
- Chromium 148.0.7778.96，测试副本移除了 Native Messaging，实际捕获外部请求 0、页面错误 0。现用安装目录单独只读核对，manifest 为 0.1.67.4，49 个程序文件与开工前的 SHA-256 逐一相符。
- 完整本机日志与截图在 `D:/YingzuoStudio/verification/category-reverse-intake`。首轮联合并发测试 `joint-1f45443.log` 留有两项旧 UI 用例失败记录，均在相同断言的单独复跑通过。最终工程结果见 [运行摘要](run.json)。

## 复跑

在独立工作树根目录使用 Node 24 与已有 Chromium。先运行以下命令。

```powershell
npm run check
npm run build
node --import tsx --test --test-concurrency=1 'tests/*.test.ts'
```

浏览器脚本读取环境中的 `PLAYWRIGHT_CORE` 和 `CHROMIUM_PATH`。下面的目录只包含隔离资料；每次使用新的扩展副本。第二个浏览器脚本的 `--actions` 会同时验三动作、整体编辑、上传确认和刷新后的按轨重试。

```powershell
$proofRoot = 'D:/YingzuoStudio/verification/category-reverse-panel'
$runDir = Join-Path $proofRoot ([guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Path $runDir | Out-Null
node scripts/build-category-reverse-fixture.mjs "$runDir/extension"
node collaboration/verification/category-reverse-panel/browser.mjs "$runDir/layout"
node collaboration/verification/category-reverse-panel/installed-browser.mjs "$runDir/extension" "$runDir/runtime" --actions
```
