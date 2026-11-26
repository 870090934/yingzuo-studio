param([Parameter(Mandatory=$true)][ValidateSet('current','previous')][string]$Variant)
$ErrorActionPreference='Stop'
function Confirm-Directory([string]$Directory) {
    $resolved = [IO.Path]::GetFullPath($Directory)
    for ($item = Get-Item -LiteralPath $resolved -Force; $null -ne $item; $item = $item.Parent) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Redirected path: $($item.FullName)" }
    }
}
$root = [IO.Path]::GetFullPath($PSScriptRoot)
if ($root -notmatch '^D:\\YingzuoStudio\\candidates\\[0-9a-f]{40}$') { throw 'Invalid isolated candidate location.' }
Confirm-Directory $root
$inventory = Get-Content -LiteralPath (Join-Path $root 'hashes.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($inventory.sourceSha -ne (Split-Path $root -Leaf) -or $inventory.extensionId -ne 'njiggaadepdfngcneidcciogcaiacpnc') { throw 'Candidate identity mismatch.' }
$record = $inventory.variants.$Variant
$extension = Join-Path $root "$Variant\extension"
Confirm-Directory $extension
# Enumerate without following directory links.
$dirs = New-Object 'System.Collections.Generic.Stack[string]'
$dirs.Push($extension)
$actualCount = 0
while ($dirs.Count -gt 0) {
    foreach ($entry in Get-ChildItem -LiteralPath $dirs.Pop() -Force) {
        if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Redirected file: $($entry.Name)" }
        if ($entry.PSIsContainer) { $dirs.Push($entry.FullName); continue }
        $key = $entry.FullName.Substring($extension.Length+1).Replace('\','/')
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $entry.FullName).Hash
        if ($record.files.PSObject.Properties[$key].Value -ne $hash) { throw "Unexpected program file: $key" }
        $actualCount++
    }
}
if ($actualCount -ne @($record.files.PSObject.Properties).Count) { throw 'Incomplete isolated build.' }
$profile = Join-Path $root 'profile'
if (-not (Test-Path -LiteralPath $profile)) { [void](New-Item -ItemType Directory -Path $profile) }
Confirm-Directory $profile
$active = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($profile,[StringComparison]::OrdinalIgnoreCase) -ge 0 }
if ($active) { throw 'Close the isolated Chromium window before switching versions. Your other browser may stay open.' }
$marker = Join-Path $root 'last-variant.txt'
if ((Test-Path -LiteralPath $marker) -and ((Get-Item -LiteralPath $marker -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Redirected version marker.' }
$last = if (Test-Path -LiteralPath $marker) { (Get-Content -LiteralPath $marker -Raw).Trim() }
if ($last -ne $Variant) {
    # Chromium can keep the previous unpacked worker registration after a version switch.
    # Retain its cache for diagnostics. Extension data and IndexedDB use other directories.
    $cached = [IO.Path]::GetFullPath((Join-Path $profile 'Default\Service Worker'))
    if (Test-Path -LiteralPath $cached) {
        Confirm-Directory $cached
        $journal = Join-Path $root 'worker-history'
        if (-not (Test-Path -LiteralPath $journal)) { [void](New-Item -ItemType Directory -Path $journal) }
        Confirm-Directory $journal
        $retained = [IO.Path]::GetFullPath((Join-Path $journal ([Guid]::NewGuid().ToString('N'))))
        if ([IO.Path]::GetDirectoryName($retained) -ne $journal -or $cached -ne "$profile\Default\Service Worker" -or (Test-Path -LiteralPath $retained)) { throw 'Invalid worker cache paths.' }
        Move-Item -LiteralPath $cached -Destination $retained -ErrorAction Stop
    }
}
$browser = Join-Path $env:LOCALAPPDATA 'ms-playwright\chromium-1223\chrome-win64\chrome.exe'
if (-not (Test-Path -LiteralPath $browser -PathType Leaf)) { throw 'The verified Chromium 148 executable is missing.' }
$argsForBrowser = @("--user-data-dir=`"$profile`"", "--disable-extensions-except=`"$extension`"", "--load-extension=`"$extension`"", '--no-first-run', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-default-apps', '--disable-quic', '--disable-background-mode', '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--host-resolver-rules="MAP * ~NOTFOUND"', "chrome-extension://$($inventory.extensionId)/index.html?standalone=1")
Start-Process -FilePath $browser -ArgumentList $argsForBrowser
Set-Content -LiteralPath $marker -Value $Variant -Encoding ascii
