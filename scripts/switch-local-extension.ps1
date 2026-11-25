[CmdletBinding()]
param(
  [ValidateSet('Check','Apply','Rollback')][string]$Action='Check',
  [string]$InstallRoot=(Join-Path ([Environment]::GetFolderPath('Desktop')) '映作人物卡插件'),
  [string]$BridgeRoot=(Join-Path $env:USERPROFILE '.portrait-studio\bridge')
)
$ErrorActionPreference='Stop'
$package=Split-Path -Parent $PSScriptRoot
$info=Get-Content -Raw -LiteralPath (Join-Path $package 'build-info.json') -Encoding UTF8 | ConvertFrom-Json
$version=[version]$info.version
# Existing Chrome registrations may still point at the pre-migration desktop name.
if (-not $PSBoundParameters.ContainsKey('InstallRoot')) {
  $desktopInstall = Get-Item -LiteralPath $InstallRoot -Force
  $migratedInstall = 'D:\YingzuoStudio\runtime\installed'
  if ($desktopInstall.LinkType -eq 'Junction' -and $desktopInstall.Target -eq $migratedInstall) {
    $InstallRoot = $migratedInstall
  }
}
$root=(Resolve-Path -LiteralPath $InstallRoot).ProviderPath
function Assert-Directory([string]$p) {
  $d=Get-Item -LiteralPath $p -Force
  if(!$d.PSIsContainer -or ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw "需要普通目录：$p"}
}
function Read-Manifest([string]$folder) {
  Get-Content -LiteralPath (Join-Path $folder 'manifest.json') -Encoding UTF8 -Raw | ConvertFrom-Json
}
function Get-ExtensionId([string]$key){
  $sha=[Security.Cryptography.SHA256]::Create()
  try{$b=$sha.ComputeHash([Convert]::FromBase64String($key))}finally{$sha.Dispose()}
  $hex=[BitConverter]::ToString($b,0,16).Replace('-','')
  -join ($hex.ToCharArray() | ForEach-Object {[char](97+[Convert]::ToInt32([string]$_,16))})
}
function Test-PackageFiles([string]$folder){
  Assert-Directory $folder
  $folder=(Get-Item -LiteralPath $folder -Force).FullName
  $pending=New-Object 'System.Collections.Generic.Stack[string]'
  $pending.Push($folder)
  $count=0
  while($pending.Count){
    foreach($file in (Get-ChildItem -LiteralPath ($pending.Pop()) -Force)){
      if($file.Attributes -band [IO.FileAttributes]::ReparsePoint){return $false}
      if($file.PSIsContainer){$pending.Push($file.FullName);continue}
      $relative=$file.FullName.Substring($folder.Length+1).Replace('\','/')
      $expected=$info.extensionFiles.PSObject.Properties[$relative]
      if(!$expected -or (Get-FileHash -Algorithm SHA256 -LiteralPath $file.FullName).Hash -ne $expected.Value){return $false}
      $count++
    }
  }
  return $count -gt 0 -and $count -eq @($info.extensionFiles.PSObject.Properties).Count
}
Assert-Directory $root
$live=Join-Path $root 'extension'
$previous=Join-Path $root ('extension.before-'+$version.ToString())
$source=Join-Path $package 'extension'
if($root -eq (Resolve-Path $package).ProviderPath){throw '请将安装包解压到现用程序目录以外。'}
$expectedId='njiggaadepdfngcneidcciogcaiacpnc'
if($info.extensionId -cne $expectedId -or !(Test-PackageFiles $source)){throw '安装包扩展文件校验失败。'}
$new=Read-Manifest $source
if($new.version -ne $info.version -or (Get-ExtensionId $new.key) -cne $expectedId){throw '安装包版本或扩展 ID 不匹配。'}
# If a previous switch was interrupted exactly between folder renames, restore the old program first.
if(!(Test-Path -LiteralPath $live) -and (Test-Path -LiteralPath $previous) -and $Action -ne 'Check'){
  Assert-Directory $previous
  if((Read-Manifest $previous).key -cne $new.key){throw '保留目录与原扩展 ID 不同。'}
  [IO.Directory]::Move($previous,$live)
  if($Action -eq 'Rollback'){Write-Output '已恢复原程序。';return}
}
Assert-Directory $live
$old=Read-Manifest $live
if($old.key -cne $new.key){throw '现有映作扩展标识不匹配，已停止。'}
$bridgeHash=(Get-FileHash -LiteralPath (Join-Path $BridgeRoot 'host.cjs') -Algorithm SHA256).Hash
if($bridgeHash -ne $info.nativeHostSha256){throw '已安装桥版本与此更新包不同，需要另行匹配桥版本。'}
if($Action -eq 'Check'){Write-Output "现用 $($old.version)；候选 $version；固定 ID 和桥校验通过。";return}
if($Action -eq 'Rollback'){
  Assert-Directory $previous
  if(!(Test-PackageFiles $live) -or (Read-Manifest $previous).key -cne $new.key){throw '当前程序或保留的旧程序已变化，停止回退。'}
  $hold=Join-Path $root ('extension.rolled-back-'+[Guid]::NewGuid().ToString('N'))
  [IO.Directory]::Move($live,$hold)
  try{[IO.Directory]::Move($previous,$live)}catch{[IO.Directory]::Move($hold,$live);throw}
  Write-Output "程序已回退至 $((Read-Manifest $live).version)。请重新加载扩展。";return
}
if(Test-PackageFiles $live){Write-Output "已是本次构建 $version。";return}
if([version]$old.version -ge $version -or (Test-Path -LiteralPath $previous)){throw '版本或旧程序目录冲突，保留现有文件。'}
$stage=Join-Path $root ('extension.stage-'+[Guid]::NewGuid().ToString('N'))
Copy-Item -LiteralPath $source -Destination $stage -Recurse -ErrorAction Stop
if(!(Test-PackageFiles $stage)){throw '暂存程序校验失败。'}
[IO.Directory]::Move($live,$previous)
try{[IO.Directory]::Move($stage,$live)}catch{[IO.Directory]::Move($previous,$live);throw}
Write-Output "已更新至 $version；原程序保留在 $previous。请重新加载映作并刷新工作台。"

