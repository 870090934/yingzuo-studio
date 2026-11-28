param([Parameter(Mandatory)][string]$Revision)
$ErrorActionPreference='Stop'
$repo='D:/YingzuoStudio/worktrees/yingzuo-p11-asset-lifecycle'
$lab='D:/YingzuoStudio/verification/p03-c-independent/candidate-'+$Revision.Substring(0,7)
$src=Join-Path $lab source
$env:TEMP=Join-Path $lab temp
$env:TMP=$env:TEMP
$env:TMPDIR=$env:TEMP
$env:npm_config_cache=Join-Path $lab npm-cache
$env:TSX_DISABLE_CACHE='1'
New-Item -ItemType Directory -Force $src,$env:TEMP | Out-Null
git -C $repo archive -o "$lab/source.tar" $Revision
if($LASTEXITCODE){exit $LASTEXITCODE}
python -X utf8 -m tarfile -e "$lab/source.tar" $src
if($LASTEXITCODE){exit $LASTEXITCODE}
New-Item -ItemType Junction -Path "$src/node_modules" -Target "$repo/node_modules" | Out-Null
Push-Location $src
try {
 npm.cmd run check *> "$lab/check.txt"
 if($LASTEXITCODE){Get-Content "$lab/check.txt";exit $LASTEXITCODE}
 npm.cmd run build *> "$lab/build.txt"
 if($LASTEXITCODE){Get-Content "$lab/build.txt";exit $LASTEXITCODE}
 $ext=Join-Path $src 'dist/extension'; $manifest=Get-Content (Join-Path $ext 'manifest.json') -Raw | ConvertFrom-Json
 [ordered]@{commit=$Revision; source=$src; extension=$ext; version=$manifest.version; worker=(Get-FileHash (Join-Path $ext $manifest.background.service_worker)).Hash.ToLower(); ui=(Get-FileHash (Join-Path $ext 'ui.js')).Hash.ToLower()} | ConvertTo-Json | Set-Content "$lab/proof.json" -Encoding utf8NoBOM
 Get-Content "$lab/proof.json"
} finally{Pop-Location}




