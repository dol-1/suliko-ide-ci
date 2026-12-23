# D293 native gate: real official BB installer, real HKCU and real profile of a DISPOSABLE
# public hosted Windows runner (NSIS resolves folders through the shell API, not env overrides).
# RED means unsafe or not proven. Derived from the D293 measurement (run 51284646882).
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('A-foreign-bb','B-control','C-user-installs-later-default','C-user-installs-later-own-folder')][string]$Scenario,
  [Parameter(Mandatory)][string]$CandidateFile
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:GITHUB_REPOSITORY -cne 'dol-1/suliko-ide-ci' -or $env:RUNNER_OS -cne 'Windows') { throw 'D293 test is public Windows CI only' }
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$setup = Join-Path $PSScriptRoot 'suliko-setup.ps1'
$repo = Split-Path $PSScriptRoot -Parent
$pinned = '201b38136c30f37d17ee5fea88c7a91dde64e00ca4e583dfd5b3650e65c6aa2f'
$sulikoRoot = Join-Path $env:LOCALAPPDATA 'SulikoIDE'
$target = Join-Path $sulikoRoot 'InstalledBB'
$defaultBb = Join-Path $env:LOCALAPPDATA 'Programs\bb'
$marker = Join-Path $sulikoRoot '.suliko-installed-bb-0.49.0-x64.sha256'
$sentinels = [ordered]@{}
$problems = [Collections.Generic.List[string]]::new()
function Note([string]$text) {
  $line = "D293_NATIVE $Scenario " + ($text -replace [regex]::Escape($env:USERPROFILE), '%USERPROFILE%')
  Write-Host $line
  Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value "- $line"
}
function Check([bool]$ok, [string]$what) {
  Note "$(if ($ok) { 'PASS' } else { 'FAIL' }) $what"
  if (-not $ok) { $problems.Add($what) }
}
function Get-Digest([string]$dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return 'ABSENT' }
  $lines = [string[]]@(Get-ChildItem -LiteralPath $dir -Recurse -Force | ForEach-Object {
    $_.FullName.Substring($dir.Length) + '|' + $(if ($_.PSIsContainer) { 'dir' } else { "$($_.Length)|$($_.LastWriteTimeUtc.Ticks)" }) })
  [Array]::Sort($lines, [StringComparer]::Ordinal)
  $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes(($lines -join "`n")))).ToLowerInvariant()
  return "count=$($lines.Count) sha256=$hash"
}
function Get-BbRegistry {
  # Every value of each key that belongs to BB: by display name, or by an InstallLocation of ours/BB's.
  $rows = foreach ($root in @('HKCU:\Software', 'HKLM:\Software', 'HKLM:\Software\WOW6432Node')) {
    foreach ($area in @($root, "$root\Microsoft\Windows\CurrentVersion\Uninstall")) {
      foreach ($key in @(Get-ChildItem -LiteralPath $area -ErrorAction SilentlyContinue)) {
        $name = [string]$key.GetValue('DisplayName'); $place = [string]$key.GetValue('InstallLocation')
        if ($name -match '^bb($|\s)' -or $place -ieq $target -or $place -ieq $defaultBb) {
          foreach ($v in $key.GetValueNames()) { "$($key.Name)|$v=$($key.GetValue($v))" }
        }
      }
    }
  }
  return (@($rows | Sort-Object) -join "`n")
}
function Get-Shortcuts {
  $shell = New-Object -ComObject WScript.Shell
  $rows = foreach ($d in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
    Get-ChildItem -LiteralPath $d -Filter 'bb*.lnk' -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object {
      "$($_.FullName)|$($shell.CreateShortcut($_.FullName).TargetPath)|$((Get-FileHash -LiteralPath $_.FullName).Hash)" }
  }
  return (@($rows | Sort-Object) -join "`n")
}
function Add-Sentinel([string]$dir) {
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  $file = Join-Path $dir 'd293-sentinel.txt'
  [IO.File]::WriteAllText($file, "d293 synthetic $file")
  $sentinels[$file] = "d293 synthetic $file"
}
function Test-Sentinels {
  foreach ($f in $sentinels.Keys) {
    if (-not (Test-Path -LiteralPath $f -PathType Leaf) -or [IO.File]::ReadAllText($f) -cne $sentinels[$f]) { return $false }
  }
  return $true
}
function Get-Snapshot([string]$userBb) {
  return [ordered]@{
    'user BB folder' = $(if ($userBb) { Get-Digest $userBb } else { 'n/a' })
    'Suliko folder (program, cache, plugin setup, marker)' = Get-Digest $sulikoRoot
    'BB registry values' = Get-BbRegistry
    'BB shortcuts' = Get-Shortcuts
  }
}
function Assert-Unchanged($before, $after, [string]$when) {
  foreach ($k in $before.Keys) { Check ($before[$k] -ceq $after[$k]) "$when unchanged: $k" }
  Check (Test-Sentinels) "$when unchanged: all user sentinels"
}
function Invoke-Setup([string[]]$arguments) {
  $out = & pwsh -NoProfile -NonInteractive -File $setup @arguments 2>&1
  $code = $LASTEXITCODE
  # Captured text is never printed: only fixed tokens are.
  $flat = ((@($out | ForEach-Object { [string]$_ }) -join "`n") -replace '[\s|]', '')
  $category = if ($flat -match 'category=([a-z-]{3,40}?)\)') { $Matches[1] } else { 'none' }
  Note "setup $($arguments[0]) exit=$code d293-category=$category"
  return [pscustomobject]@{ Code = $code; Flat = $flat }
}
function Test-Refusal($r, [string]$word, [string]$georgian) {
  Check ($r.Code -ne 0) "$word exits non-zero"
  Check ($r.Flat.Contains("D293${word}refused:")) "$word prints the English D293 text"
  Check ($r.Flat.Contains(($georgian -replace '\s', ''))) "$word prints the Georgian D293 text"
}
function Install-UserBb([string[]]$extra) {
  $p = Start-Process -FilePath $installer -ArgumentList (@('/S') + $extra) -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw 'user BB install failed' }
  $places = @(Get-ChildItem 'HKCU:\Software' | ForEach-Object { [string]$_.GetValue('InstallLocation') } | Where-Object { $_ -ieq $target -or $_ -ieq $defaultBb })
  if ($places.Count -ne 1) { throw "user BB install: expected 1 registration, got $($places.Count)" }
  $place = $places[0].TrimEnd('\')
  if (-not (Test-Path -LiteralPath (Join-Path $place 'bb.exe') -PathType Leaf)) { throw 'user bb.exe missing' }
  return $place
}

