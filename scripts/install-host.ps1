[CmdletBinding()]
param([string]$PackageRoot = '')
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$hostName = 'com.portrait_studio.codex'
$base = [IO.Path]::GetFullPath((Join-Path $env:USERPROFILE '.portrait-studio'))
$bridge = Join-Path $base 'bridge'
$backupRoot = Join-Path $base 'backups'
$registry = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"
$utf8 = New-Object Text.UTF8Encoding($false)
function Assert-ManagedPath([string]$Target) {
  $resolved = [IO.Path]::GetFullPath($Target)
  if (-not $resolved.StartsWith($base + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw '拒绝操作安装目录之外的路径。' }
  return $resolved
}
function Write-Json([string]$Target, $Value) { [IO.File]::WriteAllText($Target, ($Value | ConvertTo-Json -Depth 12), $utf8) }
if (-not $PackageRoot) {
  foreach ($candidate in @((Join-Path (Split-Path -Parent $PSScriptRoot) 'dist'), (Join-Path $PSScriptRoot 'dist'), $PSScriptRoot, (Split-Path -Parent $PSScriptRoot))) {
    if (Test-Path -LiteralPath (Join-Path $candidate 'native\host.cjs')) { $PackageRoot = $candidate; break }
  }
}
if (-not $PackageRoot) { throw '未找到构建产物，请先运行 npm run build，或从完整发布包运行安装脚本。' }
$PackageRoot = [IO.Path]::GetFullPath($PackageRoot)
$native = Join-Path $PackageRoot 'native'
$extension = Join-Path $PackageRoot 'extension'
$idFile = Join-Path $PackageRoot 'extension-id.txt'
if (-not (Test-Path -LiteralPath $idFile)) { $idFile = Join-Path $extension 'extension-id.txt' }
$extensionId = ([IO.File]::ReadAllText($idFile)).Trim()
if ($extensionId -cnotmatch '^[a-p]{32}$') { throw '构建产物中的扩展 ID 无效，安装已停止。' }
foreach ($file in @((Join-Path $native 'host.cjs'), (Join-Path $extension 'manifest.json'))) { if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw '发布包不完整，缺少连接器或扩展。' } }
$extensionManifest = Get-Content -LiteralPath (Join-Path $extension 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$digest = [Security.Cryptography.SHA256]::Create()
try {
  $hashed = $digest.ComputeHash([Convert]::FromBase64String($extensionManifest.key))
  $derivedId = -join ($hashed[0..15] | ForEach-Object { [char](97 + ($_ -shr 4)); [char](97 + ($_ -band 15)) })
} finally { $digest.Dispose() }
if ($derivedId -cne $extensionId) { throw '扩展公钥与发布包 ID 不匹配，安装已停止。' }
$nodeCandidates = @((Join-Path $env:ProgramFiles 'nodejs\node.exe'))
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if ($nodeCommand) { $nodeCandidates += $nodeCommand.Source }
$nodePath = $nodeCandidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (-not $nodePath) { throw '未找到 Node.js，请先安装 Node.js 24。' }
$nodeVersion = & $nodePath --version
if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+)' -or [int]$Matches[1] -lt 24) { throw '连接器需要 Node.js 24 或更新版本。' }
$sharpPath = Join-Path $native 'node_modules\sharp'
if (-not (Test-Path -LiteralPath (Join-Path $sharpPath 'package.json') -PathType Leaf)) { throw '发布包缺少图片解码运行库，请重新获取完整发布包。' }
& $nodePath -e 'try{require(process.argv[1])}catch{process.exit(1)}' $sharpPath
if ($LASTEXITCODE -ne 0) { throw '无法加载 sharp/libvips。请核对 Node.js 和发布包的架构，或重新解压完整发布包。' }
$codexCandidates = @()
$codexCommand = Get-Command codex.exe -ErrorAction SilentlyContinue
if ($codexCommand) { $codexCandidates += $codexCommand.Source }
$codexBin = Join-Path $env:LOCALAPPDATA 'OpenAI\Codex\bin'
if (Test-Path -LiteralPath $codexBin) { $codexCandidates += @(Get-ChildItem -LiteralPath $codexBin -Directory | Sort-Object LastWriteTime -Descending | ForEach-Object { Join-Path $_.FullName 'codex.exe' }) }
$codexPath = $codexCandidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (-not $codexPath) {
  try {
    $registeredCandidates = @(Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | ForEach-Object { Join-Path $_.InstallLocation 'app\resources\codex.exe' })
    $codexPath = $registeredCandidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
  } catch { # Preserve the missing-program message if app registration cannot be read.
  }
}
if (-not $codexPath) { throw '未找到 Codex，请先安装并登录 Codex。' }
$codexVersion = & $codexPath --version
if ($LASTEXITCODE -ne 0) { throw 'Codex 版本检查失败。' }
$evolinkCliPath = $null
$evolinkCommand = Get-Command evolink -ErrorAction SilentlyContinue
if ($evolinkCommand) {
  $candidate = Join-Path (Split-Path -Parent $evolinkCommand.Source) 'node_modules\@evolinkai\cli\bin\evolink.mjs'
  if (Test-Path -LiteralPath $candidate -PathType Leaf) { $evolinkCliPath = [IO.Path]::GetFullPath($candidate) }
}
$lockFile = Join-Path $base 'data\host.lock'
if (Test-Path -LiteralPath $lockFile) {
  $lock = Get-Content -LiteralPath $lockFile -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($lock.pid -le 0 -or (Get-Process -Id ([int]$lock.pid) -ErrorAction SilentlyContinue)) { throw '连接器仍在运行或无法确认已退出。请等待任务完成并关闭映作和该 Chrome 后重试。' }
}
New-Item -ItemType Directory -Path $base,$backupRoot -Force | Out-Null
$stamp = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + ([Guid]::NewGuid().ToString('N').Substring(0,8))
$backup = Assert-ManagedPath (Join-Path $backupRoot $stamp)
$staging = Assert-ManagedPath (Join-Path $base ('.install-' + $stamp))
New-Item -ItemType Directory -Path $backup,$staging | Out-Null
$oldRegistryExisted = Test-Path -LiteralPath $registry
$oldRegistryValue = if ($oldRegistryExisted) { (Get-Item -LiteralPath $registry).GetValue('') } else { $null }
$oldBridgeExisted = Test-Path -LiteralPath $bridge
$rollback = [ordered]@{ protocol=1; backupId=$stamp; registryExisted=$oldRegistryExisted; registryValue=$oldRegistryValue; bridgeExisted=$oldBridgeExisted; installedAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
Write-Json (Join-Path $backup 'state.json') $rollback
$movedOld = $false
$installedNew = $false
try {
  Copy-Item -LiteralPath (Join-Path $native 'host.cjs') -Destination (Join-Path $staging 'host.cjs')
  Copy-Item -LiteralPath (Join-Path $native 'node_modules') -Destination (Join-Path $staging 'node_modules') -Recurse
  $launcher = Join-Path $native 'PortraitStudioHost.exe'
  if (Test-Path -LiteralPath $launcher) { Copy-Item -LiteralPath $launcher -Destination (Join-Path $staging 'PortraitStudioHost.exe') }
  else {
    $source = Join-Path $native 'Launcher.cs'
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (-not (Test-Path -LiteralPath $source) -or -not (Test-Path -LiteralPath $compiler)) { throw '缺少无窗口启动器，请使用完整发布包。' }
    & $compiler /nologo /target:winexe "/out:$(Join-Path $staging 'PortraitStudioHost.exe')" $source
    if ($LASTEXITCODE -ne 0) { throw '无窗口启动器编译失败。' }
  }
  [IO.File]::WriteAllText((Join-Path $staging 'node-path.txt'), $nodePath, $utf8)
  [IO.File]::WriteAllText((Join-Path $staging 'extension-id.txt'), $extensionId, $utf8)
  $config = @{protocol=1;codexPath=$codexPath;nodePath=$nodePath}
  if ($evolinkCliPath) { $config.evolinkCliPath = $evolinkCliPath }
  Write-Json (Join-Path $staging 'config.json') $config
  Write-Json (Join-Path $staging 'rollback.json') $rollback
  $manifestPath = Join-Path $bridge ($hostName + '.json')
  Write-Json (Join-Path $staging ($hostName + '.json')) @{name=$hostName;description='人物卡创作工作台 Codex 本机连接器';path=(Join-Path $bridge 'PortraitStudioHost.exe');type='stdio';allowed_origins=@("chrome-extension://$extensionId/")}
  if ($oldBridgeExisted) { $checkedBridge = Assert-ManagedPath $bridge; Move-Item -LiteralPath $checkedBridge -Destination (Join-Path $backup 'bridge'); $movedOld=$true }
  Move-Item -LiteralPath $staging -Destination (Assert-ManagedPath $bridge); $installedNew=$true
  New-Item -Path $registry -Force | Out-Null
  Set-Item -LiteralPath $registry -Value $manifestPath
  if ((Get-Item -LiteralPath $registry).GetValue('') -ne $manifestPath) { throw '注册表回读失败。' }
  $readback = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($readback.allowed_origins.Count -ne 1 -or $readback.allowed_origins[0] -ne "chrome-extension://$extensionId/") { throw '扩展授权范围回读失败。' }
  Write-Host '本机连接器已安装，注册表与单一扩展授权已回读核对。'
  Write-Host "扩展目录：$extension"
  Write-Host "回滚备份：$backup"
  Write-Host "Node：$nodeVersion；Codex：$codexVersion"
} catch {
  if ($installedNew -and (Test-Path -LiteralPath $bridge)) { Move-Item -LiteralPath (Assert-ManagedPath $bridge) -Destination (Join-Path $backup 'failed-install') }
  if ($movedOld -and (Test-Path -LiteralPath (Join-Path $backup 'bridge'))) { Move-Item -LiteralPath (Assert-ManagedPath (Join-Path $backup 'bridge')) -Destination $bridge }
  if ($oldRegistryExisted) { New-Item -Path $registry -Force | Out-Null; Set-Item -LiteralPath $registry -Value $oldRegistryValue }
  elseif (Test-Path -LiteralPath $registry) { Remove-Item -LiteralPath $registry }
  throw
} finally {
  if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath (Assert-ManagedPath $staging) -Recurse -Force }
}
