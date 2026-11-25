[CmdletBinding()]
param([switch]$RestorePrevious)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$hostName = 'com.portrait_studio.codex'
$base = [IO.Path]::GetFullPath((Join-Path $env:USERPROFILE '.portrait-studio'))
$bridge = Join-Path $base 'bridge'
$registry = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"
$manifest = Join-Path $bridge ($hostName + '.json')
function Assert-ManagedPath([string]$Target) { $resolved=[IO.Path]::GetFullPath($Target); if (-not $resolved.StartsWith($base+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw '拒绝操作安装目录之外的路径。' }; return $resolved }
if (-not (Test-Path -LiteralPath $bridge)) { Write-Host '没有找到人物卡连接器安装目录。'; return }
$lockFile = Join-Path $base 'data\host.lock'
if (Test-Path -LiteralPath $lockFile) {
  $lock = Get-Content -LiteralPath $lockFile -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($lock.pid -le 0 -or (Get-Process -Id ([int]$lock.pid) -ErrorAction SilentlyContinue)) { throw '连接器仍在运行或无法确认已退出。请等待任务完成并关闭映作和该 Chrome 后重试。' }
}
$currentRegistry = if (Test-Path -LiteralPath $registry) { (Get-Item -LiteralPath $registry).GetValue('') } else { $null }
if ($currentRegistry -and $currentRegistry -ne $manifest) { throw '本机宿主注册已由其他安装修改，为保留其设置，本次未卸载。' }
$rollback = Get-Content -LiteralPath (Join-Path $bridge 'rollback.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$previous = $null
if ($RestorePrevious) {
  if ($rollback.protocol -ne 1 -or $rollback.backupId -cnotmatch '^\d{8}-\d{6}-[a-f0-9]{8}$') { throw '回滚记录格式无效。' }
  $previous = Assert-ManagedPath (Join-Path (Join-Path $base 'backups') $rollback.backupId)
  if ($rollback.bridgeExisted -and -not (Test-Path -LiteralPath (Join-Path $previous 'bridge'))) { throw '旧版本备份缺失，未更改当前安装。' }
}
$archive = Assert-ManagedPath (Join-Path (Join-Path $base 'backups') ('uninstall-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0,8)))
New-Item -ItemType Directory -Path $archive -Force | Out-Null
Move-Item -LiteralPath (Assert-ManagedPath $bridge) -Destination (Join-Path $archive 'bridge')
try {
  if ($RestorePrevious -and $rollback.bridgeExisted) { Copy-Item -LiteralPath (Join-Path $previous 'bridge') -Destination $bridge -Recurse }
  if ($RestorePrevious -and $rollback.registryExisted) { New-Item -Path $registry -Force | Out-Null; Set-Item -LiteralPath $registry -Value ([string]$rollback.registryValue) }
  elseif (Test-Path -LiteralPath $registry) { Remove-Item -LiteralPath $registry }
  if ($RestorePrevious) { Write-Host '已恢复安装前的连接器目录和注册路径。' } else { Write-Host '已解除连接器注册，并归档程序目录。' }
  Write-Host "当前程序归档：$archive"
  Write-Host '人物卡、图片和任务数据保留在 .portrait-studio\data，未删除。'
} catch {
  if (Test-Path -LiteralPath $bridge) { Move-Item -LiteralPath (Assert-ManagedPath $bridge) -Destination (Join-Path $archive 'failed-restore') }
  Move-Item -LiteralPath (Assert-ManagedPath (Join-Path $archive 'bridge')) -Destination $bridge
  if ($currentRegistry) { New-Item -Path $registry -Force | Out-Null; Set-Item -LiteralPath $registry -Value $currentRegistry }
  throw
}
