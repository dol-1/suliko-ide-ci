# Suliko E1: official Windows x64 BB 0.49.0 verified preflight + explicit user-only experimental install.
# No service elevation, no BYO provider keys, no production claim; full E1/RC remains unapproved.
[CmdletBinding()]
param(
  [switch]$Help,
  [switch]$DryRun,
  [switch]$DownloadVerified,
  [switch]$Install,
  [switch]$Upgrade,
  [switch]$AllowUnsignedVerified,
  [switch]$Uninstall,
  [string]$PluginSha,
  [string]$CandidateFile,
  [string]$VerifyFile
)
# Windows PowerShell 5.1 reads this file only because of its UTF-8 BOM; keep the BOM.
if ($PSVersionTable.PSVersion.Major -lt 7) {
  throw 'Suliko setup needs PowerShell 7 (pwsh). Nothing was changed. / Suliko-ს დაყენების სკრიპტს სჭირდება PowerShell 7 (pwsh). არაფერი შეცვლილა.'
}
$ErrorActionPreference = 'Stop'
# D293: every stop of -Install/-Uninstall that has no refusal text of its own gets the general closing text.
$supportOnStop = $false; $deleting = $false
trap { if ($supportOnStop) { Write-GeneralStop }; break }
if ($Help) {
  if ($DryRun -or $DownloadVerified -or $Install -or $Upgrade -or $Uninstall -or $AllowUnsignedVerified -or
    -not [string]::IsNullOrEmpty($PluginSha) -or -not [string]::IsNullOrEmpty($CandidateFile) -or
    -not [string]::IsNullOrEmpty($VerifyFile)) { throw 'D178 help must be standalone' }
  Write-Output 'Suliko E1 Windows setup (experimental CI-only, no released beta).'
  Write-Output 'Official BB CLI on Windows: ONLY inside Ubuntu WSL2 (Linux paths); native PowerShell BB project-create is not supported.'
  Write-Output 'Official BB Desktop GUI: native Windows x64; official 0.49.0 installer is NotSigned, SHA-256 is not publisher signature.'
  Write-Output 'Modes: -DryRun, -DownloadVerified, -Install -AllowUnsignedVerified -PluginSha <SHA256> -CandidateFile <absolute path>, -Uninstall.'
  Write-Output 'Replace the installed Suliko Hello with another reviewed candidate, or go back: quit BB, then -Upgrade -PluginSha <SHA256> -CandidateFile <absolute path>. A candidate that is not reviewed is refused.'
  Write-Output 'CLI upstream: https://github.com/get-bb/bb/blob/desktop-v0.49.0/packages/bb-app/README.md'
  Write-Output 'No release, remote deployment, SEC04 signed review or beta approval is implied.'
  return
}
if ($Upgrade -or -not [string]::IsNullOrEmpty($PluginSha) -or -not [string]::IsNullOrEmpty($CandidateFile)) {
  if (-not ($Install -or $Upgrade) -or $PluginSha -cnotmatch '^[a-f0-9]{64}$' -or -not [IO.Path]::IsPathRooted($CandidateFile)) {
    throw 'D165 explicit candidate requires -Install or -Upgrade, lowercase SHA256 and absolute local file'
  }
  $item = Get-Item -LiteralPath $CandidateFile -Force -ErrorAction Stop
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'D165 candidate symlink/nonregular refused' }
  $got = (Get-FileHash -LiteralPath $CandidateFile -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($got -cne $PluginSha) { throw 'D165 candidate digest mismatch: fail closed' }
  if ((& node --version) -cne 'v22.19.0') { throw 'D165 requires reviewed Node 22.19.0' }
}
$modes = [int]$DryRun.IsPresent + [int]$DownloadVerified.IsPresent + [int]$Install.IsPresent + [int]$Upgrade.IsPresent + [int]$Uninstall.IsPresent + [int](-not [string]::IsNullOrEmpty($VerifyFile))
if ($modes -gt 1) { throw 'Choose only one mode' }
if ($AllowUnsignedVerified -and -not $Install) { throw 'Unsigned opt-in is valid only with -Install' }
if (-not [Environment]::Is64BitOperatingSystem -or $env:PROCESSOR_ARCHITECTURE -ne 'AMD64') {
  throw 'Only Windows x64 is supported in this preview'
}
$asset = 'bb-0.49.0-x64.exe'
$sha = '201b38136c30f37d17ee5fea88c7a91dde64e00ca4e583dfd5b3650e65c6aa2f'
$url = "https://github.com/get-bb/bb/releases/download/desktop-v0.49.0/$asset"
$cache = Join-Path $env:LOCALAPPDATA 'SulikoIDE\Cache'
$dest = Join-Path $cache $asset
$marker = Join-Path $cache ('.suliko-managed-' + $asset + '.sha256')
$markerRecord = "SULIKO-IDE-VERIFIED-v1 $asset $sha"
$installRoot = Join-Path $env:LOCALAPPDATA 'SulikoIDE'
$installTarget = Join-Path $installRoot 'InstalledBB'
$installedMarker = Join-Path $installRoot '.suliko-installed-bb-0.49.0-x64.sha256'
# D293: written by Suliko into its own copy of BB; see Get-UninstallBlocker for what it proves.
$installedWitness = Join-Path $installTarget '.suliko-installed-copy'
# The complete record of v0.1.0-rc.1, which bound no uninstaller hash; see Test-Rc1Record.
$rc1InstalledRecord = "SULIKO-IDE-USER-NSIS-v1 $asset $sha"
$installedRecordPrefix = "SULIKO-IDE-USER-NSIS-v2 $asset $sha uninstaller-sha256="
function Assert-ManagedInstallPath {
  foreach ($path in @($env:LOCALAPPDATA, $installRoot, $installTarget)) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
    if ($null -ne $item -and (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $item.PSIsContainer)) {
      throw 'Refusing linked/non-directory Suliko installation path'
    }
  }
  # NSIS /D is passed as one nonquoted argument, last, into a newly empty
  # user-only target. Reject ambiguous CLI paths instead of risking another path.
  if ($installTarget -match '[\s"]') { throw 'NSIS target path has unsupported whitespace/quote' }
}
function Assert-OwnInstalledMarker {
  $item = Get-Item -LiteralPath $installedMarker -Force -ErrorAction Stop
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -gt 256) {
    throw 'Refusing invalid installed-app ownership marker'
  }
  $record = [IO.File]::ReadAllText($installedMarker).TrimEnd([char[]]@("`r","`n"))
  if (-not $record.StartsWith($installedRecordPrefix, [StringComparison]::Ordinal)) { throw 'Invalid installed-app ownership marker' }
  $ownerUninstallerHash = $record.Substring($installedRecordPrefix.Length)
  if ($ownerUninstallerHash -cnotmatch '^[a-f0-9]{64}$') { throw 'Invalid installed-app uninstaller hash marker' }
  return $ownerUninstallerHash
}
function Test-Rc1Record {
  # Exactly the bytes that the rc.1 script wrote on Windows. This record never allows starting a
  # program or deleting a BB folder; it only counts together with Test-BbAlreadyGone.
  try {
    $item = Get-Item -LiteralPath $installedMarker -Force -ErrorAction Stop
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -gt 256) { return $false }
    return [Convert]::ToHexString([IO.File]::ReadAllBytes($installedMarker)) -ceq [Convert]::ToHexString([Text.Encoding]::ASCII.GetBytes("$rc1InstalledRecord`r`n"))
  } catch { return $false }
}

