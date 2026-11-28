#requires -Version 7.4
$ErrorActionPreference = 'Stop'
$utf8 = [System.Text.UTF8Encoding]::new($false)
function LocalText($name) { [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot $name), $utf8) }
$data = LocalText 'draft-data.schema.json'
$ops = LocalText 'draft-operations.schema.json'
# Resolve only the sibling schema. No URI fetch, registry write or NuGet install.
$bundle = $ops.Replace('draft-data.schema.json#/$defs/', '#/$defs/data_') | ConvertFrom-Json -AsHashtable
$imported = $data.Replace('#/$defs/', '#/$defs/data_') | ConvertFrom-Json -AsHashtable
foreach ($key in $imported.'$defs'.Keys) { $bundle.'$defs'["data_$key"] = $imported.'$defs'[$key] }
$schemas = @{data=$data; operations=($bundle | ConvertTo-Json -Depth 100 -Compress)}
$examples = (LocalText 'wire-examples.json') | ConvertFrom-Json -AsHashtable
$seen = @{}
$pass = 0
$reject = 0
foreach ($case in $examples) {
  if ($seen.ContainsKey($case.id)) { throw "Duplicate: $($case.id)" }
  $seen[$case.id] = $case
  $payload = $case.value | ConvertTo-Json -Depth 100 -Compress
  $matchesSchema = Test-Json -Json $payload -Schema $schemas[$case.schema] -ErrorAction SilentlyContinue
  if ($matchesSchema -ne $case.valid) { throw "Shape: $($case.id), expected $($case.valid), got $matchesSchema" }
  if ($case.valid) { $pass++ } else { $reject++ }
}
function Same($a,$b) {
  ($a | ConvertTo-Json -Depth 100 -Compress) -ceq ($b | ConvertTo-Json -Depth 100 -Compress)
}
if (-not (Same $seen['confirm-reply'].value.result $seen['check-reply'].value.result.receipt)) { throw 'Original receipt differs' }
if ($seen['undo-reply'].value.result.originalOperationId -cne $seen['confirm-reply'].value.result.operationId) { throw 'Undo lost origin' }
if (-not (Same $seen.evidence.value.frozen $seen.history.value.frozen)) { throw 'Frozen content drift' }
if ($seen.history.value.frozen.origin.draftRevision -ge $seen.history.value.draftRevision) { throw 'Historical fixture has no newer draft' }
if ($seen.history.value.composed.text -ceq $seen.history.value.frozen.text) { throw 'Wrong current preview in fixture' }
if ($seen.evidence.value.original.paragraphs[0].participates -or $seen.evidence.value.frozen.text.Contains($seen.legacy.value.paragraphs[0].currentText)) { throw 'Excluded original leaked' }
if ($seen.evidence.value.sent.state -cne 'unknown') { throw 'Local preparation promoted to sent' }
$joined = $seen['two-sources-one-emission'].value
if ($joined.composed.lineage.Count -ne 1 -or $joined.composed.lineage[0].contributors.Count -ne 2) { throw 'Contributors lost or duplicate emission' }
if ($seen.partial.value.sent.proof.jobId -cne $seen.partial.value.frozen.jobId) { throw 'Wrong original job' }
if ($seen.other.value.draftId -ceq $seen.legacy.value.draftId) { throw 'Different drafts must retain distinct addresses' }
$legacy = (LocalText 'legacy-examples.json') | ConvertFrom-Json -AsHashtable
foreach ($case in $legacy) {
  $json = [Convert]::FromBase64String($case.preservedUtf8)
  $checksum = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($json)).ToLowerInvariant()
  if ($checksum -cne $case.sha256) { throw "Legacy original digest: $($case.id)" }
  $record = $utf8.GetString($json) | ConvertFrom-Json -AsHashtable
  if (-not (Same $record $case.expectedRoundTrip)) { throw "Legacy closure: $($case.id)" }
  if ($case.id -eq 'opaque' -and $record.prompt -cne $seen.legacy.value.paragraphs[0].originalText) { throw 'Legacy text/line ending changed' }
}
& python -B (Join-Path $PSScriptRoot 'verify-review.py')
if ($LASTEXITCODE -ne 0) { throw 'Review oracle failed' }
"Wire examples: $pass accepted, $reject rejected. Legacy fixtures: $($legacy.Count). Receipt, undo, freeze and exclusion links checked. Specification only."
