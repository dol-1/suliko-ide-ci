# D293 native gate: real official BB installer, real HKCU and real profile of a DISPOSABLE
# public hosted Windows runner (NSIS resolves folders through the shell API, not env overrides).
# RED means unsafe or not proven. Derived from the D293 measurement (run 51284646882).
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('A-foreign-bb','B-control','C-user-installs-later-default','C-user-installs-later-own-folder','D-uninstaller-missing','E-uninstall-string-missing','F-bb-removed-by-user','G-registered-during-setup','H-user-shortcut','I-untracked-folder','J-space-in-path')][string]$Scenario,
  [Parameter(Mandatory)][string]$CandidateFile
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:GITHUB_REPOSITORY -cne 'dol-1/suliko-ide-ci' -or $env:RUNNER_OS -cne 'Windows') { throw 'D293 test is public Windows CI only' }
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$setup = Join-Path $PSScriptRoot 'suliko-setup.ps1'
$repo = Split-Path $PSScriptRoot -Parent
$pinned = '201b38136c30f37d17ee5fea88c7a91dde64e00ca4e583dfd5b3650e65c6aa2f'
$spaced = Join-Path $env:RUNNER_TEMP 'Suliko Test User'
if ($Scenario -ceq 'J-space-in-path') {
  # As in a Windows profile folder with a space. BB's installer gets this path after /D=.
  $env:LOCALAPPDATA = Join-Path $spaced 'Local App Data'
  New-Item -ItemType Directory -Path $env:LOCALAPPDATA -Force | Out-Null
}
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
# Independent of the product code: reads the values the witness is about, and the change time.
Add-Type -Namespace D293Gate -Name Native -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
public static extern bool GetFileInformationByHandleEx(Microsoft.Win32.SafeHandles.SafeFileHandle handle, int kind, byte[] info, uint size);
'@
function Get-CopyFacts([string]$when) {
  $facts = [ordered]@{}
  foreach ($name in 'bb.exe', 'Uninstall bb.exe') {
    $file = Join-Path $target $name
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { Note "copy facts $when | $name | ABSENT"; continue }
    $id = (& fsutil file queryFileID $file) -join ' '
    if ($LASTEXITCODE -ne 0 -or $id -notmatch '0x[0-9a-fA-F]{32}') { throw 'file ID unavailable' }
    $id = $Matches[0]
    $info = [byte[]]::new(40)
    $handle = [IO.File]::OpenHandle($file, 'Open', 'Read', 'ReadWrite, Delete')
    try { if (-not [D293Gate.Native]::GetFileInformationByHandleEx($handle, 0, $info, 40)) { throw 'change time unavailable' } } finally { $handle.Dispose() }
    $times = foreach ($offset in 0, 16, 24) { [DateTime]::FromFileTimeUtc([BitConverter]::ToInt64($info, $offset)).ToString('yyyy-MM-ddTHH:mm:ss.fffffff') }
    $streams = @(Get-Item -LiteralPath $file -Stream * | Where-Object Stream -cne ':$DATA' | ForEach-Object { $_.Stream })
    $marked = $streams -ccontains 'suliko-installed-copy'
    $value = if ($marked) { [IO.File]::ReadAllText("${file}:suliko-installed-copy") } else { 'ABSENT' }
    $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    Note "copy facts $when | $name | id=$id size=$((Get-Item -LiteralPath $file).Length) created=$($times[0]) written=$($times[1]) changed=$($times[2]) stream=$value sha256=$hash"
    $facts[$name] = [pscustomobject]@{ Id = $id; Changed = $times[2]; Marked = $marked; Hash = $hash }
  }
  return $facts
}
function Set-Shortcut([string]$link, [string]$opens) {
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
  $shortcut.TargetPath = $opens
  $shortcut.Save()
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
function Test-Registered($snapshot) {
  # An empty "before" would make "unchanged" meaningless.
  Check ($snapshot['BB registry values'].Contains('InstallLocation=') -and $snapshot['BB registry values'].Contains('UninstallString=')) 'precondition: BB registration present'
  Check ([bool]$snapshot['BB shortcuts']) 'precondition: BB shortcuts present'
}
function Assert-Unchanged($before, $after, [string]$when) {
  foreach ($k in $before.Keys) { Check ($before[$k] -ceq $after[$k]) "$when unchanged: $k" }
  Check (Test-Sentinels) "$when unchanged: all user sentinels"
}
function Invoke-Setup([string[]]$arguments, [string]$file = $setup) {
  $out = & pwsh -NoProfile -NonInteractive -File $file @arguments 2>&1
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
  Check ($r.Flat.Contains('noSulikosupportchannelyet') -and $r.Flat.Contains('მხარდაჭერისარხიჯერარარსებობს')) "$word says in both languages that there is no support channel yet"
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

# The shortcut "Suliko IDE" (suliko-shortcut.ps1), read with the shell's own COM object, not with the product code.
$sulikoLinks = @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop')) | ForEach-Object { Join-Path $_ 'Suliko IDE.lnk' }
function Test-SulikoLinks([bool]$expected, [string]$when) {
  foreach ($link in $sulikoLinks) {
    $there = Test-Path -LiteralPath $link -PathType Leaf
    Check ($there -eq $expected) "$when the shortcut Suliko IDE is $(if ($expected) { 'there' } else { 'gone' }): $(Split-Path (Split-Path $link -Parent) -Leaf)"
    if (-not $there -or -not $expected) { continue }
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
    Check ((Split-Path $shortcut.TargetPath -Leaf) -ieq 'pwsh.exe' -and (Test-Path -LiteralPath $shortcut.TargetPath)) "$when it starts PowerShell 7"
    # WScript.Shell loses letters that are not in the ANSI code page, so only the end is compared here.
    Check ($shortcut.Arguments -clike '-NoProfile -File "*\SulikoIDE\UserSetup\launch-suliko.ps1"') "$when it opens Suliko's launcher"
  }
}
if (Test-Path -LiteralPath $sulikoRoot) { throw 'runner not clean: SulikoIDE exists' }
if (@($sulikoLinks | Where-Object { Test-Path -LiteralPath $_ }).Count) { throw 'runner not clean: Suliko IDE shortcut present' }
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
  Test-Registered $before
  $r = Invoke-Setup (@('-DryRun') + $install[1..($install.Count - 1)])
  Check ($r.Code -eq 4 -and $r.Flat.Contains('[registered-elsewhere]') -and $r.Flat.Contains('SULIKO_PREFLIGHTproblems=1')) 'the check before setup names the user BB as the one problem'
  Assert-Unchanged $before (Get-Snapshot $userBb) 'after the check before setup'
  $r = Invoke-Setup $install
  Test-Refusal $r 'install' $kaInstall
  Check ($r.Flat.Contains('category=registered-elsewhere)')) 'install names the category registered-elsewhere'
  Assert-Unchanged $before (Get-Snapshot $userBb) 'after refused install'
  Check (-not (Test-Path -LiteralPath $sulikoRoot)) 'refused install created no Suliko folder (no download, no provision)'
  # Suliko never installed anything here, so its uninstall must also leave the user BB alone.
  $r = Invoke-Setup @('-Uninstall')
  Check ($r.Code -eq 0) 'uninstall without a Suliko install exits 0'
  Assert-Unchanged $before (Get-Snapshot $userBb) 'after uninstall without a Suliko install'
} elseif ($Scenario -ceq 'G-registered-during-setup') {
  # Setup creates its cache folder after the first check and then downloads the installer.
  # A registration that appears in that window must be caught by the second check.
  $key = 'HKCU:\Software\2d84d6a4-3903-54d3-a782-c944fbc4ea95'
  $userBb = Join-Path $env:RUNNER_TEMP 'd293-late-user-bb'
  Add-Sentinel $userBb
  $mutant = Join-Path $PSScriptRoot 'd293-mutant-install.ps1'
  $source = [IO.File]::ReadAllText($setup)
  $line = 'Assert-NoForeignBbBeforeInstall $true'
  if ([regex]::Matches($source, [regex]::Escape($line)).Count -ne 1) { throw 'second install check not found exactly once' }
  [IO.File]::WriteAllText($mutant, $source.Replace($line, ''))
  foreach ($file in $setup, $mutant) {
    $ready = Join-Path $env:RUNNER_TEMP "d293-ready-$(Split-Path $file -Leaf)"
    $job = Start-Job -ArgumentList (Join-Path $sulikoRoot 'Cache'), $key, $userBb, $ready -ScriptBlock {
      param($cache, $key, $place, $ready)
      [IO.File]::WriteAllText($ready, 'ready')
      $until = [DateTime]::UtcNow.AddMinutes(5)
      while (-not (Test-Path -LiteralPath $cache)) { if ([DateTime]::UtcNow -gt $until) { throw 'no cache folder' }; Start-Sleep -Milliseconds 20 }
      New-Item -Path $key -Force | Out-Null
      New-ItemProperty -LiteralPath $key -Name InstallLocation -Value $place -Force | Out-Null
    }
    for ($i = 0; $i -lt 300 -and -not (Test-Path -LiteralPath $ready); $i++) { Start-Sleep -Milliseconds 200 }
    if (-not (Test-Path -LiteralPath $ready)) { throw 'late registration job did not start' }
    $r = Invoke-Setup @('-Install', '-AllowUnsignedVerified') $file
    Wait-Job $job -Timeout 60 | Out-Null
    if ($job.State -cne 'Completed') { throw 'late registration was not written' }
    if ($file -ceq $setup) {
      Test-Refusal $r 'install' $kaInstall
      Check ($r.Flat.Contains('category=registered-elsewhere)')) 'install names the category registered-elsewhere'
      Check ($r.Flat.Contains('thisrunwroteonlytoSuliko')) 'the refusal comes from the second check'
      Check (-not (Test-Path -LiteralPath $target)) "BB's installer was not started"
      Check ([string](Get-ItemPropertyValue -LiteralPath $key -Name InstallLocation) -ceq $userBb) 'the late registration is unchanged'
      Check (Test-Sentinels) 'all user sentinels kept'
      Remove-Item -LiteralPath $key -Recurse -Force
      Remove-Item -LiteralPath $sulikoRoot -Recurse -Force
    } else {
      Check (Test-Path -LiteralPath (Join-Path $target 'bb.exe')) "mutation without the second check starts BB's installer (this test detects it)"
    }
  }
} elseif ($Scenario -ceq 'H-user-shortcut') {
  # A BB that is not registered (copied/portable) with the user's own shortcut named bb.
  $desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) 'bb.lnk'
  $menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'bb.lnk'
  $portable = Join-Path $env:USERPROFILE 'd293-portable-bb'
  Add-Sentinel $portable
  $portableExe = Join-Path $portable 'bb.exe'
  [IO.File]::WriteAllText($portableExe, 'synthetic portable bb')
  foreach ($link in $desktop, $menu) {
    Set-Shortcut $link $portableExe
    $before = Get-Snapshot $portable
    Check ([bool]$before['BB shortcuts']) 'precondition: user shortcut present'
    $r = Invoke-Setup $install
    Test-Refusal $r 'install' $kaInstall
    Check ($r.Flat.Contains('category=shortcut-not-suliko)')) 'install names the category shortcut-not-suliko'
    Assert-Unchanged $before (Get-Snapshot $portable) 'after refused install'
    Check (-not (Test-Path -LiteralPath $sulikoRoot)) 'refused install created no Suliko folder'
    [IO.File]::Delete($link)
  }
  $r = Invoke-Setup @('-Install', '-AllowUnsignedVerified')
  Check ($r.Code -eq 0) 'install works without the user shortcut'
  $links = @((Get-Shortcuts) -split "`n" | ForEach-Object { ($_ -split '\|')[0] } | Sort-Object)
  Check (($links -join '|') -ieq (@($desktop, $menu | Sort-Object) -join '|')) "BB's installer creates exactly the two shortcuts that the setup checks"
  Set-Shortcut $desktop $portableExe
  $before = Get-Snapshot $portable
  Test-Registered $before
  $r = Invoke-Setup @('-Uninstall')
  Test-Refusal $r 'uninstall' $kaUninstall
  Check ($r.Flat.Contains('category=shortcut-not-suliko)')) 'uninstall names the category shortcut-not-suliko'
  Assert-Unchanged $before (Get-Snapshot $portable) 'after refused uninstall'
  # The way out that the text names.
  $renamed = Join-Path (Split-Path $desktop -Parent) 'my-own.lnk'
  [IO.File]::Move($desktop, $renamed)
  $r = Invoke-Setup @('-Uninstall')
  Check ($r.Code -eq 0 -and -not (Test-Path -LiteralPath $target)) 'uninstall works after the shortcut was renamed'
  Check ((Test-Path -LiteralPath $renamed) -and (Test-Path -LiteralPath $portableExe)) 'the renamed user shortcut and the portable BB are kept'
  Check (Test-Sentinels) 'all user sentinels kept'
} elseif ($Scenario -ceq 'I-untracked-folder') {
  # Suliko's folder without Suliko's record: nothing there is deleted and the text says what the user can do.
  Add-Sentinel $target
  $before = Get-Snapshot ''
  $r = Invoke-Setup @('-Uninstall')
  Check ($r.Code -eq 0 -and $r.Flat.Contains('Untrackedinstalledapppreserved')) 'uninstall preserves the untracked folder'
  Check ($r.Flat.Contains('Whethertokeepitisyourdecision') -and $r.Flat.Contains('მხარდაჭერისარხიჯერარარსებობს')) 'uninstall explains the untracked folder in both languages'
  Assert-Unchanged $before (Get-Snapshot '') 'after uninstall over an untracked folder'
  $r = Invoke-Setup @('-Install', '-AllowUnsignedVerified')
  Check ($r.Code -ne 0 -and $r.Flat.Contains('Installationtargetalreadyexists')) 'install does not overwrite the untracked folder'
  Check ($r.Flat.Contains('noSulikosupportchannelyet') -and $r.Flat.Contains('მხარდაჭერისარხიჯერარარსებობს')) 'the no-overwrite stop has the general text in both languages'
  Check (Test-Sentinels) 'all user sentinels kept'
} else {
  $r = Invoke-Setup (@('-DryRun') + $install[1..($install.Count - 1)])
  Check ($r.Code -eq 0 -and $r.Flat.Contains('SULIKO_PREFLIGHTproblems=0')) 'the check before setup finds no problem'
  Check (-not (Test-Path -LiteralPath $sulikoRoot)) 'the check before setup created nothing'
  $r = Invoke-Setup $install
  Check ($r.Code -eq 0) 'Suliko install without a foreign BB exits 0'
  Check ($r.Flat.Contains('D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS')) 'Suliko install reached its own success line'
  Check (Test-Path -LiteralPath $marker -PathType Leaf) 'Suliko ownership marker present'
  if ($problems.Count) { throw 'D293 precondition failed: Suliko install' }
  $factsBefore = Get-CopyFacts 'after the Suliko install'
  Test-SulikoLinks $true 'after the Suliko install'
  if ($Scenario -ceq 'B-control') {
    # Re-run over Suliko's own copy keeps its previous outcome: a no-overwrite stop, not a D293 refusal.
    $before = Get-Snapshot ''
    $r = Invoke-Setup $install
    Check ($r.Flat.Contains('Installationtargetalreadyexists') -and -not $r.Flat.Contains('D293')) 're-run over own target keeps the previous no-overwrite result'
    Assert-Unchanged $before (Get-Snapshot '') 'after re-run over own target'
    foreach ($round in 1, 2) {
      if ($round -eq 2) {
        # Ordinary metadata changes (backup, administrator, antivirus) are not a new copy of BB.
        Get-CopyFacts 'before the metadata change' | Out-Null
        foreach ($name in 'bb.exe', 'Uninstall bb.exe') {
          $file = Join-Path $target $name
          [IO.File]::SetAttributes($file, 'ReadOnly'); [IO.File]::SetAttributes($file, 'Normal')
          & icacls $file /grant '*S-1-5-32-545:(R)' | Out-Null
          if ($LASTEXITCODE -ne 0) { throw 'icacls failed' }
        }
        Get-CopyFacts 'after the metadata change' | Out-Null
      }
      $r = Invoke-Setup @('-Uninstall')
      Check ($r.Code -eq 0) "uninstall $round exits 0"
      Check (-not (Test-Path -LiteralPath $target) -and -not (Test-Path -LiteralPath $marker)) "uninstall $round removed Suliko's copy and marker"
      Check (-not (Get-BbRegistry) -and -not (Get-Shortcuts)) "uninstall $round left no BB registration or shortcut"
      Test-SulikoLinks $false "after uninstall $round"
      Check (Test-Sentinels) "uninstall $round kept all user sentinels"
      if ($round -eq 1) {
        # Leftovers of a clean uninstall must not be mistaken for a foreign BB.
        $r = Invoke-Setup @('-Install', '-AllowUnsignedVerified')
        Check ($r.Code -eq 0) 'install after a clean uninstall exits 0'
      }
    }
  } elseif ($Scenario -ceq 'J-space-in-path') {
    Check ($target.Contains(' ')) 'precondition: the path has a space'
    Check ((Get-BbRegistry).Contains("InstallLocation=$target")) "BB's installer registered the complete path"
    # A path that was cut at a space would have put BB here.
    $cut = @(for ($i = $target.IndexOf(' '); $i -ge 0; $i = $target.IndexOf(' ', $i + 1)) { $target.Substring(0, $i) })
    Check (-not @($cut | Where-Object { Test-Path -LiteralPath $_ }).Count) 'nothing was written to a path that is cut at a space'
    $r = Invoke-Setup (@('-DryRun') + $install[1..($install.Count - 1)])
    Check ($r.Code -eq 4 -and $r.Flat.Contains('[suliko-installed]')) 'the check names the existing Suliko'
    # What a double click does. Only programs of this installation are looked at and ended.
    $own = { @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith("$target\", [StringComparison]::OrdinalIgnoreCase) }) }
    Start-Process -FilePath $sulikoLinks[0]
    for ($i = 0; $i -lt 90 -and -not (& $own).Count; $i++) { Start-Sleep -Seconds 1 }
    Check ((& $own).Count -gt 0) "the shortcut Suliko IDE starts Suliko's BB"
    for ($i = 0; $i -lt 30 -and (& $own).Count; $i++) { & $own | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 1 }
    Check (-not (& $own).Count) 'BB is closed again'
    Add-Sentinel (Join-Path $sulikoRoot 'UserData')
    $r = Invoke-Setup @('-Uninstall')
    Check ($r.Code -eq 0) 'uninstall exits 0'
    Check (-not (Test-Path -LiteralPath $target) -and -not (Test-Path -LiteralPath $marker) -and -not (Test-Path -LiteralPath (Join-Path $sulikoRoot 'UserSetup'))) 'uninstall removed all of Suliko'
    Check (-not (Get-BbRegistry) -and -not (Get-Shortcuts)) 'uninstall left no BB registration or shortcut'
    Test-SulikoLinks $false 'after the uninstall'
    Check (Test-Sentinels) 'uninstall kept all user sentinels and UserData'
  } elseif ($Scenario -ceq 'F-bb-removed-by-user') {
    Add-Sentinel (Join-Path $sulikoRoot 'UserData')
    # What Windows Settings does: run the registered uninstall command.
    $commands = @(Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' | Where-Object { [string]$_.GetValue('DisplayName') -match '^bb($|\s)' } | ForEach-Object { [string]$_.GetValue('UninstallString') })
    if ($commands.Count -ne 1 -or $commands[0] -notmatch '^"([^"]+)" (/currentuser)$') { throw 'unexpected registered uninstall command' }
    $p = Start-Process -FilePath $Matches[1] -ArgumentList @($Matches[2], '/S') -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw 'registered uninstaller failed' }
    Check (-not (Test-Path -LiteralPath $target) -and -not (Get-BbRegistry)) 'precondition: BB folder and registration gone'
    Check (Test-Path -LiteralPath $marker) 'precondition: Suliko marker left behind'
    $r = Invoke-Setup @('-Uninstall')
    Check ($r.Code -eq 0 -and $r.Flat.Contains('BBwasalreadyremoved')) 'uninstall finishes Suliko cleanup'
    foreach ($name in 'Cache', 'UserSetup', (Split-Path $marker -Leaf)) { Check (-not (Test-Path -LiteralPath (Join-Path $sulikoRoot $name))) "Suliko leftover removed: $name" }
    Check (Test-Sentinels) 'all user sentinels and UserData kept'
    $r = Invoke-Setup $install
    Check ($r.Code -eq 0) 'install works again'
    $r = Invoke-Setup @('-Uninstall')
    Check ($r.Code -eq 0 -and -not (Test-Path -LiteralPath $target)) 'normal uninstall works again'
    Check (Test-Sentinels) 'all user sentinels and UserData still kept'
  } else {
    $ownFolder = $Scenario -ceq 'C-user-installs-later-own-folder'
    $witness = Join-Path $target '.suliko-installed-copy'
    if ($Scenario -ceq 'D-uninstaller-missing') { [IO.File]::Delete((Join-Path $target 'Uninstall bb.exe')) }
    if ($Scenario -ceq 'E-uninstall-string-missing') {
      $keys = @(Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' | Where-Object { [string]$_.GetValue('DisplayName') -match '^bb($|\s)' })
      if ($keys.Count -ne 1) { throw 'expected one BB uninstall key' }
      Remove-ItemProperty -LiteralPath $keys[0].PSPath -Name UninstallString
    }
    $extra = if ($ownFolder) { @("/D=$defaultBb") } else { @() }
    $userBb = Install-UserBb $extra
    Check ($userBb -ieq $(if ($ownFolder) { $defaultBb } else { $target })) "precondition: user BB landed in the expected folder: $userBb"
    Note "witness file survived the user install: $(Test-Path -LiteralPath $witness)"
    Note "Suliko's program folder after the user install: $(Get-Digest $target)"
    $factsAfter = Get-CopyFacts 'after the user install'
    if ($Scenario -cin 'D-uninstaller-missing', 'E-uninstall-string-missing') {
      # Without these the scenario would pass without exercising the file ID / named stream checks.
      Check (Test-Path -LiteralPath $witness) 'precondition: the witness file survived the user install'
      Check ($factsAfter['bb.exe'].Hash -ceq $factsBefore['bb.exe'].Hash) "precondition: same bb.exe bytes, so Suliko's named stream does not alter the program"
    }
    if ($Scenario -ceq 'E-uninstall-string-missing') {
      foreach ($name in 'bb.exe', 'Uninstall bb.exe') {
        Check ($factsAfter[$name].Id -ceq $factsBefore[$name].Id) "precondition: overwritten in place, file ID kept: $name"
        Check ($factsBefore[$name].Marked -and -not $factsAfter[$name].Marked) "the overwrite removed Suliko's named stream: $name"
      }
    }
    Add-Sentinel $userBb
    $before = Get-Snapshot $userBb
    Test-Registered $before
    if ($ownFolder) {
      # BB's installer removed Suliko's copy itself. Suliko may clean up its own leftovers, and only those.
      Check (-not (Test-Path -LiteralPath $target)) "precondition: BB's installer removed Suliko's BB folder"
      Add-Sentinel (Join-Path $sulikoRoot 'UserData')
      $r = Invoke-Setup @('-Uninstall')
      Check ($r.Code -eq 0 -and $r.Flat.Contains('BBwasalreadyremoved')) "uninstall finishes Suliko's own cleanup"
      $after = Get-Snapshot $userBb
      foreach ($k in 'user BB folder', 'BB registry values', 'BB shortcuts') { Check ($before[$k] -ceq $after[$k]) "after the cleanup unchanged: $k" }
      Check (Test-Sentinels) 'after the cleanup unchanged: all user sentinels and UserData'
      Check (Test-Path -LiteralPath (Join-Path $userBb 'bb.exe') -PathType Leaf) 'user BB still installed'
      foreach ($name in 'Cache', 'UserSetup', (Split-Path $marker -Leaf)) { Check (-not (Test-Path -LiteralPath (Join-Path $sulikoRoot $name))) "Suliko leftover removed: $name" }
      if ($problems.Count) { throw "D293 native gate failed: $($problems.Count) check(s)" }
      Note 'RESULT=PASS'
      exit 0
    }
    # Without /D= the installer reuses Suliko's folder with an identical registration (RED run 51287510801).
    $expected = 'copy-replaced'
    $r = Invoke-Setup @('-Uninstall')
    Test-Refusal $r 'uninstall' $kaUninstall
    Check ($r.Flat.Contains("category=$expected)")) "uninstall names the category $expected"
    Assert-Unchanged $before (Get-Snapshot $userBb) 'after refused uninstall'
    Check (Test-Path -LiteralPath (Join-Path $userBb 'bb.exe') -PathType Leaf) 'user BB still installed'
    if ($Scenario -ceq 'E-uninstall-string-missing') {
      # The way out that the text names: the user, not Suliko, removes this BB as Windows Settings does.
      $sentinels.Remove((Join-Path $userBb 'd293-sentinel.txt'))
      $p = Start-Process -FilePath (Join-Path $target 'Uninstall bb.exe') -ArgumentList @('/currentuser', '/S') -Wait -PassThru
      Check ($p.ExitCode -eq 0 -and -not (Test-Path -LiteralPath $target)) 'the user removed this BB'
      $r = Invoke-Setup @('-Uninstall')
      Check ($r.Code -eq 0 -and $r.Flat.Contains('BBwasalreadyremoved')) "uninstall then finishes Suliko's own cleanup"
      Check (Test-Sentinels) 'all other user sentinels kept'
    }
  }
}
if ($problems.Count) { throw "D293 native gate failed: $($problems.Count) check(s)" }
Note 'RESULT=PASS'
exit 0
