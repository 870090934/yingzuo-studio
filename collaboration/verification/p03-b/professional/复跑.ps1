param(
    [Parameter(Mandatory)][string]$Source,
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$Revision,
    [Parameter(Mandatory)][string]$Output
)
$ErrorActionPreference = 'Stop'
$Source = (Resolve-Path -LiteralPath $Source).Path
$Output = [IO.Path]::GetFullPath($Output)
if ((git -C $Source rev-parse HEAD) -ne $Revision -or (git -C $Source status --porcelain --untracked-files=no)) {
    throw '需要独立且受测源文件干净的固定版本检出'
}
if (-not $Output.StartsWith('D:\YingzuoStudio\verification\p03-b-', [StringComparison]::OrdinalIgnoreCase) -or (Test-Path -LiteralPath $Output)) {
    throw '请提供本轮 D 盘验证区内尚不存在的输出目录'
}
if (!(Test-Path -LiteralPath $env:CHROMIUM_PATH) -or !(Test-Path -LiteralPath $env:PLAYWRIGHT_CORE)) {
    throw '需要已就绪的 Chromium 和 Playwright Core'
}
New-Item -ItemType Directory -Path $Output | Out-Null
$env:TEMP = Join-Path $Output 'tmp'
$env:TMP = $env:TEMP
$env:REVIEW_TREE = $Source
New-Item -ItemType Directory $env:TEMP | Out-Null
$probe = ([uri](Join-Path $PSScriptRoot 'tracks.mjs')).AbsoluteUri
Push-Location $Source
try {
    npm.cmd run build *> "$Output/build.log"
    if ($LASTEXITCODE) { throw '原样构建失败' }
    node --import tsx --test --test-concurrency=1 --test-reporter=tap tests/category-reverse-preview.test.ts tests/category-reverse-professional.test.ts tests/category-reverse-runtime.test.ts *> "$Output/engineering.tap"
    if ($LASTEXITCODE) { throw '工程专项失败，见 engineering.tap' }
    foreach ($variant in 'original','offline','retry-fails','pending-cancel') {
        $env:P03B_VARIANT = $variant
        $extension = Join-Path $Source 'dist/extension'
        if ($variant -ne 'original') {
            $extension = Join-Path $Output "extension-$variant"
            $scenario = if ($variant -eq 'offline') {'default'} else {$variant}
            node scripts/build-category-reverse-fixture.mjs $extension "--scenario=$scenario" *> "$Output/$variant-build.log"
            if ($LASTEXITCODE) { throw "$variant 替身构建失败" }
        }
        node --import tsx collaboration/verification/p06-s2/scope/s2-browser.mjs $extension "$Output/$variant.json" $Revision $probe *> "$Output/$variant.log"
        if ($LASTEXITCODE) { throw "$variant 实包复验失败，见 $variant.json" }
    }
} finally {
    Pop-Location
}