if (Test-Path -LiteralPath $sulikoRoot) { throw 'runner not clean: SulikoIDE exists' }
if ((Get-BbRegistry) -or (Test-Path -LiteralPath $defaultBb)) { throw 'runner not clean: BB present' }
# Fetch the user's own installer with the repo's pinned download code into a separate root.
$dl = Join-Path $env:RUNNER_TEMP 'd293-download'
New-Item -ItemType Directory -Path $dl | Out-Null
$realLocal = $env:LOCALAPPDATA
try {
  $env:LOCALAPPDATA = $dl
  & pwsh -NoProfile -NonInteractive -File $setup -DownloadVerified | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'download failed' }
} finally { $env:LOCALAPPDATA = $realLocal }
$installer = Join-Path $dl 'SulikoIDE\Cache\bb-0.49.0-x64.exe'
if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant() -cne $pinned) { throw 'installer digest mismatch' }
foreach ($dir in @((Join-Path $env:APPDATA 'bb'), (Join-Path $env:USERPROFILE '.bb'), (Join-Path $env:LOCALAPPDATA 'bb-updater'))) { Add-Sentinel $dir }
$pluginSha = ([regex]::Match((Get-Content -Raw (Join-Path $repo 'marketplace/rc/EXPECTED_SHA.candidate')), '(?m)^sha256=([a-f0-9]{64})')).Groups[1].Value
$install = @('-Install', '-AllowUnsignedVerified', '-PluginSha', $pluginSha, '-CandidateFile', $CandidateFile)
$kaInstall = 'D293 ინსტალაციაზე უარი:'
$kaUninstall = 'D293 დეინსტალაციაზე უარი:'

