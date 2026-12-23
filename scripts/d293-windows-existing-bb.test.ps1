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
function Test-Case([string]$name, [string]$mode, [string]$marker, [scriptblock]$register, [string]$expect, [string]$setup = $setupReal, [bool]$mustFail = $false) {
  # $expect: a D293 category token = refusal; 'pass:<text>' = D293 lets it through and <text> follows;
  # 'done:<text>' = exit 0 with <text>. $expect 'late:<category>' = refusal by the second check only:
  # a fake node, called between the two checks, registers the user's own BB.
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
  # owned-overwritten = the same, but written again in place: file ID kept, named stream lost;
  # owned-touched = only attributes and permissions of both programs changed: still Suliko's copy;
  # owned-other-stream = named stream of one program holds another value;
  # owned-gone = marker only, program folder removed.
  if ($marker.StartsWith('owned')) {
    New-Item -ItemType Directory -Path $target | Out-Null
    [IO.File]::WriteAllText((Join-Path $target 'bb.exe'), 'synthetic suliko bb')
    $u = Join-Path $target 'Uninstall bb.exe'
    [IO.File]::WriteAllText($u, 'synthetic suliko uninstaller')
    $h = (Get-FileHash -LiteralPath $u -Algorithm SHA256).Hash.ToLowerInvariant()
    $record = "SULIKO-IDE-USER-NSIS-v2 bb-0.49.0-x64.exe $sha uninstaller-sha256=$h`n"
    [IO.File]::WriteAllText((Join-Path $root '.suliko-installed-bb-0.49.0-x64.sha256'), $record)
    $witness = Join-Path $target '.suliko-installed-copy'
    if ($marker -cin 'owned', 'owned-recreated', 'owned-overwritten', 'owned-touched', 'owned-other-stream') {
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
    if ($marker -ceq 'owned-gone') { Remove-Item -LiteralPath $target -Recurse -Force }
    if ($marker -ceq 'owned-forged') { [IO.File]::WriteAllText($witness, 'not a Suliko record') }
  }
  try {
    & $register $target $userBb
    $before = Get-State $local
    $env:LOCALAPPDATA = $local
    if ($expect.StartsWith('late:')) {
      $fake = Join-Path $local 'fake-node'
      New-Item -ItemType Directory -Path $fake | Out-Null
      @('@echo off', 'if "%~1"=="--version" (echo v22.19.0& exit /b 0)',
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
      if (@(Get-ChildItem -LiteralPath $userBb).Count -ne 2) { $problems += 'user-bb-touched' }
    } elseif ($expect.StartsWith('pass:')) {
      if ($flat.Contains('D293')) { $problems += 'unexpected-d293-refusal' }
      if (-not $flat.Contains(($expect.Substring(5) -replace '\s', ''))) { $problems += 'expected-next-step-not-reached' }
    } else {
      $word = $mode.ToLowerInvariant()
      if (-not $flat.Contains("D293${word}refused:")) { $problems += 'no-english-text' }
      $ka = if ($mode -ceq 'Install') { 'D293 ინსტალაციაზე უარი:' } else { 'D293 დეინსტალაციაზე უარი:' }
      if (-not $flat.Contains(($ka -replace '\s', ''))) { $problems += 'no-georgian-text' }
      if (-not $flat.Contains('Sulikosupport') -or -not $flat.Contains('მხარდაჭერას')) { $problems += 'no-support-route' }
      if (-not $flat.Contains("category=$($expect -replace '^late:', ''))")) { $problems += 'wrong-category' }
      if ($expect.StartsWith('late:') -and -not $flat.Contains('pluginsetupmayalreadyhavebeenremoved')) { $problems += 'not-the-second-check' }
    }
    $mayTouchSetup = $expect -match '^(pass|done|late):' -and $mode -ceq 'Uninstall'
    $after = Get-State $local
    if (-not $mayTouchSetup -and $after -cne $before) {
      $problems += 'state-changed'
      # Name what changed, without the values.
      Compare-Object ($before -split "`n") ($after -split "`n") -CaseSensitive | ForEach-Object {
        Write-Output "D293_UNIT $name changed $($_.SideIndicator) $(($_.InputObject -replace '[|=][^|=]*$', '').Replace($local, '<fixture>').Replace($env:USERPROFILE, '%USERPROFILE%'))" }
    }
    if ($expect.StartsWith('late:') -and -not (Test-Path -LiteralPath (Join-Path $target 'bb.exe'))) { $problems += 'program-removed' }
    if ($mustFail) {
      if ($problems -ccontains 'no-english-text') { Write-Output "D293_UNIT $name PASS mutation detected: $($problems -join ',')" }
      else { $failed.Add($name); Write-Output "D293_UNIT $name FAIL mutation not detected" }
    } elseif ($problems.Count) { $failed.Add($name); Write-Output "D293_UNIT $name FAIL $($problems -join ',')" }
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
# A stop without a D293 text of its own still names the support route.
Test-Case 'install-other-stop-names-support' 'Install' 'none' $noReg 'pass:contact Suliko support.'
Test-Case 'uninstall-own-target' 'Uninstall' 'owned' $own 'pass:Start-Process'
Test-Case 'uninstall-copy-replaced' 'Uninstall' 'owned-replaced' $own 'copy-replaced'
Test-Case 'uninstall-copy-forged' 'Uninstall' 'owned-forged' $own 'copy-replaced'
Test-Case 'uninstall-uninstaller-recreated' 'Uninstall' 'owned-recreated' $own 'copy-replaced'
Test-Case 'uninstall-uninstaller-overwritten' 'Uninstall' 'owned-overwritten' $own 'copy-replaced'
Test-Case 'uninstall-other-stream-value' 'Uninstall' 'owned-other-stream' $own 'copy-replaced'
Test-Case 'uninstall-metadata-touched' 'Uninstall' 'owned-touched' $own 'pass:Start-Process'
Test-Case 'uninstall-own-shortcuts' 'Uninstall' 'owned' $ownWithLinks 'pass:Start-Process'
Test-Case 'uninstall-user-shortcut' 'Uninstall' 'owned' $ownUserLink 'shortcut-not-suliko'
Test-Case 'uninstall-no-registration' 'Uninstall' 'owned' $noReg 'registration-missing'
Test-Case 'uninstall-bb-already-gone' 'Uninstall' 'owned-gone' $noReg 'done:BB was already removed'
Test-Case 'uninstall-gone-but-user-bb-registered' 'Uninstall' 'owned-gone' $user 'registered-elsewhere'
Test-Case 'uninstall-user-bb-between-checks' 'Uninstall' 'owned' $own 'late:registered-elsewhere'
# Mutation: without the second check the same fixture must fail.
$source = [IO.File]::ReadAllText($setupReal)
$line = "if (`$blocker -cne 'none') { Deny-D293Uninstall `$blocker `$true }"
if ([regex]::Matches($source, [regex]::Escape($line)).Count -ne 1) { throw 'D293 second uninstall check not found exactly once' }
$mutant = Join-Path $env:RUNNER_TEMP 'd293-mutant-uninstall.ps1'
[IO.File]::WriteAllText($mutant, $source.Replace($line, ''))
Test-Case 'mutant-without-second-uninstall-check' 'Uninstall' 'owned' $own 'late:registered-elsewhere' $mutant $true
# Mutation: without the named-stream check an overwritten copy must reach BB's uninstaller.
$line = "if ((Get-CopyStream (Join-Path `$installTarget `$name)) -cne `$value) { return 'copy-replaced' }"
if ([regex]::Matches($source, [regex]::Escape($line)).Count -ne 1) { throw 'D293 named-stream check not found exactly once' }
$mutant = Join-Path $env:RUNNER_TEMP 'd293-mutant-stream.ps1'
[IO.File]::WriteAllText($mutant, $source.Replace($line, ''))
Test-Case 'mutant-without-stream-check' 'Uninstall' 'owned-overwritten' $own 'copy-replaced' $mutant $true
Test-Case 'uninstall-own-incomplete' 'Uninstall' 'owned' $ownOnlyLocation 'registration-incomplete'
Test-Case 'uninstall-repointed' 'Uninstall' 'owned' $user 'registered-elsewhere'
Test-Case 'uninstall-foreign-uninstall-string' 'Uninstall' 'owned' $splitUninstall 'registered-elsewhere'
Test-Case 'uninstall-foreign-location' 'Uninstall' 'owned' $splitLocation 'registered-elsewhere'
Test-Case 'uninstall-own-plus-all-users' 'Uninstall' 'owned' $ownPlusMachine 'registered-elsewhere'
if ($failed.Count) { throw "D293 unit fixtures failed: $($failed.Count)" }
Write-Output 'D293_UNIT_REFUSAL_FIXTURES=PASS'
# Expected refusals leave a nonzero child exit code; only the assertions decide.
exit 0
