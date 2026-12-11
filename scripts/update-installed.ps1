[CmdletBinding()]
param([switch]$ExtensionOnly)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$built = Join-Path $projectRoot 'dist'
$destination = Join-Path ([Environment]::GetFolderPath('Desktop')) '映作人物卡插件'
$base = Join-Path $env:USERPROFILE '.portrait-studio'
$extensionTarget = Join-Path $destination 'extension'
$bridgeTarget = Join-Path $base 'bridge'
$dataRoot = Join-Path $base 'data'
$newManifest = Get-Content -LiteralPath (Join-Path $built 'extension\manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$oldManifest = Get-Content -LiteralPath (Join-Path $extensionTarget 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($newManifest.key -cne $oldManifest.key) { throw '固定扩展标识不同，拒绝更新。' }
if ((Get-Content -LiteralPath (Join-Path $built 'extension-id.txt') -Raw).Trim() -cne 'njiggaadepdfngcneidcciogcaiacpnc') { throw '扩展 ID 不匹配。' }
if ($ExtensionOnly -and ((Get-FileHash -LiteralPath (Join-Path $built 'native\host.cjs')).Hash -cne (Get-FileHash -LiteralPath (Join-Path $bridgeTarget 'host.cjs')).Hash)) { throw '连接器代码已变化，不能仅更新界面。' }
function Assert-Idle {
  foreach ($folder in @('jobs','evolink-jobs')) {
   $directory = Join-Path $dataRoot $folder
   if (-not (Test-Path -LiteralPath $directory)) { continue }
   foreach ($file in Get-ChildItem -LiteralPath $directory -Filter '*.json' -File) {
    $record = Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($record.job.state -in @('queued','running')) { throw '有映作任务正在运行，等待完成后再更新。' }
   }
  }
}
if (-not $ExtensionOnly) { Assert-Idle }
$backup = Join-Path (Join-Path $base 'backups') ((Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + $newManifest.version)
New-Item -ItemType Directory -Path $backup | Out-Null
Copy-Item -LiteralPath $extensionTarget -Destination (Join-Path $backup 'extension') -Recurse
Copy-Item -LiteralPath $bridgeTarget -Destination (Join-Path $backup 'bridge') -Recurse
& reg.exe export 'HKCU\Software\Google\Chrome\NativeMessagingHosts\com.portrait_studio.codex' (Join-Path $backup 'native-host.reg') /y | Out-Null
if ($LASTEXITCODE -ne 0) { throw '注册项备份失败，未开始更新。' }
$rollback = @'
$ErrorActionPreference = 'Stop'
$extensionTarget = Join-Path ([Environment]::GetFolderPath('Desktop')) '映作人物卡插件\extension'
$bridgeTarget = Join-Path $env:USERPROFILE '.portrait-studio\bridge'
if (Test-Path -LiteralPath (Join-Path $env:USERPROFILE '.portrait-studio\data\host.lock')) { throw '请等待任务结束并关闭连接器后回滚。' }
foreach ($item in Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'extension')) { Copy-Item -LiteralPath $item.FullName -Destination $extensionTarget -Recurse -Force }
foreach ($item in Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'bridge')) { Copy-Item -LiteralPath $item.FullName -Destination $bridgeTarget -Recurse -Force }
& reg.exe import (Join-Path $PSScriptRoot 'native-host.reg')
if ($LASTEXITCODE -ne 0) { throw '注册项恢复失败' }
Write-Output '旧版已恢复，请重新加载映作并刷新原网页。'
'@
[IO.File]::WriteAllText((Join-Path $backup '回滚.ps1'), $rollback, [Text.UTF8Encoding]::new($true))

