param(
  [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$Candidate,
  [Parameter(Mandatory)][ValidatePattern('^[a-z0-9][a-z0-9-]*\.mjs$')][string]$Cases,
  [Parameter(Mandatory)][ValidatePattern('^[a-z0-9][a-z0-9-]*$')][string]$Label,
  [switch]$Production
)

$ErrorActionPreference='Stop'
if (!$env:CHROMIUM_PATH -or !$env:PLAYWRIGHT_CORE) { throw 'Set the existing Chromium and Playwright Core paths first.' }
$repo=(Resolve-Path (Join-Path $PSScriptRoot '../../../..')).Path
$actual=& git -C $repo rev-parse --verify "$Candidate^{commit}"
if ($LASTEXITCODE -ne 0 -or $Candidate -cne $actual) { throw 'Not an exact fixed commit.' }

$scratch=New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "yingzuo-p06-s5-$([Guid]::NewGuid().ToString('n'))")
$zip=Join-Path $scratch.FullName 'fixed.zip'
$source=Join-Path $scratch.FullName 'source'
& git -C $repo archive --format=zip "-o" $zip $Candidate
if ($LASTEXITCODE -ne 0) { throw 'Unable to archive candidate.' }
Expand-Archive -LiteralPath $zip -DestinationPath $source
New-Item -ItemType Junction -Path (Join-Path $source 'node_modules') -Target (Join-Path $repo 'node_modules') | Out-Null

$extension=Join-Path $source 'dist/extension'
$worker=Join-Path $extension 'background.js'
$fixtureFile=Join-Path $PSScriptRoot 's5-execution-fixture.ts'
$fixtureHash=$null
Push-Location -LiteralPath $source
try {
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'Production build failed.' }
  $productionWorker=(Get-FileHash -LiteralPath $worker).Hash.ToLowerInvariant()
  if (!$Production) {
    $adapter=Join-Path $source 'src/background/p06-execution-adapter.ts'
    $content=[IO.File]::ReadAllText($adapter)
    $original='export const executionAdapter:ExecutionAdapter|undefined=undefined;'
    if ([regex]::Matches($content,[regex]::Escape($original)).Count -ne 1) { throw 'Expected the exact candidate adapter seam.' }
    $fixtureHash=(Get-FileHash -LiteralPath $fixtureFile).Hash.ToLowerInvariant()
    Copy-Item -LiteralPath $fixtureFile -Destination (Join-Path $source 'src/background/s5-execution-fixture.ts')
    $replacement="import {fixtureExecutionAdapter} from './s5-execution-fixture';`nexport const executionAdapter:ExecutionAdapter|undefined=fixtureExecutionAdapter;"
    [IO.File]::WriteAllText($adapter,$content.Replace($original,$replacement))
    $compiler=@(
      "import {build} from 'esbuild';",
      "await build({entryPoints:['src/background/index.ts'],outfile:'dist/extension/background.js',",
      " bundle:true,format:'esm',platform:'browser',target:'chrome120',sourcemap:false,",
      " define:{__CHATGPT_PROJECT_URL__:JSON.stringify(''),__CHATGPT_CONVERSATION_URL__:JSON.stringify('')}});"
    ) -join "`n"
    $compilerPath=Join-Path $source 'scripts/s5-rebuild-worker.mjs'
    [IO.File]::WriteAllText($compilerPath,$compiler)
    & node $compilerPath
    if ($LASTEXITCODE -ne 0) { throw 'Offline fixture worker build failed.' }
  }
} finally { Pop-Location }

$stem="s5-$($Candidate.Substring(0,8))-$Label"
$reportFile=Join-Path $PSScriptRoot "$stem.json"
$buildInfo=[ordered]@{
 candidate=$Candidate; mode=$(if($Production){'CANDIDATE_ONLY'}else{'CANDIDATE_WITH_SYNTHETIC_BRIDGE'});
 productionWorker=$productionWorker; loadedWorker=(Get-FileHash -LiteralPath $worker).Hash.ToLowerInvariant();
 ui=(Get-FileHash -LiteralPath (Join-Path $extension 'ui.js')).Hash.ToLowerInvariant();
 fixture=$fixtureHash; realProvider=$false
}
$buildInfo | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $PSScriptRoot "$stem-build.json")
$url=([uri](Resolve-Path -LiteralPath (Join-Path $PSScriptRoot $Cases)).Path).AbsoluteUri
& node (Join-Path $repo 'collaboration/verification/p06-s2/scope/s2-browser.mjs') $extension $reportFile $Candidate $url
if ($LASTEXITCODE -ne 0) { throw "Browser run failed. See $reportFile" }
Write-Output $reportFile
