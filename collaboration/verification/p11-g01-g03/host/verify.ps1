param([Parameter(Mandatory)][string]$Revision,[Parameter(Mandatory)][string]$RunDirectory,[Parameter(Mandatory)][string]$OldExtension,[switch]$BuildOnly)
$ErrorActionPreference = 'Stop'
$run=[IO.Path]::GetFullPath($RunDirectory)
if (!$run.StartsWith('D:\YingzuoStudio\verification\p11-g01-g03-host-',[StringComparison]::OrdinalIgnoreCase)) {throw '需要独立的 D 盘验证目录'}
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
 node --import tsx --test --test-concurrency=1 --test-reporter=tap tests/p11-p06-retention.test.ts tests/p11-agent-asset-visibility.test.ts tests/asset-retention.test.ts tests/asset-access.test.ts tests/p11-archived-references.test.ts *> "$dir/targets.tap"
 if($LASTEXITCODE){throw 'G-01/G-03 与资产专项失败'}
 node --import tsx --test --test-concurrency=1 --test-reporter=tap tests/background.test.ts tests/preparation-background.test.ts tests/portrait-look-b.test.ts tests/p11-reference-origin.test.ts tests/asset-access.test.ts *> "$dir/reference.tap"
 if($LASTEXITCODE){throw '引用来源定向未通过'}
 node --import tsx --test --test-concurrency=1 --test-reporter=tap 'tests/p06-*.test.ts' *> "$dir/p06.tap"
 if($LASTEXITCODE){throw 'P06 定向未通过'}
 $regressions=Join-Path $dir 'regressions'
 New-Item -ItemType Directory $regressions | Out-Null
 node "$PSScriptRoot/compatibility-browser.mjs" $source "$dir/g03" $sha candidate *> "$dir/g03.txt"
 if($LASTEXITCODE){throw '兼容副本实际入口未通过'}
 $cases=([uri](Join-Path $PSScriptRoot 'catalogue-browser.mjs')).AbsoluteUri
 node "$repo/collaboration/verification/p06-s2/scope/s2-browser.mjs" "$source/dist/extension" "$dir/catalogue.json" $sha $cases *> "$dir/catalogue.txt"
 if($LASTEXITCODE){throw 'G-01 导演目录与撤权实测失败'}
 $unique=[Guid]::NewGuid().ToString('n')
 $l1="D:/YingzuoStudio/verification/p11-l1-host-g01-g03-$unique"
 $l2="D:/YingzuoStudio/verification/p11-l2-host-g01-g03-$unique"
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
} finally {Pop-Location}
