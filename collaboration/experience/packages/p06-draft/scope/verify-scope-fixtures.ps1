#Requires -Version 7.4
$ErrorActionPreference = 'Stop'

function Read-JsonFixture($Path) {
    Get-Content -LiteralPath $Path -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable -Depth 100
}

$fixtures = Read-JsonFixture (Join-Path $PSScriptRoot 'scope-fixtures.json')
$hostSchema = Read-JsonFixture (Join-Path $PSScriptRoot '../host/draft-data.schema.json')
$agentSchema = Read-JsonFixture (Join-Path $PSScriptRoot 'agent-tools.schema.json')

# Bundle the explicit sibling references offline for the PowerShell JSON Schema validator.
# Keep the host definitions authoritative and namespace their internal references.
$hostDefinitions = ($hostSchema['$defs'] | ConvertTo-Json -Depth 100 -Compress).
    Replace('#/$defs/', '#/$defs/host-') | ConvertFrom-Json -AsHashtable -Depth 100
$inputSchema = ($agentSchema | ConvertTo-Json -Depth 100 -Compress).
    Replace('../host/draft-data.schema.json#/$defs/', '#/$defs/host-') |
    ConvertFrom-Json -AsHashtable -Depth 100
foreach ($name in $hostDefinitions.Keys) {
    $inputSchema['$defs']["host-$name"] = $hostDefinitions[$name]
}
$resultSchema = [ordered]@{
    '$schema' = $inputSchema['$schema']
    '$ref' = '#/$defs/toolResult'
    '$defs' = $inputSchema['$defs']
}
$wireSchemas = @{
    request = $inputSchema | ConvertTo-Json -Depth 100 -Compress
    result = $resultSchema | ConvertTo-Json -Depth 100 -Compress
}

function Same-Fact($Left, $Right) {
    if ($Left -is [System.Collections.IDictionary] -or $Right -is [System.Collections.IDictionary]) {
        if ($Left -isnot [System.Collections.IDictionary] -or $Right -isnot [System.Collections.IDictionary] -or
            $Left.Count -ne $Right.Count) { return $false }
        foreach ($key in $Left.Keys) {
            if ($key -cnotin $Right.Keys -or !(Same-Fact $Left[$key] $Right[$key])) { return $false }
        }
        return $true
    }
    if ($Left -is [array] -or $Right -is [array]) {
        if ($Left -isnot [array] -or $Right -isnot [array] -or $Left.Count -ne $Right.Count) { return $false }
        for ($index = 0; $index -lt $Left.Count; $index++) {
            if (!(Same-Fact $Left[$index] $Right[$index])) { return $false }
        }
        return $true
    }
    (ConvertTo-Json -InputObject $Left -Depth 30 -Compress) -ceq
        (ConvertTo-Json -InputObject $Right -Depth 30 -Compress)
}

function Test-DraftBinding($Current, $InputFact) {
    if ($Current.draftId -cne $InputFact.draftId -or $Current.draftRevision -ne $InputFact.draftRevision) {
        return 'staleDraft'
    }
    if (!(Same-Fact $Current.scope $InputFact.scope)) {
        return 'staleScope'
    }
    return 'current'
}

