param([Parameter(Mandatory)][string]$Source,[Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
$folder=Join-Path $Source 'scope'
$fixture=Get-Content (Join-Path $folder 'scope-fixtures.json') -Raw | ConvertFrom-Json -AsHashtable
$schema=Get-Content (Join-Path $folder 'scope-contract.schema.json') -Raw
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Resolve-Path (Join-Path $folder 'verify-scope.ps1')).Path,[ref]$tokens,[ref]$errors)
if($errors){throw '包内作用域脚本无法解析'}
$definition=$ast.Find({param($Node) $Node -is [Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -eq 'Resolve-Fixture'},$true)
if(!$definition){throw '找不到包内作用域参照谓词'}
. ([scriptblock]::Create($definition.Extent.Text))
function Clone($Value){ConvertFrom-Json -InputObject (ConvertTo-Json -InputObject $Value -Depth 60) -AsHashtable}
$single=$fixture.cases | Where-Object id -eq 'single-good'
if(@($single).Count -ne 1){throw '缺正式单 owner 正例'}
$rows=[Collections.Generic.List[object]]::new()
function Record($Label,$Request,$Environment,[bool]$Expected){
 $raw=ConvertTo-Json -InputObject $Request -Depth 50 -Compress
 $valid=[bool](Test-Json -Json $raw -Schema $schema -ErrorAction SilentlyContinue)
 $actual=if($valid){Resolve-Fixture $Request $Environment}else{'schema-denied'}
 $ready=$actual -ceq 'ready-for-owner-review'
 $rows.Add([ordered]@{case=$Label;schemaValid=$valid;result=$actual;expectedReady=$Expected;actualReady=$ready;passed=($ready -eq $Expected);
  fields=$Request.fields})
}
Record '原有画幅单 owner 正例' $single.request $single.environment $true
$x=Clone $single.request
$light=Clone $x.fields[0];$light.owner='lighting';$light.leaf='CR';$light.libraryId='lighting';$light.value='CR02'
$x.fields=@($x.fields[0],$light)
Record 'confirm-single 混入两个已映射 owner' $x $single.environment $false
$x=Clone $single.request;$x.fields=@()
Record 'confirm-single 没有任何字段' $x $single.environment $false
$x=Clone $single.request;$dupe=Clone $x.fields[0];$dupe.value='R03';$x.fields=@($x.fields[0],$dupe)
Record '同一目标叶键有两份不一致拟值' $x $single.environment $false
$x=Clone $single.request;$x.fields[0].libraryId='lighting'
Record '镜头 owner 搭配另一库身份' $x $single.environment $false
$x=Clone $single.request
Record '原上下文代次失效' $x @{sameDocumentVisit=$false} $false
ConvertTo-Json -InputObject @($rows.ToArray()) -Depth 20 | Set-Content -LiteralPath $Output -Encoding utf8NoBOM
$bad=@($rows | Where-Object {!$_.passed})
"独立作用域探针 $($rows.Count-$bad.Count)/$($rows.Count)。失败 $($bad.case -join '；')"
if($bad){exit 1}
