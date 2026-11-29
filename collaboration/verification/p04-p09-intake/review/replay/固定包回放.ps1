param(
 [Parameter(Mandatory)][string]$FixedTree,
 [Parameter(Mandatory)][string]$Revision,
 [Parameter(Mandatory)][string]$Output
)
$ErrorActionPreference='Stop'
if($Revision -notmatch '^[a-f0-9]{40}$'){throw '需完整固定提交'}
$outputRoot=[IO.Path]::GetFullPath($Output)
if(!$outputRoot.StartsWith('D:\',[StringComparison]::OrdinalIgnoreCase)){throw '需 D 盘隔离目录'}
$env:TEMP=Join-Path $outputRoot 'temp'
$env:TMP=$env:TEMP
$env:TMPDIR=$env:TEMP
New-Item -ItemType Directory -Force $outputRoot,$env:TEMP|Out-Null
$tree=(Resolve-Path -LiteralPath $FixedTree).Path
$p='collaboration/experience/packages/p04-p09'
$sha=(git -C $tree rev-parse HEAD)
if($LASTEXITCODE -or $sha -ne $Revision){throw '独立检出未处于受审提交'}
git -C $tree diff --exit-code '47725967fb2facc2d418dba2472e5e7a5cdea686' $Revision -- src native scripts tests package.json package-lock.json
if($LASTEXITCODE){throw '本次不准入源码变更'}
if(git -C $tree status --short -- $p src native scripts tests){throw '受审配置或源码存在未固定变更'}
$meta=[ordered]@{
 review=$Revision
 business='93dc2ba3f39c624a601c460f892b40f306f2c070'
 fixedBase='47725967fb2facc2d418dba2472e5e7a5cdea686'
 sourceTree=(git -C $tree rev-parse ($Revision+':src'))
 packageTree=(git -C $tree rev-parse ($Revision+':'+$p))
 checkedFiles=@(git -C $tree ls-tree -r --name-only $Revision -- $p)
}
$meta|ConvertTo-Json -Depth 8|Set-Content (Join-Path $Output 'git-evidence.json') -Encoding utf8NoBOM
Push-Location $tree
try{
 & "$p/host/校验夹具.ps1" *> (Join-Path $Output 'host.txt')
 & "$p/scope/verify-scope.ps1" *> (Join-Path $Output 'scope.json')
 & "$p/assets/verify.ps1" *> (Join-Path $Output 'assets.json')
 node --import tsx "$p/professional/verify.mjs" *> (Join-Path $Output 'professional.txt')
 if($LASTEXITCODE){throw '专业纯函数及记录核对失败'}
 & (Join-Path $PSScriptRoot '独立结构探针.ps1') -Source $p -Output (Join-Path $Output 'independent-shape.json')
 & (Join-Path $PSScriptRoot '独立作用域探针.ps1') -Source $p -Output (Join-Path $Output 'independent-scope.json')
 python -X utf8 (Join-Path $PSScriptRoot '独立图权核对.py') $p (Join-Path $Output 'independent-media.json')
 if($LASTEXITCODE){throw '独立图权坐标核对失败'}
}finally{Pop-Location}
