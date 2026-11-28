# d267eaa 独立浏览器证据

先在独立副本分别构建 P06 S2 `d267eaa4d3e1d894e6c1c1f019e1839cdf5e6001` 和 P06 S1 `70a7d0db98ea2e9134d8fd9ceddcd2a022d687c6`。旧档往返另用 P06 S0 基准 `05decb897db999839a080b9d74c151b0b2b22ef6`。脚本取各构建目录中的 `dist/extension`，在临时 Chrome 扩展副本移除 Native Messaging 权限，启用临时 profile 与离线规则。

在 PowerShell 中将 `PLAYWRIGHT_CORE` 指向本机 Playwright Core 模块，并将 `CHROMIUM_PATH` 指向用于验收的 Chromium 可执行文件。设置当前目录为本证据目录。

```powershell
$env:P06_S1_FIXTURES = $PWD.Path
$s1Build = Read-Host 'S1 构建根目录'
$s2Build = Read-Host 'S2 构建根目录'
foreach ($probe in 'other-owner', 'source', 'ui') {
    $resultPath = Join-Path $env:TEMP ("yingzuo-d267eaa-review-$probe-" + [guid]::NewGuid() + '.json')
    node "./$probe.cjs" $s1Build $s2Build $resultPath
    if ($LASTEXITCODE -ne 0) { throw "复跑失败 $probe" }
    $resultPath
}
```

`other-owner.json` 的 `PASS` 表示探针完成。判定产品结果时读取 `steps.actualUnrelatedPortraitLook`。两项 `SOURCE_STALE` 是应修正的实测结果。S0 证据脚本 `rollback-bound.cjs` 的第一个参数是 S0 构建根目录。合成输入标识和临时操作号每次生成。源、工作台及新问题的三个 JSON 分别记录实际候选后台和界面散列。

`scope-replay.json` 来自同版制品独立重跑的原工作台矩阵，入口为上级项目的 `collaboration/verification/p06-s2/scope/s2-browser.mjs`。该矩阵的 15 个断言组通过。其中无关来源测试走普通草稿保存入口。
