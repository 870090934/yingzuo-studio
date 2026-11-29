$ErrorActionPreference = 'Stop'

function Assert-Pack([bool]$condition, [string]$message) {
    if (!$condition) { throw $message }
}

function Read-PackJson([string]$name) {
    Get-Content -LiteralPath (Join-Path $PSScriptRoot $name) -Raw -Encoding UTF8 | ConvertFrom-Json -AsHashtable
}

function Hash-Bytes([byte[]]$bytes) {
    [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
}

$fixturesPath = Join-Path $PSScriptRoot 'fixtures.json'
$schemaPath = Join-Path $PSScriptRoot 'media-use.schema.json'
Assert-Pack (Test-Json -Path $fixturesPath -SchemaFile $schemaPath) '候选夹具未通过 JSON Schema'
$fixture = Read-PackJson 'fixtures.json'
$contract = Read-PackJson 'contract.json'
$inventory = Read-PackJson 'stock-inventory.json'
$matrix = @(Import-Csv -LiteralPath (Join-Path $PSScriptRoot 'acceptance.csv') -Encoding UTF8)
$root = (Resolve-Path (Join-Path $PSScriptRoot '../../../../..')).Path

git -C $root diff --quiet $contract.base -- src native scripts tests
Assert-Pack ($LASTEXITCODE -eq 0) '当前产品树与固定来源不一致'
Assert-Pack ($fixture.cases.Count -eq $matrix.Count -and $fixture.cases.Count -eq 34) '矩阵与夹具计数不合'
Assert-Pack (@($fixture.cases.id | Sort-Object -Unique).Count -eq $fixture.cases.Count) '夹具有重复用例 ID'
Assert-Pack (@($matrix.'子合同状态' | Sort-Object -Unique).Count -eq $contract.statusCodes.Count) '状态没有全部覆盖'

foreach ($key in $fixture.payloads.Keys) {
    $payload = $fixture.payloads[$key]
    $bytes = [Convert]::FromBase64String($payload.base64)
    Assert-Pack ((Hash-Bytes $bytes) -eq $payload.sha256) "图片摘要不符 $key"
    Assert-Pack ([Convert]::ToHexString($bytes[0..7]) -eq '89504E470D0A1A0A') "图片签名不符 $key"
}
foreach ($entry in $fixture.media.Values) {
    if ($entry.payload) {
        Assert-Pack ($fixture.payloads[$entry.payload].sha256 -eq $entry.contentSha256) '媒体与原始字节不符'
    }
    if ($entry.kind -in 'ordinary-asset', 'classified-output') {
        Assert-Pack (!!$entry.assetId -and !!$entry.payload) '本地素材缺资产身份或字节'
    }
    if ($entry.kind -eq 'classified-output') {
        Assert-Pack ($entry.classified.sourceId -eq $entry.source.id) '分类素材须保留确切原身份'
    }
}
Assert-Pack ($fixture.media['local-cover'].contentSha256 -eq $fixture.media['same-bytes-other-source'].contentSha256) '同像素夹具必须字节相等'
Assert-Pack ($fixture.media['local-cover'].source.id -ne $fixture.media['same-bytes-other-source'].source.id) '同像素夹具必须保留不同来源'
Assert-Pack ($fixture.media['local-cover'].source.id -eq $fixture.media['local-cover-side'].source.id -and
    $fixture.media['local-cover'].contentSha256 -eq $fixture.media['local-cover-side'].contentSha256 -and
    $fixture.media['local-cover'].viewId -ne $fixture.media['local-cover-side'].viewId) '逐视角反例缺独立视角'

foreach ($grant in $fixture.grants.Values) {
    Assert-Pack ($fixture.plans.Contains($grant.plan) -and $fixture.media.Contains($grant.media)) '授权存在悬空对象'
    Assert-Pack ($contract.purposes.Contains($grant.purpose)) '用途未登记在候选合同'
    if ($grant.scope -eq 'exact-slot') {
        Assert-Pack ($fixture.targets.Contains($grant.target) -and ($grant.purpose -in 'localReference', 'modelSend') -and
            !!$fixture.media[$grant.media].viewId) '槽许可身份不完整'
    } else {
        Assert-Pack (!$grant.target) '非槽领用不得隐含实际目标'
    }
}

for ($i = 0; $i -lt $matrix.Count; $i++) {
    $row = $matrix[$i]
    $case = $fixture.cases[$i]
    Assert-Pack ($row.ID -eq $case.id -and $row.'合成变体' -eq $case.variant -and $row.'预期结果' -eq $case.expected.outcome -and $row.'工程验收' -eq '待工程同版') "矩阵漂移 $($case.id)"
    Assert-Pack ($row.'子合同状态' -in $contract.statusCodes) "状态未登记 $($case.id)"
    Assert-Pack ($fixture.plans.Contains($case.plan) -and (!$case.media -or $fixture.media.Contains($case.media))) "用例对象未登记 $($case.id)"
    Assert-Pack (!$case.target -or $fixture.targets.Contains($case.target)) "目标未登记 $($case.id)"
    $matching = @($case.grants | ForEach-Object {
        Assert-Pack ($fixture.grants.Contains($_)) "引用未登记授权 $($case.id)"
        $fixture.grants[$_]
    } | Where-Object { $_.plan -eq $case.plan -and $_.media -eq $case.media -and $_.purpose -eq $case.purpose -and $_.target -eq $case.target } | Sort-Object revision -Descending)
    if ($case.purpose -and ($case.expected.outcome -in 'allow-projection', 'source-only')) {
        Assert-Pack ($matching.Count -gt 0 -and $matching[0].state -eq 'valid') "已批准投影必须有同身份同用途证据 $($case.id)"
    }
    if ($case.expected.outcome -notin 'allow-existing-action') {
        Assert-Pack ($case.expected.businessWrites -eq 0) "纯读或阻断案例不能写入 $($case.id)"
    }
    if ($case.stimulus.replacementPayload) {
        Assert-Pack ($fixture.payloads[$case.stimulus.replacementPayload].sha256 -ne $fixture.media[$case.media].contentSha256) '字节更换负例需要两种实际字节'
    }
    if ($case.stimulus.nextGrant) {
        Assert-Pack ($matching.Count -ge 1 -and $fixture.grants[$case.stimulus.nextGrant].state -in 'revoked', 'expired' -and $matching[0].revision -eq $fixture.grants[$case.stimulus.nextGrant].revision) '权限变化必须为当前最高修订'
    }
}

$catalogues = @{}
function Read-CataloguePointer([string]$pointer) {
    $file, $location = $pointer -split '#/', 2
    Assert-Pack ($file -in 'src/shared/portrait-look-content.json', 'src/shared/portrait-look-photography.json') '库存来源不在固定登记中'
    if (!$catalogues.ContainsKey($file)) {
        $catalogues[$file] = Get-Content -LiteralPath (Join-Path $root $file) -Raw -Encoding UTF8 | ConvertFrom-Json -AsHashtable -NoEnumerate
    }
    $item = $catalogues[$file]
    foreach ($key in $location.Split('/')) {
        if ($item -is [array]) {
            $item = $item[[int]$key]
        } else {
            $item = $item[$key]
        }
    }
    return $item
}

foreach ($item in $inventory.bundledFiles) {
    $path = Join-Path $root $item.path
    Assert-Pack ((Get-Item -LiteralPath $path).Length -eq $item.bytes -and (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -eq $item.sha256) "随包图例已变化 $($item.path)"
    Assert-Pack (!$item.derivedP09Grant -and $item.records.Count -gt 0) '盘点不能派生新的用途许可'
    foreach ($pointer in $item.records) {
        Assert-Pack ((Read-CataloguePointer $pointer.record).src -eq $item.bundledAs) "图例来源指针不匹配 $($pointer.record)"
    }
}
Assert-Pack ($inventory.bundledFiles.Count -eq 11 -and $inventory.externalOrInternalReviewRecords.Count -eq 11) '两个盘点组应分别为 11 条'
foreach ($item in $inventory.externalOrInternalReviewRecords) {
    Assert-Pack (!$item.derivedP09Grant -and !$item.bundle -and !$item.modelInput -and !$item.defaultSelected) '原来源记录被扩大用途'
    $original = Read-CataloguePointer $item.record
    Assert-Pack ($original.id -eq $item.referenceId -and $original.kind -eq $item.kind -and $original.rights -eq $item.recordedRightsLabel -and
        !$original.bundle -and !$original.modelInput -and !$original.defaultSelected) '旧来源与固定记录不匹配'
}

$negative = @{
    '未经登记的用途' = @('case', 'purpose', 'relabelAsAllowed')
    '原样成为模型尝试' = @('expected', 'modelAttempts', 1)
    '静默网络请求' = @('expected', 'networkRequests', 1)
    '客户端伪造 runtimeGrant' = @('case', 'runtimeGrant', $true)
}
foreach ($test in $negative.GetEnumerator()) {
    $copy = Read-PackJson 'fixtures.json'
    $path, $field, $value = $test.Value
    $target = if ($path -eq 'case') { $copy.cases[0] } else { $copy.cases[0].expected }
    $target[$field] = $value
    $sanity = Test-Json -Json ($copy | ConvertTo-Json -Depth 30) -SchemaFile $schemaPath -ErrorAction SilentlyContinue
    Assert-Pack (!$sanity) "结构负例意外通过 $($test.Key)"
}

[ordered]@{
    fixedBase = $contract.base
    fixtureCases = $fixture.cases.Count
    invalidSchemasRejected = $negative.Count
    syntheticPayloads = $fixture.payloads.Count
    verifiedBundledFiles = $inventory.bundledFiles.Count
    legacyLocatorRecords = $inventory.externalOrInternalReviewRecords.Count
    productRuntimeVerifiedThisRound = $false
} | ConvertTo-Json
