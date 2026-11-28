param([Parameter(Mandatory)][string]$Revision,[Parameter(Mandatory)][string]$RunDirectory,[Parameter(Mandatory)][string]$OldExtension,[switch]$BuildOnly,[switch]$EngineeringOnly)
$ErrorActionPreference = 'Stop'
$run=[IO.Path]::GetFullPath($RunDirectory)
if (!$run.StartsWith('D:\YingzuoStudio\verification\p03-d1-host-',[StringComparison]::OrdinalIgnoreCase)) {throw '需要独立的 D 盘验证目录'}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '../../../..')).Path
$sha=git -C $repo rev-parse --verify "$Revision^{commit}"
if($LASTEXITCODE -or $sha -notmatch '^[a-f0-9]{40}$'){throw '需要固定提交'}
$dir=Join-Path $run $sha
if(Test-Path -LiteralPath $dir){throw '该提交已有运行记录，请指定新的独立验证目录'}
$source=Join-Path $dir 'source'
$env:TEMP=Join-Path $dir 'temp'
$env:TMP=$env:TEMP
$env:TMPDIR=$env:TEMP
$env:npm_config_cache=Join-Path $dir 'npm-cache'
New-Item -ItemType Directory -Force $source,$env:TEMP | Out-Null
git -C $repo archive -o "$dir/source.tar" $sha
if($LASTEXITCODE){throw 'Git 导出失败'}
python -X utf8 -m tarfile -e "$dir/source.tar" $source
if($LASTEXITCODE){throw '展开失败'}
New-Item -ItemType Junction -Path "$source/node_modules" -Target "$repo/node_modules" | Out-Null
Push-Location $source
try {
 npm.cmd run check *> "$dir/check.txt"
 if($LASTEXITCODE){throw '类型检查失败'}
 npm.cmd run build *> "$dir/build.txt"
 if($LASTEXITCODE){throw '构建失败'}
 if($BuildOnly){return}
 node --import tsx --test --test-concurrency=1 --test-reporter=tap 'tests/category-reverse-*.test.ts' 'tests/p11-*.test.ts' 'tests/p06-*.test.ts' *> "$dir/targets.tap"
 if($LASTEXITCODE){throw 'P03/P11/P06 专项失败'}
 if($EngineeringOnly){
   node --import tsx --test --test-concurrency=1 --test-reporter=tap 'tests/*.test.ts' *> "$dir/full.tap"
   if($LASTEXITCODE){throw '串行全量未通过'}
   return
 }
 node scripts/build-category-reverse-fixture.mjs "$dir/offline" *> "$dir/fixture.txt"
 if($LASTEXITCODE){throw '离线副本构建失败'}
 $cSpec=([uri](Join-Path $repo 'collaboration/verification/p03-c/host/处置事务.mjs')).AbsoluteUri
 foreach($profile in 'stock','offline'){
   $env:P03C_ORIGINAL=if($profile -eq 'stock'){'1'}else{'0'}
   $ext=if($profile -eq 'stock'){"$source/dist/extension"}else{"$dir/offline"}
   node collaboration/verification/p06-s2/scope/s2-browser.mjs $ext "$dir/c-$profile.json" $sha $cSpec *> "$dir/c-$profile.txt"
   if($LASTEXITCODE){throw "C 处置事务验收失败 $profile"}
 }
 $dSpec=([uri](Join-Path $PSScriptRoot '整体事务.mjs')).AbsoluteUri
 foreach($profile in 'stock','offline'){
   $env:P03C_ORIGINAL=if($profile -eq 'stock'){'1'}else{'0'}
   $ext=if($profile -eq 'stock'){"$source/dist/extension"}else{"$dir/offline"}
   node collaboration/verification/p06-s2/scope/s2-browser.mjs $ext "$dir/d1-$profile.json" $sha $dSpec *> "$dir/d1-$profile.txt"
   if($LASTEXITCODE){throw "D1 整体事务验收失败 $profile"}
 }
 $regressions=Join-Path $dir 'regressions'
 New-Item -ItemType Directory $regressions | Out-Null
 $aRoot="D:/YingzuoStudio/verification/p03-a-replay-$([Guid]::NewGuid().ToString('n'))"
 New-Item -ItemType Directory $aRoot | Out-Null
 Copy-Item "$dir/offline" "$aRoot/offline" -Recurse
 python -X utf8 "$PSScriptRoot/适配四来源回归.py" "$repo/collaboration/verification/p03-a/assets/sources-history-browser.mjs" "$dir/a-sources.mjs"
 if($LASTEXITCODE){throw '四来源探针适配失败'}
 node "$dir/a-sources.mjs" "$aRoot/offline" "$aRoot/results" $sha *> "$dir/sources.txt"
 $sourceRun=$LASTEXITCODE
 if(!$sourceRun){Copy-Item "$aRoot/results/assets-browser-*/assets-browser.json" "$regressions/p03a.json"}
 foreach($scenario in 'original','offline','retry-fails','pending-cancel'){
   $env:P03B_VARIANT=$scenario
   $extension=if($scenario -eq 'original'){"$source/dist/extension"}else{"$dir/$scenario"}
   if($scenario -in 'retry-fails','pending-cancel'){
     node scripts/build-category-reverse-fixture.mjs $extension "--scenario=$scenario" *> "$dir/build-$scenario.txt"
     if($LASTEXITCODE){throw "替身构建失败 $scenario"}
   }
   $spec=([uri](Join-Path $repo 'collaboration/verification/p03-b/host/attempts-browser.mjs')).AbsoluteUri
   node collaboration/verification/p06-s2/scope/s2-browser.mjs $extension "$dir/b-$scenario.json" $sha $spec *> "$dir/b-$scenario.txt"
   if($LASTEXITCODE){throw "分轨工作台验证失败 $scenario"}
 }
 $rollback=([uri](Join-Path $repo 'collaboration/verification/p03-b/host/rollback-browser.mjs')).AbsoluteUri
 node collaboration/verification/p06-s2/scope/s2-browser.mjs "$dir/offline" "$dir/b-rollback.json" $sha $rollback
 if($LASTEXITCODE){throw '原号或结果事务回滚验收失败'}
 $cases=([uri](Join-Path $repo 'collaboration/verification/p03-a/host/intent-browser.mjs')).AbsoluteUri
 node collaboration/verification/p06-s2/scope/s2-browser.mjs "$dir/offline" "$dir/reordered.json" $sha $cases *> "$dir/reordered.txt"
 if($LASTEXITCODE){throw '乱序预检负例未通过'}
 $cases=([uri](Join-Path $repo 'collaboration/verification/p03-a/host/commit-browser.mjs')).AbsoluteUri
 node collaboration/verification/p06-s2/scope/s2-browser.mjs "$dir/offline" "$dir/commit.json" $sha $cases *> "$dir/commit.txt"
 if($LASTEXITCODE){throw '入库前变更复核失败'}
 foreach($case in 'panel-config','history-identities'){
   $scriptPath=if($case -eq 'panel-config'){'professional/534b048/panel-config.mjs'}else{'professional/history-identities.mjs'}
   $spec=([uri](Resolve-Path "$repo/collaboration/verification/p03-a/$scriptPath").Path).AbsoluteUri
   node collaboration/verification/p06-s2/scope/s2-browser.mjs "$source/dist/extension" "$dir/$case.json" $sha $spec
   if($LASTEXITCODE){throw "原样工作台验证失败 $case"}
 }
 $unique=[Guid]::NewGuid().ToString('n')
 $l1="D:/YingzuoStudio/verification/p11-l1-host-p03a-$unique"
 $l2="D:/YingzuoStudio/verification/p11-l2-host-p03a-$unique"
 node collaboration/verification/p11-l1/host/mixed-host.mjs $source $l1 $sha *> "$dir/l1.txt"
 if($LASTEXITCODE){throw 'L1 原工作台回归失败'}
 Copy-Item "$l1/mixed-*/result.json" "$regressions/l1.json"
 node collaboration/verification/p11-l2/host/rpc-browser.mjs $source $l2 $sha *> "$dir/l2.txt"
 if($LASTEXITCODE){throw 'L2 原工作台回归失败'}
 Copy-Item "$l2/rpc-browser.json" "$regressions/l2.json"
 node collaboration/verification/p06-s0/browser.mjs $OldExtension "$source/dist/extension" "$dir/s0" *> "$dir/s0.txt"
 if($LASTEXITCODE){throw 'P06 隔离工作台未通过'}
 node --import tsx --test --test-concurrency=1 --test-reporter=tap 'tests/*.test.ts' *> "$dir/full.tap"
 if($LASTEXITCODE){throw '串行全量未通过'}
 if($sourceRun){throw '四来源专项需核原始回执'}
} finally {Pop-Location}
