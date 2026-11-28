param([Parameter(Mandatory)][string]$RunDirectory,[Parameter(Mandatory)][string]$Revision,[Parameter(Mandatory)][ValidateSet('prepare','workbench','director','mix','recipe','character','tests','joint','disconnect')][string]$Suite)
$ErrorActionPreference='Stop'
$dir=Join-Path $RunDirectory $Revision
$source=Join-Path $dir 'source'
$tag=Split-Path $RunDirectory -Leaf
$fe="D:/YingzuoStudio/verification/full-experience-fe/unified-p06-host-$tag"
$mix="D:/YingzuoStudio/worktrees/unified-p03-host-mix-$tag"
$recipe="D:/YingzuoStudio/verification/full-experience-spec/unified-$tag"
$assets="D:/YingzuoStudio/verification/full-experience-assets-unified-$tag"
$env:TEMP=Join-Path $dir "temp-$Suite"
$env:TMP=$env:TEMP
$env:TMPDIR=$env:TEMP
New-Item -ItemType Directory -Force $env:TEMP|Out-Null
$env:TEST_SOURCE_SHA=$Revision
Push-Location $source
try {
 switch($Suite){
 'disconnect' {
   node --import tsx "$PSScriptRoot/disconnect-check.mjs" $source "$dir/disconnect.json"
   if($LASTEXITCODE){throw "断线事件复验失败"}
   node --import tsx --test --test-concurrency=1 --test-reporter=tap tests/jobs.test.ts > "$dir/jobs-recheck.tap"
   if($LASTEXITCODE){throw "原任务回归失败"}
 }
 'prepare' {
   New-Item -ItemType Directory $fe,$mix,$recipe|Out-Null
   foreach($dest in @($mix,$recipe)){
    foreach($item in @('src','scripts','dist','package.json','package-lock.json')){Copy-Item -LiteralPath (Join-Path $source $item) -Destination $dest -Recurse}
    $schemaDir=Join-Path $dest 'collaboration/experience/packages/p06-draft'
    New-Item -ItemType Directory -Force $schemaDir | Out-Null
    Copy-Item -LiteralPath "$source/collaboration/experience/packages/p06-draft/host" -Destination $schemaDir -Recurse
    New-Item -ItemType Junction -Path "$dest/node_modules" -Target (Get-Item "$source/node_modules").Target|Out-Null
   }
   New-Item -ItemType Directory -Force "$mix/collaboration/verification/full-experience-dev-b" | Out-Null
   Copy-Item collaboration/verification/full-experience-dev-b/verify-professional-mix.mjs "$mix/collaboration/verification/full-experience-dev-b/"
   node collaboration/verification/unified-backend-p06/host/prepare-browser.mjs $source "$fe/extension"
 }
 'workbench'{node collaboration/verification/full-experience-fe/verify-installed.mjs "$fe/extension" "$fe/workbench" $Revision --require-readable-references --surfaces --resumed --local-request --series-and-freeze --protected-prompt --exact-recipe --formal-selection --restore-formal-receipt}
 'director'{node collaboration/verification/full-experience-fe/verify-installed.mjs "$fe/extension" "$fe/director" $Revision --director-adoption --director-undo}
 'recipe'{node collaboration/experience/spec/P14/offline-loop.mjs $recipe $recipe $Revision}
 'mix'{node --import tsx "$mix/collaboration/verification/full-experience-dev-b/verify-professional-mix.mjs" --registered}
 'joint'{
   $env:P03C_ORIGINAL='0'
   $probe=([uri](Join-Path $PSScriptRoot '共享样片联验.mjs')).AbsoluteUri
   node collaboration/verification/p06-s2/scope/s2-browser.mjs "$dir/offline" "$dir/joint.json" $Revision $probe
 }
 'character'{node collaboration/verification/full-experience-assets/surface-browser.mjs $assets --hosted --rights --card-rights}
 'tests'{python -X utf8 "$PSScriptRoot/module-checks.py" $source "$dir/modules"}
 }
 if($LASTEXITCODE){throw "$Suite exited $LASTEXITCODE"}
}finally{Pop-Location}
