param([string]$EvidenceDirectory)
$ErrorActionPreference = 'Stop'
$sourceSha = '9d91384d71f63654e3a3b76e92fd40abb9f998ae'
$schemaPath = 'collaboration/research/YZ-NIGHT-20261126/X/schemas/content-package.schema.json'
$schemaRef = "${sourceSha}:$schemaPath"
$schema = (git -C $PSScriptRoot show $schemaRef) -join "`n"
if ($LASTEXITCODE -ne 0 -or !$schema) { throw "Missing fixed research schema $schemaRef" }

$root = git -C $PSScriptRoot rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0) { throw 'Git root not available' }
Push-Location -LiteralPath $root
try {
 $json = (node --import tsx (Join-Path $PSScriptRoot 'probe.mts')) -join "`n"
 if ($LASTEXITCODE -ne 0) { throw 'Existing-host probe failed' }
} finally { Pop-Location }

$report = ConvertFrom-Json -AsHashtable -InputObject $json -Depth 70
$expectedIds = 1..8 | ForEach-Object { 'XEXT{0:d2}' -f $_ }
if (Compare-Object $expectedIds @($report.cases.Keys)) { throw 'Eight required case IDs are missing' }
$shapeResults = @(
 foreach ($test in $report.schemaCases) {
  $inputJson = ConvertTo-Json -InputObject $test.value -Depth 60 -Compress
  $actual = Test-Json -Json $inputJson -Schema $schema -ErrorAction SilentlyContinue
  if ($actual -ne $test.expected) { throw ('{0}: shape mismatch for {1}; expected {2}, got {3}' -f $test.id,$test.label,$test.expected,$actual) }
  [ordered]@{id=$test.id; label=$test.label; expected=$test.expected; actual=$actual}
 }
)
$packages = $report.schemaCases
$null = $report.Remove('schemaCases')
$report.schemaSource = [ordered]@{sha=$sourceSha; path=$schemaPath; blob=(git -C $PSScriptRoot rev-parse $schemaRef)}
$report.schemaResults = $shapeResults
$report.powerShell = $PSVersionTable.PSVersion.ToString()
$report.offlineStatus = '8_OF_8_EXPECTED_OUTCOMES_REPRODUCED'
if ($EvidenceDirectory) {
 $out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($EvidenceDirectory)
 if (!(Test-Path -LiteralPath $out -PathType Container)) { throw 'Evidence directory does not exist' }
 ConvertTo-Json -InputObject $report -Depth 70 | Set-Content -LiteralPath (Join-Path $out 'offline-results.json') -Encoding utf8
 ConvertTo-Json -InputObject $packages -Depth 60 | Set-Content -LiteralPath (Join-Path $out 'declarative-cases.synthetic.json') -Encoding utf8
}
Write-Output ('XEXT01–08 offline outcomes: 8/8; pinned schema expectations: {0}/{0}; product: NOT_RUN' -f $shapeResults.Count)
