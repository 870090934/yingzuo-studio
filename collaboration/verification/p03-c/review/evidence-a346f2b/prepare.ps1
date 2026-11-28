param([Parameter(Mandatory)][string]$Revision)
$ErrorActionPreference='Stop'
$r='D:/YingzuoStudio/verification/p03-c-independent'; $lab="$r/candidate-$($Revision.Substring(0,7))"
if(!(Test-Path "$lab/proof.json")){
 & "$r/fixed-build.ps1" -Revision $Revision
 if($LASTEXITCODE){exit $LASTEXITCODE}
}
$env:TEMP="$lab/temp"; $env:TMP=$env:TEMP; $env:TMPDIR=$env:TEMP
if(!(Test-Path "$lab/offline-proof.json")){
 Push-Location "$lab/source"
 try {
 node scripts/build-category-reverse-fixture.mjs "$lab/isolated"
 if($LASTEXITCODE){exit $LASTEXITCODE}
 } finally {Pop-Location}
 $p=Get-Content "$lab/proof.json" -Raw|ConvertFrom-Json
 $p.extension="$lab/isolated";$m=Get-Content "$lab/isolated/manifest.json" -Raw|ConvertFrom-Json
 $p.worker=(Get-FileHash (Join-Path $p.extension $m.background.service_worker)).Hash.ToLower()
 $p.ui=(Get-FileHash (Join-Path $p.extension 'ui.js')).Hash.ToLower()
 $p|Add-Member -NotePropertyName variant -NotePropertyValue 'synthetic-only adapter'
 $p|ConvertTo-Json|Set-Content "$lab/offline-proof.json" -Encoding utf8NoBOM
}
Get-Content "$lab/offline-proof.json"
