param([Parameter(Mandatory)][string]$Case,[Parameter(Mandatory)][string]$Stock,[Parameter(Mandatory)][string]$Offline,[Parameter(Mandatory)][string]$Out,[Parameter(Mandatory)][string]$Product)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path "$PSScriptRoot/../../../..").Path
$evidenceRoot=Join-Path $repo 'collaboration/verification'
if ((git -C $repo diff --name-only $Product -- src native scripts/build-category-reverse-fixture.mjs)) {throw '候选与受测源码不同'}
$dest=[IO.Directory]::CreateDirectory($Out).FullName
$env:TEMP=[IO.Directory]::CreateDirectory("$dest/tmp").FullName
$env:TMP=$env:TEMP
$env:REVIEW_TREE=$repo
if (!$env:PLAYWRIGHT_CORE){$env:PLAYWRIGHT_CORE="$env:USERPROFILE/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core"}
if (!$env:CHROMIUM_PATH){$env:CHROMIUM_PATH="$env:LOCALAPPDATA/ms-playwright/chromium-1223/chrome-win64/chrome.exe"}
$cases=@{
  mix=@('unified-p06-p11-p03/professional/mix.mjs','original')
  card=@('unified-p06-p11-p03/professional/card.mjs','original')
  matrix=@('p03-a/professional/534b048/panel-config.mjs','original')
  library=@('unified-p06-p11-p03/professional/library.mjs','original')
  sources=@('unified-p06-p11-p03/professional/sources.mjs','original')
  director=@('p06-s4/professional/director-browser.mjs','original')
  overall=@('p03-d1/professional/overall.mjs','offline')
  adoption=@('p03-c/professional/professional-panel.mjs','offline')
}
Push-Location $repo
try {
 if ($Case -eq 'tests') {
   $names=@('professional-mix','body-view-review','domain','global-agent-professional-role','installed-agent','p06-professional','p06-draft-advisory','p06-paragraph','category-reverse-professional','category-reverse-preview','category-reverse-actions','recipe-precedence','portrait-look-content')
   $files=$names | ForEach-Object {"tests/$_.test.ts"}
   node --import tsx --test --test-concurrency=1 $files *> "$dest/tests.tap"
 }else{
   $spec=$cases[$Case]
   if (!$spec){throw '未知用例'}
   $env:P03D_VARIANT=$spec[1]
   $env:P03C_VARIANT=$spec[1]
   $env:P03C_BODY='yes'
   $env:P06_TEST_DISCUSSION='1'
   $package=if($spec[1] -eq 'original'){$Stock}else{$Offline}
   $uri=([uri](Resolve-Path (Join-Path $evidenceRoot $spec[0])).Path).AbsoluteUri
   node --import tsx "$evidenceRoot/p06-s2/scope/s2-browser.mjs" $package "$dest/$Case.json" $Product $uri *> "$dest/$Case.log"
 }
 if ($LASTEXITCODE){throw "用例 $Case 失败，请检查 $dest"}
}finally{Pop-Location}
