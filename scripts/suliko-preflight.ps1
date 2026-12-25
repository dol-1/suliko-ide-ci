# suliko-setup.ps1 -DryRun: finds, in one run, everything that would stop a real installation.
# suliko-setup.ps1 dot-sources this file; it uses the functions and variables defined there. Read-only.
# Texts: setup-preflight.tsv (id, problem and next step in English, the same in Georgian).
# Exit: 0 nothing found that stops the installation, 4 problems found, 2 wrong arguments.
# UTF-8 without a BOM: only PowerShell 7 comes here, suliko-setup.ps1 stops an older one before.
$preflight = @{ All = 0; Plugin = 0; Full = $false; Texts = @{} }
foreach ($line in [IO.File]::ReadAllLines((Join-Path $PSScriptRoot 'setup-preflight.tsv'))) {
  $cells = $line.Split("`t")
  if ($cells.Count -eq 5) { $preflight.Texts[$cells[0]] = $cells }
}
function Write-Note([string]$Id, [string]$Detail = '', [string]$DetailKa = $Detail) {
  $cells = $preflight.Texts[$Id]
  Write-Output "Note: $($cells[1].Replace('{}', $Detail))"
  Write-Output "შენიშვნა: $($cells[3].Replace('{}', $DetailKa))"
}
function Add-Problem([string]$Scope, [string]$Id, [string]$Detail = '', [string[]]$Quote = @()) {
  # all: also the BB-only setup stops here; plugin: only the setup with the plugin.
  # Quote: the complete text that the installation itself would print.
  if ($Scope -ceq 'all' -or $preflight.Full) { $preflight.All++ } else { $preflight.Plugin++ }
  $number = $preflight.All + $preflight.Plugin
  if ($Quote.Count) {
    Write-Output "$number. [$Id] $($Quote[0])"
    foreach ($text in @($Quote | Select-Object -Skip 1)) { Write-Output "   $text" }
    return
  }
  $cells = $preflight.Texts[$Id]
  Write-Output "$number. [$Id] $($cells[1].Replace('{}', $Detail))"
  Write-Output "   What to do: $($cells[2].Replace('{}', $Detail))"
  Write-Output "   $($cells[3].Replace('{}', $Detail))"
  Write-Output "   რა გააკეთოთ: $($cells[4].Replace('{}', $Detail))"
}
function Test-PlainFolder([string]$Path) {
  # True: an ordinary folder, or not there. A folder that cannot be looked up is not ordinary.
  try { $item = Get-Item -LiteralPath $Path -Force -ErrorAction Stop }
  catch [System.Management.Automation.ItemNotFoundException] { return $true } catch { return $false }
  return $item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
}
function Test-Present([string]$Path) { return $null -ne (Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue) }
function Invoke-Preflight([string]$Digest, [string]$File) {
  # What a program writes to its error stream must not end the check.
  $ErrorActionPreference = 'Continue'
  if ($Digest -or $File) {
    if ($Digest -cnotmatch '^[a-f0-9]{64}$' -or -not [IO.Path]::IsPathRooted($File)) {
      Write-RefusalText @('D165 explicit candidate requires a lowercase SHA256 and an absolute local file')
      exit 2
    }
    $preflight.Full = $true
  }
  Write-Output 'This only checks. Nothing is downloaded, installed or changed.'
  Write-Output 'ეს მხოლოდ შემოწმებაა. არაფერი ჩამოიტვირთება, დაყენდება ან შეიცვლება.'
  Write-Output ''
  $supported = [Environment]::Is64BitOperatingSystem -and $env:PROCESSOR_ARCHITECTURE -eq 'AMD64'
  if (-not $supported) { Add-Problem 'all' 'unsupported-computer' "Windows $env:PROCESSOR_ARCHITECTURE" }

  # The same checks as in the installation, so that both always decide alike.
  $ordinary = $true
  try { Assert-ManagedInstallPath; Assert-ManagedCachePath } catch {
    if ("$_".Contains('NSIS target path')) { Add-Problem 'all' 'path-unsafe' }
    else { $ordinary = $false; Add-Problem 'all' 'folder-linked' '%LOCALAPPDATA%\SulikoIDE' }
  }
  $category = Get-BbRegistration
  if ($category -ceq 'none' -and (Test-ForeignBbShortcut)) { $category = 'shortcut-not-suliko' }
  if ($category -ceq 'suliko-target') { try { Assert-OwnInstalledMarker | Out-Null } catch { $category = 'ownership-record-missing' } }
  if ($category -cnotin 'none', 'suliko-target') { Add-Problem 'all' $category '' $d293Install[$category] }
  if ($ordinary) {
    if ($category -cne 'ownership-record-missing' -and ((Test-Present $installTarget) -or (Test-Present $installedMarker))) {
      Add-Problem 'all' 'suliko-installed' '%LOCALAPPDATA%\SulikoIDE\InstalledBB'
    }
    # Setup needs both the download and its record, or neither.
    if ((Test-Present $dest) -or (Test-Present $marker)) {
      $good = $false
      try { $good = (Test-CachedInstaller) -and [IO.File]::ReadAllText($marker).TrimEnd([char[]]@("`r", "`n")) -ceq $markerRecord } catch { }
      if (-not $good) { Add-Problem 'all' 'cache-unusable' '%LOCALAPPDATA%\SulikoIDE\Cache' }
    }
    if (-not (Test-PlainFolder (Join-Path $installRoot 'UserData'))) { Add-Problem 'plugin' 'folder-linked' '%LOCALAPPDATA%\SulikoIDE\UserData' }
    if (Test-Present (Join-Path $installRoot 'UserSetup')) { Add-Problem 'plugin' 'suliko-installed' '%LOCALAPPDATA%\SulikoIDE\UserSetup' }
  }
  try {
    $drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($env:LOCALAPPDATA))
    if ($drive.DriveFormat -in 'FAT', 'FAT32', 'exFAT') { Add-Problem 'all' 'drive-not-ntfs' $drive.DriveFormat }
    # A BB takes about 0.6 GB, its command line tool 0.2 GB, and the download is kept beside them.
    if ($drive.AvailableFreeSpace -lt 2GB) { Add-Problem 'all' 'disk-low' }
  } catch { }
  if (-not (Test-Present (Join-Path "$env:SystemRoot" 'System32\tar.exe'))) { Add-Problem 'plugin' 'tool-missing' 'tar.exe' }
  $listening = @([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port })
  foreach ($port in 38895, 38896) { if ($listening -contains $port) { Add-Problem 'plugin' 'port-busy' "$port" } }

  $version = try { [string](& node --version 2>$null) } catch { '' }
  if ($version -cne 'v22.19.0') {
    if ($version -match '^v[0-9]') {
      Add-Problem 'plugin' 'node-other' ('Invoke-WebRequest https://nodejs.org/dist/v22.19.0/node-v22.19.0-win-x64.zip -OutFile "$HOME\suliko-node.zip"; ' +
        'Expand-Archive "$HOME\suliko-node.zip" "$HOME\suliko-node" -Force; $env:PATH = "$HOME\suliko-node\node-v22.19.0-win-x64;$env:PATH"')
    } else { Add-Problem 'plugin' 'node-missing' 'https://nodejs.org/dist/v22.19.0/node-v22.19.0-x64.msi' }
  }
  if ($preflight.Full) {
    $item = Get-Item -LiteralPath $File -Force -ErrorAction SilentlyContinue
    if ($null -eq $item -or $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { Add-Problem 'plugin' 'candidate-missing' }
    elseif ((Get-FileHash -LiteralPath $File -Algorithm SHA256 -ErrorAction SilentlyContinue).Hash -ine $Digest) { Add-Problem 'plugin' 'candidate-digest'; $Digest = '' }
  }
  # Another Node.js can do most of this as well.
  $checked = $version -match '^v[0-9]'
  if ($checked) {
    # Both scripts print UTF-8.
    $encoding = [Console]::OutputEncoding
    try {
      try { [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false) } catch { }
      $said = @(& node (Join-Path $PSScriptRoot 'd112-bb-data-guard.mjs') $(if ($preflight.Full) { 'user-data' } else { 'default' }) 2>&1 | ForEach-Object { [string]$_ })
      if ($LASTEXITCODE -eq 4) { Add-Problem 'all' 'bb-data' '' $said } elseif ($LASTEXITCODE -ne 0) { $checked = $false }
      # Not a problem for setup with the plugin, which does not use BB's own folder: only a warning.
      if ($preflight.Full) { & node (Join-Path $PSScriptRoot 'd112-bb-data-guard.mjs') 'default-warn' 2>&1 | ForEach-Object { [string]$_ } }
      $found = @(& node (Join-Path $PSScriptRoot 'setup-preflight.mjs') $(if ($Digest) { $Digest }) 2>$null)
      if ($LASTEXITCODE -eq 0 -and $found.Count -and $found[-1] -ceq 'SETUP_PREFLIGHT_DONE') {
        foreach ($row in @($found | Select-Object -SkipLast 1)) { $cells = $row.Split("`t"); Add-Problem 'plugin' $cells[0] $cells[1] }
      } elseif ($version -ceq 'v22.19.0') { Add-Problem 'plugin' 'bundle-damaged' 'scripts' } else { $checked = $false }
    } finally { try { [Console]::OutputEncoding = $encoding } catch { } }
  }
  if (-not $checked) { Write-Note 'note-unchecked' }
  . (Join-Path $PSScriptRoot 'suliko-shortcut.ps1')
  foreach ($link in @(Get-SulikoShortcutLinks)) { if ((Get-SulikoShortcutState $link) -ceq 'foreign') { Write-Note 'note-shortcut' (Split-Path $link -Leaf) } }
  if (-not $preflight.Full) { Write-Note 'note-no-candidate' '-DryRun in place of -Install' '-Install-ის ნაცვლად -DryRun-ით' }
  Write-Note 'note-network'
  Write-Output ''
  Write-Output "SULIKO_PREFLIGHT problems=$($preflight.All)$(if (-not $preflight.Full) { " plugin-only=$($preflight.Plugin)" })"
  if ($preflight.All + $preflight.Plugin -eq 0) {
    Write-Output 'No problem was found. Nothing was changed.'
    Write-Output 'პრობლემა ვერ მოიძებნა. არაფერი შეცვლილა.'
  } else {
    Write-Output 'Solve these first, then run this check again. Nothing was changed.'
    Write-Output 'ჯერ ესენი მოაგვარეთ და შემოწმება ხელახლა გაუშვით. არაფერი შეცვლილა.'
    if ($preflight.All -eq 0) {
      Write-Output 'They stop only the setup with the Suliko plugin.'
      Write-Output 'ისინი მხოლოდ Suliko-ს პლაგინიან დაყენებას აჩერებს.'
    }
  }
  # The exit code of a program that was only asked must not become the one of this check.
  $global:LASTEXITCODE = 0
}
