param()
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8

function Read-LocalJson([string]$relative) {
 Get-Content -LiteralPath (Join-Path $PSScriptRoot $relative) -Raw | ConvertFrom-Json -AsHashtable
}
function Read-FixedGit([string]$oid,[string]$relative) {
 $data=git -C $PSScriptRoot show "${oid}:$relative"
 if($LASTEXITCODE -ne 0 -or !$data){throw "Cannot read fixed Git object ${oid}:$relative"}
 $data -join "`n"
}

$config=Read-LocalJson 'implementation.json'
$sources=(Read-LocalJson 'sources.json').sources
$pack=Read-LocalJson 'fixtures/content-package.synthetic.json'
$body=Read-LocalJson 'fixtures/body-views.synthetic.json'
$shape=Read-FixedGit $config.A1.schemaRef.sha $config.A1.schemaRef.path
$baseline=$config.currentInstalled.sha
$study=$sources | Where-Object kind -eq 'primary-extension-research'
foreach($source in $sources){
 git -C $PSScriptRoot cat-file -e ($source.sha+'^{commit}')
 if($LASTEXITCODE -ne 0){throw "Fixed source missing: $($source.sha)"}
 if($source.path){
  $listed=git -C $PSScriptRoot ls-tree --full-tree -d --name-only $source.sha -- $source.path
  if($LASTEXITCODE -ne 0 -or $listed -cnotcontains $source.path){throw "Fixed directory missing: $($source.path)"}
 }
}
$registered=(Read-FixedGit $study.sha ($study.path+'/evidence/offline-results.json') | ConvertFrom-Json).inventory.workspace

if(!(Test-Json -Json (ConvertTo-Json $pack -Depth 30) -Schema $shape)){throw 'Positive content fixture does not match #76 schema'}
foreach($entry in $pack.entries | Where-Object kind -eq 'owner-preset'){
 $owner=$entry.definition.ownerId
 $ref=$registered | Where-Object id -eq $owner
 $policy=$config.A1.scopeByExistingOwner[$owner]
 if(!$policy -or !$ref -or $ref.version -cne $entry.definition.definitionVersion -or
    $ref.digest -cne $entry.definition.definitionDigest){throw "Unrecognized owner or digest: $owner"}
 $file=switch($owner){'camera_variation'{'camera'} 'makeup_styling'{'makeup-styling'} 'pose_expression'{'pose-expression'} default{throw $owner}}
 $library=Read-FixedGit $baseline "src/shared/parameter-libraries/$file.json" | ConvertFrom-Json
 foreach($choice in $entry.choices){
  $variable=$library.variables | Where-Object id -ceq $choice.variableId
  $allowable=($choice.kind -eq 'options' -and $policy.optionFields -ccontains $choice.variableId) -or
    ($choice.kind -eq 'custom-text' -and $policy.customTextFields -ccontains $choice.variableId -and $variable.allow_custom)
  if(!$allowable -or !$variable){throw "Field not mapped: $owner/$($choice.variableId)"}
  foreach($id in $choice.optionIds){
   if($variable.options.id -cnotcontains $id){throw "Option not mapped: $owner/$($choice.variableId)/$id"}
  }
 }
}
foreach($variant in @('version','extension-field')){
 $broken=ConvertTo-Json $pack -Depth 30 | ConvertFrom-Json -AsHashtable
 if($variant -eq 'version'){$broken.compatibility.definitions[0].definitionVersion='2.0'}
 else{$broken.entries[0].unregisteredField='inert fixture'}
 if(Test-Json -Json (ConvertTo-Json $broken -Depth 30) -Schema $shape -ErrorAction SilentlyContinue){
  throw "Expected fixed schema to reject: $variant"
 }
}

Add-Type -AssemblyName System.Drawing
if(@($body.images).Count -ne 3 -or (Compare-Object $config.B1.slots $body.images.slot)){throw 'Three independent fixtures required'}
if(@($body.images.sha256 | Sort-Object -Unique).Count -ne 3 -or
   @($body.images.source.captureId | Sort-Object -Unique).Count -ne 3){throw 'Duplicate fixture hash or capture origin'}
foreach($entry in $body.images){
 if($entry.file -cne "body-$($entry.slot).png" -or $entry.decision -cne 'local-review-only' -or $entry.otherPurposes.Count){
  throw "Unexpected fixture path or purpose: $($entry.slot)"
 }
 if($entry.slot -eq 'side' -and $config.B1.side.allowed -cnotcontains $entry.subjectSide -or
    $entry.slot -ne 'side' -and $entry.Contains('subjectSide')){throw 'Unexpected anatomical side'}
 $file=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot ('fixtures/'+$entry.file))).ProviderPath
 if((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -cne $entry.sha256){throw 'Fixture digest mismatch'}
 $image=[Drawing.Bitmap]::new($file)
 try {
  if($image.Width -ne $entry.width -or $image.Height -ne $entry.height){throw 'Fixture dimensions mismatch'}
  if($image.GetPixel(65,88).A -ne 255){throw 'Unexpected decoded fixture pixel'}
 } finally { $image.Dispose() }
}

$caseRows=Import-Csv -LiteralPath (Join-Path $PSScriptRoot 'acceptance.csv') -Encoding utf8
if($caseRows.Count -ne 36 -or @($caseRows.id | Sort-Object -Unique).Count -ne 36 -or
   @($caseRows | Where-Object status -eq 'BLOCKED_DECISION').Count -ne 5 -or
   @($caseRows | Where-Object status -notin 'NOT_RUN','BLOCKED_DECISION').Count){throw 'Unexpected matrix states'}
$original=$sources | Where-Object kind -eq 'underlying-asset-and-content-research'
$oldIds=(Read-FixedGit $original.sha ($original.path+'/results.csv') | ConvertFrom-Csv).id
$studyIds=(Read-FixedGit $study.sha ($study.path+'/results.csv') | ConvertFrom-Csv).id
$allowedCaseRefs=@($oldIds)+@($studyIds)+@(39..44 | ForEach-Object {"GA$_"})+@(1..3 | ForEach-Object {"PK0$_"})
foreach($entry in $caseRows){
 foreach($ref in $entry.source_cases.Split(' ',[StringSplitOptions]::RemoveEmptyEntries)){
  if($allowedCaseRefs -cnotcontains $ref){throw "Unknown historical case: $ref"}
 }
}
'Configuration and source references verified; fixed schema outcomes 3/3; independent decoded PNGs 3/3; matrix 36 unique cases (31 NOT_RUN and 5 BLOCKED_DECISION).'
'Engineering, browser, installation, and visual acceptance are unchanged by pack validation.'
