param([Parameter(Mandatory)][string]$Source,[Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
$root=Join-Path $Source 'host'
$base=Get-Content (Join-Path $root '结构正反例.json') -Raw | ConvertFrom-Json -AsHashtable
function Copy-Value($Value) {
 ConvertFrom-Json -InputObject (ConvertTo-Json -InputObject $Value -Depth 55) -AsHashtable
}
function Test-Shape($Schema,$Payload) {
 $json=ConvertTo-Json -InputObject $Payload -Depth 55 -Compress
 [bool](Test-Json -Json $json -SchemaFile (Join-Path $root "$Schema.schema.json") -ErrorAction SilentlyContinue)
}
function At($Id) {
 $item=$base | Where-Object id -eq $Id
 if(@($item).Count -ne 1){throw "缺验证基准样例 $Id"}
 Copy-Value $item.payload
}
$rows=[Collections.Generic.List[object]]::new()
function Verify($Name,$Schema,$Fixture,[bool]$Expected,[string]$Layer='shape') {
 $actual=Test-Shape $Schema $Fixture
 $rows.Add([ordered]@{case=$Name;schema=$Schema;layer=$Layer;expected=$Expected;actual=$actual;passed=($actual -eq $Expected)})
}
$one=At '双owner';Verify '真实两类目标候选' candidate $one $true
$x=Copy-Value $one;$x.effects[0].ownerRevision=-1;Verify '负数 owner 版本' candidate $x $false
$x=Copy-Value $one;$x.effects[0].editorBeforeDigest='abc';Verify '无效配置器前值摘要' candidate $x $false
$x=Copy-Value $one;$x.domain.creationKey='';Verify '空权威草稿键' candidate $x $false
$x=Copy-Value $one;$x.effects=@($x.effects[0],$x.effects[0]);Verify '重复完整生效行' candidate $x $false
$x=Copy-Value $one;$x.effects[1].target=@{owner='lighting';field='CR';instanceId='light-2'};Verify '全局光比冒充灯层' candidate $x $false
$x=Copy-Value $one;$x.effects[1].target=@{owner='lighting';field='LH'};Verify '灯强度缺稳定实例' candidate $x $false
$x=Copy-Value $one;$x.effects[0].source.kind='reverse';Verify '反推模板冒充生图专业源' candidate $x $false
$x=Copy-Value $one;$x.effects[1].effectId=$x.effects[0].effectId;Verify '异目标重号需宿主语义判定' candidate $x $true 'host-required'
$x=Copy-Value $one;$x.effects[1].target=@{owner='camera_variation';field='focal_length'};Verify '组合同直接拒绝同 owner 两行' candidate $x $false
$x=Copy-Value $one;$x.effects[0].dependsOn=@($x.effects[0].effectId);Verify '自依赖需宿主语义判定' candidate $x $true 'host-required'
$x=Copy-Value $one;$x.effects[0].optionId='unknown-option';Verify '真实目录登记需宿主语义判定' candidate $x $true 'host-required'
$x=At '只按号查询';$x.operationId='';Verify '查询缺原号' candidate $x $false
$x=At '只按号查询';$x.token='unconsumed';Verify '查询不使用新预览令牌' candidate $x $false
$x=At '组收据';$x.effects[0].generation=-1;Verify '不可用的效果代次' candidate $x $false
$x=At '保存收据';$x.stored.version=0;Verify '无已保存真版本' candidate $x $false
$x=At '保存收据';$x.externalAuthority='display';Verify '收据不能附加媒体权限' candidate $x $false
$x=At 'template.adoptExact';$x.identity.kind='reverse';Verify '反推不能冒充精确采用支持种类' existing $x $false
$x=At '只读混合';$x.request.sources[0].version=0;Verify '模板版本缺权威值' existing $x $false
$x=At '只读混合';$x.approved=$true;Verify '只读外层擅加批准' existing $x $false
ConvertTo-Json -InputObject @($rows.ToArray()) -Depth 10 | Set-Content -LiteralPath $Output -Encoding utf8NoBOM
if($rows | Where-Object {!$_.passed}){throw '独立结构探针失败'}
"独立结构探针 $($rows.Count)/$($rows.Count)，其中 $(@($rows | Where-Object layer -eq 'host-required').Count) 项专门核对仍需宿主语义校验。"

