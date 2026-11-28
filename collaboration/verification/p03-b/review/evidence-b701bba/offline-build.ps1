param([Parameter(Mandatory)][string]$Revision)
$ErrorActionPreference='Stop'
$root='D:/YingzuoStudio/verification/p03-b-independent'
$lab="$root/candidate-$($Revision.Substring(0,7))"
if (!(Test-Path "$lab/proof.json")) {
 & "$root/fixed-build.ps1" -Revision $Revision
 if($LASTEXITCODE){exit $LASTEXITCODE}
}
$env:TEMP=Join-Path $lab temp
$env:TMP=$env:TEMP
$env:TMPDIR=$env:TEMP
$src=Join-Path $lab source
if (Test-Path "$lab/offline-proof.json") { Get-Content "$lab/offline-proof.json"; exit 0 }
Copy-Item "$src/scripts/fixtures/category-reverse-adapter.ts" "$src/scripts/fixtures/independent-b-default.ts"
Copy-Item "$root/independent-b-adapter.ts" "$src/scripts/fixtures/independent-b-adapter.ts"
(Get-Content "$src/scripts/build-category-reverse-fixture.mjs" -Raw).Replace('scripts/fixtures/category-reverse-adapter.ts','scripts/fixtures/independent-b-adapter.ts') | Set-Content "$src/scripts/independent-b-build.mjs" -Encoding utf8NoBOM
$variant=Join-Path $lab isolated
Push-Location $src
try {
 node scripts/independent-b-build.mjs $variant
 if($LASTEXITCODE){exit $LASTEXITCODE}
 $proof=Get-Content "$lab/proof.json" -Raw | ConvertFrom-Json
 $manifest=Get-Content "$variant/manifest.json" -Raw | ConvertFrom-Json
 $proof.extension=$variant
 $proof.worker=(Get-FileHash (Join-Path $variant $manifest.background.service_worker)).Hash.ToLower()
 $proof.ui=(Get-FileHash (Join-Path $variant 'ui.js')).Hash.ToLower()
 $proof | Add-Member -NotePropertyName variant -NotePropertyValue 'synthetic-only adapter'
 $proof | ConvertTo-Json | Set-Content "$lab/offline-proof.json" -Encoding utf8NoBOM
 Get-Content "$lab/offline-proof.json"
} finally{Pop-Location}
