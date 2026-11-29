param(
 [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$Revision,
 [Parameter(Mandatory)][string]$RunDirectory,
 [ValidateSet('Inspect','Engineering','Targeted','Browser')][string]$Phase='Inspect',
 [string]$Suite,
 [string[]]$TestFiles,
 [string]$OldExtension,
 [string]$OldZipProof,
 [string]$ChromiumPath=$env:CHROMIUM_PATH,
 [string]$PlaywrightCore=$env:PLAYWRIGHT_CORE
)
$ErrorActionPreference='Stop'
$repo=(git -C $PSScriptRoot rev-parse --show-toplevel)
if($LASTEXITCODE -or !$repo){throw '此脚本须从独审工作树运行'}
$resolved=git -C $repo rev-parse --verify "$Revision^{commit}"
if($LASTEXITCODE -or $Revision -cne $resolved){throw '找不到给定的完整固定提交'}
$root=[IO.Path]::GetFullPath($RunDirectory)
if(!$root.StartsWith('D:\YingzuoStudio\verification\',[StringComparison]::OrdinalIgnoreCase)){throw '输出位置须在映作 D 盘隔离验证目录下'}
$source=Join-Path $root 'source'
$proofPath=Join-Path $root 'stock-proof.json'
$stored=Join-Path $root 'fixed.json'
New-Item -ItemType Directory -Force $root|Out-Null
if(Test-Path -LiteralPath $stored){
 $prior=Get-Content -LiteralPath $stored -Raw | ConvertFrom-Json
 if($prior.candidate -cne $Revision){throw '此证据目录属于不同固定提交'}
}
function GitObject([string]$name){
 $id=git -C $repo rev-parse --verify $name
 if($LASTEXITCODE){throw "缺 Git 对象 $name"}
 $id
}
function Save-Json($value,$path){
 ConvertTo-Json -InputObject $value -Depth 30 | Set-Content -LiteralPath $path -Encoding utf8NoBOM
}
function Hash-File([string]$path){
 (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Assert-IsolatedPath([string]$path){
 if(!$path -or !([IO.Path]::GetFullPath($path)).StartsWith('D:\YingzuoStudio\verification\',[StringComparison]::OrdinalIgnoreCase)){
  throw '旧制品须来自 D 盘隔离验证目录'
 }
}
function Set-IsolatedTemp([string]$name){
 $env:TEMP=Join-Path $root "temp-$name"
 $env:TMP=$env:TEMP
 $env:TMPDIR=$env:TEMP
 $env:npm_config_cache=Join-Path $root 'npm-cache'
 New-Item -ItemType Directory -Force $env:TEMP|Out-Null
}
function Invoke-Recorded($file,[string[]]$arguments,$log){
 & $file @arguments *> $log
 if($LASTEXITCODE){throw "运行失败 $log，保留原始日志后应使用新验证目录复验"}
}
function Record-Outputs($index,[string[]]$files,$mode){
 $entries=[ordered]@{}
 foreach($file in $files){
  $entries[[IO.Path]::GetRelativePath($root,$file).Replace('\','/')]=Hash-File $file
 }
 Save-Json ([ordered]@{candidate=$Revision;mode=$mode;files=$entries}) $index
}
$paths=Get-Content -LiteralPath (Join-Path $PSScriptRoot '复跑入口.csv') -Encoding utf8 | ConvertFrom-Csv
$knownPrograms=@{}
foreach($row in $paths){
 if(!$row.程序){continue}
 git -C $repo cat-file -e ($Revision+':'+$row.程序) 2>$null
 $knownPrograms[$row.单元]=$LASTEXITCODE -eq 0
}
if($Phase -eq 'Inspect'){
 $state=[ordered]@{candidate=$Revision;source=(GitObject ($Revision+':src'));tests=(GitObject ($Revision+':tests'));
  lock=(GitObject ($Revision+':package-lock.json'));programs=$knownPrograms;executed=$false}
 Save-Json $state $stored
 $state|ConvertTo-Json -Depth 8
 return
}
if(!(Test-Path -LiteralPath $stored)){throw '先执行 Inspect 记录本轮固定输入'}
if($Phase -eq 'Engineering'){
 if((Test-Path -LiteralPath $source) -or (Test-Path -LiteralPath (Join-Path $root 'engineering'))){throw '本目录已有工程过程，使用新目录保留旧原件'}
 $depTree=(git -C $repo rev-parse HEAD);if($LASTEXITCODE){throw '工作树 HEAD 无法确认'}
 if((GitObject ($depTree+':package-lock.json')) -cne (GitObject ($Revision+':package-lock.json'))){throw '依赖锁变化，需要同锁的既有依赖目录'}
 git -C $repo diff --quiet HEAD -- package-lock.json
 if($LASTEXITCODE){throw '本机依赖锁有未固定修改'}
 Set-IsolatedTemp 'engineering'
 $eng=Join-Path $root 'engineering'
 New-Item -ItemType Directory -Force $source,$eng|Out-Null
 $tar=Join-Path $root 'source.tar'
 git -C $repo archive -o $tar $Revision
 if($LASTEXITCODE){throw '固定提交导出失败'}
 python -X utf8 -m tarfile -e $tar $source
 if($LASTEXITCODE){throw '固定提交展开失败'}
 $deps=Join-Path $repo 'node_modules'
 if(!(Test-Path -LiteralPath (Join-Path $deps 'tsx/package.json'))){throw '缺已准备的工程依赖'}
 New-Item -ItemType Junction -Path (Join-Path $source 'node_modules') -Target $deps|Out-Null
 Push-Location $source
 try{
  Invoke-Recorded 'npm.cmd' @('run','check') (Join-Path $eng 'check.log')
  Invoke-Recorded 'npm.cmd' @('run','build') (Join-Path $eng 'build.log')
  $ext=Join-Path $source 'dist/extension'
  $manifest=Get-Content -LiteralPath (Join-Path $ext 'manifest.json') -Raw|ConvertFrom-Json
  $hashes=[ordered]@{}
  foreach($file in Get-ChildItem -LiteralPath $ext -Recurse -File|Sort-Object FullName){
   $hashes[[IO.Path]::GetRelativePath($ext,$file.FullName).Replace('\','/')]=Hash-File $file.FullName
  }
  Save-Json ([ordered]@{commit=$Revision;extension=$ext;source=$source;version=$manifest.version;
   workerFile=$manifest.background.service_worker;worker=(Hash-File (Join-Path $ext $manifest.background.service_worker));ui=(Hash-File (Join-Path $ext 'ui.js'));files=$hashes}) $proofPath
  Invoke-Recorded 'node' @('--import','tsx','--test','--test-concurrency=1','--test-reporter=tap','tests/*.test.ts') (Join-Path $eng 'full.tap')
  Record-Outputs (Join-Path $root 'evidence-engineering.json') @((Join-Path $eng 'check.log'),(Join-Path $eng 'build.log'),(Join-Path $eng 'full.tap'),$proofPath) 'same-source-engineering'
 } finally{Pop-Location}
 return
}
if($Suite -cnotmatch '^[a-z0-9][a-z0-9-]{0,70}$'){throw '需要明确的复跑单元名'}
if(!(Test-Path -LiteralPath $proofPath)){throw '需同一目录的独立构建证明'}
$proof=Get-Content -LiteralPath $proofPath -Raw|ConvertFrom-Json
if($proof.commit -cne $Revision){throw '构建证明与固定提交不符'}
if($Phase -eq 'Targeted'){
 if(!$TestFiles){throw '需明确指定本轮专项测试文件'}
 foreach($test in $TestFiles){
  if($test -cnotmatch '^tests/[a-zA-Z0-9][a-zA-Z0-9.-]*\.test\.ts$'){throw "不在受支持的专项测试路径 $test"}
  git -C $repo cat-file -e ($Revision+':'+$test)
  if($LASTEXITCODE){throw "固定候选没有该测试 $test"}
 }
 $dir=Join-Path $root ('targeted/'+$Suite)
 if(Test-Path -LiteralPath $dir){throw '此单元已有输出，保留原件后可用可区分的新单元名取证'}
 New-Item -ItemType Directory -Force $dir|Out-Null
 Set-IsolatedTemp $Suite
 $log=Join-Path $dir 'tests.tap'
 Push-Location $source
 try{
  Invoke-Recorded 'node' (@('--import','tsx','--test','--test-concurrency=1','--test-reporter=tap')+$TestFiles) $log
  Record-Outputs (Join-Path $root ('evidence-'+$Suite+'.json')) @($log) 'same-source-targeted'
 }finally{Pop-Location}
 return
}
$row=@($paths | Where-Object 单元 -CEQ $Suite)
if($row.Count -ne 1 -or !$knownPrograms[$Suite] -or $row[0].驱动 -notin @('scope','legacy','zip')){throw '该单元没有固定候选的自动执行脚本'}
if((Hash-File (Join-Path $proof.extension $proof.workerFile)) -cne $proof.worker -or
   (Hash-File (Join-Path $proof.extension 'ui.js')) -cne $proof.ui){throw '当前制品与独立构建证明的指纹不符'}
if(!$ChromiumPath -or !$PlaywrightCore -or !(Test-Path -LiteralPath $ChromiumPath) -or !(Test-Path -LiteralPath $PlaywrightCore)){throw '请使用既有隔离 Chromium 和 Playwright Core 路径'}
$env:CHROMIUM_PATH=$ChromiumPath
$env:PLAYWRIGHT_CORE=$PlaywrightCore
$browser=Join-Path $root ('browser/'+$Suite)
if(Test-Path -LiteralPath $browser){throw '此复跑单元已有第一份记录，重试应保留原始证据'}
New-Item -ItemType Directory -Force $browser|Out-Null
Set-IsolatedTemp $Suite
$program=Join-Path $source $row[0].程序
$log=Join-Path $browser 'run.log'
$report=Join-Path $browser 'result.json'
switch($row[0].驱动){
 'scope'{
  $harness=Join-Path $source 'collaboration/verification/p06-s2/scope/s2-browser.mjs'
  $asset=([Uri](Get-Item -LiteralPath $program).FullName).AbsoluteUri
  Push-Location $source
  try{Invoke-Recorded 'node' @('--import','tsx',$harness,$proof.extension,$report,$Revision,$asset) $log}
  finally{Pop-Location}
  $observed=Get-Content -LiteralPath $report -Raw|ConvertFrom-Json
  if($observed.candidate -cne $Revision -or $observed.workerDigest -cne $proof.worker -or $observed.uiDigest -cne $proof.ui -or
     $observed.failure -or @($observed.externalRequests).Count -ne 0 -or @($observed.pageErrors).Count -ne 0 -or
     @($observed.cases.PSObject.Properties).Count -lt 1){throw '实载版本、行为结果或隔离检查未通过'}
 }
 'legacy'{
  Assert-IsolatedPath $OldExtension
  if(!$OldExtension -or !(Test-Path -LiteralPath (Join-Path $OldExtension 'manifest.json'))){throw '需要经固定旧源码构建的隔离旧制品'}
  Invoke-Recorded 'node' @($program,$OldExtension,$proof.extension,$browser) $log
  $matches=@(Get-ChildItem -LiteralPath $browser -Recurse -File -Filter result.json)
  if($matches.Count -ne 1){throw '缺旧端四阶段原始结果'}
  $report=$matches[0].FullName
  $observed=Get-Content -LiteralPath $report -Raw|ConvertFrom-Json
  $newLaunches=@($observed.launches|Where-Object phase -In @('candidate','candidate-return'))
  if((@($observed.launches.phase) -join ',') -cne 'old-baseline,candidate,old-rollback,candidate-return' -or $newLaunches.Count -ne 2 -or
     @($newLaunches|Where-Object {$_.workerSha256 -cne $proof.worker -or $_.uiSha256 -cne $proof.ui}).Count -ne 0){throw '四阶段回放的候选制品指纹不符'}
 }
 'zip'{
  Assert-IsolatedPath $OldZipProof
  if(!$OldZipProof -or !(Test-Path -LiteralPath $OldZipProof)){throw '需要旧 ZIP 读端的固定构建证明'}
  $older=Get-Content -LiteralPath $OldZipProof -Raw|ConvertFrom-Json
  Assert-IsolatedPath $older.extension
  Invoke-Recorded 'node' @($program,$proofPath,$OldZipProof,$browser,'--expect-readable-abort') $log
  $matches=@(Get-ChildItem -LiteralPath $browser -Recurse -File -Filter report.json)
  if($matches.Count -ne 1){throw '缺 ZIP 原始报告'}
  $report=$matches[0].FullName
  $observed=Get-Content -LiteralPath $report -Raw|ConvertFrom-Json
  $current=@($observed.sessions|Where-Object commit -CEQ $Revision)
  if($observed.candidate -cne $Revision -or $observed.failure -or !$current.Count -or
      @($current|Where-Object {$_.worker -cne $proof.worker -or $_.ui -cne $proof.ui}).Count -ne 0 -or
      @($observed.sessions|Where-Object {@($_.requests).Count -or @($_.errors).Count}).Count -ne 0){throw 'ZIP 回放的候选制品指纹不符'}
 }
}
Record-Outputs (Join-Path $root ('evidence-'+$Suite+'.json')) @($report,$log) 'isolated-browser'
