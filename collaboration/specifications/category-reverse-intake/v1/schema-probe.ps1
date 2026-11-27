# Run with pwsh 7.4+ from any directory. Uses only in-memory synthetic values.
$ErrorActionPreference='Stop'
$passed=0
function Check($name,$record,$schema,[bool]$expected) {
  $json=ConvertTo-Json -InputObject $record -Depth 20 -Compress
  $actual=Test-Json -Json $json -SchemaFile (Join-Path $PSScriptRoot $schema) -ErrorAction SilentlyContinue
  if($actual -ne $expected){throw "Unexpected schema result for $name"}
  $script:passed++
}
$base=@{op='preview';sourceAssetId='sample-1';categories=@();includeOverallPrompt=$false;selectedRecipe=$null;globalMode='image';overrides=@{}}
Check 'empty' $base 'request.schema.json' $false
$base.categories=@('white')
Check 'category only' $base 'request.schema.json' $true
$base.categories=@('white','white')
Check 'duplicate' $base 'request.schema.json' $false
$base.categories=@('white','sketch');$base.includeOverallPrompt=$true
Check 'missing recipe' $base 'request.schema.json' $false
$base.selectedRecipe=@{recipeId='synthetic';revision=4}
Check 'combined' $base 'request.schema.json' $true
$base.categories=@()
Check 'overall only' $base 'request.schema.json' $true
$base.outputMode='both'
Check 'unrecognized legacy field' $base 'request.schema.json' $false
Check 'unknown response' @{op='query-operation';operationId='op-a'} 'request.schema.json' $true
Check 'read without use' @{op='read-provenance';outputId='out-a';outputRevision=1;segment='submittedPrompt'} 'request.schema.json' $false
Check 'read a single segment' @{op='read-provenance';outputId='out-a';outputRevision=1;segment='submittedPrompt';purpose='copy'} 'request.schema.json' $true
$base.Remove('outputMode')
$base.categories=@('white');$base.globalMode='both';$base.overrides=@{white='text'}
Check 'selected override' $base 'request.schema.json' $true
$base.overrides=@{sketch='text'}
Check 'deselected override' $base 'request.schema.json' $false
$base.overrides=@{white='unknown'}
Check 'invalid track' $base 'request.schema.json' $false
$budget=@{childId='item-1';childKind='category';callId='call-1';attemptId='attempt-1';outputSetId='set-1';tracks=@('image');provider='local-fixture';requestedModel='synthetic';processorRevision=1;sourceSha256=('a'*64);inputImageCount=1;initialCalls=1;authorizedExtraAttempts=0;quote=@{status='unknown';billingDomain=$null;unit=$null;upperBound=$null;quoteRef=$null;source=$null;quotedAt=$null;expiresAt=$null};grantRef=$null;sendEligibility='blocked-quote'}
Check 'unknown blocked' $budget 'budget.schema.json' $true
$budget.sendEligibility='authorized';$budget.grantRef='synthetic-grant'
Check 'unpriced cannot send' $budget 'budget.schema.json' $false
$budget.quote=@{status='known';billingDomain='fixture-account';unit='synthetic-unit';upperBound=2;quoteRef='q-1';source='fixture';quotedAt='2030-01-01T00:00:00Z';expiresAt='2030-01-01T01:00:00Z'}
Check 'known with grant' $budget 'budget.schema.json' $true
$budget.tracks=@('text','image')
Check 'one billed joint call' $budget 'budget.schema.json' $true
$budget.childKind='overall-prompt'
Check 'overall cannot acquire image track' $budget 'budget.schema.json' $false
$budget.tracks=@('text')
Check 'overall independent text' $budget 'budget.schema.json' $true
Write-Output "$passed schema cases passed. No jobs or external calls."