# Only restart the verified idle host owned by this extension. Never stop Codex or Chrome.
$lockPath = Join-Path $dataRoot 'host.lock'
if (-not $ExtensionOnly -and (Test-Path -LiteralPath $lockPath)) {
  $lock = Get-Content -LiteralPath $lockPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $process = Get-CimInstance Win32_Process -Filter ('ProcessId=' + [int]$lock.pid)
  if ($process) {
    $expectedCommand = '"C:\Program Files\nodejs\node.exe" "' + (Join-Path $bridgeTarget 'host.cjs') + '"'
    $parent = Get-CimInstance Win32_Process -Filter ('ProcessId=' + [int]$process.ParentProcessId)
    if ($process.CommandLine -cne $expectedCommand -or $parent.ExecutablePath -ine (Join-Path $bridgeTarget 'PortraitStudioHost.exe')) { throw '无法确认连接器进程归属，已备份但未更新。' }
    Assert-Idle
    Stop-Process -Id $process.ProcessId
    Wait-Process -Id $process.ProcessId -Timeout 5 -ErrorAction SilentlyContinue
    Wait-Process -Id $parent.ProcessId -Timeout 5 -ErrorAction SilentlyContinue
  }
}
foreach ($item in Get-ChildItem -LiteralPath (Join-Path $built 'extension') -File) { Copy-Item -LiteralPath $item.FullName -Destination (Join-Path $extensionTarget $item.Name) -Force }
if (-not $ExtensionOnly) {
  Copy-Item -LiteralPath (Join-Path $built 'native\host.cjs') -Destination (Join-Path $bridgeTarget 'host.cjs') -Force
  Copy-Item -LiteralPath (Join-Path $built 'native\PortraitStudioHost.exe') -Destination (Join-Path $bridgeTarget 'PortraitStudioHost.exe') -Force
  $evolinkCommand = Get-Command evolink -ErrorAction SilentlyContinue
  if ($evolinkCommand) {
    $candidate = Join-Path (Split-Path -Parent $evolinkCommand.Source) 'node_modules\@evolinkai\cli\bin\evolink.mjs'
    if (Test-Path -LiteralPath $candidate -PathType Leaf) {
      $configPath = Join-Path $bridgeTarget 'config.json'
      $config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
      $config | Add-Member -NotePropertyName evolinkCliPath -NotePropertyValue ([IO.Path]::GetFullPath($candidate)) -Force
      [IO.File]::WriteAllText($configPath, ($config | ConvertTo-Json -Depth 8), [Text.UTF8Encoding]::new($false))
    }
  }
  foreach ($item in Get-ChildItem -LiteralPath (Join-Path $built 'native')) { Copy-Item -LiteralPath $item.FullName -Destination (Join-Path $destination 'native') -Recurse -Force }
}
Copy-Item -LiteralPath (Join-Path $projectRoot 'README.md') -Destination (Join-Path $destination '详细使用说明.md') -Force
foreach ($script in @('install-host.ps1','uninstall-host.ps1')) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $script) -Destination (Join-Path $destination ('scripts\' + $script)) -Force }
$guide = "映作 $($newManifest.version)`r`n`r`n本机文件已更新。等任务完成后，在 chrome://extensions 对映作点击重新加载，然后刷新原网页（F5）和独立工作台；不要卸载。`r`n`r`n点击映作工具栏图标打开独立窗口，再次点击会回到原窗口。样片选择窗口回显已选图片，可以勾选、取消后确认，参考图片按所选顺序编号。`r`n`r`n双击图片打开完整原图，滚轮缩放、拖动查看；× 或 Esc 返回，恢复原布局。`r`n`r`n继续创作视觉输入最多99张，包含样片、人物参考、修改参考；生成张数不变，上游限制以实际响应为准。`r`n`r`n新电脑安装：双击安装连接器.cmd，Chrome 开发者模式加载 extension 文件夹。本机升级不要卸载。`r`n"
$guide += "`r`n新流程：勾选「反推／拆解／白模」后点「确认输出」只制作参考；「生成」使用当前勾选的参考；「一键生成」等待本次输出后自动制作成片。网页悬浮窗使用「推／拆／模」同样勾选。拆解和白模的固定提示词可在设置中独立修改或恢复默认。`r`n"
$guide += "`r`n已有加工图：打开相册或资产库中的拆解图、白模图，点「用作拆解参考／用作白模参考」，即可放入对应参考栏并勾选。也可在下拉框选择历史结果，无需重新输出；随后点「生成」使用当前勾选内容。`r`n"
$guide += "`r`n空配方直接生成：勾选白模或拆解参考后，无需输入提示词，也无需取消配方勾选，可直接点「生成」。系统自动按图片用途制作人物成片；有文字配方时照常使用。一键生成也可只选择白模或拆解，等本次参考完成后自动生成。`r`n"
$guide += "`r`n连接修复：Codex 更新后旧路径失效时，自动查找当前用户注册的 Windows Codex 应用。历史失败任务不会自动重发，需要的任务可点重试。`r`n"
$guide += "`r`nEvoLink API：底部生成通道选择 EvoLink API，默认 Seedream 5.5（2K），可选 1K / 1.5K / 2K，最多 10 张参考图；仍可切换 GPT Image 2 / Seedream 4.5。2K 复用本机 EvoLink CLI 登录；1K 和 1.5K 在当前 CLI 不支持时需配置 EVOLINK_API_KEY。点击生成直接提交，不增加报价审核。生图自动回相册，任务中显示实际结算积分。在「反推模型」可独立选择 Gemini 4 Neon，需要本机环境变量 EVOLINK_API_KEY。通过主界面的「画面结构分析」查看分项记录，通过「色卡模式」提取样片颜色。结果未知时核对原任务，不能用重试重复扣费；CLI 未提供远端取消指令，提交后仍可能继续计费。`r`n"
$guide += "`r`n手动参考：点击样片、拆解或白模参考栏，选择图片、拖入或 Ctrl+V 粘贴，也可从资产库选取；添加后自动勾选对应参考，无需重新加工。双击缩略图放大查看。输入或修改提示词时自动勾选配方，手动取消勾选后明确提示不参与生成。`r`n"
$guide += "`r`n人物卡可选：取消底部「人物卡」勾选，或在人物选择中选「不使用人物卡」，可只用配方、样片、白模或拆解参考生成。一键生成同样支持。人物卡保留项暂不参与，原标签保留，重新勾选后恢复。`r`n"
$guide += "`r`n生图配方可在「方案库 → 生图配方」保存多套完整正文，在工作台底部选择本次使用的一套。固定附加提示词可另行勾选。浏览资产库中的照片后，点「返回资产库」、右上角 × 或按 Esc 可回到原来翻看的位置。`r`n"
$guide += "`r`n选好生图配方，勾选「附带主面板提示词」后，点生成即可一并发送当前文字。两者对同一属性有冲突时，采用所选配方的要求。`r`n"
[IO.File]::WriteAllText((Join-Path $destination '安装说明.txt'), $guide, [Text.UTF8Encoding]::new($true))
$verified = 0
foreach ($item in Get-ChildItem -LiteralPath (Join-Path $built 'extension') -File) {
  if ((Get-FileHash -LiteralPath $item.FullName).Hash -cne (Get-FileHash -LiteralPath (Join-Path $extensionTarget $item.Name)).Hash) { throw '扩展文件校验失败' }
  $verified++
}
$nativeHash = (Get-FileHash -LiteralPath (Join-Path $built 'native\host.cjs')).Hash
if ($nativeHash -cne (Get-FileHash -LiteralPath (Join-Path $bridgeTarget 'host.cjs')).Hash) { throw '连接器文件校验失败' }
$evidence = [ordered]@{backup=$backup;previous=$oldManifest.version;version=$newManifest.version;extension=$extensionTarget;verifiedFiles=$verified;extensionOnly=[bool]$ExtensionOnly;nativeSha256=$nativeHash}
$json = $evidence | ConvertTo-Json
[IO.File]::WriteAllText((Join-Path $projectRoot ('release\update-' + $newManifest.version + '.json')), $json, [Text.UTF8Encoding]::new($false))
Write-Output $json
