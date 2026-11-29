#requires -Version 7.4
$ErrorActionPreference = 'Stop'
$cases = Get-Content -LiteralPath (Join-Path $PSScriptRoot '结构正反例.json') -Raw -Encoding utf8 | ConvertFrom-Json
foreach ($case in $cases) {
    $schema = Join-Path $PSScriptRoot ($case.schema + '.schema.json')
    $json = ConvertTo-Json $case.payload -Depth 50 -Compress
    $ok = Test-Json -Json $json -SchemaFile $schema -ErrorAction SilentlyContinue
    if ([bool]$ok -ne $case.valid) {throw "夹具与 Schema 不符 $($case.id)"}
}
"结构正反例通过 $($cases.Count)/$($cases.Count)。未调用业务或连接数据库。"
