$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot '../../../src/shared/global-agent-professional/role-package.json'
$director=(Get-Content $path -Raw | ConvertFrom-Json).roles | Where-Object id -eq 'portrait-director'
$schema=$director.output.schema | ConvertTo-Json -Depth 20
$valid='{"status":"clarify","advice":"请指出主光侧。","observations":[{"location":"眼内反光","finding":"需提供对应镜头","basis":"conditional"}],"suggestions":[],"unknowns":["主光面积"]}'
$cases=[ordered]@{
  '建议与未知项' = @($valid,$true)
  '输出伪造授权' = @($valid.Replace('"suggestions":[]','"grant":true,"suggestions":[]'),$false)
  '状态伪造批准' = @($valid.Replace('"clarify"','"approved"'),$false)
  '局部观察伪造操作号' = @($valid.Replace('"basis":"conditional"','"operationId":"fake","basis":"conditional"'),$false)
}
foreach($case in $cases.GetEnumerator()){
  $actual=Test-Json -Json $case.Value[0] -Schema $schema -ErrorAction SilentlyContinue
  if($actual -ne $case.Value[1]){ throw "意外校验结果 $($case.Key)" }
  Write-Output "$($case.Key)=$actual"
}
