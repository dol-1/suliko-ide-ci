# The shortcut "Suliko IDE" on the desktop and in the Start menu. It starts the launcher that setup
# made, so BB opens with Suliko's settings and data folder. suliko-setup.ps1 dot-sources this file.
# BB's own shortcut (bb.lnk) is neither read nor changed here. A shortcut counts as Suliko's, and may
# be replaced or removed, only if it starts exactly that launcher.
# UTF-8 without a BOM: only PowerShell 7 comes here, suliko-setup.ps1 stops an older one before.
function Initialize-SulikoShortcut {
  if ('SulikoShortcut.Link' -as [type]) { return }
  # WScript.Shell is not used: it loses non-ANSI characters, for example a Georgian user name.
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
namespace SulikoShortcut {
  [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellLinkW {
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int size, IntPtr data, uint flags);
    void GetIDList(out IntPtr list);
    void SetIDList(IntPtr list);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text, int size);
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder folder, int size);
    void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string folder);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text, int size);
    void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string text);
    void GetHotkey(out ushort key);
    void SetHotkey(ushort key);
    void GetShowCmd(out int command);
    void SetShowCmd(int command);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int size, out int index);
    void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string file, int index);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
    void Resolve(IntPtr window, uint flags);
    void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
  }
  [ComImport, Guid("00000109-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPersistStream { void GetClassID(out Guid id); [PreserveSig] int IsDirty(); void Load(IStream stream); }
  [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
  class ShellLink { }
  public static class Link {
    [DllImport("shlwapi.dll")]
    static extern IStream SHCreateMemStream(byte[] data, uint size);
    public static void Save(string file, string target, string arguments, string folder, string icon, string text) {
      object link = new ShellLink();
      try {
        IShellLinkW shell = (IShellLinkW)link;
        shell.SetPath(target);
        shell.SetArguments(arguments);
        shell.SetWorkingDirectory(folder);
        shell.SetIconLocation(icon, 0);
        shell.SetDescription(text);
        shell.SetShowCmd(7); // minimized: the launcher's window only waits for BB to start
        ((IPersistFile)link).Save(file, true);
      } finally { Marshal.FinalReleaseComObject(link); }
    }
    // Takes the bytes of a shortcut, so the shell never opens, and never repairs, the user's file itself.
    public static string[] Read(byte[] data) {
      object link = new ShellLink();
      try {
        ((IPersistStream)link).Load(SHCreateMemStream(data, (uint)data.Length));
        StringBuilder target = new StringBuilder(1024), arguments = new StringBuilder(2048);
        ((IShellLinkW)link).GetPath(target, target.Capacity, IntPtr.Zero, 0);
        ((IShellLinkW)link).GetArguments(arguments, arguments.Capacity);
        return new string[] { target.ToString(), arguments.ToString() };
      } finally { Marshal.FinalReleaseComObject(link); }
    }
  }
}
'@
}
function Get-SulikoLauncher { return Join-Path $installRoot 'UserSetup\launch-suliko.ps1' }
function Get-SulikoShortcutArguments { return "-NoProfile -File `"$(Get-SulikoLauncher)`"" }
function Get-SulikoShortcutLinks {
  foreach ($folder in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
    if (-not [string]::IsNullOrEmpty($folder)) { Join-Path $folder 'Suliko IDE.lnk' }
  }
}
function Get-SulikoShortcutState([string]$Link) {
  # absent | own | foreign. Whatever cannot be read is not Suliko's.
  try { $item = Get-Item -LiteralPath $Link -Force -ErrorAction Stop }
  catch [System.Management.Automation.ItemNotFoundException] { return 'absent' } catch { return 'foreign' }
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -gt 65536) { return 'foreign' }
  try {
    Initialize-SulikoShortcut
    $target, $arguments = [SulikoShortcut.Link]::Read([IO.File]::ReadAllBytes($Link))
    if ([IO.Path]::GetFileName($target) -ieq 'pwsh.exe' -and $arguments -ceq (Get-SulikoShortcutArguments)) { return 'own' }
  } catch { }
  return 'foreign'
}
function Get-SulikoShell {
  # The folder of the running PowerShell can carry a version number (Microsoft Store), so it is not used.
  $fixed = Join-Path "$env:ProgramFiles" 'PowerShell\7\pwsh.exe'
  if (Test-Path -LiteralPath $fixed -PathType Leaf) { return $fixed }
  return (Get-Command pwsh.exe -CommandType Application -TotalCount 1 -ErrorAction Stop).Source
}
# Neither of these ever stops setup: the launcher works without the shortcut.
function Add-SulikoShortcut {
  $made = $false
  foreach ($link in @(Get-SulikoShortcutLinks)) {
    try {
      if ((Get-SulikoShortcutState $link) -ceq 'foreign') { throw 'not made by Suliko' }
      Initialize-SulikoShortcut
      [SulikoShortcut.Link]::Save($link, (Get-SulikoShell), (Get-SulikoShortcutArguments), (Split-Path (Get-SulikoLauncher) -Parent),
        (Join-Path $installTarget 'bb.exe'), "Opens BB with Suliko's settings and its own data folder")
      if ((Get-SulikoShortcutState $link) -cne 'own') { throw 'could not be read back' }
      $made = $true
    } catch {
      Write-RefusalText @("The shortcut `"Suliko IDE`" was not made: $link. Use the launcher command above.",
        "მალსახმობი `"Suliko IDE`" არ შეიქმნა: $link. გამოიყენეთ გამშვების ზემოთ მოცემული ბრძანება.")
    }
  }
  if ($made) {
    Write-Output "Or open `"Suliko IDE`" from the Start menu or the desktop. BB's own icon does not use Suliko's settings."
    Write-Output 'ან გახსენით "Suliko IDE" Start მენიუდან ან სამუშაო მაგიდიდან. BB-ის საკუთარი ხატულა Suliko-ს პარამეტრებს არ იყენებს.'
  }
}
function Remove-SulikoShortcut {
  foreach ($link in @(Get-SulikoShortcutLinks)) {
    $state = Get-SulikoShortcutState $link
    if ($state -ceq 'absent') { continue }
    try {
      if ($state -cne 'own') { throw 'not made by Suliko' }
      [IO.File]::Delete($link)
    } catch {
      Write-RefusalText @("Left in place, because Suliko did not make it like this or could not delete it: $link",
        "ადგილზე დარჩა, რადგან Suliko-ს ის ასეთი არ შეუქმნია ან მისი წაშლა ვერ მოხერხდა: $link")
    }
  }
}
