# Suliko E1: official Windows x64 BB 0.49.0 verified preflight + explicit user-only experimental install.
# No service elevation, no BYO provider keys, no production claim; full E1/RC remains unapproved.
[CmdletBinding()]
param(
  [switch]$Help,
  [switch]$DryRun,
  [switch]$DownloadVerified,
  [switch]$Install,
  [switch]$AllowUnsignedVerified,
  [switch]$Uninstall,
  [string]$PluginSha,
  [string]$CandidateFile,
  [string]$VerifyFile
)
$ErrorActionPreference = 'Stop'
# D293: every stop of -Install/-Uninstall that has no refusal text of its own names the support route.
$supportOnStop = $false
trap { if ($supportOnStop) { Write-SupportRoute }; break }
if ($Help) {
  if ($DryRun -or $DownloadVerified -or $Install -or $Uninstall -or $AllowUnsignedVerified -or
    -not [string]::IsNullOrEmpty($PluginSha) -or -not [string]::IsNullOrEmpty($CandidateFile) -or
    -not [string]::IsNullOrEmpty($VerifyFile)) { throw 'D178 help must be standalone' }
  Write-Output 'Suliko E1 Windows setup (experimental CI-only, no released beta).'
  Write-Output 'Official BB CLI on Windows: ONLY inside Ubuntu WSL2 (Linux paths); native PowerShell BB project-create is not supported.'
  Write-Output 'Official BB Desktop GUI: native Windows x64; official 0.49.0 installer is NotSigned, SHA-256 is not publisher signature.'
  Write-Output 'Modes: -DryRun, -DownloadVerified, -Install -AllowUnsignedVerified -PluginSha <SHA256> -CandidateFile <absolute path>, -Uninstall.'
  Write-Output 'CLI upstream: https://github.com/get-bb/bb/blob/desktop-v0.49.0/packages/bb-app/README.md'
  Write-Output 'No release, remote deployment, SEC04 signed review or beta approval is implied.'
  return
}
if (-not [string]::IsNullOrEmpty($PluginSha) -or -not [string]::IsNullOrEmpty($CandidateFile)) {
  if (-not $Install -or $PluginSha -cnotmatch '^[a-f0-9]{64}$' -or -not [IO.Path]::IsPathRooted($CandidateFile)) {
    throw 'D165 explicit candidate requires -Install, lowercase SHA256 and absolute local file'
  }
  $item = Get-Item -LiteralPath $CandidateFile -Force -ErrorAction Stop
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'D165 candidate symlink/nonregular refused' }
  $got = (Get-FileHash -LiteralPath $CandidateFile -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($got -cne $PluginSha) { throw 'D165 candidate digest mismatch: fail closed' }
  if ((& node --version) -cne 'v22.19.0') { throw 'D165 requires reviewed Node 22.19.0' }
}
$modes = [int]$DryRun.IsPresent + [int]$DownloadVerified.IsPresent + [int]$Install.IsPresent + [int]$Uninstall.IsPresent + [int](-not [string]::IsNullOrEmpty($VerifyFile))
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

