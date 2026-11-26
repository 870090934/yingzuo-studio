# Local research fixtures only. PowerShell 7.6 Test-Json, without application runtime.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$schemas = @{
  content = Join-Path $root 'schemas/content-package.schema.json'
  character = Join-Path $root 'schemas/character-assets.schema.json'
}
$fixtures = @{
  content = Get-Content -Raw -LiteralPath (Join-Path $root 'fixtures/content-package.synthetic.json')
  character = Get-Content -Raw -LiteralPath (Join-Path $root 'fixtures/character-assets.synthetic.json')
}
$counts = @{ accepted = 0; rejected = 0 }
function Check-Fixture($Name, $Kind, $Expect, [scriptblock]$Modify) {
  $data = ConvertFrom-Json -AsHashtable $fixtures[$Kind]
  & $Modify $data
  $json = ConvertTo-Json -InputObject $data -Depth 40 -Compress
  $actual = Test-Json -Json $json -SchemaFile $schemas[$Kind] -ErrorAction SilentlyContinue
  if ($actual -ne $Expect) { throw ("{0}: expected {1}, got {2}" -f $Name, $Expect, $actual) }
  if ($actual) { $counts.accepted++ } else { $counts.rejected++ }
  Write-Output ("SHAPE PASS {0} expected={1}" -f $Name, $Expect)
}
Check-Fixture 'content sample' content $true {}
Check-Fixture 'character sample' character $true {}
Check-Fixture 'optional legacy extension sections omitted' character $true {
  param($d) foreach ($k in @('bodyViewSets','bodyProfiles','looks')) { [void]$d.Remove($k) }
}
Check-Fixture 'partial set keeps a single unconfirmed front' character $true {
  param($d) $set=$d.bodyViewSets[0]; $set.status='partial'; $set.views=@($set.views[0]); $set.views[0].review='proposed'; [void]$set.views[0].Remove('reviewReceiptId')
}
Check-Fixture 'version is explicit' content $false { param($d) $d.packageVersion='latest' }
Check-Fixture 'builtin namespace and origin mismatch' content $false { param($d) $d.packageId='builtin.fixture' }
Check-Fixture 'script field outside schema' content $false { param($d) $d.entries[0].script='fixture-text' }
Check-Fixture 'network image address outside schema' content $false { param($d) $d.entries[2].imageUrl='https://invalid.example/synthetic.png' }
Check-Fixture 'missing owner definition version' content $false { param($d) [void]$d.entries[0].definition.Remove('definitionVersion') }
Check-Fixture 'two identical option selections' content $false { param($d) $d.entries[0].choices[0].optionIds=@('MU_LINER_SOFT','MU_LINER_SOFT') }
Check-Fixture 'display-only note cannot compile' content $false { param($d) $d.entries[2].effect='compile' }
Check-Fixture 'scheme ref must include revision' content $false { param($d) [void]$d.entries[1].schemeRef.Remove('revision') }
Check-Fixture 'confirmed set missing back' character $false { param($d) $d.bodyViewSets[0].views=@($d.bodyViewSets[0].views[0],$d.bodyViewSets[0].views[1]) }
Check-Fixture 'duplicate direction, distinct otherwise' character $false { param($d) $d.bodyViewSets[0].views[2].slot='front' }
Check-Fixture 'side missing recorded handedness' character $false { param($d) [void]$d.bodyViewSets[0].views[1].Remove('side') }
Check-Fixture 'back cannot claim side field' character $false { param($d) $d.bodyViewSets[0].views[2].side='left' }
Check-Fixture 'confirmed image missing review receipt' character $false { param($d) [void]$d.bodyViewSets[0].views[0].Remove('reviewReceiptId') }
Check-Fixture 'proposal cannot satisfy group confirmation' character $false { param($d) $d.bodyViewSets[0].views[0].review='proposed' }
Check-Fixture 'cropped sheet is not separate provenance' character $false { param($d) $d.bodyViewSets[0].views[0].origin.kind='sheet-crop' }
Check-Fixture 'body images are off by default' character $false { param($d) $d.policy.autoSendBody=$true }
Check-Fixture 'look does not auto-apply' character $false { param($d) $d.policy.autoApplyLook=$true }
Check-Fixture 'hand contact needs the object' character $false { param($d) [void]$d.looks[0].bindings[2].anchor.Remove('objectId') }
Check-Fixture 'shot binding cannot silently target two shots' character $false { param($d) $d.looks[0].bindings[2].shotIds=@('shot-02','shot-03') }
Check-Fixture 'hair anchor cannot use arbitrary placement type' character $false { param($d) $d.looks[0].bindings[1].anchor.kind='unregistered' }
Check-Fixture 'fact set may only use confirmed purpose-authorized evidence' character $false { param($d) $d.looks[0].factSet.usePolicy='all-observed-facts' }
Check-Fixture 'fact set needs a pinned revision' character $false { param($d) [void]$d.looks[0].factSet.Remove('revision') }
Write-Output ('SHAPE TOTAL accepted={0} rejected={1}' -f $counts.accepted,$counts.rejected)

# These model the boundary between schema and application-level checks.
Check-Fixture 'unknown owner is structurally readable' content $true { param($d) $d.entries[0].definition.ownerId='future_owner' }
Check-Fixture 'different outputs may still be the same image bytes' character $true { param($d) $d.bodyViewSets[0].views[1].imageSha256=$d.bodyViewSets[0].views[0].imageSha256 }
Check-Fixture 'cross-card binding needs an external subject graph' character $true { param($d) $d.looks[0].bindings[0].subjectId='fixture-other-subject' }
Write-Output 'BOUNDARY 3 shape passes require separate application validation. Application and model NOT_RUN.'
