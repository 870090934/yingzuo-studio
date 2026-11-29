#Requires -Version 7.4
$ErrorActionPreference = 'Stop'

$fixture = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'scope-fixtures.json') -Raw -Encoding utf8 |
    ConvertFrom-Json -AsHashtable -Depth 100
$schema = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'scope-contract.schema.json') -Raw -Encoding utf8
$matrix = Import-Csv -LiteralPath (Join-Path $PSScriptRoot '准入矩阵.csv') -Encoding utf8
$original = Join-Path $PSScriptRoot '../../../spec/acceptance.csv'
$integration = Join-Path $PSScriptRoot '../../../../verification/unified-p06-p11-p03/scope/原60产品与15联动验收矩阵.csv'
$prior = Import-Csv -LiteralPath $integration -Encoding utf8
$known = @($prior.原号) + @( (Import-Csv -LiteralPath $original -Encoding utf8) | ForEach-Object {
    $_.PSObject.Properties[0].Value
} )
if ($fixture.baseline -ne '93dc2ba3f39c624a601c460f892b40f306f2c070') { throw '夹具基线与固定业务不同' }
if (@($matrix.'验收号' | Sort-Object -Unique).Count -ne $matrix.Count) { throw '矩阵号重复' }
if (@($matrix.'分片' | Sort-Object -Unique).Count -ne 8) { throw '分片缺失' }

$statuses = @('已实现同版验收', '部分', '缺宿主', '缺事务', '权限阻塞', '远端待验')
foreach ($row in $matrix) {
    if ($row.'当前状态' -cnotin $statuses) { throw "未登记状态 $($row.'当前状态')" }
    if ($row.'验收号' -notmatch '^B49-0[1-8]-[0-9]{2}$' -or !$row.'正例判据' -or !$row.'反例判据') {
        throw "正反验收缺失 $($row.'验收号')"
    }
    foreach ($originalId in $row.'原编号'.Split(';')) {
        if ($originalId -cnotin $known) { throw "无法定位原编号 $originalId" }
    }
}

# This evaluates fixture expectations only. It never loads product or user data.
function Resolve-Fixture($request, $environment) {
    $scope = $request.target.scope
    if ($environment.sameDocumentVisit -eq $false) { return 'stale-target' }
    if ($scope.kind -eq 'localEdit') { return 'scope-denied' }
    if ($scope.kind -eq 'single' -and
        ($request.target.draftId -ne 'fixture-draft-a' -or $request.target.draftRevision -ne 4 -or
         $request.target.creationKey -ne 'fixture-ledger-a')) { return 'stale-target' }
    if ($scope.kind -in @('seriesGlobal', 'seriesShot') -and
        ($request.target.draftId -ne 'fixture-series' -or $request.target.draftRevision -ne 11 -or
         $scope.planId -ne 'fixture-plan' -or $scope.planRevision -ne 7)) { return 'stale-target' }
    if ($scope.kind -eq 'seriesShot' -and $scope.shotId -cnotin @('stable-right', 'stable-left')) {
        return 'stale-target'
    }

    switch ($request.kind) {
        'inspect-frozen' {
            if (!$environment.archiveReadable) { return 'denied' }
            if (!$environment.sameAttemptProof) { return 'frozen-selection-only' }
            return 'frozen-with-attempt-proof'
        }
        'preview-mix' { return 'readonly-difference' }
        'preview-series' { return 'readonly-series' }
        'confirm-single' {
            if ($scope.kind -ne 'single') { return 'host-missing' }
            if ($environment.locked) { return 'locked' }
            if ($environment.unresolvedConflict) { return 'conflict' }
            if (!$request.fields.Count) { return 'schema-denied' }
            $owner = $request.fields[0].owner
            $targets = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
            foreach ($field in $request.fields) {
                if ($field.owner -cne $owner) { return 'owner-mismatch' }
                $targetKey = @($field.owner, $field.instanceId, $field.leaf) -join '/'
                if (!$targets.Add($targetKey)) { return 'duplicate-target' }
                if ($field.libraryId -cne $field.owner) { return 'wrong-library' }
                $mapped = switch -CaseSensitive ($field.owner) {
                    'camera_variation' { $field.leaf -cin @('aspect_ratio', 'focal_length') -and !$field.instanceId }
                    'lighting' { ($field.leaf -ceq 'CR' -and !$field.instanceId) -or ($field.leaf -ceq 'LH' -and !!$field.instanceId) }
                    default { $false }
                }
                if (!$mapped) { return 'unmapped' }
            }
            return 'ready-for-owner-review'
        }
        'confirm-group' { return 'transaction-missing' }
        'catalog-read' {
            if ($environment.assetGrantLive -eq $false) { return 'placeholder' }
            return 'readonly-catalog'
        }
        'save-scheme' {
            $seenSources = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
            $seenTargets = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
            foreach ($edge in $request.mapping) {
                if ($edge.sourceShotId -cnotin $request.scheme.sourceShotIds -or
                    $edge.targetShotId -cnotin @('stable-right', 'stable-left') -or
                    !$seenSources.Add($edge.sourceShotId) -or !$seenTargets.Add($edge.targetShotId)) {
                    return 'mapping-denied'
                }
            }
            return 'host-missing'
        }
        'trial-return' {
            if ($request.cancelled) { return 'cancelled-no-write' }
            return 'return-preview-only'
        }
        'execute-trial' {
            if ($request.asset -and $request.asset.purpose -ne 'modelSend') { return 'denied' }
            if (!$environment.ticketLive) { return 'ticket-denied' }
            if ($environment.requestedChannel -eq 'remote') { return 'remote-not-admitted' }
            return 'existing-host-gate'
        }
    }
    throw "未知夹具操作 $($request.kind)"
}

if (@($fixture.cases.id | Sort-Object -Unique).Count -ne $fixture.cases.Count) { throw '夹具号重复' }
$schemaNegatives = 0
foreach ($case in $fixture.cases) {
    if ($case.matrixId -cnotin $matrix.'验收号') { throw "夹具未登记矩阵 $($case.id)" }
    $wire = $case.request | ConvertTo-Json -Depth 100 -Compress
    $valid = Test-Json -Json $wire -Schema $schema -ErrorAction SilentlyContinue
    if (!$valid) { $schemaNegatives++; $result = 'schema-denied' }
    else { $result = Resolve-Fixture $case.request $case.environment }
    if ($result -cne $case.expect) { throw "$($case.id) 预期 $($case.expect)，实际 $result" }
}
$matrixStatus = [ordered]@{}
foreach ($status in $statuses) {
    $matrixStatus[$status] = @($matrix | Where-Object '当前状态' -CEQ $status).Count
    if ($matrixStatus[$status] -lt 1) { throw "缺适用状态 $status" }
}
[ordered]@{
    businessBaseline = $fixture.baseline
    matrixRows = $matrix.Count
    slices = 8
    fixtures = $fixture.cases.Count
    schemaNegatives = $schemaNegatives
    matrixStatus = $matrixStatus
    evidence = 'offline-contract-fixtures-only'
} | ConvertTo-Json -Depth 8
