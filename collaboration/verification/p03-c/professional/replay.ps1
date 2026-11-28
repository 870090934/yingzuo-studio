param(
 [Parameter(Mandatory)][string]$Source,
 [Parameter(Mandatory)][string]$Output,
 [Parameter(Mandatory)][string]$Chromium,
 [Parameter(Mandatory)][string]$PlaywrightCore
)
$ErrorActionPreference='Stop'
$sourcePath=(Resolve-Path -LiteralPath $Source).Path
$sha=git -C $sourcePath rev-parse HEAD
if ($LASTEXITCODE -or $sha -notmatch '^[a-f0-9]{40}$') {throw '需要固定源码'}
if (git -C $sourcePath status --porcelain --untracked-files=no) {throw '源码有修改'}
$dir=[IO.Path]::GetFullPath($Output)
if (!$dir.StartsWith('D:\YingzuoStudio\verification\',[StringComparison]::OrdinalIgnoreCase) -or (Test-Path $dir)) {throw '请指定独立的新验证目录'}
New-Item -ItemType Directory -Path $dir,(Join-Path $dir 'tmp') | Out-Null
$env:TMP=Join-Path $dir 'tmp'
$env:TEMP=$env:TMP
$env:REVIEW_TREE=$sourcePath
$env:CHROMIUM_PATH=(Resolve-Path -LiteralPath $Chromium).Path
$env:PLAYWRIGHT_CORE=(Resolve-Path -LiteralPath $PlaywrightCore).Path
$env:P03C_BODY='yes'
$browser=(Resolve-Path (Join-Path $PSScriptRoot '../../p06-s2/scope/s2-browser.mjs')).Path
Push-Location $sourcePath
try {
 npm.cmd run build *> "$dir/build.txt"
 if ($LASTEXITCODE) {throw '原样构建失败'}
 node scripts/build-category-reverse-fixture.mjs "$dir/offline" *> "$dir/offline-build.txt"
 if ($LASTEXITCODE) {throw '替身构建失败'}
 node --import tsx "$PSScriptRoot/field-map.mjs" . "$dir/field-map.json"
 if ($LASTEXITCODE) {throw '映射核对失败'}
 node --import tsx --test --test-concurrency=1 tests/category-reverse-actions.test.ts tests/category-reverse-runtime.test.ts tests/category-reverse-preview.test.ts tests/category-reverse-professional.test.ts *> "$dir/targeted-tests.txt"
 if ($LASTEXITCODE) {throw '定向测试失败'}
 foreach ($variant in 'original','offline') {
  $env:P03C_VARIANT=$variant
  $extension=if($variant -eq 'original'){Join-Path $sourcePath 'dist/extension'}else{Join-Path $dir 'offline'}
  foreach($script in 'professional-panel','live-output') {
   $uri=([uri](Resolve-Path "$PSScriptRoot/$script.mjs").Path).AbsoluteUri
   node --import tsx $browser $extension "$dir/$variant-$script.json" $sha $uri
   if($LASTEXITCODE) {throw "$variant/$script 失败"}
  }
 }
}finally{Pop-Location}
