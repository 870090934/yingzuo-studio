$ErrorActionPreference='Stop'
$source=Join-Path $PSScriptRoot 'collect-professional-contract.ts'
$data=node --import tsx $source
if($LASTEXITCODE -ne 0){throw '宿主取证失败'}
$checks=$data | ConvertFrom-Json -Depth 64
foreach($check in $checks){
  $schema=ConvertTo-Json -InputObject $check.schema -Depth 64 -Compress
  $value=ConvertTo-Json -InputObject $check.value -Depth 64 -Compress
  $valid=Test-Json -Json $value -Schema $schema -ErrorAction SilentlyContinue
  if($valid -ne $check.valid){throw "校验结果与预期不符 $($check.name)"}
  Write-Output "$($check.name) = $valid"
}
Write-Output "通过 $($checks.Count) 项 JSON Schema 用例"