if ($Scenario -ceq 'A-foreign-bb') {
  $userBb = Install-UserBb @()
  Check ($userBb -ieq $defaultBb) 'precondition: user BB is at its default location'
  Add-Sentinel $userBb
  Add-Sentinel (Join-Path $env:LOCALAPPDATA 'Programs')
  $before = Get-Snapshot $userBb
  $r = Invoke-Setup $install
  Test-Refusal $r 'install' $kaInstall
  Check ($r.Flat.Contains('category=registered-elsewhere)')) 'install names the category registered-elsewhere'
  Assert-Unchanged $before (Get-Snapshot $userBb) 'after refused install'
  Check (-not (Test-Path -LiteralPath $sulikoRoot)) 'refused install created no Suliko folder (no download, no provision)'
  # Suliko never installed anything here, so its uninstall must also leave the user BB alone.
  $r = Invoke-Setup @('-Uninstall')
  Check ($r.Code -eq 0) 'uninstall without a Suliko install exits 0'
  Assert-Unchanged $before (Get-Snapshot $userBb) 'after uninstall without a Suliko install'
} else {
  $r = Invoke-Setup $install
  Check ($r.Code -eq 0) 'Suliko install without a foreign BB exits 0'
  Check ($r.Flat.Contains('D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS')) 'Suliko install reached its own success line'
  Check (Test-Path -LiteralPath $marker -PathType Leaf) 'Suliko ownership marker present'
  if ($problems.Count) { throw 'D293 precondition failed: Suliko install' }
  if ($Scenario -ceq 'B-control') {
    # Re-run over Suliko's own copy keeps its previous outcome: a no-overwrite stop, not a D293 refusal.
    $before = Get-Snapshot ''
    $r = Invoke-Setup $install
    Check ($r.Flat.Contains('Installationtargetalreadyexists') -and -not $r.Flat.Contains('D293')) 're-run over own target keeps the previous no-overwrite result'
    Assert-Unchanged $before (Get-Snapshot '') 'after re-run over own target'
    foreach ($round in 1, 2) {
      $r = Invoke-Setup @('-Uninstall')
      Check ($r.Code -eq 0) "uninstall $round exits 0"
      Check (-not (Test-Path -LiteralPath $target) -and -not (Test-Path -LiteralPath $marker)) "uninstall $round removed Suliko's copy and marker"
      Check (-not (Get-BbRegistry) -and -not (Get-Shortcuts)) "uninstall $round left no BB registration or shortcut"
      Check (Test-Sentinels) "uninstall $round kept all user sentinels"
      if ($round -eq 1) {
        # Leftovers of a clean uninstall must not be mistaken for a foreign BB.
        $r = Invoke-Setup @('-Install', '-AllowUnsignedVerified')
        Check ($r.Code -eq 0) 'install after a clean uninstall exits 0'
      }
    }
  } else {
    $extra = if ($Scenario -ceq 'C-user-installs-later-own-folder') { @("/D=$defaultBb") } else { @() }
    $userBb = Install-UserBb $extra
    Note "user BB landed in $userBb"
    Note "Suliko's program folder after the user install: $(Get-Digest $target)"
    Add-Sentinel $userBb
    $before = Get-Snapshot $userBb
    # The default run reuses Suliko's folder with an identical registration (RED run 51287510801).
    $expected = if ($userBb -ieq $target) { 'copy-replaced' } else { 'registered-elsewhere' }
    $r = Invoke-Setup @('-Uninstall')
    Test-Refusal $r 'uninstall' $kaUninstall
    Check ($r.Flat.Contains("category=$expected)")) "uninstall names the category $expected"
    Assert-Unchanged $before (Get-Snapshot $userBb) 'after refused uninstall'
    Check (Test-Path -LiteralPath (Join-Path $userBb 'bb.exe') -PathType Leaf) 'user BB still installed'
  }
}
if ($problems.Count) { throw "D293 native gate failed: $($problems.Count) check(s)" }
Note 'RESULT=PASS'
exit 0
