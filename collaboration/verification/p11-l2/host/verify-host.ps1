param(
 [Parameter(Mandatory)][string]$Revision,
 [Parameter(Mandatory)][string]$RunDirectory,
 [Parameter(Mandatory)][string]$OldExtension
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../../../..')).Path
$run = [IO.Path]::GetFullPath($RunDirectory)
if (!$run.StartsWith('D:\YingzuoStudio\verification\p11-l2-host-', [StringComparison]::OrdinalIgnoreCase)) { throw '需要独立 D 盘证据目录' }
$sha = git -C $repo rev-parse --verify "$Revision^{commit}"
if ($LASTEXITCODE -or $sha -notmatch '^[a-f0-9]{40}$') { throw '无固定源码' }
$dir = Join-Path $run $sha
if (Test-Path -LiteralPath $dir) { throw '该记录已存在，请使用新的运行目录' }
$source = Join-Path $dir 'source'
$env:TEMP = Join-Path $dir 'tmp'
$env:TMP = $env:TEMP
$env:TMPDIR = $env:TEMP
$env:npm_config_cache = Join-Path $dir 'npm-cache'
New-Item -ItemType Directory -Path $source,$env:TEMP -Force | Out-Null
git -C $repo archive -o "$dir/source.tar" $sha
if ($LASTEXITCODE) { throw '源码归档失败' }
python -X utf8 -m tarfile -e "$dir/source.tar" $source
if ($LASTEXITCODE) { throw '源码解包失败' }
New-Item -ItemType Junction -Path "$source/node_modules" -Target (Join-Path $repo 'node_modules') | Out-Null
Push-Location $source
try {
 npm.cmd run check *> "$dir/check.log"
 if ($LASTEXITCODE) { throw '类型检查失败' }
 npm.cmd run build *> "$dir/build.log"
 if ($LASTEXITCODE) { throw '构建失败' }
 node --import tsx --test --test-concurrency=1 --test-reporter=tap 'tests/p06-*.test.ts' *> "$dir/p06.tap"
 if ($LASTEXITCODE) { throw 'P06 定向未通过' }
 node (Join-Path $PSScriptRoot 'rpc-browser.mjs') $source "$dir/browser" $sha *> "$dir/browser.log"
 if ($LASTEXITCODE) { throw '生命周期实际入口未通过' }
 node collaboration/verification/p06-s0/browser.mjs $OldExtension "$source/dist/extension" "$dir/p06-browser" *> "$dir/p06-browser.log"
 if ($LASTEXITCODE) { throw '旧新制品四阶段未通过' }
 node --import tsx --test --test-concurrency=1 --test-reporter=tap 'tests/*.test.ts' *> "$dir/full.tap"
 if ($LASTEXITCODE) { throw '串行全量存在未通过项' }
} finally { Pop-Location }
