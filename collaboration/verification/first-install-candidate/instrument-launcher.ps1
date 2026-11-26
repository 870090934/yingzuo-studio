param([Parameter(Mandatory=$true)][string]$Candidate,
      [Parameter(Mandatory=$true)][ValidateSet('current','previous')][string]$Variant)
$ErrorActionPreference='Stop'
$expectedRoot = [IO.Path]::GetFullPath($Candidate)
if ($expectedRoot -notmatch '^D:\\YingzuoStudio\\candidates\\[a-f0-9]{40}$') { throw 'Expected isolated candidate' }
$expectedProfile = Join-Path $expectedRoot 'profile'
# Invoke the delivered script and its actual validation and cache handling. Instrument only Chromium startup.
function Start-Process([string]$FilePath,[string[]]$ArgumentList) {
  $localChromium = Join-Path $env:LOCALAPPDATA 'ms-playwright\chromium-1223\chrome-win64\chrome.exe'
  if ($FilePath -ne $localChromium) { throw 'Unexpected candidate executable' }
  $actualProfile = ($ArgumentList | Where-Object { $_ -like '--user-data-dir=*' })
  if ($actualProfile -ne ('--user-data-dir="' + $expectedProfile + '"')) { throw 'Unexpected browser profile' }
  $argsForProbe = @('--headless=new','--remote-debugging-port=0','--enable-automation','--enable-unsafe-extension-debugging','--disable-gpu','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--window-size=1340,880') + $ArgumentList
  $proc = Microsoft.PowerShell.Management\Start-Process -FilePath $FilePath -ArgumentList $argsForProbe -WindowStyle Hidden -PassThru
  Write-Output $proc.Id
}
& (Join-Path $expectedRoot 'start.ps1') $Variant
