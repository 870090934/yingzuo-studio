param([string]$Revision='HEAD',[switch]$Full)
$ErrorActionPreference='Stop'
$repo=(git rev-parse --show-toplevel).Trim()
$sha=(git rev-parse $Revision).Trim()
$run=Join-Path D:/YingzuoStudio/verification/backend-host-development $sha
$source=Join-Path $run source
New-Item -ItemType Directory -Force $source,(Join-Path $run temp) | Out-Null
$env:TEMP=Join-Path $run temp
$env:TMP=$env:TEMP
$env:TMPDIR=$env:TEMP
git archive -o "$run/source.tar" $sha
if($LASTEXITCODE){throw '源码导出失败'}
python -X utf8 -c "import sys,tarfile;tarfile.open(sys.argv[1]).extractall(sys.argv[2],filter='data')" "$run/source.tar" $source
if($LASTEXITCODE){throw '源码解包失败'}
if(!(Test-Path "$source/node_modules")){New-Item -ItemType Junction -Path "$source/node_modules" -Target "$repo/node_modules" | Out-Null}
Push-Location $source
try {
 npm run build *> "$run/build.txt"
 if($LASTEXITCODE){throw "构建失败 $run/build.txt"}
}finally{Pop-Location}
$env:PLAYWRIGHT_CORE=Join-Path $env:LOCALAPPDATA 'Temp/yingzuo-p06-review-driver-160/package'
$env:CHROMIUM_PATH=Join-Path $env:LOCALAPPDATA 'ms-playwright/chromium-1223/chrome-win64/chrome.exe'
$env:YZ_HOST_FIXTURE=Join-Path $run fixture.json
$fixtureDir=Join-Path $source 'collaboration/verification/backend-development-first/host'
New-Item -ItemType Directory -Path $fixtureDir -Force | Out-Null
Copy-Item -LiteralPath "$PSScriptRoot/合成镜头光影.ts" -Destination "$fixtureDir/合成镜头光影.ts"
node --import tsx "$fixtureDir/合成镜头光影.ts"
if($LASTEXITCODE){throw '合成夹具导出失败'}
$cases=([Uri](Join-Path $PSScriptRoot '工作台复验.mjs')).AbsoluteUri
node "$source/collaboration/verification/p06-s2/scope/s2-browser.mjs" "$source/dist/extension" "$run/browser.json" $sha $cases
if($LASTEXITCODE){exit $LASTEXITCODE}
if($Full){
 Push-Location $source
 try {
  npm run check *> "$run/typecheck.txt"
  if($LASTEXITCODE){throw '类型检查失败'}
  $files=@(rg --files tests -g '*.test.ts' | Sort-Object)
  if(!$files.Count){throw '没有发现登记的测试文件'}
  node --import tsx --test --test-concurrency=1 --test-reporter=tap @files *> "$run/full.tap"
  if($LASTEXITCODE){throw "全量串行有失败，记录 $run/full.tap"}
 }finally{Pop-Location}
}