function Assert-ManagedCachePath {
  # Never follow a reparse-point/junction parent to remove unrelated data.
  foreach ($path in @((Join-Path $env:LOCALAPPDATA 'SulikoIDE'), $cache)) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
    if ($null -ne $item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      throw 'Refusing redirected Suliko cache path'
    }
  }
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
      if ($null -eq (Get-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue)) { continue }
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
  #   because BB's installer could not run the old uninstaller first;
  # - named stream missing or different: one of them was overwritten in place (E in run 51299807613).
  # Anything that cannot be read or does not match means refusal. Not detected: a program that
  # rewrites the bytes of an existing file without replacing or overwriting it as a whole.
  $state = Get-BbRegistration
  if ($state -ceq 'none') { return 'registration-missing' }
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
function Test-BbAlreadyGone {
  # The user removed Suliko's BB, for example in Windows Settings: no program folder, no registration.
  return ($null -eq (Get-Item -LiteralPath $installTarget -Force -ErrorAction SilentlyContinue)) -and ((Get-BbRegistration) -ceq 'none')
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
function Write-SupportRoute {
  Write-RefusalText @("Suliko setup stopped. Do not delete files by hand. If the error message does not say how to continue, contact Suliko support.",
    'Suliko-ს დაყენების სკრიპტი შეჩერდა. ფაილებს ხელით ნუ წაშლით. თუ შეცდომის შეტყობინება არ გეუბნებათ, როგორ გააგრძელოთ, მიმართეთ Suliko-ს მხარდაჭერას.')
}
function Write-D273Refusal {
  $script:supportOnStop = $false
  # Encode the fixed bilingual text explicitly even when the host stderr codepage is not UTF-8.
  $message = 'D273 uninstall refused: ownership or executable integrity changed after install; BB self-update is one possible cause. No removal authorized by this check. Preserve the marker, BB and UserData; use support to verify Suliko-owned files before manual cleanup. Never delete foreign BB or UserData.' + [Environment]::NewLine + 'D273 დეინსტალაციაზე უარი: მფლობელობის ჩანაწერი ან გამშვები ფაილი შეიცვალა; შესაძლო მიზეზია BB-ის თვითგანახლება. ეს შემოწმება წაშლის უფლებას არ იძლევა. შეინახეთ ჩანაწერი, BB და UserData; ხელით გასუფთავებამდე დახმარების გზით გადაამოწმეთ მხოლოდ Suliko-ს კუთვნილი ფაილები. უცხო BB და UserData არასოდეს წაშალოთ.' + [Environment]::NewLine
  $bytes = [Text.Encoding]::UTF8.GetBytes($message)
  $stderr = [Console]::OpenStandardError()
  $stderr.Write($bytes, 0, $bytes.Length)
  $stderr.Flush()
}
# D293: per category what the script really found (EN, KA). No text may advise deleting BB.
# In $d293Uninstall two more entries (EN, KA) can say what lets the user continue without support.
$d293Install = @{
  'registered-elsewhere' = @("BB is already registered on this computer outside Suliko's folder. BB's installer, which Suliko runs, could remove that copy. If you use that BB, keep it and do not install Suliko's copy for now. If only its registration is left, contact Suliko support.",
    'ამ კომპიუტერზე BB უკვე რეგისტრირებულია Suliko-ს საქაღალდის გარეთ. BB-ის ინსტალატორმა, რომელსაც Suliko უშვებს, შეიძლება ის ასლი წაშალოს. თუ იმ BB-ს იყენებთ, დატოვეთ და Suliko-ს ასლს ჯერჯერობით ნუ დააყენებთ. თუ მხოლოდ რეგისტრაციის ჩანაწერია დარჩენილი, მიმართეთ Suliko-ს მხარდაჭერას.')
  'ownership-record-missing' = @("BB is registered in Suliko's folder, but Suliko's ownership record is missing or not valid. An earlier Suliko setup may have been interrupted, or BB may have been installed there separately; Suliko cannot tell which. Contact Suliko support to continue.",
    'BB რეგისტრირებულია Suliko-ს საქაღალდეში, მაგრამ Suliko-ს მფლობელობის ჩანაწერი არ არსებობს ან არასწორია. შესაძლოა, Suliko-ს წინა დაყენება შეწყდა ან BB იქ ცალკე დააყენეს; Suliko ამას ვერ არჩევს. გასაგრძელებლად მიმართეთ Suliko-ს მხარდაჭერას.')
  'registration-incomplete' = @("BB's registration in Windows is incomplete, so Suliko cannot tell whose copy it belongs to. Contact Suliko support to continue.",
    'BB-ის რეგისტრაცია Windows-ში არასრულია, ამიტომ Suliko ვერ ადგენს, რომელ ასლს ეკუთვნის ის. გასაგრძელებლად მიმართეთ Suliko-ს მხარდაჭერას.')
  'registration-unreadable' = @("BB's registration in Windows could not be read, so Suliko cannot tell whether you already have BB. Contact Suliko support to continue.",
    'BB-ის რეგისტრაციის წაკითხვა Windows-ში ვერ მოხერხდა, ამიტომ Suliko ვერ ადგენს, გაქვთ თუ არა უკვე BB. გასაგრძელებლად მიმართეთ Suliko-ს მხარდაჭერას.')
  'shortcut-not-suliko' = @("A shortcut named bb on your desktop or in your Start menu does not open Suliko's BB, or it could not be read. BB's installer, which Suliko runs, would overwrite it. Rename that shortcut or move it elsewhere and run this setup again. If that does not help, contact Suliko support.",
    'სამუშაო მაგიდაზე ან Start მენიუში არის მალსახმობი სახელით bb, რომელიც Suliko-ს BB-ს არ ხსნის, ან მისი წაკითხვა ვერ მოხერხდა. BB-ის ინსტალატორი, რომელსაც Suliko უშვებს, მას გადააწერდა. გადაარქვით ამ მალსახმობს სახელი ან გადაიტანეთ სხვა ადგილას და დაყენება ხელახლა გაუშვით. თუ ეს არ დაგეხმარათ, მიმართეთ Suliko-ს მხარდაჭერას.')
}
$d293Uninstall = @{
  'registered-elsewhere' = @("the BB registered in Windows is outside Suliko's folder. You may have installed your own BB after Suliko.",
    'Windows-ში რეგისტრირებული BB Suliko-ს საქაღალდის გარეთაა. შესაძლოა, Suliko-ს შემდეგ საკუთარი BB დააყენეთ.')
  'copy-replaced' = @("the BB in Suliko's folder could not be matched with the record made at setup. BB may have been installed again or updated there, or it was installed by an older Suliko script.",
    'ვერ დადასტურდა, რომ Suliko-ს საქაღალდეში არსებული BB დაყენებისას შექმნილ ჩანაწერს ემთხვევა. შესაძლოა, BB იქ ხელახლა დაყენდა ან განახლდა, ან ის Suliko-ს უფრო ძველმა სკრიპტმა დააყენა.',
    "Whether to keep this BB is your decision. If it is ever removed through Windows Settings, running this uninstall again finishes Suliko's own cleanup.",
    'ამ BB-ის შენარჩუნება თქვენი გადასაწყვეტია. თუ ის ოდესმე Windows-ის პარამეტრებიდან წაიშლება, ამ დეინსტალაციის ხელახლა გაშვება Suliko-ს საკუთარი ფაილების გასუფთავებას დაასრულებს.')
  'shortcut-not-suliko' = @("a shortcut named bb on your desktop or in your Start menu does not open Suliko's BB, or it could not be read. BB's uninstaller would delete it.",
    'სამუშაო მაგიდაზე ან Start მენიუში არის მალსახმობი სახელით bb, რომელიც Suliko-ს BB-ს არ ხსნის, ან მისი წაკითხვა ვერ მოხერხდა. BB-ის დეინსტალატორი მას წაშლიდა.',
    'You can also rename that shortcut or move it elsewhere and run this uninstall again.',
    'ასევე შეგიძლიათ ამ მალსახმობს სახელი გადაარქვათ ან სხვა ადგილას გადაიტანოთ და დეინსტალაცია ხელახლა გაუშვათ.')
  'registration-missing' = @("Suliko's BB folder still exists, but BB is not registered in Windows.",
    'Suliko-ს BB-ის საქაღალდე ისევ არსებობს, მაგრამ BB Windows-ში რეგისტრირებული არ არის.')
  'registration-incomplete' = @("BB's registration in Windows is incomplete, so Suliko cannot tell whose copy it belongs to.",
    'BB-ის რეგისტრაცია Windows-ში არასრულია, ამიტომ Suliko ვერ ადგენს, რომელ ასლს ეკუთვნის ის.')
  'registration-unreadable' = @("BB's registration in Windows could not be read, so Suliko cannot tell whose copy it belongs to.",
    'BB-ის რეგისტრაციის წაკითხვა Windows-ში ვერ მოხერხდა, ამიტომ Suliko ვერ ადგენს, რომელ ასლს ეკუთვნის ის.')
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
  Write-RefusalText @("D293 install refused: $($d293Install[$category][0]) $en", "D293 ინსტალაციაზე უარი: $($d293Install[$category][1]) $ka")
  throw "D293 install refused (category=$category)"
}
function Deny-D293Uninstall([string]$Category, [bool]$SetupRemoved) {
  $en = if ($SetupRemoved) { "BB's uninstaller was not started, but Suliko's plugin setup may already have been removed in this run." } else { "Nothing was deleted and BB's uninstaller was not started." }
  $ka = if ($SetupRemoved) { 'BB-ის დეინსტალატორი არ გაშვებულა, მაგრამ Suliko-ს პლაგინის ფაილები ამ გაშვებისას შესაძლოა უკვე წაიშალა.' } else { 'არაფერი წაშლილა და BB-ის დეინსტალატორი არ გაშვებულა.' }
  Write-RefusalText @(
    "D293 uninstall refused: $($d293Uninstall[$Category][0]) $en Keep BB and its data, and do not delete files by hand; contact Suliko support to remove the remaining Suliko files. $($d293Uninstall[$Category][2])",
    "D293 დეინსტალაციაზე უარი: $($d293Uninstall[$Category][1]) $ka შეინარჩუნეთ BB და მისი მონაცემები და ფაილებს ხელით ნუ წაშლით. Suliko-ს დარჩენილი ფაილების მოსაშორებლად მიმართეთ Suliko-ს მხარდაჭერას. $($d293Uninstall[$Category][3])")
  throw "D293 uninstall refused (category=$Category)"
}
if ($Uninstall) {
  $supportOnStop = $true
  # D273 read-only native/cache preflight before D165 cleanup or NSIS execution.
  $blocker = 'none'
  try {
    Assert-ManagedInstallPath
    Assert-ManagedCachePath
    if ($null -ne (Get-Item -LiteralPath $installedMarker -Force -ErrorAction SilentlyContinue)) {
      $ownerUninstallerHash = Assert-OwnInstalledMarker
      if (-not (Test-BbAlreadyGone)) {
        $blocker = Get-UninstallBlocker
        $uninstaller = Join-Path $installTarget 'Uninstall bb.exe'
        $installedExe = Join-Path $installTarget 'bb.exe'
        foreach ($file in @($uninstaller, $installedExe)) {
          $item = Get-Item -LiteralPath $file -Force -ErrorAction Stop
          if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Refusing invalid installed-app executable path' }
        }
        # D202: verify owned uninstaller digest before executing any installed payload.
        $currentUninstallerHash = (Get-FileHash -LiteralPath $uninstaller -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($currentUninstallerHash -cne $ownerUninstallerHash) { throw 'D202 refused changed uninstaller executable; no execution or deletion' }
      }
    }
    $markerItem = Get-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    if ($null -ne $markerItem) {
      if ($markerItem.PSIsContainer -or ($markerItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Refusing nonregular ownership marker'
      }
      $record = [IO.File]::ReadAllText($marker).TrimEnd([char[]]@("`r","`n"))
      if ($record -cne $markerRecord) { throw 'Unrecognized ownership marker; preserving cache' }
      # For matching records, refuse changed/missing/corrupted/redirected payloads.
      Assert-Hash $dest | Out-Null
    }
  } catch {
    # The user's later BB install removes Suliko's program files too: name the real cause.
    if ($blocker -ceq 'registered-elsewhere') { Deny-D293Uninstall $blocker $false }
    Write-D273Refusal; throw
  }
  # D293: the uninstaller deletes the registered folder, so it must be Suliko's own copy.
  if ($blocker -cne 'none') { Deny-D293Uninstall $blocker $false }
  $d165root = Join-Path $env:LOCALAPPDATA 'SulikoIDE\UserSetup'
  if (Test-Path -LiteralPath $d165root -PathType Container) {
    if ((& node --version) -cne 'v22.19.0') { throw 'Cannot safely uninstall tracked D165 provision without pinned Node' }
    & node (Join-Path $PSScriptRoot 'd165-user-provision.mjs') --uninstall
    if ($LASTEXITCODE -ne 0) { throw 'D165 owned provision cleanup failed' }
  }
  Assert-ManagedInstallPath
  Assert-ManagedCachePath
  $ownsInstall = $null -ne (Get-Item -LiteralPath $installedMarker -Force -ErrorAction SilentlyContinue)
  if ($ownsInstall) { $ownerUninstallerHash = Assert-OwnInstalledMarker }
  if ($ownsInstall -and (Test-BbAlreadyGone)) {
    # Only Suliko's own record is left; without it a later -Install works again.
    [IO.File]::Delete($installedMarker)
    Write-Output 'D293 BB was already removed; only the leftover Suliko record was deleted.'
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
    if ($blocker -cne 'none') { Deny-D293Uninstall $blocker $true }
    $process = Start-Process -FilePath $uninstaller -ArgumentList @('/S') -Wait -PassThru
    if ($process.ExitCode -ne 0 -or (Test-Path -LiteralPath $installedExe)) { throw 'User-only NSIS uninstall did not finish cleanly' }
    [IO.File]::Delete($installedMarker)
  } elseif (Test-Path -LiteralPath $installTarget) {
    Write-Output 'Untracked installed app preserved; no adoption or deletion.'
    Write-RefusalText @("Suliko's BB folder has no Suliko ownership record, so nothing in it was deleted. An earlier Suliko setup may have been interrupted, or BB may have been installed there separately. Do not delete it by hand; contact Suliko support.",
      'Suliko-ს BB-ის საქაღალდეს Suliko-ს მფლობელობის ჩანაწერი არ აქვს, ამიტომ იქ არაფერი წაშლილა. შესაძლოა, Suliko-ს წინა დაყენება შეწყდა ან BB იქ ცალკე დააყენეს. ხელით ნუ წაშლით; მიმართეთ Suliko-ს მხარდაჭერას.')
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
    # For matching records, refuse changed/missing/corrupted/redirected payloads.
    Assert-Hash $dest | Out-Null
    [IO.File]::Delete($dest)
    [IO.File]::Delete($marker)
  }
  if (Test-Path -LiteralPath $cache -PathType Container) {
    if (@(Get-ChildItem -LiteralPath $cache -Force).Count -eq 0) { Remove-Item -LiteralPath $cache }
  }
  Write-Output 'Suliko tracked cache cleanup finished; untracked files and BB user data untouched.'
} elseif ($Install) {
  if (-not $AllowUnsignedVerified) {
    throw 'Official BB 0.49.0 Windows binary is Authenticode NotSigned. Explicit -AllowUnsignedVerified required; no publisher-signature assurance.'
  }
  $supportOnStop = $true
  # D293: first check of -Install, before any download, file, registry or provision change.
  Assert-NoForeignBbBeforeInstall $false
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
  if (Test-Path -LiteralPath $installTarget -ErrorAction SilentlyContinue -PathType Any) { throw 'Installation target already exists; no overwrite' }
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
    Write-Output 'D141 verified NotSigned official BB installed in current-user space; launcher only. No provider keys, marketplace RC, public beta or SEC02 claim.'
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
