$ErrorActionPreference = 'Stop'
$schemaPath = Join-Path $PSScriptRoot 'schema.json'
$scope = @{workspaceId='studio-demo'; record=@{id='draft-a'; revision=8}; use='preview'}
$plan = @{id='plan-1'; revision=3}
$target = @{area='profession'; record=$scope.record; owner='lighting'; instanceId='lamp-1'; field='EV'}
$externalItem = @{sourceId='posewear'; collection='light'; entryId='window-a'; catalogVersion=('a' * 64); adapterVersion='posewear.1'; viewId='side'}
$proposal = @{
    candidate=@{id='proposal-1'; revision=1}; producer='director'; scope=$scope
    rows=@(@{target=$target; proposed=@{state='value'; value=1}; evidence=@($plan); disposition='mapped'; reason='提高填光'})
}

function New-Candidate([string]$module, [hashtable]$fields) {
    return @{schemaVersion=1; module=$module; scope=$scope} + $fields
}
function Test-Candidate([hashtable]$candidate) {
    $json = $candidate | ConvertTo-Json -Depth 24 -Compress
    return [bool](Test-Json -Json $json -SchemaFile $schemaPath -ErrorAction SilentlyContinue)
}

$positive = @(
    (New-Candidate 'B01' @{owner='lighting'; view='side'; focusAnchor='studio.lighting'})
    (New-Candidate 'B02' @{plan=$plan; details=$true})
    (New-Candidate 'B03' @{main=$plan; auxiliary=@(@{plan=@{id='aux-1'; revision=1}; targets=@($target)})})
    (New-Candidate 'B04' @{policy='coordinated'; targets=@($target)})
    (New-Candidate 'B05' @{candidate=$proposal.candidate; focusedTarget=$target})
    (New-Candidate 'B06' @{seed=$target; limit=4})
    (New-Candidate 'B07' @{outputSetId='group-1'; outputId='result-1'; outputRevision=3; track='text'})
    (New-Candidate 'B08' @{sourceType='creation'; source=@{id='work-1'; revision=2}; selectedSections=@('storyboard','references')})
    (New-Candidate 'B09' @{plan=$plan; kind='mixed'; extraction=@($target); cover=@{record=@{id='cover-1'; revision=1}; purpose='display'}})
    (New-Candidate 'B10' @{plan=$plan; invocationMode='selected'; selection=@($target)})
    (New-Candidate 'B11' @{view='diff'; candidate=$proposal.candidate; selectedTargets=@($target)})
    (New-Candidate 'B12' @{plan=$plan; archiveChildren=$false})
    (New-Candidate 'B13' @{surface='suggestions'; candidate=$proposal; selection=@($target)})
    (New-Candidate 'B14' @{jobKind='local_projection'; contextObjects=@(@{kind='reference_asset'; source='history'; record=@{id='asset-1'; revision=1}; purpose='compare'})})
    (New-Candidate 'B15' @{mode='professional'; section='profession'; returnFocus='studio.lighting'})
    (New-Candidate 'B16' @{action='preview_restore'; conversation=@{id='chat-1'; revision=2}})
    (New-Candidate 'B17' @{action='search'; surface='picker'; sourceId='posewear'; criteria=@{collection='light'; query='窗光'; limit=12}})
    (New-Candidate 'B17' @{action='describe_view'; surface='agent'; sourceId='posewear'; item=@{key=$externalItem}})
)
foreach ($sample in $positive) {
    if (-not (Test-Candidate $sample)) { throw "Valid fixture failed: $($sample.module)" }
}
$negative = @(
    @{name='foreground approval injection'; input=(New-Candidate 'B13' @{surface='chat_card'; candidate=$proposal; selection=@($target); approved=$true})}
    @{name='cover as identity'; input=(New-Candidate 'B09' @{plan=$plan; kind='mixed'; extraction=@($target); cover=@{record=$plan; purpose='identity'}})}
    @{name='empty selected invocation'; input=(New-Candidate 'B10' @{plan=$plan; invocationMode='selected'; selection=@()})}
    @{name='diff missing source'; input=(New-Candidate 'B11' @{view='diff'; selectedTargets=@($target)})}
    @{name='reference as implicit upload'; input=(New-Candidate 'B14' @{jobKind='local_projection'; contextObjects=@(); attachAll=$true})}
    @{name='restore missing scoped record'; input=(New-Candidate 'B16' @{action='preview_restore'})}
    @{name='project settings injection'; input=(New-Candidate 'B16' @{action='list'; savePreferences=$true})}
    @{name='model call control'; input=(New-Candidate 'B06' @{seed=$target; limit=4; generate=$true})}
    @{name='external source caller URL'; input=(New-Candidate 'B17' @{action='search'; surface='agent'; sourceId='https://example.invalid'; criteria=@{collection='light'; limit=12}})}
    @{name='external adult override'; input=(New-Candidate 'B17' @{action='search'; surface='picker'; sourceId='posewear'; criteria=@{collection='light'; limit=12; allowAdult=$true}})}
    @{name='external agent add'; input=(New-Candidate 'B17' @{action='attach'; surface='agent'; sourceId='posewear'; item=@{key=$externalItem}})}
    @{name='external fabricated permission'; input=(New-Candidate 'B17' @{action='describe_view'; surface='agent'; sourceId='posewear'; item=@{key=$externalItem; canSend=$true}})}
)
foreach ($sample in $negative) {
    if (Test-Candidate $sample.input) { throw "Invalid fixture passed: $($sample.name)" }
}
"Schema fixtures accepted $($positive.Count) valid envelopes and rejected $($negative.Count) invalid envelopes."
