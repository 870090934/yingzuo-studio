param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[a-f0-9]{40}$')]
    [string]$Candidate,

    [Parameter(Mandatory)]
    [ValidateRange(3, 6)]
    [int]$Stage,

    [Parameter(Mandatory)]
    [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9-]*\.mjs$')]
    [string]$Cases,

    [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9-]*$')]
    [string]$Label = 'browser'
)

$ErrorActionPreference = 'Stop'
if (!$env:CHROMIUM_PATH -or !$env:PLAYWRIGHT_CORE) {
    throw 'Set CHROMIUM_PATH and PLAYWRIGHT_CORE to the existing local test runtimes.'
}

$repo = (Resolve-Path (Join-Path $PSScriptRoot '../../../..')).Path
$verified = & git -C $repo rev-parse --verify "$Candidate^{commit}"
if ($LASTEXITCODE -ne 0 -or $verified -cne $Candidate) {
    throw "No exact fixed commit $Candidate"
}

$scopePath = Join-Path $repo "collaboration/verification/p06-s$Stage/scope"
$casePath = (Resolve-Path -LiteralPath (Join-Path $scopePath $Cases)).Path
$caseUrl = ([uri]$casePath).AbsoluteUri
$reportPath = Join-Path $scopePath "s$Stage-$($Candidate.Substring(0, 8))-$Label.json"
$harness = Join-Path $repo 'collaboration/verification/p06-s2/scope/s2-browser.mjs'
$dependencies = (Resolve-Path -LiteralPath (Join-Path $repo 'node_modules')).Path
$scratch = New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "yingzuo-p06-s$Stage-$([Guid]::NewGuid().ToString('n'))")
$archive = Join-Path $scratch.FullName 'fixed.zip'
$source = Join-Path $scratch.FullName 'source'

& git -C $repo archive --format=zip "-o" $archive $Candidate
if ($LASTEXITCODE -ne 0) { throw "Archive failed for $Candidate" }
Expand-Archive -LiteralPath $archive -DestinationPath $source
New-Item -ItemType Junction -Path (Join-Path $source 'node_modules') -Target $dependencies | Out-Null

Push-Location -LiteralPath $source
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "Build failed for $Candidate" }
    & node $harness (Join-Path $source 'dist/extension') $reportPath $Candidate $caseUrl
    if ($LASTEXITCODE -ne 0) { throw "Browser verification failed. Evidence $reportPath" }
} finally {
    Pop-Location
}
Write-Output $reportPath