function Assert-ManagedCachePath {
  # Never follow a reparse-point/junction parent to remove unrelated data.
  foreach ($path in @((Join-Path $env:LOCALAPPDATA 'SulikoIDE'), $cache)) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
    if ($null -ne $item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      throw 'Refusing redirected Suliko cache path'
    }
  }
}
function Write-D273Incomplete {
  $script:supportOnStop = $false
  # D273: a step after the first deletion failed. Say what is gone and what is still there, from
  # the disk; the deletion phase below records only what was present and what was started.
  $removed = @(); $kept = @()
  $appGone = -not (Test-Path -LiteralPath (Join-Path $installTarget 'bb.exe'))
  $setupLeft = Test-Path -LiteralPath $d165root
  $rerun = Get-D273RerunState
  $setup = @('the Suliko plugin setup (UserSetup)', 'Suliko-ს პლაგინების საქაღალდე (UserSetup)')
  $partly = @(', possibly only in part', ', შესაძლოა მხოლოდ ნაწილობრივ')
  if ($setupPresent -and -not $setupLeft) { $removed += ,$setup }
  elseif ($setupStarted) { $removed += ,@(($setup[0] + $partly[0]), ($setup[1] + $partly[1])) }
  elseif ($setupLeft) { $kept += ,$setup }
  $app = @('the BB app (InstalledBB)', 'BB აპი (InstalledBB)')
  # $process exists only after BB's uninstaller was started.
  if ($null -ne $process -and -not (Test-Path -LiteralPath $installTarget)) { $removed += ,$app }
  elseif ($null -ne $process -and $appGone) { $removed += ,@(($app[0] + $partly[0]), ($app[1] + $partly[1])) }
  elseif ($null -ne $process) { $kept += ,@(($app[0] + $partly[0]), ($app[1] + $partly[1])) }
  elseif (-not $appGone) { $kept += ,$app }
  if ($recordRemoved) { $removed += ,@("Suliko's record of a BB that was already gone", 'Suliko-ს ჩანაწერი უკვე წაშლილ BB-ზე') }
  $installer = @('the downloaded BB installer', 'BB-ის ჩამოტვირთული ინსტალატორი')
  if ($null -ne (Get-Item -LiteralPath $dest -Force -ErrorAction SilentlyContinue)) { $kept += ,$installer }
  elseif ($installerPresent) { $removed += ,$installer }
  $kept += ,@('BB user data (UserData)', 'BB-ის მონაცემები (UserData)')
  if ($removed.Count -eq 0) {
    # Without a started uninstaller it is certain; an integrity refusal would name a wrong cause here.
    $removed += ,$(if ($null -eq $process) { @('nothing', 'არაფერი') } else { @('nothing that could be confirmed', 'დადასტურებულად არაფერი') })
  }
  # Advise a rerun only where it can succeed.
  $advice = switch ($rerun) {
    'ok' { @('Quit BB completely, wait a minute and run the same uninstall command again; if it is refused again, leave the remaining files as they are.',
      'სრულად დახურეთ BB, დაიცადეთ ერთი წუთი და იგივე ბრძანება ხელახლა გაუშვით; თუ კვლავ უარს მიიღებთ, დარჩენილი ფაილები უცვლელად დატოვეთ.') }
    'setup' { @("A new run would be refused because the plugin setup is incomplete or changed. If you keep no files of your own in it, move this folder to the Recycle Bin, then run the uninstall again: $d165root",
      "ხელახალ გაშვებაზე უარს მიიღებთ, რადგან პლაგინების საქაღალდე არასრულია ან შეცვლილია. თუ მასში თქვენი ფაილები არ გაქვთ, გადაიტანეთ ეს საქაღალდე სანაგვეში (Recycle Bin) და შემდეგ დეინსტალაცია ხელახლა გაუშვით: $d165root") }
    default { @("A new run would be refused; leave the remaining files as they are. $($noChannel[0])", "ხელახალ გაშვებაზე უარს მიიღებთ; დარჩენილი ფაილები უცვლელად დატოვეთ. $($noChannel[1])") }
  }
  $list = { param($pairs, $language) ($pairs | ForEach-Object { $_[$language] }) -join '; ' }
  $message = "D273 uninstall incomplete: a later step could not be verified or finished, so removal stopped. Already removed: $(& $list $removed 0). Preserved: $(& $list $kept 0). Do not change the remaining Suliko marker files. $($advice[0])" + [Environment]::NewLine +
    "D273 დეინსტალაცია ბოლომდე ვერ შესრულდა: ერთ-ერთი შემდეგი ნაბიჯი ვერ დადასტურდა ან ვერ დასრულდა, ამიტომ წაშლა შეჩერდა. უკვე წაშლილია: $(& $list $removed 1). შენარჩუნებულია: $(& $list $kept 1). Suliko-ს დარჩენილი ჩანაწერები არ შეცვალოთ. $($advice[1])" + [Environment]::NewLine
  $bytes = [Text.Encoding]::UTF8.GetBytes($message)
  $stderr = [Console]::OpenStandardError()
  $stderr.Write($bytes, 0, $bytes.Length)
  $stderr.Flush()
}
function Get-D273RerunState {
  # Read-only: would the checks before the first deletion pass now? ok | setup | refused
  try {
    if ($null -ne (Get-Item -LiteralPath $installedMarker -Force -ErrorAction SilentlyContinue) -and -not ((Test-Rc1Record) -and (Test-BbAlreadyGone))) {
      $ownerHash = Assert-OwnInstalledMarker
      if (-not (Test-BbAlreadyGone)) {
        Get-Item -LiteralPath (Join-Path $installTarget 'bb.exe') -Force -ErrorAction Stop | Out-Null
        if ((Get-FileHash -LiteralPath (Join-Path $installTarget 'Uninstall bb.exe') -Algorithm SHA256).Hash.ToLowerInvariant() -cne $ownerHash) { return 'refused' }
        if ((Get-UninstallBlocker) -cne 'none') { return 'refused' }
      }
    }
    if ($null -ne (Get-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue)) { Test-CachedInstaller | Out-Null }
  } catch { return 'refused' }
  if (-not (Test-BbOutsideSuliko)) { return 'refused' }
  if (-not (Test-OwnSetup)) { return 'setup' }
  return 'ok'
}
function Test-OwnSetup {
  # Read-only: the plugin setup is gone, or its own uninstall check accepts it.
  if (-not (Test-Path -LiteralPath $d165root)) { return $true }
  & node (Join-Path $PSScriptRoot 'd165-user-provision.mjs') --check-uninstall *> $null
  return $LASTEXITCODE -eq 0
}
function Test-CachedInstaller {
  # True: present and verified. False: missing, for example deleted by the user, so there is
  # nothing to delete. A changed, redirected, nonregular or unreadable file still throws.
  try { Get-Item -LiteralPath $dest -Force -ErrorAction Stop | Out-Null }
  catch [System.Management.Automation.ItemNotFoundException] { return $false }
  Assert-Hash $dest | Out-Null
  return $true
}
function Assert-Hash([string]$Path) {
  $item = Get-Item -LiteralPath $Path -ErrorAction Stop
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Expected a regular file, not a directory or symlink'
  }
  $got = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($got -cne $sha) { throw 'SHA-256 mismatch; file rejected' }
  Write-Output 'Official release SHA-256 verified'
}
# D293: BB's official per-user installer first removes the copy registered under this app id,
# wherever it is, and its uninstaller takes its folder from the same registration (measured
# natively with 0.49.0). Read-only: decide whose copy is registered before running either one.
$bbAppId = '2d84d6a4-3903-54d3-a782-c944fbc4ea95'
function Test-SamePath([string]$Left, [string]$Right) {
  try { return [IO.Path]::GetFullPath($Left).TrimEnd('\') -ieq [IO.Path]::GetFullPath($Right).TrimEnd('\') } catch { return $false }
}
function Get-BbRegistration {
  # none | suliko-target | registered-elsewhere | registration-incomplete | registration-unreadable
  $places = 0; $uninstallers = 0; $partial = $false
  $expectedUninstaller = Join-Path $installTarget 'Uninstall bb.exe'
  try {
    foreach ($hive in @([Microsoft.Win32.RegistryHive]::CurrentUser, [Microsoft.Win32.RegistryHive]::LocalMachine)) {
      foreach ($view in @([Microsoft.Win32.RegistryView]::Registry64, [Microsoft.Win32.RegistryView]::Registry32)) {
        $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, $view)
        try {
          foreach ($entry in @(@("Software\$bbAppId", 'InstallLocation'), @("Software\Microsoft\Windows\CurrentVersion\Uninstall\$bbAppId", 'UninstallString'))) {
            $key = $base.OpenSubKey($entry[0])
            # An empty leftover key registers nothing.
            if ($null -eq $key) { continue }
            try {
              if ($key.ValueCount -eq 0) { continue }
              $value = [string]$key.GetValue($entry[1])
            } finally { $key.Dispose() }
            if ([string]::IsNullOrWhiteSpace($value)) { $partial = $true; continue }
            if ($entry[1] -ceq 'InstallLocation') {
              if (-not (Test-SamePath $value $installTarget)) { return 'registered-elsewhere' }
              $places++
            } else {
              if ($value -notmatch '^"([^"]+)"( /currentuser)?$' -or -not (Test-SamePath $Matches[1] $expectedUninstaller)) { return 'registered-elsewhere' }
              $uninstallers++
            }
          }
        } finally { $base.Dispose() }
      }
    }
  } catch { return 'registration-unreadable' }
  if ($partial) { return 'registration-incomplete' }
  if ($places -eq 0 -and $uninstallers -eq 0) { return 'none' }
  if ($places -eq 0 -or $uninstallers -eq 0) { return 'registration-incomplete' }
  return 'suliko-target'
}
function Initialize-D293Native {
  if ('SulikoD293.Native' -as [type]) { return }
  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using Microsoft.Win32.SafeHandles;
namespace SulikoD293 {
  [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellLinkW { void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int size, IntPtr data, uint flags); }
  [ComImport, Guid("00000109-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPersistStream { void GetClassID(out Guid id); [PreserveSig] int IsDirty(); void Load(IStream stream); }
  [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
  class ShellLink { }
  public static class Native {
    [StructLayout(LayoutKind.Sequential)]
    struct Info { public uint Attributes, C1, C2, A1, A2, W1, W2, Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow; }
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetFileInformationByHandle(SafeFileHandle handle, out Info info);
    public static string FileId(SafeFileHandle handle) {
      Info info;
      if (!GetFileInformationByHandle(handle, out info)) throw new Win32Exception();
      return info.IndexHigh.ToString("x8") + info.IndexLow.ToString("x8");
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern uint GetFinalPathNameByHandleW(SafeFileHandle handle, StringBuilder path, uint size, uint flags);
    // Links, 8.3 names and substituted drives resolved. null: does not exist. Any other error throws.
    public static string FinalPath(string path) {
      // No access right requested, sharing everything, FILE_FLAG_BACKUP_SEMANTICS for folders.
      using (SafeFileHandle handle = CreateFileW(path, 0, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero)) {
        if (handle.IsInvalid) {
          int error = Marshal.GetLastWin32Error();
          if (error == 2 || error == 3) return null;
          throw new Win32Exception(error);
        }
        StringBuilder final = new StringBuilder(32768);
        uint length = GetFinalPathNameByHandleW(handle, final, (uint)final.Capacity, 0);
        if (length == 0 || length >= final.Capacity) throw new Win32Exception();
        return final.ToString();
      }
    }
    // WScript.Shell is not used: it loses non-ANSI characters, for example a Georgian user name.
    [DllImport("shlwapi.dll")]
    static extern IStream SHCreateMemStream(byte[] data, uint size);
    // Takes the bytes of a shortcut, so the shell never opens the user's file itself.
    public static string ShortcutTarget(byte[] data) {
      object link = new ShellLink();
      try {
        ((IPersistStream)link).Load(SHCreateMemStream(data, (uint)data.Length));
        StringBuilder target = new StringBuilder(1024);
        ((IShellLinkW)link).GetPath(target, target.Capacity, IntPtr.Zero, 0);
        return target.ToString();
      } finally { Marshal.FinalReleaseComObject(link); }
    }
  }
}
'@
}
function Get-FileIdentity([string]$Path) {
  # NTFS file ID: a deleted and re-created file gets a new one. Creation time is no use here: BB's
  # installer stamps files with their build time, equal in every install (measured, run 51287510801).
  Initialize-D293Native
  $stream = [IO.FileStream]::new($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
  try { return [SulikoD293.Native]::FileId($stream.SafeFileHandle) } finally { $stream.Dispose() }
}
# D293: a random value that Suliko attaches to its own bb.exe and uninstaller as a named NTFS
# stream, like Windows' own Zone.Identifier. The program bytes are not changed. Overwriting a file
# in place (CREATE_ALWAYS, as BB's installer does) keeps the file ID but deletes its named streams.
# Attribute, permission or other metadata changes keep the stream. The change time is deliberately
# not used: such ordinary changes move it, and any program can set it back.
# The value is an identifier, not a secret: this protects an honest user's own BB install or
# update, not against malware running as that user, which could delete BB directly.
$copyStream = 'suliko-installed-copy'
function Set-CopyStream([string]$Path, [string]$Value) {
  Set-Content -LiteralPath $Path -Stream $copyStream -Value $Value -NoNewline -Encoding Ascii -ErrorAction Stop
}
function Get-CopyStream([string]$Path) {
  return [string](Get-Content -LiteralPath $Path -Stream $copyStream -Raw -ErrorAction Stop)
}
function Assert-WitnessSupported {
  # Fail before the installer runs, not after it, if this drive has no file IDs or named streams.
  $probe = Join-Path $installRoot ('.suliko-probe-' + [guid]::NewGuid().ToString('n'))
  try {
    Write-NewRecord $probe 'probe'
    Set-CopyStream $probe 'probe'
    Get-FileIdentity $probe | Out-Null
    if ((Get-CopyStream $probe) -cne 'probe') { throw 'named stream did not read back' }
  } catch { throw "This drive cannot hold Suliko's ownership record (NTFS is required); BB's installer was not started" }
  finally { if ([IO.File]::Exists($probe)) { [IO.File]::Delete($probe) } }
}
function Get-WitnessRecord([string]$Record, [string]$Value) {
  return "$Record bb=$(Get-FileIdentity (Join-Path $installTarget 'bb.exe')) uninstaller=$(Get-FileIdentity (Join-Path $installTarget 'Uninstall bb.exe')) copy=$Value"
}
function Test-ForeignBbShortcut {
  # BB's installer overwrites, and its uninstaller deletes, exactly these two shortcuts by name.
  # True: one of them exists and does not provably open Suliko's own bb.exe.
  $own = Join-Path $installTarget 'bb.exe'
  foreach ($folder in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
    if ([string]::IsNullOrEmpty($folder)) { continue }
    $link = Join-Path $folder 'bb.lnk'
    try {
      # Only "not there" means no shortcut; one that cannot be read counts as foreign.
      try { Get-Item -LiteralPath $link -Force -ErrorAction Stop | Out-Null }
      catch [System.Management.Automation.ItemNotFoundException] { continue }
      Initialize-D293Native
      $opens = [SulikoD293.Native]::ShortcutTarget([IO.File]::ReadAllBytes($link))
      if (Test-SamePath $opens $own) { continue }
      # The same file under another spelling, for example an 8.3 short path. IDs are per drive.
      if ([IO.Path]::GetPathRoot($opens) -ine [IO.Path]::GetPathRoot($own)) { return $true }
      if ((Get-FileIdentity $opens) -cne (Get-FileIdentity $own)) { return $true }
    } catch { return $true }
  }
  return $false
}
function Get-UninstallBlocker {
  # A user who runs the official installer after Suliko gets BB in Suliko's folder with an identical
  # registration and uninstaller (measured natively). The witness tells the copies apart:
  # - witness file missing: the folder was emptied since Suliko's setup, as a normal BB install or
  #   update does;
  # - file IDs differ: bb.exe or its uninstaller was re-created, even if the witness file survived
  #   because BB's installer could not run the old uninstaller first. Not redundant with the
  #   stream: Windows' ReplaceFile gives the new file the old one's streams, but not its ID;
  # - named stream missing or different: one of them was overwritten in place (E in run 51299807613).
  # Anything that cannot be read or does not match means refusal. Not detected: a program that
  # rewrites the bytes of an existing file without replacing or overwriting it as a whole.
  $state = Get-BbRegistration
  if ($state -ceq 'none') { return 'registration-missing' }
  if ((Test-BbFolderAbsent) -and $state -cin 'suliko-target', 'registration-incomplete') { return 'program-folder-missing' }
  if ($state -cne 'suliko-target') { return $state }
  try {
    $item = Get-Item -LiteralPath $installedWitness -Force -ErrorAction Stop
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -gt 512) { return 'copy-replaced' }
    $witness = [IO.File]::ReadAllText($installedWitness).TrimEnd()
    if ($witness -cnotmatch ' copy=([a-f0-9]{32})$') { return 'copy-replaced' }
    $value = $Matches[1]
    if ($witness -cne (Get-WitnessRecord ([IO.File]::ReadAllText($installedMarker).TrimEnd()) $value)) { return 'copy-replaced' }
    foreach ($name in @('bb.exe','Uninstall bb.exe')) {
      if ((Get-CopyStream (Join-Path $installTarget $name)) -cne $value) { return 'copy-replaced' }
    }
  } catch { return 'copy-replaced' }
  if (Test-ForeignBbShortcut) { return 'shortcut-not-suliko' }
  return 'none'
}
function Test-BbFolderAbsent {
  # Only "not there" counts; a folder that cannot be looked up may still exist.
  try { Get-Item -LiteralPath $installTarget -Force -ErrorAction Stop | Out-Null; return $false }
  catch [System.Management.Automation.ItemNotFoundException] { return $true } catch { return $false }
}
function Test-BbAlreadyGone {
  # Suliko's BB is gone: its folder does not exist, and Windows has no BB registration (the user
  # removed it in Windows Settings) or one outside Suliko's folder (the user's own BB replaced it).
  # Then no program is started. That BB is not inside another Suliko folder: see Test-BbOutsideSuliko.
  return (Test-BbFolderAbsent) -and ((Get-BbRegistration) -cin 'none', 'registered-elsewhere')
}
# S-01: the plugin cleanup deletes folders under $installRoot recursively. A BB registered inside
# one of them would go with it, so every registered path must provably be elsewhere. Anything that
# cannot be read or resolved with certainty throws, and the caller refuses.
function Get-BbRegisteredValues {
  foreach ($hive in @([Microsoft.Win32.RegistryHive]::CurrentUser, [Microsoft.Win32.RegistryHive]::LocalMachine)) {
    foreach ($view in @([Microsoft.Win32.RegistryView]::Registry64, [Microsoft.Win32.RegistryView]::Registry32)) {
      $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, $view)
      try {
        $registered = $false; $located = $false
        foreach ($place in @("Software\$bbAppId", "Software\Microsoft\Windows\CurrentVersion\Uninstall\$bbAppId")) {
          $key = $base.OpenSubKey($place)
          if ($null -eq $key) { continue }
          try {
            $names = @($key.GetValueNames())
            if ($names.Count -gt 0) { $registered = $true }
            foreach ($name in @('InstallLocation', 'UninstallString', 'QuietUninstallString', 'DisplayIcon')) {
              if ($names -inotcontains $name) { continue }
              if ($key.GetValueKind($name) -notin [Microsoft.Win32.RegistryValueKind]::String, [Microsoft.Win32.RegistryValueKind]::ExpandString) { throw 'unexpected registry value type' }
              # Not expanded: variables would have to be those of another process.
              $value = [string]$key.GetValue($name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
              if ($name -in 'InstallLocation', 'UninstallString') { $located = $true }
              [pscustomobject]@{ Name = $name; Value = $value }
            }
          } finally { $key.Dispose() }
        }
        if ($registered -and -not $located) { throw 'registration without a location' }
      } finally { $base.Dispose() }
    }
  }
}
function ConvertTo-PlainPath([string]$Name, [string]$Value) {
  # The one absolute drive path in a registry value, without its arguments or icon index.
  $path = $Value
  if ($Name -like '*UninstallString') {
    # Without quotes the end of the path is a guess.
    if ($path -notmatch '^"([^"]+)"(\s.*)?$') { throw 'ambiguous command' }
    $path = $Matches[1]
  } else {
    if ($Name -ieq 'DisplayIcon') { $path = $path -replace ',\s*-?[0-9]+$', '' }
    if ($path -match '^"([^"]+)"$') { $path = $Matches[1] }
  }
  $path = $path.Replace('/', '\') -replace '^\\\\\?\\(?=[A-Za-z]:\\)', ''
  if ($path -notmatch '^[A-Za-z]:\\') { throw 'not an absolute drive path' }
  $parts = @($path.Substring(3) -split '\\' | Where-Object { $_ -ne '' })
  foreach ($part in $parts) {
    # Windows drops trailing dots and spaces in some calls and keeps them in others; "." and ".." too.
    if ($part -match '[<>:"|?*%\x00-\x1f]' -or $part -match '[. ]$') { throw 'path cannot be resolved with certainty' }
  }
  return $path.Substring(0, 3) + ($parts -join '\')
}
function Get-FinalPath([string]$Path) { Initialize-D293Native; return [SulikoD293.Native]::FinalPath($Path) }
function Resolve-RegisteredPath([string]$Path) {
  # The deepest existing folder decides where a path that is (partly) gone would be.
  $rest = ''; $current = $Path
  while ($true) {
    $final = Get-FinalPath $current
    if ($null -ne $final) { break }
    $cut = $current.LastIndexOf('\')
    if ($current.Length -le 3 -or $cut -lt 2) { throw 'drive not available' }
    $leaf = $current.Substring($cut + 1)
    # A missing 8.3 name cannot be expanded.
    if ($leaf -match '~[0-9]') { throw 'short name cannot be resolved' }
    $rest = "\$leaf$rest"
    $current = if ($cut -eq 2) { $current.Substring(0, 3) } else { $current.Substring(0, $cut) }
  }
  # Network paths and volumes without a drive letter are refused here.
  return ConvertTo-PlainPath 'InstallLocation' ($final.TrimEnd('\') + $rest + $(if ($rest) { '' } else { '\' }))
}
function Test-BbOutsideSuliko {
  # True: no BB is registered, or every registered path is outside $installRoot. Suliko's own
  # program folder is the one exception: no cleanup step touches it, and BB's uninstaller is
  # started there only after Get-UninstallBlocker.
  try {
    $values = @(Get-BbRegisteredValues)
    if ($values.Count -eq 0) { return $true }
    $root = ConvertTo-PlainPath 'InstallLocation' $installRoot
    $roots = @($root, (Resolve-RegisteredPath $root))
    foreach ($entry in $values) {
      $plain = ConvertTo-PlainPath $entry.Name $entry.Value
      foreach ($path in @($plain, (Resolve-RegisteredPath $plain))) {
        foreach ($base in $roots) {
          if (-not "$path\".StartsWith("$base\", [StringComparison]::OrdinalIgnoreCase)) { continue }
          $inside = $path.Substring($base.Length)
          if ($inside -iin '\InstalledBB', '\InstalledBB\Uninstall bb.exe') { continue }
          if ($entry.Name -ieq 'DisplayIcon' -and $inside.StartsWith('\InstalledBB\', [StringComparison]::OrdinalIgnoreCase)) { continue }
          return $false
        }
      }
    }
    return $true
  } catch { return $false }
}
function Get-Rc1Step {
  # An rc.1 copy is never removed by Suliko. Which entry of $d293Uninstall names the user's way out?
  $state = Get-BbRegistration
  if ($state -ceq 'none') { return 'registration-missing' }
  if ($state -ceq 'registration-unreadable') { return $state }
  if (Test-BbFolderAbsent) { return 'program-folder-missing-rc1' }
  if ($state -ceq 'suliko-target') { return 'copy-replaced' }
  return $state
}
function Write-NewRecord([string]$Path, [string]$Record) {
  # Exclusive create: never overwrites a file that is already there.
  $stream = [IO.FileStream]::new($Path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try { $writer = [IO.StreamWriter]::new($stream); try { $writer.WriteLine($Record); $writer.Flush() } finally { $writer.Dispose() } } finally { $stream.Dispose() }
}
function Write-RefusalText([string[]]$Lines) {
  # Encode the fixed bilingual text explicitly even when the host stderr codepage is not UTF-8.
  $script:supportOnStop = $false
  $bytes = [Text.Encoding]::UTF8.GetBytes(($Lines -join [Environment]::NewLine) + [Environment]::NewLine)
  $stderr = [Console]::OpenStandardError()
  $stderr.Write($bytes, 0, $bytes.Length)
  $stderr.Flush()
}
# No support channel exists yet, so no text may send the user to one.
$noChannel = @('There is no Suliko support channel yet.', 'Suliko-ს მხარდაჭერის არხი ჯერ არ არსებობს.')
$noHelp = @("If this does not help, change nothing by hand. $($noChannel[0])", "თუ ეს არ დაგეხმარათ, ხელით არაფერი შეცვალოთ. $($noChannel[1])")
function Write-GeneralStop {
  Write-RefusalText @("Suliko setup stopped. Follow the error message if it names a step; otherwise you can run the same command again. $($noHelp[0])",
    "Suliko-ს დაყენების სკრიპტი შეჩერდა. თუ შეცდომის შეტყობინება კონკრეტულ ნაბიჯს ასახელებს, შეასრულეთ ის; თუ არა, შეგიძლიათ იგივე ბრძანება ხელახლა გაუშვათ. $($noHelp[1])")
}
function Write-D273Refusal([string]$Reason, [string[]]$Step = @()) {
  # Only for checks before the first deletion. $Step (EN, KA): what the user can do now, if anything.
  Write-RefusalText (@("D273 uninstall refused: Suliko could not verify that it may remove these files (reason: $Reason). A file or a Suliko record may have changed; BB self-update is one possible cause. Nothing was deleted. Preserve the marker, BB and UserData, and delete nothing by hand unless this output or the manual steps name it. Never delete foreign BB or UserData. Manual steps: https://github.com/dol-1/suliko-ide-ci/blob/main/site/docs/install.en.md (section `"Manual steps after a refusal`"). $($noChannel[0])",
    "D273 დეინსტალაციაზე უარი: Suliko-მ ვერ დაადასტურა, რომ ამ ფაილების წაშლის უფლება აქვს (მიზეზი: $Reason). შესაძლოა, ფაილი ან Suliko-ს ჩანაწერი შეიცვალა; ერთ-ერთი შესაძლო მიზეზია BB-ის თვითგანახლება. არაფერი წაშლილა. შეინახეთ ჩანაწერი, BB და UserData; ხელით არაფერი წაშალოთ, თუ ის აქ ან ხელით შესასრულებელ ნაბიჯებში არ წერია. უცხო BB და UserData არასოდეს წაშალოთ. ხელით შესასრულებელი ნაბიჯები: https://github.com/dol-1/suliko-ide-ci/blob/main/site/docs/install.ka.md (განყოფილება `"ხელით შესასრულებელი ნაბიჯები უარის შემდეგ`"). $($noChannel[1])") + $Step)
}
# D293: per category what the script really found (EN, KA). No text may advise deleting BB; removing
# it in Windows Settings may be named only as the user's own choice.
# $d293Uninstall: four entries each: finding (EN, KA) and what the user can do now (EN, KA).
$d293Install = @{
  'registered-elsewhere' = @("BB is already registered on this computer outside Suliko's folder. BB's installer, which Suliko runs, could remove that copy. If you use that BB, keep it and do not install Suliko's copy for now. If you decide yourself that you no longer need it, remove it in Windows Settings and run this setup again. If its files are already gone and Windows Settings cannot remove it, install BB again with its own official installer and then remove it there.",
    'ამ კომპიუტერზე BB უკვე რეგისტრირებულია Suliko-ს საქაღალდის გარეთ. BB-ის ინსტალატორმა, რომელსაც Suliko უშვებს, შეიძლება ის ასლი წაშალოს. თუ იმ BB-ს იყენებთ, დატოვეთ და Suliko-ს ასლს ჯერჯერობით ნუ დააყენებთ. თუ თავად გადაწყვეტთ, რომ აღარ გჭირდებათ, წაშალეთ ის Windows-ის პარამეტრებიდან და დაყენება ხელახლა გაუშვით. თუ მისი ფაილები უკვე აღარ არსებობს და Windows-ის პარამეტრებიდან ვერ იშლება, BB მისივე ოფიციალური ინსტალატორით ხელახლა დააყენეთ და შემდეგ იქიდან წაშალეთ.')
  'ownership-record-missing' = @("BB is registered in Suliko's folder, but Suliko's ownership record is missing or not valid. An earlier Suliko setup may have been interrupted, an older Suliko script may have installed this BB, or it may have been installed there separately; Suliko cannot tell which. If you use this BB, keep it. If it is ever removed in Windows Settings, run Suliko's uninstall and then this setup again.",
    'BB რეგისტრირებულია Suliko-ს საქაღალდეში, მაგრამ Suliko-ს მფლობელობის ჩანაწერი არ არსებობს ან არასწორია. შესაძლოა, Suliko-ს წინა დაყენება შეწყდა, ეს BB Suliko-ს უფრო ძველმა სკრიპტმა დააყენა ან ის იქ ცალკე დააყენეს; Suliko ვერ ადგენს, რომელი მოხდა. თუ ამ BB-ს იყენებთ, დატოვეთ. თუ ის ოდესმე Windows-ის პარამეტრებიდან წაიშლება, გაუშვით Suliko-ს დეინსტალაცია და შემდეგ ხელახლა ეს დაყენება.')
  'registration-incomplete' = @("BB's registration in Windows is incomplete, so Suliko cannot tell whose copy it belongs to. BB's own official installer can complete it; first copy any files of your own out of BB's folder, because the installer can delete them. This setup runs only when no BB is registered, so if you use BB, keep it and do not install Suliko's copy for now.",
    'BB-ის რეგისტრაცია Windows-ში არასრულია, ამიტომ Suliko ვერ ადგენს, რომელ ასლს ეკუთვნის ის. მისი შევსება BB-ის საკუთარ ოფიციალურ ინსტალატორს შეუძლია; მანამდე BB-ის საქაღალდიდან თქვენი ფაილები სხვაგან გადააკოპირეთ, რადგან ინსტალატორმა შეიძლება ისინი წაშალოს. ეს დაყენება მხოლოდ მაშინ მუშაობს, როცა BB რეგისტრირებული არ არის; ამიტომ, თუ BB-ს იყენებთ, დატოვეთ და Suliko-ს ასლს ჯერჯერობით ნუ დააყენებთ.')
  'registration-unreadable' = @("BB's registration in Windows could not be read, so Suliko cannot tell whether you already have BB. Restart Windows and run this setup again from the same Windows account.",
    'BB-ის რეგისტრაციის წაკითხვა Windows-ში ვერ მოხერხდა, ამიტომ Suliko ვერ ადგენს, გაქვთ თუ არა უკვე BB. გადატვირთეთ Windows და დაყენება Windows-ის იმავე ანგარიშიდან ხელახლა გაუშვით.')
  'shortcut-not-suliko' = @("A shortcut named bb on your desktop or in your Start menu does not open Suliko's BB, or it could not be read. BB's installer, which Suliko runs, would overwrite it. Rename that shortcut or move it elsewhere and run this setup again.",
    'სამუშაო მაგიდაზე ან Start მენიუში არის მალსახმობი სახელით bb, რომელიც Suliko-ს BB-ს არ ხსნის, ან მისი წაკითხვა ვერ მოხერხდა. BB-ის ინსტალატორი, რომელსაც Suliko უშვებს, მას გადააწერდა. გადაარქვით ამ მალსახმობს სახელი ან გადაიტანეთ სხვა ადგილას და დაყენება ხელახლა გაუშვით.')
}
$folderStep = @("If Windows Settings lists the BB from Suliko's folder, remove it only there and run this uninstall again. If it is not listed, you do not need that folder and you keep no files of your own in it, you can move the folder to the Recycle Bin and run this uninstall again; Suliko then removes only its own remaining files: $installTarget",
  "თუ Windows-ის პარამეტრებში Suliko-ს საქაღალდეში არსებული BB ჩანს, წაშალეთ ის მხოლოდ იქიდან და დეინსტალაცია ხელახლა გაუშვით. თუ იქ არ ჩანს, ეს საქაღალდე არ გჭირდებათ და მასში თქვენი ფაილები არ გაქვთ, შეგიძლიათ ის სანაგვეში (Recycle Bin) გადაიტანოთ და დეინსტალაცია ხელახლა გაუშვათ; Suliko მაშინ მხოლოდ საკუთარ დარჩენილ ფაილებს წაშლის: $installTarget")
$d293Uninstall = @{
  'registered-elsewhere' = @("the BB registered in Windows is outside Suliko's folder, and Suliko's BB folder still exists. You may have installed your own BB after Suliko.",
    'Windows-ში რეგისტრირებული BB Suliko-ს საქაღალდის გარეთაა, Suliko-ს BB-ის საქაღალდე კი ისევ არსებობს. შესაძლოა, Suliko-ს შემდეგ საკუთარი BB დააყენეთ.',
    $folderStep[0], $folderStep[1])
  'copy-replaced' = @("the BB in Suliko's folder could not be matched with the record made at setup. BB may have been installed again or updated there, or it was installed by an older Suliko script.",
    'ვერ დადასტურდა, რომ Suliko-ს საქაღალდეში არსებული BB დაყენებისას შექმნილ ჩანაწერს ემთხვევა. შესაძლოა, BB იქ ხელახლა დაყენდა ან განახლდა, ან ის Suliko-ს უფრო ძველმა სკრიპტმა დააყენა.',
    "Whether to keep this BB is your decision. If it is ever removed through Windows Settings, running this uninstall again finishes Suliko's own cleanup.",
    'ამ BB-ის შენარჩუნება თქვენი გადასაწყვეტია. თუ ის ოდესმე Windows-ის პარამეტრებიდან წაიშლება, ამ დეინსტალაციის ხელახლა გაშვება Suliko-ს საკუთარი ფაილების გასუფთავებას დაასრულებს.')
  'shortcut-not-suliko' = @("a shortcut named bb on your desktop or in your Start menu does not open Suliko's BB, or it could not be read. BB's uninstaller would delete it.",
    'სამუშაო მაგიდაზე ან Start მენიუში არის მალსახმობი სახელით bb, რომელიც Suliko-ს BB-ს არ ხსნის, ან მისი წაკითხვა ვერ მოხერხდა. BB-ის დეინსტალატორი მას წაშლიდა.',
    'Rename that shortcut or move it elsewhere and run this uninstall again.',
    'გადაარქვით ამ მალსახმობს სახელი ან გადაიტანეთ სხვა ადგილას და დეინსტალაცია ხელახლა გაუშვით.')
  'program-folder-missing' = @("Windows still has a BB registration, but Suliko's BB folder is gone. It may have been deleted or moved by hand.",
    'Windows-ში BB-ის რეგისტრაცია ისევ არსებობს, მაგრამ Suliko-ს BB-ის საქაღალდე აღარ არის. შესაძლოა, ის ხელით წაშალეს ან გადაიტანეს.',
    "If the folder is in the Recycle Bin, restore it and run this uninstall again. If not, first rename your own shortcut if it is named bb, because BB's installer would overwrite it. Then install BB again with its own official installer, remove it in Windows Settings, and then run this uninstall again.",
    'თუ საქაღალდე სანაგვეშია (Recycle Bin), აღადგინეთ და დეინსტალაცია ხელახლა გაუშვით. თუ არა, ჯერ საკუთარ მალსახმობს გადაარქვით სახელი, თუ მას bb ჰქვია, რადგან BB-ის ინსტალატორი მას გადააწერს. შემდეგ BB მისივე ოფიციალური ინსტალატორით ხელახლა დააყენეთ, წაშალეთ Windows-ის პარამეტრებიდან და შემდეგ ეს დეინსტალაცია ხელახლა გაუშვით.')
  'program-folder-missing-rc1' = @("Windows still has a BB registration, but the BB folder that v0.1.0-rc.1 installed is gone.",
    'Windows-ში BB-ის რეგისტრაცია ისევ არსებობს, მაგრამ v0.1.0-rc.1-ით დაყენებული BB-ის საქაღალდე აღარ არის.',
    "Suliko does not remove a BB that rc.1 installed; Windows Settings can. If the folder is in the Recycle Bin, restore it. If not, first rename your own shortcut if it is named bb, because BB's installer would overwrite it, and then install BB again with its own official installer. After that, remove BB in Windows Settings and run this uninstall again.",
    'rc.1-ით დაყენებულ BB-ს Suliko არ შლის; ის Windows-ის პარამეტრებიდან იშლება. თუ საქაღალდე სანაგვეშია (Recycle Bin), აღადგინეთ. თუ არა, ჯერ საკუთარ მალსახმობს გადაარქვით სახელი, თუ მას bb ჰქვია, რადგან BB-ის ინსტალატორი მას გადააწერს, და შემდეგ BB მისივე ოფიციალური ინსტალატორით ხელახლა დააყენეთ. ამის შემდეგ BB Windows-ის პარამეტრებიდან წაშალეთ და ეს დეინსტალაცია ხელახლა გაუშვით.')
  'bb-inside-suliko' = @("a BB registered in Windows is inside Suliko's own folder, or its location could not be determined with certainty. Suliko's cleanup could delete it.",
    'Windows-ში რეგისტრირებული BB Suliko-ს საკუთარ საქაღალდეშია, ან მისი მდებარეობა ზუსტად ვერ დადგინდა. Suliko-ს გასუფთავებამ შეიძლება ის წაშალოს.',
    'If you use that BB, keep it and leave the remaining Suliko files as they are. If you decide yourself to remove it, first copy your own files out of its folder, then remove it in Windows Settings and run this uninstall again.',
    'თუ იმ BB-ს იყენებთ, დატოვეთ და Suliko-ს დარჩენილი ფაილები უცვლელად დატოვეთ. თუ თავად გადაწყვეტთ მის წაშლას, ჯერ მისი საქაღალდიდან თქვენი ფაილები სხვაგან გადააკოპირეთ, შემდეგ BB Windows-ის პარამეტრებიდან წაშალეთ და ეს დეინსტალაცია ხელახლა გაუშვით.')
  'registration-missing' = @("Suliko's BB folder still exists, but BB is not registered in Windows.",
    'Suliko-ს BB-ის საქაღალდე ისევ არსებობს, მაგრამ BB Windows-ში რეგისტრირებული არ არის.',
    $folderStep[0], $folderStep[1])
  'registration-incomplete' = @("BB's registration in Windows is incomplete, so Suliko cannot tell whose copy it belongs to.",
    'BB-ის რეგისტრაცია Windows-ში არასრულია, ამიტომ Suliko ვერ ადგენს, რომელ ასლს ეკუთვნის ის.',
    "BB's own official installer can complete it; first copy any files of your own out of BB's folder. Whether to keep that BB is then your decision. If it is ever removed in Windows Settings, running this uninstall again finishes Suliko's own cleanup.",
    'მისი შევსება BB-ის საკუთარ ოფიციალურ ინსტალატორს შეუძლია; მანამდე BB-ის საქაღალდიდან თქვენი ფაილები სხვაგან გადააკოპირეთ. შემდეგ იმ BB-ის შენარჩუნება თქვენი გადასაწყვეტია. თუ ის ოდესმე Windows-ის პარამეტრებიდან წაიშლება, ამ დეინსტალაციის ხელახლა გაშვება Suliko-ს საკუთარი ფაილების გასუფთავებას დაასრულებს.')
  'registration-unreadable' = @("BB's registration in Windows could not be read, so Suliko cannot tell whose copy it belongs to.",
    'BB-ის რეგისტრაციის წაკითხვა Windows-ში ვერ მოხერხდა, ამიტომ Suliko ვერ ადგენს, რომელ ასლს ეკუთვნის ის.',
    'Restart Windows and run this uninstall again from the same Windows account.',
    'გადატვირთეთ Windows და დეინსტალაცია Windows-ის იმავე ანგარიშიდან ხელახლა გაუშვით.')
}
function Assert-NoForeignBbBeforeInstall([bool]$Downloaded) {
  $category = Get-BbRegistration
  if ($category -ceq 'none') {
    if (-not (Test-ForeignBbShortcut)) { return }
    $category = 'shortcut-not-suliko'
  }
  if ($category -ceq 'suliko-target') {
    try { Assert-OwnInstalledMarker | Out-Null; return } catch { $category = 'ownership-record-missing' }
  }
  $en = if ($Downloaded) { "BB's installer was not started; this run wrote only to Suliko's own folder." } else { 'Nothing was downloaded, installed or changed.' }
  $ka = if ($Downloaded) { 'BB-ის ინსტალატორი არ გაშვებულა; ცვლილება შეეხო მხოლოდ Suliko-ს საკუთარ საქაღალდეს.' } else { 'არაფერი ჩამოტვირთულა, დაყენებულა ან შეცვლილა.' }
  Write-RefusalText @("D293 install refused: $($d293Install[$category][0]) $en $($noHelp[0])", "D293 ინსტალაციაზე უარი: $($d293Install[$category][1]) $ka $($noHelp[1])")
  throw "D293 install refused (category=$category)"
}
function Deny-D293Uninstall([string]$Category, [bool]$SetupRemoved) {
  # This text already says exactly what is gone; no second closing text from Write-D273Incomplete.
  $script:deleting = $false
  $en = if ($SetupRemoved) { "Suliko's plugin setup (UserSetup) was already removed in this run. Nothing else was deleted and BB's uninstaller was not started." } else { "Nothing was deleted and BB's uninstaller was not started." }
  $ka = if ($SetupRemoved) { 'Suliko-ს პლაგინების საქაღალდე (UserSetup) ამ გაშვებისას უკვე წაიშალა. სხვა არაფერი წაშლილა და BB-ის დეინსტალატორი არ გაშვებულა.' } else { 'არაფერი წაშლილა და BB-ის დეინსტალატორი არ გაშვებულა.' }
  $text = $d293Uninstall[$Category]
  Write-RefusalText @("D293 uninstall refused: $($text[0]) $en Do not delete your own BB or BB's data. $($text[2]) $($noHelp[0])",
    "D293 დეინსტალაციაზე უარი: $($text[1]) $ka საკუთარი BB და BB-ის მონაცემები არ წაშალოთ. $($text[3]) $($noHelp[1])")
  throw "D293 uninstall refused (category=$Category)"
}
if ($Uninstall) {
  $supportOnStop = $true
  # D273 read-only native/cache preflight before D165 cleanup or NSIS execution.
  $blocker = 'none'; $step = @(); $reason = 'install-path'
  try {
    Assert-ManagedInstallPath
    $reason = 'cache-path'
    Assert-ManagedCachePath
    $reason = 'bb-record'
    $rc1Record = Test-Rc1Record
    if ($rc1Record -and (Test-BbAlreadyGone)) {
      # Nothing of BB is left. Only the checks of Suliko's own files below still apply.
    } elseif ($null -ne (Get-Item -LiteralPath $installedMarker -Force -ErrorAction SilentlyContinue)) {
      if ($rc1Record) { $step = $d293Uninstall[(Get-Rc1Step)][2..3] }
      $ownerUninstallerHash = Assert-OwnInstalledMarker
      if (-not (Test-BbAlreadyGone)) {
        $reason = 'bb-files'
        $blocker = Get-UninstallBlocker
        $uninstaller = Join-Path $installTarget 'Uninstall bb.exe'
        $installedExe = Join-Path $installTarget 'bb.exe'
        foreach ($file in @($uninstaller, $installedExe)) {
          $item = Get-Item -LiteralPath $file -Force -ErrorAction Stop
          if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Refusing invalid installed-app executable path' }
        }
        # D202: verify owned uninstaller digest before executing any installed payload.
        $currentUninstallerHash = (Get-FileHash -LiteralPath $uninstaller -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($currentUninstallerHash -cne $ownerUninstallerHash) {
          # The usual cause is an update of BB, which has a way out.
          if ($blocker -ceq 'copy-replaced') { $step = $d293Uninstall[$blocker][2..3] }
          throw 'D202 refused changed uninstaller executable; no execution or deletion'
        }
      }
    }
    $reason = 'installer-cache'
    $markerItem = Get-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    if ($null -ne $markerItem) {
      if ($markerItem.PSIsContainer -or ($markerItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Refusing nonregular ownership marker'
      }
      $record = [IO.File]::ReadAllText($marker).TrimEnd([char[]]@("`r","`n"))
      if ($record -cne $markerRecord) { throw 'Unrecognized ownership marker; preserving cache' }
      # For matching records, refuse changed/corrupted/redirected payloads.
      try { Test-CachedInstaller | Out-Null }
      catch {
        $step = @("The downloaded BB installer is no longer the file that Suliko saved. You can move it to the Recycle Bin and run this uninstall again: $dest",
          "BB-ის ჩამოტვირთული ინსტალატორი აღარ არის ის ფაილი, რომელიც Suliko-მ შეინახა. შეგიძლიათ ის სანაგვეში (Recycle Bin) გადაიტანოთ და დეინსტალაცია ხელახლა გაუშვათ: $dest")
        throw
      }
    }
  } catch {
    # These also explain why Suliko's program files are missing: name the real cause.
    if ($blocker -cin 'registered-elsewhere', 'program-folder-missing', 'registration-unreadable') { Deny-D293Uninstall $blocker $false }
    Write-D273Refusal $reason $step
    throw
  }
  # D293: the uninstaller deletes the registered folder, so it must be Suliko's own copy.
  if ($blocker -cne 'none') { Deny-D293Uninstall $blocker $false }
  # Also without any Suliko record of BB: the plugin cleanup below does not depend on one.
  if (-not (Test-BbOutsideSuliko)) { Deny-D293Uninstall 'bb-inside-suliko' $false }
  $d165root = Join-Path $env:LOCALAPPDATA 'SulikoIDE\UserSetup'
  $deleting = $false; $setupStarted = $false; $process = $null; $recordRemoved = $false
  $setupPresent = Test-Path -LiteralPath $d165root
  $installerPresent = Test-Path -LiteralPath $dest
  # Covers the rest of this block: no silent partial uninstall. The original error follows.
  trap { if ($deleting) { Write-D273Incomplete }; break }
  if (Test-Path -LiteralPath $d165root -PathType Container) {
    $nodeVersion = try { & node --version } catch { '' }
    if ($nodeVersion -cne 'v22.19.0') {
      Write-RefusalText @('D273 uninstall refused: the Suliko plugin setup can only be removed with Node.js 22.19.0, which was not found. This does not mean that BB or any Suliko file changed. Nothing was deleted. Install or select Node.js 22.19.0 and run the same uninstall command again.',
        'D273 დეინსტალაციაზე უარი: Suliko-ს პლაგინების საქაღალდის წასაშლელად საჭიროა Node.js 22.19.0, რომელიც ვერ მოიძებნა. ეს არ ნიშნავს, რომ BB ან Suliko-ს რომელიმე ფაილი შეიცვალა. არაფერი წაშლილა. დააყენეთ ან აირჩიეთ Node.js 22.19.0 და იგივე დეინსტალაციის ბრძანება ხელახლა გაუშვით.')
      throw 'Cannot safely uninstall tracked D165 provision without pinned Node 22.19.0'
    }
    # Last check before the first deletion.
    & node (Join-Path $PSScriptRoot 'd165-user-provision.mjs') --check-uninstall | Out-Null
    # D299: after exit 3 the plugin helper has already said all there is to say.
    if ($LASTEXITCODE -eq 3) { exit 3 }
    if ($LASTEXITCODE -ne 0) {
      Write-D273Refusal 'plugin-setup' @("The plugin setup folder is incomplete or holds something that is not Suliko's. Move your own files out of it, then move the folder to the Recycle Bin and run this uninstall again: $d165root",
        "პლაგინების საქაღალდე არასრულია ან მასში არის რაღაც, რაც Suliko-ს არ ეკუთვნის. თქვენი ფაილები იქიდან სხვაგან გადაიტანეთ, შემდეგ ეს საქაღალდე სანაგვეში (Recycle Bin) მოათავსეთ და დეინსტალაცია ხელახლა გაუშვით: $d165root")
      throw 'D165 owned provision check failed; nothing was deleted'
    }
    # Read again right before folders are deleted recursively.
    if (-not (Test-BbOutsideSuliko)) { Deny-D293Uninstall 'bb-inside-suliko' $false }
    $deleting = $true; $setupStarted = $true
    & node (Join-Path $PSScriptRoot 'd165-user-provision.mjs') --uninstall
    # This is the first deletion step, so nothing has been removed.
    if ($LASTEXITCODE -eq 3) { exit 3 }
    if ($LASTEXITCODE -ne 0) { throw 'D165 owned provision cleanup failed' }
    $setupStarted = $false
  }
  $deleting = $true
  Assert-ManagedInstallPath
  Assert-ManagedCachePath
  $ownsInstall = $null -ne (Get-Item -LiteralPath $installedMarker -Force -ErrorAction SilentlyContinue)
  $bbGone = $ownsInstall -and (Test-BbAlreadyGone)
  # An rc.1 record is accepted only here, where BB is gone and nothing is executed.
  if ($ownsInstall -and -not ($bbGone -and (Test-Rc1Record))) { $ownerUninstallerHash = Assert-OwnInstalledMarker }
  if ($bbGone) {
    # Only Suliko's own record is left; without it a later -Install works again.
    [IO.File]::Delete($installedMarker)
    $recordRemoved = $true
    Write-Output "D293 Suliko's BB was already removed; only the leftover Suliko record was deleted, and no BB was touched."
  } elseif ($ownsInstall) {
    $uninstaller = Join-Path $installTarget 'Uninstall bb.exe'
    $installedExe = Join-Path $installTarget 'bb.exe'
    foreach ($file in @($uninstaller, $installedExe)) {
      $item = Get-Item -LiteralPath $file -Force -ErrorAction Stop
      if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Refusing invalid installed-app executable path' }
    }
    # D202: verify owned uninstaller digest before executing any installed payload.
    $currentUninstallerHash = (Get-FileHash -LiteralPath $uninstaller -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($currentUninstallerHash -cne $ownerUninstallerHash) { throw 'D202 refused changed uninstaller executable; no execution or deletion' }
    # D293: re-read right before execution; BB can be registered elsewhere in the meantime.
    $blocker = Get-UninstallBlocker
    if ($blocker -cne 'none') { Deny-D293Uninstall $blocker ($setupPresent -and -not (Test-Path -LiteralPath $d165root)) }
    $process = Start-Process -FilePath $uninstaller -ArgumentList @('/S') -Wait -PassThru
    if ($process.ExitCode -ne 0 -or (Test-Path -LiteralPath $installedExe)) { throw 'User-only NSIS uninstall did not finish cleanly' }
    [IO.File]::Delete($installedMarker)
  } elseif (Test-Path -LiteralPath $installTarget) {
    Write-Output 'Untracked installed app preserved; no adoption or deletion.'
    Write-RefusalText @("Suliko's BB folder has no Suliko ownership record, so nothing in it was deleted. An earlier Suliko setup may have been interrupted, or BB may have been installed there separately. Whether to keep it is your decision; Suliko can be installed again only when this folder is gone. If BB is listed in Windows Settings, remove it only there, not by hand. $($noHelp[0])",
      "Suliko-ს BB-ის საქაღალდეს Suliko-ს მფლობელობის ჩანაწერი არ აქვს, ამიტომ იქ არაფერი წაშლილა. შესაძლოა, Suliko-ს წინა დაყენება შეწყდა ან BB იქ ცალკე დააყენეს. მისი შენარჩუნება თქვენი გადასაწყვეტია; Suliko-ს ხელახლა დაყენება მხოლოდ მაშინ შეიძლება, როცა ეს საქაღალდე აღარ არსებობს. თუ BB Windows-ის პარამეტრებში ჩანს, წაშალეთ მხოლოდ იქიდან და არა ხელით. $($noHelp[1])")
    $supportOnStop = $true
  }
  # Matching owner record AND verified bytes are mandatory to delete a cache asset.
  $markerItem = Get-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
  if ($null -ne $markerItem) {
    if ($markerItem.PSIsContainer -or ($markerItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      throw 'Refusing nonregular ownership marker'
    }
    $record = [IO.File]::ReadAllText($marker).TrimEnd([char[]]@("`r","`n"))
    if ($record -cne $markerRecord) { throw 'Unrecognized ownership marker; preserving cache' }
    # For matching records, refuse changed/corrupted/redirected payloads.
    if (Test-CachedInstaller) { [IO.File]::Delete($dest) }
    [IO.File]::Delete($marker)
  }
  if (Test-Path -LiteralPath $cache -PathType Container) {
    if (@(Get-ChildItem -LiteralPath $cache -Force).Count -eq 0) { Remove-Item -LiteralPath $cache }
  }
  Write-Output 'Suliko tracked cache cleanup finished; untracked files and BB user data untouched.'
} elseif ($Upgrade) {
  # D258: replaces only the plugin; BB itself is not touched. The helper makes every check and
  # prints every outcome.
  & node (Join-Path $PSScriptRoot 'd165-user-provision.mjs') --upgrade --plugin-sha $PluginSha --candidate-file $CandidateFile
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} elseif ($Install) {
  if (-not $AllowUnsignedVerified) {
    throw 'Official BB 0.49.0 Windows binary is Authenticode NotSigned. Explicit -AllowUnsignedVerified required; no publisher-signature assurance.'
  }
  $supportOnStop = $true
  # D293: first check of -Install, before any download, file, registry or provision change.
  Assert-NoForeignBbBeforeInstall $false
  # D112: refuse BB data that a newer BB has used, before any change. Read-only.
  # user-data: what Suliko's launcher opens; default: what BB opens without it.
  $dataMode = if ([string]::IsNullOrEmpty($PluginSha)) { 'default' } else { 'user-data' }
  $dataCheck = 5
  try { & node (Join-Path $PSScriptRoot 'd112-bb-data-guard.mjs') $dataMode | Out-Null; $dataCheck = $LASTEXITCODE } catch { $dataCheck = 5 }
  if ($dataCheck -eq 4) {
    # The check has printed the reason and what the user can do.
    $supportOnStop = $false
    throw 'D112 BB data check refused the installation; nothing was changed'
  }
  if ($dataCheck -ne 0) {
    if ($dataMode -ceq 'user-data') { throw 'D112 BB data check did not run; nothing was changed' }
    # Without -PluginSha setup requires no Node, and it does not open or change BB data itself.
    $bbData = if ([string]::IsNullOrWhiteSpace($env:BB_DATA_DIR)) { Join-Path $env:USERPROFILE '.bb' } else { $env:BB_DATA_DIR }
    if (Test-Path -LiteralPath (Join-Path $bbData 'bb.db')) {
      Write-RefusalText @('Warning: Suliko could not check whether a newer version of BB has already used your BB data; the check needs Node.js 22.19.0. Setup itself does not open or change that data. If you have used a BB newer than 0.49.0 on this computer, do not open this older one with the same data; keep using the newer BB.',
        'გაფრთხილება: Suliko-მ ვერ შეამოწმა, გამოიყენა თუ არა თქვენი BB მონაცემები BB-ის უფრო ახალმა ვერსიამ; შემოწმებას Node.js 22.19.0 სჭირდება. დაყენება ამ მონაცემებს თავად არ ხსნის და არ ცვლის. თუ ამ კომპიუტერზე 0.49.0-ზე ახალი BB გამოგიყენებიათ, იმავე მონაცემებით ეს უფრო ძველი ვერსია არ გახსნათ; გააგრძელეთ უფრო ახალი BB-ის გამოყენება.')
      $supportOnStop = $true
    }
  }
  # What can stop the plugin setup is checked while nothing is downloaded or installed yet, so
  # that the same command can simply be repeated. The helper prints the reason and the steps.
  # Over a BB that is already in Suliko's folder nothing is installed: that has its own refusal below.
  if (-not [string]::IsNullOrEmpty($PluginSha) -and -not (Test-Path -LiteralPath $installTarget)) {
    & node (Join-Path $PSScriptRoot 'd165-user-provision.mjs') --check-install | Out-Null
    if ($LASTEXITCODE -ne 0) { $supportOnStop = $false; throw 'D165 plugin setup check refused the installation; nothing was changed' }
  }
  Assert-ManagedInstallPath
  Assert-ManagedCachePath
  if (-not (Test-Path -LiteralPath $dest) -and -not (Test-Path -LiteralPath $marker)) {
    & $PSCommandPath -DownloadVerified | Out-Null
  }
  $markerItem = Get-Item -LiteralPath $marker -Force -ErrorAction Stop
  if ($markerItem.PSIsContainer -or ($markerItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid cached asset ownership marker' }
  if ([IO.File]::ReadAllText($marker).TrimEnd([char[]]@("`r","`n")) -cne $markerRecord) { throw 'Unowned cache asset refused' }
  Assert-Hash $dest | Out-Null
  Write-Output "D165_STAGE=official-cached-verified"
  $status = [string](Get-AuthenticodeSignature -LiteralPath $dest).Status
  if ($status -cne 'NotSigned') { throw 'Unexpected Windows official Authenticode status, refusing to execute' }
  if (Test-Path -LiteralPath $installTarget -ErrorAction SilentlyContinue -PathType Any) { throw 'Installation target already exists; no overwrite. If this is a copy that Suliko installed, run -Uninstall first.' }
  if (Test-Path -LiteralPath $installedMarker -ErrorAction SilentlyContinue -PathType Any) { throw 'Installation owner marker already exists; no overwrite. If BB was already removed, run -Uninstall first to clear the Suliko record.' }
  New-Item -ItemType Directory -Path $installRoot -Force | Out-Null
  Assert-ManagedInstallPath
  Assert-WitnessSupported
  # D293: the download can take minutes; re-read right before the official installer runs.
  Assert-NoForeignBbBeforeInstall $true
  $process = Start-Process -FilePath $dest -ArgumentList @('/S',("/D=" + $installTarget)) -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw 'Official BB user-only NSIS install failed' }
  foreach ($name in @('bb.exe','Uninstall bb.exe')) {
    $item = Get-Item -LiteralPath (Join-Path $installTarget $name) -Force -ErrorAction Stop
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unexpected installed-app executable type' }
  }
  $uninstallerPath = Join-Path $installTarget 'Uninstall bb.exe'
  $ownerUninstallerHash = (Get-FileHash -LiteralPath $uninstallerPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($ownerUninstallerHash -cnotmatch '^[a-f0-9]{64}$') { throw 'D202 cannot bind uninstaller digest to owner marker' }
  $installedRecord = $installedRecordPrefix + $ownerUninstallerHash
  # Exclusive owner marker, only after verified official install. On creation
  # failure preserve an untracked app rather than deleting foreign files.
  $copyValue = [guid]::NewGuid().ToString('n')
  foreach ($name in @('bb.exe','Uninstall bb.exe')) { Set-CopyStream (Join-Path $installTarget $name) $copyValue }
  Write-NewRecord $installedWitness (Get-WitnessRecord $installedRecord $copyValue)
  Write-NewRecord $installedMarker $installedRecord
  if (-not [string]::IsNullOrEmpty($PluginSha)) {
    Write-Output "D165_STAGE=official-installed"
    Write-Output "D165_STAGE=provision-start"
    & node (Join-Path $PSScriptRoot 'd165-user-provision.mjs') --install --plugin-sha $PluginSha --candidate-file $CandidateFile
    if ($LASTEXITCODE -ne 0) { throw 'D165 end-user published CLI + verified candidate provisioning failed' }
    Write-Output 'D165 verified official GUI + published CLI SEC02 and Hello from explicit candidate digest; no released RC/SEC04/beta claim.'
  } else {
    Write-Output 'D141 verified NotSigned official BB installed in current-user space; BB app only, without the Suliko plugin or a Suliko launcher. No provider keys, marketplace RC, public beta or SEC02 claim.'
    Write-Output "No Suliko launcher in this mode: opening BB directly uses BB's own telemetry setting."
    Write-Output 'ამ რეჟიმში Suliko-ს გამშვები არ იქმნება: მოქმედებს BB-ის საკუთარი ტელემეტრიის პარამეტრი.'
  }
} elseif ($DownloadVerified) {
  Assert-ManagedCachePath
  # Never overwrite an existing same-name user file or stale ownership record.
  if ($null -ne (Get-Item -LiteralPath $dest -Force -ErrorAction SilentlyContinue) -or
      $null -ne (Get-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue)) {
    throw 'Cache target already exists; refusing overwrite'
  }
  New-Item -ItemType Directory -Path $cache -Force | Out-Null
  $tmp = Join-Path $cache ([guid]::NewGuid().ToString('n') + '.download')
  try {
    Invoke-WebRequest -Uri $url -OutFile $tmp -MaximumRedirection 5
    Assert-Hash $tmp
    # .NET Move without overwrite is a same-volume atomic no-clobber create.
    [IO.File]::Move($tmp, $dest)
    # CreateNew refuses any concurrent/forged marker. If this fails, the
    # untracked verified file is deliberately left behind, never auto-deleted.
    $stream = [IO.FileStream]::new($marker, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try {
      $writer = [IO.StreamWriter]::new($stream)
      try { $writer.WriteLine($markerRecord); $writer.Flush() }
      finally { $writer.Dispose() }
    } finally { $stream.Dispose() }
    Write-Output "Verified official BB asset saved at: $dest"
    Write-Output 'It was NOT executed or installed.'
  } finally {
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force }
  }
} elseif (-not [string]::IsNullOrEmpty($VerifyFile)) {
  Assert-Hash $VerifyFile
} else {
  Write-Output "PREVIEW ONLY | official BB 0.49.0 | asset: $asset"
  Write-Output 'A real install, plugin configuration, and service changes are NOT implemented.'
}