function Invoke-ScopeFixture($Case) {
    $current = $Case.current
    $fact = $Case.input
    switch ($Case.action) {
        'switchView' {
            if ($fact.view -notin @('structured', 'paragraphs', 'freeText')) {
                throw 'Unknown projection'
            }
            return @{ outcome = 'sameWorkCopy'; writes = 0 }
        }
        'sync' {
            return @{
                outcome = 'synchronized'
                texts = @(foreach ($paragraph in $current.paragraphs) {
                    if ($paragraph.manual -or $paragraph.locked) { $paragraph.text } else { $fact.text }
                })
                reviewIds = @($current.paragraphs | Where-Object { $_.manual -or $_.locked } |
                    ForEach-Object { $_.id })
            }
        }
        'humanEdit' {
            if (!$fact.trusted) { return @{ outcome = 'forbidden'; writes = 0 } }
            return @{ outcome = 'saved'; text = $fact.text; locked = $current.paragraph.locked; manual = $true }
        }
        'removeContribution' {
            $matching = @($current.paragraphs | Where-Object { $_.contributionKey -ceq $fact.contributionKey })
            if ($matching | Where-Object { $_.locked -and !$_.manual }) {
                return @{ outcome = 'locked'; remainingIds = @($current.paragraphs.id); detachedIds = @() }
            }
            return @{
                outcome = 'removed'
                remainingIds = @($current.paragraphs | Where-Object {
                    $_.contributionKey -cne $fact.contributionKey -or $_.manual
                } | ForEach-Object { $_.id })
                detachedIds = @($matching | Where-Object { $_.manual } | ForEach-Object { $_.id })
            }
        }
        'compile' {
            $seen = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
            $keys = @(foreach ($item in $current.items) {
                if ($item.included -and $seen.Add((ConvertTo-Json -InputObject @($item.contributionKey, $item.target) -Compress))) {
                    $item.contributionKey
                }
            })
            return @{ outcome = 'composed'; keys = $keys }
        }
        'freeText' {
            return @{
                outcome = 'freeTextSaved'; persisted = $fact.text; ownerWrites = 0
                structuredText = $current.structuredText; participates = $current.panelIncluded
            }
        }
        'save' {
            $binding = Test-DraftBinding $current $fact
            if ($binding -eq 'current' -and $fact.expectedRevision -ne $current.draftRevision) {
                $binding = 'staleDraft'
            }
            if ($binding -ne 'current') {
                return @{ outcome = $binding; writes = 0; retainedBuffer = $fact.text }
            }
            $saved = @{ outcome = 'saved'; writes = 1; newRevision = 1 + $current.draftRevision;
                changedScope = $current.scope.kind }
            if ($current.scope.kind -eq 'seriesShot') { $saved.changedShotId = $current.scope.shotId }
            return $saved
        }
        'receive' {
            $matching = $fact.draftId -and (Test-DraftBinding $current $fact) -eq 'current' -and
                (Same-Fact $current.source $fact.source) -and $current.jobId -ceq $fact.jobId -and
                $current.attemptId -ceq $fact.attemptId -and !$current.cleared -and !$current.revoked
            $outcome = if ($matching) { 'candidate' } else { 'historyOnly' }
            return @{ outcome = $outcome; draftWrites = 0 }
        }
        'adopt' {
            if (!$fact.trusted -or $current.revoked) { return @{ outcome = 'forbidden'; writes = 0 } }
            if ($current.recorded -and $current.recorded.operationId -ceq $fact.operationId) {
                $same = (Test-DraftBinding $current.recorded $fact) -eq 'current' -and
                    $fact.expectedRevision -eq $current.recorded.draftRevision -and
                    $current.recorded.payloadKey -ceq $fact.payloadKey
                $outcome = if ($same) { 'recorded' } else { 'idempotencyConflict' }
                return @{ outcome = $outcome; writes = 0 }
            }
            $binding = Test-DraftBinding $current $fact
            if ($binding -ne 'current') { return @{ outcome = $binding; writes = 0 } }
            if ($fact.expectedRevision -ne $current.draftRevision) {
                return @{ outcome = 'staleDraft'; writes = 0 }
            }
            if ($current.locked) { return @{ outcome = 'locked'; writes = 0 } }
            if (!$current.transaction -or !$current.mapped) { return @{ outcome = 'previewOnly'; writes = 0 } }
            return @{ outcome = 'applied'; writes = 1 }
        }
        'undo' {
            if (!$fact.trusted -or $current.revoked -or !$current.transaction -or
                $current.originalOperationId -cne $fact.originalOperationId) {
                return @{ outcome = 'forbidden'; writes = 0 }
            }
            $binding = Test-DraftBinding $current $fact
            if ($binding -ne 'current') { return @{ outcome = $binding; writes = 0 } }
            if ($fact.expectedRevision -ne $current.draftRevision) { return @{ outcome = 'staleDraft'; writes = 0 } }
            if ($current.locked) { return @{ outcome = 'locked'; writes = 0 } }
            $fields = @($current.writesSince | ForEach-Object { $_.field })
            if ($fields | Where-Object { $_ -cin $current.appliedFields }) {
                return @{ outcome = 'laterWrite'; writes = 0; preservedFields = $fields }
            }
            return @{ outcome = 'undone'; writes = 1; preservedFields = $fields }
        }
        'inheritance' {
            $texts = @(foreach ($shot in $current.shots) {
                if ($shot.hasOverride -or $shot.locked) { $shot.text } else { $fact.globalText }
            })
            return @{ outcome = 'resolved'; texts = $texts; shotIds = @($current.shots.id) }
        }
        'localReferences' {
            if (!$current.baseReady) { return @{ outcome = 'blocked'; actualSelection = @() } }
            return @{ outcome = 'resolved'; actualSelection = @($current.scope.baseAssetId) + $current.selectedModificationIds }
        }
        'evidence' {
            $verified = $fact.verified -and $fact.proofId -and $current.jobId -ceq $fact.jobId -and
                $current.attemptId -ceq $fact.attemptId -and $current.frozenAssetId -ceq $fact.sentAssetId
            if (!$verified) {
                return @{ outcome = 'frozenKnown'; actualSent = 'unknown'; matchesFrozen = $null }
            }
            $matchesFrozen = $current.frozenRole -ceq $fact.sentRole -and $current.frozenPosition -eq $fact.sentPosition
            return @{ outcome = 'frozenKnown'; actualSent = 'known'; matchesFrozen = $matchesFrozen }
        }
        default { throw "Unrecognised action $($Case.action)" }
    }
}

$ids = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
foreach ($case in $fixtures.wire) {
    if (!$ids.Add($case.id)) { throw "Duplicate fixture $($case.id)" }
    $direction = $case.direction ?? 'request'
    $json = ConvertTo-Json -InputObject $case.message -Depth 100 -Compress
    $valid = Test-Json -Json $json -Schema $wireSchemas[$direction] -ErrorAction SilentlyContinue
    if ($valid -ne $case.valid) { throw "Unexpected JSON Schema result for $($case.id): $valid" }
}

$matrix = Import-Csv -LiteralPath (Join-Path $PSScriptRoot '../验收矩阵.csv') -Encoding utf8
$coveredIds = @($matrix.'编号') + @('P06-01', 'P06-02', 'P06-03', 'P06-04')
foreach ($case in $fixtures.semantic) {
    if (!$ids.Add($case.id)) { throw "Duplicate fixture $($case.id)" }
    foreach ($covered in $case.covers) {
        if ($covered -cnotin $coveredIds) { throw "Unknown acceptance ID in $($case.id): $covered" }
    }
    $actual = Invoke-ScopeFixture $case
    if ($actual.Count -ne $case.expected.Count) { throw "Unexpected result shape for $($case.id)" }
    foreach ($key in $case.expected.Keys) {
        if (!$actual.ContainsKey($key) -or !(Same-Fact $actual[$key] $case.expected[$key])) {
            throw "Unexpected fixture value for $($case.id).$key"
        }
    }
}

Write-Output "Wire: $($fixtures.wire.Count)/$($fixtures.wire.Count); semantic expectations: $($fixtures.semantic.Count)/$($fixtures.semantic.Count); product tests: NOT_RUN"
