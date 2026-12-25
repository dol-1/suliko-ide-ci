# D293 synthetic registry fixtures for scripts/suliko-setup.ps1. Public hosted Windows CI ONLY.
# No real BB, no download, no installer launch: an unowned cache marker stops -Install right
# after the D293 check, and the synthetic uninstaller is a text file.
# Native proof with the real official installer: d293-windows-existing-bb-native.test.ps1.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:GITHUB_REPOSITORY -cne 'dol-1/suliko-ide-ci' -or $env:RUNNER_OS -cne 'Windows') { throw 'D293 test is public Windows CI only' }
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$setupReal = Join-Path $PSScriptRoot 'suliko-setup.ps1'
$appId = '2d84d6a4-3903-54d3-a782-c944fbc4ea95'
$sha = '201b38136c30f37d17ee5fea88c7a91dde64e00ca4e583dfd5b3650e65c6aa2f'
$softKey = "Software\$appId"
$uninstKey = "Software\Microsoft\Windows\CurrentVersion\Uninstall\$appId"
$views = @(@('CurrentUser','Registry64'), @('LocalMachine','Registry64'), @('LocalMachine','Registry32'))
$desktopLink = Join-Path ([Environment]::GetFolderPath('Desktop')) 'bb.lnk'
$menuLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'bb.lnk'
foreach ($link in $desktopLink, $menuLink) { if (-not [IO.Path]::IsPathRooted($link) -or (Test-Path -LiteralPath $link)) { throw 'D293 runner not clean: BB shortcut folder missing or bb.lnk present' } }
function Open-Base([string]$hive, [string]$view) { [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, $view) }
function Clear-Fake {
  foreach ($link in $desktopLink, $menuLink) { [IO.File]::Delete($link) }
  foreach ($v in $views) { $b = Open-Base $v[0] $v[1]; foreach ($k in @($softKey, $uninstKey)) { $b.DeleteSubKeyTree($k, $false) }; $b.Dispose() }
}
function Set-Fake([string]$hive, [string]$view, [string]$location, [string]$uninstall) {
  $b = Open-Base $hive $view
  if ($location) { $k = $b.CreateSubKey($softKey); $k.SetValue('InstallLocation', $location); $k.Dispose() }
  if ($uninstall) { $k = $b.CreateSubKey($uninstKey); $k.SetValue('DisplayName', 'bb 0.49.0'); $k.SetValue('UninstallString', $uninstall); $k.Dispose() }
  $b.Dispose()
}
function Set-FakeValue([string]$name, $value, [string]$kind = 'String') {
  $b = Open-Base 'CurrentUser' 'Registry64'; $k = $b.CreateSubKey($uninstKey); $k.SetValue($name, $value, $kind); $k.Dispose(); $b.Dispose()
}
function Get-State([string]$dir) {
  $lines = [Collections.Generic.List[string]]::new()
  foreach ($v in $views) {
    $b = Open-Base $v[0] $v[1]
    foreach ($name in @($softKey, $uninstKey)) {
      $k = $b.OpenSubKey($name)
      if ($null -eq $k) { continue }
      $lines.Add("$($v -join '/')|$name")
      foreach ($n in @($k.GetValueNames() | Sort-Object)) { $lines.Add("$($v -join '/')|$name|$n=$($k.GetValue($n))") }
      $k.Dispose()
    }
    $b.Dispose()
  }
  foreach ($i in @(Get-ChildItem -LiteralPath $dir -Recurse -Force | Sort-Object FullName)) {
    $digest = if ($i.PSIsContainer) { 'dir' } else { (Get-FileHash -LiteralPath $i.FullName -Algorithm SHA256).Hash }
    $lines.Add("$($i.FullName)|$digest")
  }
  foreach ($link in $desktopLink, $menuLink) { if (Test-Path -LiteralPath $link) { $lines.Add("$link|$((Get-FileHash -LiteralPath $link -Algorithm SHA256).Hash)") } }
  return ($lines -join "`n")
}
function Set-Link([string]$link, [string]$opens) {
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
  $shortcut.TargetPath = $opens
  $shortcut.Save()
}
foreach ($v in $views) {
  $b = Open-Base $v[0] $v[1]
  foreach ($k in @($softKey, $uninstKey)) { if ($null -ne $b.OpenSubKey($k)) { throw 'D293 runner not clean: BB already registered' } }
  $b.Dispose()
}
$originalLocal = $env:LOCALAPPDATA
$originalPath = $env:PATH
# Independent of the product code: fsutil prints the same 64-bit NTFS file ID in 128-bit form.
function Get-Id([string]$file) {
  $text = (& fsutil file queryFileID $file) -join ' '
  if ($LASTEXITCODE -ne 0 -or $text -notmatch '0x[0-9a-fA-F]{16}([0-9a-fA-F]{16})') { throw 'D293 fixture file ID unavailable' }
  return $Matches[1].ToLowerInvariant()
}
$failed = [Collections.Generic.List[string]]::new()
$index = 0
function Test-Case([string]$name, [string]$mode, [string]$marker, [scriptblock]$register, [string]$expect, [string]$setup = $setupReal) {
  # $expect: a D293 category token = refusal; 'pass:<text>' = D293 lets it through and <text> follows;
  # 'd273:<text>' = refusal with the D273 text, <text> and no change; 'done:<text>' = exit 0 with <text>. $expect 'late:<category>' = refusal by the second check only:
  # a fake node, called between the two checks, removes the plugin setup and registers the user's own BB.
  # 'atcheck:<category>' = refusal by the check right before the plugin cleanup: the fake node registers a
  # BB inside the plugin setup while it is asked whether that setup may be removed.
  # 'mutant-late:<text>' = the same fixture with a mutated script that must get as far as <text>.
  $script:index++
  $local = Join-Path $env:RUNNER_TEMP "d293-unit-$($script:index)"
  $root = Join-Path $local 'SulikoIDE'
  $target = Join-Path $root 'InstalledBB'
  $userBb = Join-Path $local 'Programs\bb'
  New-Item -ItemType Directory -Path $userBb, (Join-Path $root 'Cache') -Force | Out-Null
  [IO.File]::WriteAllText((Join-Path $userBb 'bb.exe'), 'synthetic user bb')
  [IO.File]::WriteAllText((Join-Path $userBb 'Uninstall bb.exe'), 'synthetic user uninstaller')
  # Must survive: proves that a refusal comes before the plugin-setup cleanup. Left out where
  # the uninstall must go on, because that cleanup needs Node and a real plugin setup.
  if (-not ($expect -match '^(pass|done):' -and $mode -ceq 'Uninstall')) {
    New-Item -ItemType Directory -Path (Join-Path $root 'UserSetup') | Out-Null
    [IO.File]::WriteAllText((Join-Path $root 'UserSetup\sentinel.txt'), 'synthetic sentinel')
  }
  if ($mode -ceq 'Install') { [IO.File]::WriteAllText((Join-Path $root 'Cache\.suliko-managed-bb-0.49.0-x64.exe.sha256'), 'not a Suliko record') }
  # owned = marker + witness; owned-replaced / owned-forged = witness missing / different;
  # owned-recreated = witness intact, uninstaller deleted and written again with the same bytes;
  # owned-swapped = the same bytes put there by Windows' ReplaceFile: named stream kept, file ID new;
  # owned-updated = uninstaller replaced by one with other bytes, as a BB update does;
  # owned-overwritten = the same, but written again in place: file ID kept, named stream lost;
  # owned-touched = only attributes and permissions of both programs changed: still Suliko's copy;
  # owned-other-stream = named stream of one program holds another value;
  # owned-gone = marker only, program folder removed.
  # rc1 = the exact record of v0.1.0-rc.1 with its program folder; rc1-gone = the folder removed;
  # rc1-gone-hash / rc1-gone-tail / rc1-gone-newline = that record altered by one character.
  if ($marker.StartsWith('rc1')) {
    $line = "SULIKO-IDE-USER-NSIS-v1 bb-0.49.0-x64.exe $sha"
    if ($marker -ceq 'rc1-gone-hash') { $line = $line.Substring(0, $line.Length - 1) + 'e' }
    if ($marker -ceq 'rc1-gone-tail') { $line += ' ' }
    [IO.File]::WriteAllText((Join-Path $root '.suliko-installed-bb-0.49.0-x64.sha256'), $line + $(if ($marker -ceq 'rc1-gone-newline') { "`n" } else { "`r`n" }))
    if ($marker -ceq 'rc1') {
      New-Item -ItemType Directory -Path $target | Out-Null
      foreach ($file in 'bb.exe', 'Uninstall bb.exe') { [IO.File]::WriteAllText((Join-Path $target $file), 'synthetic rc.1 file') }
    }
  }
  if ($marker.StartsWith('owned')) {
    New-Item -ItemType Directory -Path $target | Out-Null
    [IO.File]::WriteAllText((Join-Path $target 'bb.exe'), 'synthetic suliko bb')
    $u = Join-Path $target 'Uninstall bb.exe'
    [IO.File]::WriteAllText($u, 'synthetic suliko uninstaller')
    $h = (Get-FileHash -LiteralPath $u -Algorithm SHA256).Hash.ToLowerInvariant()
    $record = "SULIKO-IDE-USER-NSIS-v2 bb-0.49.0-x64.exe $sha uninstaller-sha256=$h`n"
    [IO.File]::WriteAllText((Join-Path $root '.suliko-installed-bb-0.49.0-x64.sha256'), $record)
    $witness = Join-Path $target '.suliko-installed-copy'
    if ($marker -cin 'owned', 'owned-recreated', 'owned-swapped', 'owned-updated', 'owned-overwritten', 'owned-touched', 'owned-other-stream') {
      $copy = [guid]::NewGuid().ToString('n')
      foreach ($file in (Join-Path $target 'bb.exe'), $u) { [IO.File]::WriteAllText("${file}:suliko-installed-copy", $copy) }
      [IO.File]::WriteAllText($witness, "$($record.TrimEnd()) bb=$(Get-Id (Join-Path $target 'bb.exe')) uninstaller=$(Get-Id $u) copy=$copy`n")
    }
    if ($marker -ceq 'owned-overwritten') {
      $id = Get-Id $u
      [IO.File]::WriteAllText($u, 'synthetic suliko uninstaller')
      if ((Get-Id $u) -cne $id) { throw 'D293 fixture: overwrite in place changed the file ID' }
    }
    if ($marker -ceq 'owned-touched') {
      foreach ($file in (Join-Path $target 'bb.exe'), $u) {
        [IO.File]::SetAttributes($file, 'ReadOnly'); [IO.File]::SetAttributes($file, 'Normal')
        & icacls $file /grant '*S-1-5-32-545:(R)' | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'D293 fixture: icacls failed' }
      }
    }
    if ($marker -ceq 'owned-other-stream') { [IO.File]::WriteAllText("$(Join-Path $target 'bb.exe'):suliko-installed-copy", [guid]::NewGuid().ToString('n')) }
    if ($marker -ceq 'owned-recreated') { [IO.File]::Delete($u); [IO.File]::WriteAllText($u, 'synthetic suliko uninstaller') }
    if ($marker -ceq 'owned-swapped') {
      $id = Get-Id $u
      $new = Join-Path $local 'replacement.exe'
      [IO.File]::WriteAllText($new, 'synthetic suliko uninstaller')
      [IO.File]::Replace($new, $u, [NullString]::Value)
      # Without these two facts the case would not exercise the file ID comparison alone.
      if ([IO.File]::ReadAllText("${u}:suliko-installed-copy") -cne $copy) { throw 'D293 fixture: ReplaceFile did not keep the named stream' }
      if ((Get-Id $u) -ceq $id) { throw 'D293 fixture: ReplaceFile kept the file ID' }
    }
    if ($marker -ceq 'owned-updated') { [IO.File]::Delete($u); [IO.File]::WriteAllText($u, 'synthetic uninstaller of a newer bb') }
    if ($marker -ceq 'owned-gone') { Remove-Item -LiteralPath $target -Recurse -Force }
    if ($marker -ceq 'owned-forged') { [IO.File]::WriteAllText($witness, 'not a Suliko record') }
  }
  try {
    & $register $target $userBb
    $before = Get-State $local; $userBefore = Get-State $userBb
    $env:LOCALAPPDATA = $local
    if ($expect -match '^(late|mutant-late|atcheck):') {
      $fake = Join-Path $local 'fake-node'
      New-Item -ItemType Directory -Path $fake | Out-Null
      @('@echo off', 'if "%~1"=="--version" (echo v22.19.0& exit /b 0)',
        $(if ($expect.StartsWith('atcheck:')) { "reg add `"HKCU\$softKey`" /v InstallLocation /d `"$(Join-Path $root 'UserSetup\cli\bb')`" /f >nul" } else { 'rem' }),
        'if not "%~2"=="--uninstall" exit /b 0', "rmdir /s /q `"$(Join-Path $root 'UserSetup')`"",
        "reg add `"HKCU\$softKey`" /v InstallLocation /d `"$userBb`" /f >nul", 'exit /b %errorlevel%') | Set-Content -LiteralPath (Join-Path $fake 'node.cmd') -Encoding ascii
      $env:PATH = "$fake;$originalPath"
    }
    # Typed: an untyped one-element result unwraps to a string, which splats as characters.
    [string[]]$arguments = if ($mode -ceq 'Install') { @('-Install', '-AllowUnsignedVerified') } else { @('-Uninstall') }
    $text = & pwsh -NoProfile -NonInteractive -File $setup @arguments 2>&1 | Out-String
    $code = $LASTEXITCODE
    $env:LOCALAPPDATA = $originalLocal; $env:PATH = $originalPath
    # Error rendering may wrap lines and add a gutter; compare without whitespace and bars.
    $flat = $text -replace '[\s|]', ''
    $problems = @()
    if (($code -eq 0) -ne $expect.StartsWith('done:')) { $problems += "exit-$code" }
    if ($expect.StartsWith('done:')) {
      if (-not $flat.Contains(($expect.Substring(5) -replace '\s', ''))) { $problems += 'expected-text-missing' }
      if (Test-Path -LiteralPath (Join-Path $root '.suliko-installed-bb-0.49.0-x64.sha256')) { $problems += 'marker-left' }
      # The user's BB files, every BB registration and both shortcuts.
      if ((Get-State $userBb) -cne $userBefore) { $problems += 'user-bb-touched' }
    } elseif ($expect.StartsWith('d273:')) {
      if (-not $flat.Contains('D273uninstallrefused:') -or -not $flat.Contains(('D273 დეინსტალაციაზე უარი:' -replace '\s', ''))) { $problems += 'no-d273-text' }
      if (-not $flat.Contains(($expect.Substring(5) -replace '\s', ''))) { $problems += 'expected-text-missing' }
    } elseif ($expect -match '^(pass|mutant-late):') {
      if ($flat.Contains('D293')) { $problems += 'unexpected-d293-refusal' }
      # A mutant that does not parse would also not refuse; that proves nothing.
      if ($flat.Contains('ParserError')) { $problems += 'script-does-not-run' }
      if (-not $flat.Contains(($expect -creplace '^(pass|mutant-late):', '' -replace '\s', ''))) { $problems += 'expected-next-step-not-reached' }
    } else {
      $word = $mode.ToLowerInvariant()
      if (-not $flat.Contains("D293${word}refused:")) { $problems += 'no-english-text' }
      $ka = if ($mode -ceq 'Install') { 'D293 ინსტალაციაზე უარი:' } else { 'D293 დეინსტალაციაზე უარი:' }
      if (-not $flat.Contains(($ka -replace '\s', ''))) { $problems += 'no-georgian-text' }
      if (-not $flat.Contains('noSulikosupportchannelyet') -or -not $flat.Contains('მხარდაჭერისარხიჯერარარსებობს') -or $flat.Contains('contactSuliko')) { $problems += 'support-status-wrong' }
      if (-not $flat.Contains("category=$($expect -replace '^(late|atcheck):', ''))")) { $problems += 'wrong-category' }
      if ($expect.StartsWith('late:') -and -not $flat.Contains('pluginsetup(UserSetup)wasalreadyremovedinthisrun.Nothingelsewasdeleted')) { $problems += 'not-the-second-check' }
      # One closing text only: neither D273 text nor the generic support text may follow.
      if ($flat.Contains('D273uninstall') -or $flat.Contains('Sulikosetupstopped.')) { $problems += 'second-closing-text' }
    }
    $mayTouchSetup = $expect -match '^(pass|done|late|mutant-late|atcheck):' -and $mode -ceq 'Uninstall'
    if ($expect.StartsWith('atcheck:')) {
      if (-not (Test-Path -LiteralPath (Join-Path $root 'UserSetup\sentinel.txt'))) { $problems += 'plugin-setup-removed' }
      if (-not $flat.Contains('Nothingwasdeleted')) { $problems += 'wrong-extent' }
    }
    $after = Get-State $local
    if (-not $mayTouchSetup -and $after -cne $before) {
      $problems += 'state-changed'
      # Name what changed, without the values.
      Compare-Object ($before -split "`n") ($after -split "`n") -CaseSensitive | ForEach-Object {
        Write-Output "D293_UNIT $name changed $($_.SideIndicator) $(($_.InputObject -replace '[|=][^|=]*$', '').Replace($local, '<fixture>').Replace($env:USERPROFILE, '%USERPROFILE%'))" }
    }
    if ($expect.StartsWith('late:') -and -not (Test-Path -LiteralPath (Join-Path $target 'bb.exe'))) { $problems += 'program-removed' }
    if ($problems.Count) { $failed.Add($name); Write-Output "D293_UNIT $name FAIL $($problems -join ',')" }
    else { Write-Output "D293_UNIT $name PASS" }
  } finally { $env:LOCALAPPDATA = $originalLocal; $env:PATH = $originalPath; Clear-Fake }
}
# Measurement only, decides nothing: does the shell itself alter an unreadable shortcut that it opens by path?
# (Run 51399073578: install-unreadable-shortcut was refused, but the fixture state had changed.)
Add-Type -Namespace D293Fixture -Name Shell -UsingNamespace 'System.Runtime.InteropServices.ComTypes' -MemberDefinition @'
[ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
public static void Open(string path) { object link = new ShellLink(); try { ((IPersistFile)link).Load(path, 0); } finally { Marshal.FinalReleaseComObject(link); } }
'@
[IO.File]::WriteAllText($desktopLink, 'not a shortcut')
$opened = try { [D293Fixture.Shell]::Open($desktopLink); 'accepted' } catch { 'rejected' }
$left = if (-not (Test-Path -LiteralPath $desktopLink)) { 'removed' } elseif ([IO.File]::ReadAllText($desktopLink) -ceq 'not a shortcut') { 'unchanged' } else { 'changed' }
Write-Output "D293_UNIT measurement: unreadable shortcut opened by path: $opened, file $left"
Clear-Fake
$noReg = { param($t, $u) }
$user = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' $u "`"$u\Uninstall bb.exe`" /currentuser" }
$own = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' $t "`"$t\Uninstall bb.exe`" /currentuser" }
$machine64 = { param($t, $u) Set-Fake 'LocalMachine' 'Registry64' $u "`"$u\Uninstall bb.exe`" /allusers" }
$machine32 = { param($t, $u) Set-Fake 'LocalMachine' 'Registry32' $u "`"$u\Uninstall bb.exe`" /allusers" }
$ownPlusMachine = { param($t, $u) & $own $t $u; & $machine64 $t $u }
$sibling = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' "$t-mine" "`"$t-mine\Uninstall bb.exe`" /currentuser" }
$onlyLocation = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' $u '' }
$onlyUninstall = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' '' "`"$u\Uninstall bb.exe`" /currentuser" }
$ownOnlyLocation = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' $t '' }
$splitUninstall = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' $t "`"$u\Uninstall bb.exe`" /currentuser" }
$splitLocation = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' $u "`"$t\Uninstall bb.exe`" /currentuser" }
$emptyKeys = { param($t, $u) $b = Open-Base 'CurrentUser' 'Registry64'; $b.CreateSubKey($softKey).Dispose(); $b.CreateSubKey($uninstKey).Dispose(); $b.Dispose() }
$userDesktopLink = { param($t, $u) Set-Link $desktopLink "$u\bb.exe" }
$userMenuLink = { param($t, $u) Set-Link $menuLink "$u\bb.exe" }
$brokenLink = { param($t, $u) [IO.File]::WriteAllText($desktopLink, 'not a shortcut') }
$ownStaleLinks = { param($t, $u) Set-Link $desktopLink "$t\bb.exe"; Set-Link $menuLink "$t\bb.exe" }
$ownWithLinks = { param($t, $u) & $own $t $u; & $ownStaleLinks $t $u }
$ownUserLink = { param($t, $u) & $ownWithLinks $t $u; Set-Link $desktopLink "$u\bb.exe" }
$next = 'pass:Unowned cache asset refused'

Test-Case 'install-no-registration' 'Install' 'none' $noReg $next
Test-Case 'install-empty-leftover-keys' 'Install' 'none' $emptyKeys $next
Test-Case 'install-own-target-valid-marker' 'Install' 'owned' $own $next
Test-Case 'install-user-bb' 'Install' 'none' $user 'registered-elsewhere'
Test-Case 'install-user-bb-despite-marker' 'Install' 'owned' $user 'registered-elsewhere'
Test-Case 'install-only-location' 'Install' 'none' $onlyLocation 'registered-elsewhere'
Test-Case 'install-only-uninstall-string' 'Install' 'none' $onlyUninstall 'registered-elsewhere'
Test-Case 'install-all-users-64' 'Install' 'none' $machine64 'registered-elsewhere'
Test-Case 'install-all-users-32' 'Install' 'none' $machine32 'registered-elsewhere'
Test-Case 'install-own-plus-all-users' 'Install' 'owned' $ownPlusMachine 'registered-elsewhere'
Test-Case 'install-sibling-prefix-path' 'Install' 'owned' $sibling 'registered-elsewhere'
Test-Case 'install-own-target-no-marker' 'Install' 'none' $own 'ownership-record-missing'
Test-Case 'install-own-target-incomplete' 'Install' 'owned' $ownOnlyLocation 'registration-incomplete'
Test-Case 'install-user-desktop-shortcut' 'Install' 'none' $userDesktopLink 'shortcut-not-suliko'
Test-Case 'install-user-menu-shortcut' 'Install' 'none' $userMenuLink 'shortcut-not-suliko'
Test-Case 'install-unreadable-shortcut' 'Install' 'none' $brokenLink 'shortcut-not-suliko'
Test-Case 'install-own-stale-shortcuts' 'Install' 'none' $ownStaleLinks $next
# A stop without a D293 text of its own still says that no support channel exists.
Test-Case 'install-other-stop-general-text' 'Install' 'none' $noReg 'pass:There is no Suliko support channel yet.'
# A shortcut whose lookup fails for another reason than "not there" (here: access denied) is not "no shortcut".
$source = [IO.File]::ReadAllText($setupReal)
$line = 'function Assert-ManagedInstallPath {'
if ([regex]::Matches($source, [regex]::Escape($line)).Count -ne 1) { throw 'D293 insertion point not found exactly once' }
$denied = Join-Path $env:RUNNER_TEMP 'd293-shortcut-denied.ps1'
[IO.File]::WriteAllText($denied, $source.Replace($line, @'
function Get-Item {
  [CmdletBinding()] param([string]$LiteralPath, [switch]$Force)
  if ($LiteralPath.EndsWith('bb.lnk')) { Write-Error -Exception ([UnauthorizedAccessException]::new('synthetic')); return }
  Microsoft.PowerShell.Management\Get-Item @PSBoundParameters
}

'@ + $line))
Test-Case 'install-shortcut-lookup-denied' 'Install' 'none' $noReg 'shortcut-not-suliko' $denied
Test-Case 'uninstall-shortcut-lookup-denied' 'Uninstall' 'owned' $own 'shortcut-not-suliko' $denied
Test-Case 'uninstall-own-target' 'Uninstall' 'owned' $own 'pass:Start-Process'
Test-Case 'uninstall-copy-replaced' 'Uninstall' 'owned-replaced' $own 'copy-replaced'
Test-Case 'uninstall-copy-forged' 'Uninstall' 'owned-forged' $own 'copy-replaced'
Test-Case 'uninstall-uninstaller-recreated' 'Uninstall' 'owned-recreated' $own 'copy-replaced'
Test-Case 'uninstall-uninstaller-swapped' 'Uninstall' 'owned-swapped' $own 'copy-replaced'
Test-Case 'uninstall-uninstaller-updated' 'Uninstall' 'owned-updated' $own 'd273:If it is ever removed through Windows Settings'
Test-Case 'uninstall-uninstaller-overwritten' 'Uninstall' 'owned-overwritten' $own 'copy-replaced'
Test-Case 'uninstall-other-stream-value' 'Uninstall' 'owned-other-stream' $own 'copy-replaced'
Test-Case 'uninstall-metadata-touched' 'Uninstall' 'owned-touched' $own 'pass:Start-Process'
Test-Case 'uninstall-own-shortcuts' 'Uninstall' 'owned' $ownWithLinks 'pass:Start-Process'
Test-Case 'uninstall-user-shortcut' 'Uninstall' 'owned' $ownUserLink 'shortcut-not-suliko'
Test-Case 'uninstall-no-registration' 'Uninstall' 'owned' $noReg 'registration-missing'
Test-Case 'uninstall-bb-already-gone' 'Uninstall' 'owned-gone' $noReg 'done:BB was already removed'
# Suliko's BB folder is gone and the user has an own BB: only Suliko's own leftovers go.
Test-Case 'uninstall-gone-but-user-bb-registered' 'Uninstall' 'owned-gone' $user 'done:BB was already removed'
Test-Case 'uninstall-gone-but-all-users-bb-registered' 'Uninstall' 'owned-gone' $machine64 'done:BB was already removed'
Test-Case 'uninstall-folder-deleted-by-hand' 'Uninstall' 'owned-gone' $own 'program-folder-missing'
Test-Case 'uninstall-folder-deleted-incomplete' 'Uninstall' 'owned-gone' $ownOnlyLocation 'program-folder-missing'
# S-01: a BB registered inside another Suliko folder, or at a place that cannot be determined, is
# never at risk from the plugin cleanup. Every refusal leaves the whole file tree unchanged.
$nested = { param($t, $u) $n = Join-Path (Split-Path $t -Parent) 'UserSetup\cli\bb'; New-Item -ItemType Directory -Path $n -Force | Out-Null; [IO.File]::WriteAllText((Join-Path $n 'bb.exe'), 'synthetic nested bb'); Set-Fake 'CurrentUser' 'Registry64' $n "`"$n\Uninstall bb.exe`" /currentuser" }
$nestedMachine = { param($t, $u) & $user $t $u; $n = "$(Split-Path $t -Parent)\UserSetup\cli\bb"; Set-Fake 'LocalMachine' 'Registry32' $n "`"$n\Uninstall bb.exe`" /allusers" }
$lookAlike = { param($t, $u) $n = "$(Split-Path $t -Parent)2\bb"; Set-Fake 'CurrentUser' 'Registry64' $n "`"$n\Uninstall bb.exe`" /currentuser" }
$places = [ordered]@{
  'root-itself' = { param($t, $u) $n = Split-Path $t -Parent; Set-Fake 'CurrentUser' 'Registry64' $n "`"$n\Uninstall bb.exe`" /currentuser" }
  'upper-case' = { param($t, $u) $n = "$(Split-Path $t -Parent)\UserSetup\cli\bb".ToUpperInvariant(); Set-Fake 'CurrentUser' 'Registry64' $n "`"$n\Uninstall bb.exe`" /currentuser" }
  'long-prefix' = { param($t, $u) $n = "\\?\$(Split-Path $t -Parent)\UserSetup\cli\bb"; Set-Fake 'CurrentUser' 'Registry64' $n "`"$n\Uninstall bb.exe`" /currentuser" }
  'forward-slashes' = { param($t, $u) $n = "$(Split-Path $t -Parent)\UserSetup\cli\bb".Replace('\', '/'); Set-Fake 'CurrentUser' 'Registry64' $n "`"$n/Uninstall bb.exe`" /currentuser" }
  'dot-dot' = { param($t, $u) $n = "$u\..\..\SulikoIDE\UserSetup\cli\bb"; Set-Fake 'CurrentUser' 'Registry64' $n "`"$n\Uninstall bb.exe`" /currentuser" }
  'trailing-dot' = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' "$u." "`"$u\Uninstall bb.exe`" /currentuser" }
  'missing-short-name' = { param($t, $u) $n = "$u\MISSIN~1\bb"; Set-Fake 'CurrentUser' 'Registry64' $n "`"$n\Uninstall bb.exe`" /currentuser" }
  'relative' = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' 'Programs\bb' "`"$u\Uninstall bb.exe`" /currentuser" }
  'network' = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' '\\localhost\c$\bb' "`"$u\Uninstall bb.exe`" /currentuser" }
  'unquoted-command' = { param($t, $u) Set-Fake 'CurrentUser' 'Registry64' $u "$u\Uninstall bb.exe /currentuser" }
  'nested-icon-only' = { param($t, $u) & $user $t $u; Set-FakeValue 'DisplayIcon' "$(Split-Path $t -Parent)\UserSetup\cli\bb\bb.exe,0" }
  'variable' = { param($t, $u) & $user $t $u; Set-FakeValue 'QuietUninstallString' '"%LOCALAPPDATA%\bb\Uninstall bb.exe" /S' 'ExpandString' }
  'not-a-string' = { param($t, $u) & $user $t $u; Set-FakeValue 'DisplayIcon' 1 'DWord' }
}
foreach ($record in 'owned-gone', 'rc1-gone') {
  Test-Case "uninstall-nested-bb-$record" 'Uninstall' $record $nested 'bb-inside-suliko'
  Test-Case "uninstall-second-registration-nested-$record" 'Uninstall' $record $nestedMachine 'bb-inside-suliko'
  Test-Case "uninstall-look-alike-sibling-$record" 'Uninstall' $record $lookAlike 'done:BB was already removed'
}
Test-Case 'uninstall-nested-bb-no-record' 'Uninstall' 'none' $nested 'bb-inside-suliko'
foreach ($place in $places.Keys) { Test-Case "uninstall-place-$place" 'Uninstall' 'owned-gone' $places[$place] 'bb-inside-suliko' }
# Links and 8.3 names of folders that exist: the place that Windows really uses counts.
$linked = { param($t, $u) $s = Join-Path (Split-Path $t -Parent) 'UserSetup'; $link = "$u\link"; New-Item -ItemType Junction -Path $link -Target $s | Out-Null; Set-Fake 'CurrentUser' 'Registry64' "$link\cli\bb" "`"$link\cli\bb\Uninstall bb.exe`" /currentuser" }
Test-Case 'uninstall-place-junction' 'Uninstall' 'owned-gone' $linked 'bb-inside-suliko'
$shortName = { param($t, $u)
  $root = Split-Path $t -Parent
  $short = (New-Object -ComObject Scripting.FileSystemObject).GetFolder($root).ShortPath
  # Not every drive makes 8.3 names; the missing one above is refused in any case.
  Write-Host "D293_UNIT measurement: 8.3 name available: $($short -match '~')"
  Set-Fake 'CurrentUser' 'Registry64' "$short\UserSetup\cli\bb" "`"$short\UserSetup\cli\bb\Uninstall bb.exe`" /currentuser" }
Test-Case 'uninstall-place-short-name' 'Uninstall' 'owned-gone' $shortName 'bb-inside-suliko'
Test-Case 'uninstall-nested-bb-between-checks' 'Uninstall' 'owned-gone' $user 'atcheck:bb-inside-suliko'
# v0.1.0-rc.1 record: accepted only byte for byte and only when BB is already gone.
Test-Case 'uninstall-rc1-bb-gone' 'Uninstall' 'rc1-gone' $noReg 'done:BB was already removed'
Test-Case 'uninstall-rc1-gone-user-bb-registered' 'Uninstall' 'rc1-gone' $user 'done:BB was already removed'
Test-Case 'uninstall-rc1-bb-present' 'Uninstall' 'rc1' $own 'd273:Invalid installed-app ownership marker'
Test-Case 'uninstall-rc1-bb-present-names-way-out' 'Uninstall' 'rc1' $own 'd273:If it is ever removed through Windows Settings'
Test-Case 'uninstall-rc1-unregistered-folder' 'Uninstall' 'rc1' $noReg 'd273:Invalid installed-app ownership marker'
Test-Case 'uninstall-rc1-folder-deleted-by-hand' 'Uninstall' 'rc1-gone' $own 'd273:Suliko does not remove a BB that rc.1 installed'
foreach ($altered in 'hash', 'tail', 'newline') { Test-Case "uninstall-rc1-altered-$altered" 'Uninstall' "rc1-gone-$altered" $noReg 'd273:Invalid installed-app ownership marker' }
Test-Case 'install-rc1-bb-present' 'Install' 'rc1' $own 'ownership-record-missing'
Test-Case 'uninstall-user-bb-between-checks' 'Uninstall' 'owned' $own 'late:registered-elsewhere'
# Mutations: each must get exactly as far as starting BB's uninstaller, not just fail somehow.
$line = "if (`$blocker -cne 'none') { Deny-D293Uninstall `$blocker (`$setupPresent -and -not (Test-Path -LiteralPath `$d165root)) }"
if ([regex]::Matches($source, [regex]::Escape($line)).Count -ne 1) { throw 'D293 second uninstall check not found exactly once' }
$mutant = Join-Path $env:RUNNER_TEMP 'd293-mutant-uninstall.ps1'
[IO.File]::WriteAllText($mutant, $source.Replace($line, ''))
Test-Case 'mutant-without-second-uninstall-check' 'Uninstall' 'owned' $own 'mutant-late:Start-Process' $mutant
# Mutation: without the named-stream check an overwritten copy must reach BB's uninstaller.
$line = "if ((Get-CopyStream (Join-Path `$installTarget `$name)) -cne `$value) { return 'copy-replaced' }"
if ([regex]::Matches($source, [regex]::Escape($line)).Count -ne 1) { throw 'D293 named-stream check not found exactly once' }
$mutant = Join-Path $env:RUNNER_TEMP 'd293-mutant-stream.ps1'
[IO.File]::WriteAllText($mutant, $source.Replace($line, ''))
Test-Case 'mutant-without-stream-check' 'Uninstall' 'owned-overwritten' $own 'pass:Start-Process' $mutant
# Mutation: without the file ID comparison the swapped copy must reach BB's uninstaller.
$line = "if (`$witness -cne (Get-WitnessRecord ([IO.File]::ReadAllText(`$installedMarker).TrimEnd()) `$value)) { return 'copy-replaced' }"
if ([regex]::Matches($source, [regex]::Escape($line)).Count -ne 1) { throw 'D293 witness comparison not found exactly once' }
$noIds = $line.Replace('if ($witness -cne (Get-WitnessRecord', 'if (($witness -creplace $ids) -cne ((Get-WitnessRecord').Replace(' $value))', ' $value) -creplace $ids))')
$mutant = Join-Path $env:RUNNER_TEMP 'd293-mutant-file-id.ps1'
[IO.File]::WriteAllText($mutant, $source.Replace($line, "`$ids = ' bb=[a-f0-9]{16} uninstaller=[a-f0-9]{16}'; $noIds"))
Test-Case 'mutant-without-file-id-check' 'Uninstall' 'owned-swapped' $own 'pass:Start-Process' $mutant
Test-Case 'uninstall-own-incomplete' 'Uninstall' 'owned' $ownOnlyLocation 'registration-incomplete'
Test-Case 'uninstall-repointed' 'Uninstall' 'owned' $user 'registered-elsewhere'
Test-Case 'uninstall-foreign-uninstall-string' 'Uninstall' 'owned' $splitUninstall 'registered-elsewhere'
Test-Case 'uninstall-foreign-location' 'Uninstall' 'owned' $splitLocation 'registered-elsewhere'
Test-Case 'uninstall-own-plus-all-users' 'Uninstall' 'owned' $ownPlusMachine 'registered-elsewhere'
# Easy install: a profile folder with a space, the check before setup (-DryRun) and the shortcut "Suliko IDE".
function Add-Result([string]$name, [string[]]$problems) {
  if ($problems.Count) { $failed.Add($name); Write-Output "D293_UNIT $name FAIL $($problems -join ',')" } else { Write-Output "D293_UNIT $name PASS" }
}
function Test-Folder([string]$name, [string]$folder, [string]$expect) {
  $local = Join-Path $env:RUNNER_TEMP "d293-path\$folder"
  # .NET, because PowerShell's own path handling could already change such a name.
  $cache = "\\?\$local\SulikoIDE\Cache"
  [IO.Directory]::CreateDirectory($cache) | Out-Null
  [IO.File]::WriteAllText("$cache\.suliko-managed-bb-0.49.0-x64.exe.sha256", 'not a Suliko record')
  try {
    $env:LOCALAPPDATA = $local
    $text = & pwsh -NoProfile -NonInteractive -File $setupReal -Install -AllowUnsignedVerified 2>&1 | Out-String
    $code = $LASTEXITCODE
  } finally { $env:LOCALAPPDATA = $originalLocal }
  $problems = @()
  if ($code -eq 0) { $problems += 'exit-0' }
  if (-not ($text -replace '[\s|]', '').Contains(($expect -replace '\s', ''))) { $problems += 'expected-text-missing' }
  Add-Result $name $problems
}
Test-Folder 'path-with-spaces' 'David K\Local App  Data' 'Unowned cache asset refused'
Test-Folder 'path-georgian-with-space' 'დავით კ' 'Unowned cache asset refused'
Test-Folder 'path-no-break-space' "David$([char]0xa0)K" 'NSIS target path has an unsupported character'
function Test-DryRun([string]$name, [scriptblock]$prepare, [int]$expectCode, [string[]]$expectIds) {
  $script:index++
  $local = Join-Path $env:RUNNER_TEMP "d293 dry run $($script:index)"
  $target = Join-Path $local 'SulikoIDE\InstalledBB'; $userBb = Join-Path $local 'Programs\bb'
  New-Item -ItemType Directory -Path $userBb -Force | Out-Null
  [IO.File]::WriteAllText((Join-Path $userBb 'bb.exe'), 'synthetic user bb')
  $problems = @()
  try {
    & $prepare $target $userBb
    $before = Get-State $local
    $env:LOCALAPPDATA = $local
    $text = & pwsh -NoProfile -NonInteractive -File $setupReal -DryRun 2>&1 | Out-String
    $code = $LASTEXITCODE
    $env:LOCALAPPDATA = $originalLocal
    # The runner's own Node.js can be any version: that one is listed, but does not count here.
    $ids = @([regex]::Matches($text, '(?m)^\d+\. \[([a-z-]+)\]') | ForEach-Object { $_.Groups[1].Value } | Where-Object { $_ -notlike 'node-*' })
    if ($code -ne $expectCode) { $problems += "exit-$code" }
    if (($ids -join ',') -cne ($expectIds -join ',')) { $problems += "ids-$($ids -join '+')" }
    if (-not $text.Contains('PREVIEW ONLY') -or -not $text.Contains("SULIKO_PREFLIGHT problems=$($expectIds.Count) ")) { $problems += 'summary-missing' }
    if ((Get-State $local) -cne $before) { $problems += 'state-changed' }
  } finally { $env:LOCALAPPDATA = $originalLocal; Clear-Fake }
  Add-Result $name $problems
}
Test-DryRun 'dry-run-clean' $noReg 0 @()
Test-DryRun 'dry-run-user-bb' $user 4 @('registered-elsewhere')
Test-DryRun 'dry-run-user-shortcut' $userDesktopLink 4 @('shortcut-not-suliko')
Test-DryRun 'dry-run-all-at-once' { param($t, $u) & $user $t $u; New-Item -ItemType Directory -Path $t, (Join-Path (Split-Path $t -Parent) 'Cache') -Force | Out-Null
  [IO.File]::WriteAllText((Join-Path (Split-Path $t -Parent) 'Cache\bb-0.49.0-x64.exe'), 'not BB') } 4 @('registered-elsewhere', 'suliko-installed', 'cache-unusable')
& {
  # The product's own functions, with the two variables that suliko-setup.ps1 gives them.
  $installRoot = Join-Path $env:RUNNER_TEMP 'd293 დავით\SulikoIDE'; $installTarget = Join-Path $installRoot 'InstalledBB'
  $said = [Collections.Generic.List[string]]::new()
  function Write-RefusalText([string[]]$Lines) { $said.AddRange($Lines) }
  . (Join-Path $PSScriptRoot 'suliko-shortcut.ps1')
  $links = @(Get-SulikoShortcutLinks); $problems = @()
  if ($links.Count -ne 2 -or @($links | Where-Object { Test-Path -LiteralPath $_ }).Count) { throw 'D293 runner not clean: Suliko IDE shortcut' }
  try {
    Set-Link $desktopLink "$env:SystemRoot\notepad.exe"; $bb = (Get-FileHash -LiteralPath $desktopLink).Hash
    foreach ($round in 1, 2) { Add-SulikoShortcut | Out-Null; foreach ($link in $links) { if ((Get-SulikoShortcutState $link) -cne 'own') { $problems += "not-own-$round" } } }
    if ($said.Count) { $problems += 'unexpected-text' }
    Remove-SulikoShortcut
    if (@($links | Where-Object { Test-Path -LiteralPath $_ }).Count) { $problems += 'not-removed' }
    # The user's own shortcut with this name, an unreadable one and one to another launcher stay as they are.
    foreach ($make in { Set-Link $links[0] "$env:SystemRoot\notepad.exe" }, { [IO.File]::WriteAllText($links[0], 'not a shortcut') },
      { Initialize-SulikoShortcut
        [SulikoShortcut.Link]::Save($links[0], (Get-SulikoShell), '-NoProfile -File "C:\another\launch-suliko.ps1"', 'C:\', 'C:\x.exe', 'x') }) {
      & $make
      $hash = (Get-FileHash -LiteralPath $links[0]).Hash; $said.Clear()
      if ((Get-SulikoShortcutState $links[0]) -cne 'foreign') { $problems += 'foreign-not-seen' }
      Add-SulikoShortcut | Out-Null; Remove-SulikoShortcut
      if (-not (Test-Path -LiteralPath $links[0]) -or (Get-FileHash -LiteralPath $links[0]).Hash -cne $hash) { $problems += 'foreign-changed' }
      if ($said.Count -ne 4) { $problems += 'foreign-not-named' }
      if (Test-Path -LiteralPath $links[1]) { $problems += 'second-left' }
      [IO.File]::Delete($links[0])
    }
    if ((Get-FileHash -LiteralPath $desktopLink).Hash -cne $bb) { $problems += 'bb-shortcut-changed' }
  } finally { foreach ($link in @($links) + $desktopLink) { [IO.File]::Delete($link) } }
  Add-Result 'suliko-shortcut' $problems
}
if ($failed.Count) { throw "D293 unit fixtures failed: $($failed.Count)" }
Write-Output 'D293_UNIT_REFUSAL_FIXTURES=PASS'
# Expected refusals leave a nonzero child exit code; only the assertions decide.
exit 0
