# Installing — current status

**No complete Suliko one-command installer is released.** Do not use experimental scripts as a production setup.

1. Use the [official BB release page](https://github.com/get-bb/bb/releases/tag/desktop-v0.49.0) for version 0.49.0. BB supports macOS arm64 desktop, and Windows x64/Linux x86_64 desktop as **alpha** packages, with limitations described in [upstream README](https://github.com/get-bb/bb/blob/desktop-v0.49.0/README.md). Windows desktop requires Git for Windows. Intel Macs can use the upstream `npx bb-app` fallback.
2. The public [Suliko setup preflight scripts](https://github.com/dol-1/suliko-ide-ci/tree/main/scripts) are **preview-only**, when available: `suliko-setup.sh --dry-run` or PowerShell `suliko-setup.ps1 -DryRun`. Optional verified downloads check a pinned SHA-256 and **never execute or install** downloaded assets. The scripts are under active CI testing; do not interpret a passing dry-run as an installed BB.
3. A real automated hardened-profile installer and marketplace setup require additional independent checks. Until this gate passes, do not turn on a remote-access endpoint or handle real private customer data.

## Starting BB and usage data

BB 0.49.0 sends anonymous usage data unless it is turned off. In the experimental Suliko setup:

- **Quit a running BB first, then start it with the Suliko launcher.** Setup prints the command at the end. On Linux or macOS it is `bash ~/.local/share/suliko-ide/UserSetup/launch-suliko.sh`. On Windows, in PowerShell 7, it is `pwsh -NoProfile -File "$env:LOCALAPPDATA\SulikoIDE\UserSetup\launch-suliko.ps1"`. The Linux staging-only mode uses `~/.local/bin/suliko-bb-desktop`. The full setup (unreleased) also makes an entry named **Suliko IDE** that starts this launcher: in the Start menu and on the desktop on Windows, in `~/Applications` on macOS, in the applications menu on Linux. Uninstall removes that entry, and only if it is still exactly the one that Suliko made.
- **Opening BB directly** (app icon, Start menu, AppImage file) leaves BB's own setting in force. To turn it off, open BB's Settings and switch off **Share anonymous usage data**. BB may send data before you do, and switching it off sends one last `telemetry_disabled` event.
- The full setup also saves `BB_TELEMETRY=false` in Suliko's own BB data (`UserData/env.json`), unless a value is already there. Uninstall keeps that file with your data.

## Windows: CLI only via WSL2; native GUI (D-174)

The pinned [official BB 0.49.0 bb-app documentation](https://github.com/get-bb/bb/blob/desktop-v0.49.0/packages/bb-app/README.md) supports **Windows CLI only inside Ubuntu WSL2**, using Linux paths; native PowerShell `bb project create` is not promised. The **official Windows Desktop GUI runs natively**, and isolated public CI previously verified a real installed `bb.exe` displaying Suliko Hello. D-174's integrated one-command installed GUI/SEC-02/loopback/safe-uninstall acceptance **has now passed isolated public CI on all three operating systems**, both [exact source 43743127349](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743127349) and [merged main 43743593613](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743593613). This **does not constitute a published installer, publisher signature, or independent security approval**.

The Windows installer is still **NotSigned**; SHA-256 does not replace publisher signing. No immutable RC tag, public beta, or independent SEC-04 sign-off has been issued. Do not run experimental setup scripts on personal or production computers.

[Windows trust and SHA-256](windows-trust.en.md) · [First steps](first-steps.en.md) · [Troubleshooting](troubleshooting.en.md)

**Windows trust warning (BB 0.49.0):** The official pinned Windows x64 installer has been SHA-256-verified against the official release digest, but a free Windows CI runner reported Authenticode **NotSigned**. Upstream states builds without a Windows signing certificate are unsigned and may trigger SmartScreen. SHA-256 authenticates correspondence to the reviewed release digest; it does **not** establish the publisher's code-signing identity. Following Claude's narrowly reviewed the approved D-090 trust boundary, a **separate disposable user-only Windows CI smoke** permits this exact official SHA-256-pinned `NotSigned` binary without treating it as a signed publisher identity: [GH Windows run 43550483976](https://github.com/dol-1/suliko-ide-ci/actions/runs/43550483976) completed SUCCESS for NSIS `/S` per-user install, 15-second GUI liveness and owned-file uninstall. A [later disposable public Windows-2022 run 43563716016](https://github.com/dol-1/suliko-ide-ci/actions/runs/43563716016) additionally verified an **actual official installed Windows Electron `bb.exe` displaying the Suliko Hello panel**, plus a *separate but same-run pinned-stock-source CLI* with loopback SEC-02 and Hello enabled; it does not prove a complete end-user installer. [Newer official installed Windows-2025 run 43569975316](https://github.com/dol-1/suliko-ide-ci/actions/runs/43569975316) also completed SUCCESS: unchanged pinned BB source compiled with a CI-temporary VS2026-compatible toolchain; the original `NotSigned` SHA-pinned installer genuinely displayed Hello in the installed `bb.exe`, while a separate same-job source CLI verified loopback SEC-02/Hello, followed by user-scoped uninstall under 900s. **The integrated one-command installation now passes synthetic three-OS CI only**, including genuine installed Windows official GUI and user-data-preserving uninstall ([exact main 43743593613](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743593613)). **No end-user release is approved**: official Windows publisher signing, immutable marketplace RC tag, independent SEC-04 review and public beta permission remain absent. Do not bypass SmartScreen or interpret CI success as a general installation endorsement. See the [upstream Windows packaging explanation](https://github.com/get-bb/bb/blob/desktop-v0.49.0/apps/desktop/README.md).

## Tested platform evidence, not a released installer

The following are **separate disposable GitHub-hosted CI experiments**, not instructions for installing Suliko on your own computer:

| Platform | What has been observed | Still missing |
| --- | --- | --- |
| Linux x86_64 | [Official SHA-verified AppImage with genuine installed Electron Hello GUI panel](https://github.com/dol-1/suliko-ide-ci/actions/runs/43570384603) passed in an unprivileged disposable home, with 15-second liveness, own-file cleanup under 900s and separate same-run pinned-source CLI live SEC-02/Hello. | One-command setup is verified **only in synthetic 3-OS CI** ([D174 main](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743593613)); public release, immutable RC tag and independent SEC04 remain unapproved |
| macOS Apple Silicon | [Official SHA-pinned signed DMG installed `bb.app` Hello GUI](https://github.com/dol-1/suliko-ide-ci/actions/runs/43571275903) passed in a disposable standard macOS-15 arm64 CI home: native `codesign --verify --deep --strict` **and** `spctl --assess --type execute` Gatekeeper checks (no explicit quarantine discard), genuine Hello Electron panel, 15-second liveness, separate same-run stock CLI live loopback SEC-02/Hello, user-owned cleanup under 900s. | One-command setup tested only in synthetic CI; immutable RC tag, independently reviewed release trust and notarization still unapproved |
| Windows x64 | Official SHA-pinned **`NotSigned`** NSIS installed non-admin on [free `windows-2025` run 43569975316](https://github.com/dol-1/suliko-ide-ci/actions/runs/43569975316), genuine installed `bb.exe` Hello GUI; same-job separate source CLI SEC-02/Hello, 15-second liveness and user-scoped uninstall under 900s. CI-only pinned native toolchain, upstream BB unchanged. | Publisher signing, immutable RC tag, public installer release and independent security review unapproved; actual integrated 3OS CI is GREEN only |

### D141 experimental one-entry native stage — CI only, not public setup

New `--install` / `--uninstall` (Linux/macOS) and explicit `-Install -AllowUnsignedVerified` / `-Uninstall` (Windows) entries now exist, **but are not released for real users**. Fresh disposable native CI success: [Windows-2025 43610379841](https://github.com/dol-1/suliko-ide-ci/actions/runs/43610379841) official fixed-SHA256 **NotSigned** user NSIS; [Linux 43611754307](https://github.com/dol-1/suliko-ide-ci/actions/runs/43611754307) verified user AppImage stage; [macOS 43612704684](https://github.com/dol-1/suliko-ide-ci/actions/runs/43612704684) official signed DMG user app, preserved quarantine, mandatory `codesign` and Gatekeeper `spctl`. All retained native installed GUI Hello and cleanup under 900s in these specific runner jobs.

**Current scope (supersedes the historical D141 partial integration):** [D174 merged-main run 43743593613](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743593613) proves one-command installation with genuine official Desktop GUI, same user-scoped CLI/own Hello plugin, strict hardened loopback SEC-02 and protected-data-preserving uninstall in **synthetic free public CI** on all three OSes. A released installer, immutable tagged RC marketplace, Windows publisher signature, independently signed SEC-04 and public beta are **NOT** established. Do not run experimental install modes on personal or production devices.

A CI job marked GREEN for **diagnostic inspection** must never be interpreted as an approved installation. The four beta gates, including three-platform setup and a live docs site, are not all met. Do not run unreleased Suliko scripts on production systems.

For provider configuration, use BB's official settings interface rather than posting key values anywhere. [Troubleshooting](troubleshooting.en.md) and [FAQ](faq.en.md) cover safe support requests.

## Copyable CI-only preview commands (not an installer)

These commands are executed verbatim on disposable GitHub Actions Windows/macOS/Linux runners by the D-190 docs-as-test check. They only print preflight details; do **not** install a package, enable services or bypass Windows publisher trust. Run them only in a checked-out synthetic CI repository, **not** on personal or production computers. The native Windows Desktop GUI path is separately covered by the strict D-165 3-OS CI; the BB CLI on Windows remains **Ubuntu WSL2 only**, never native PowerShell.

<!-- D190:POSIX -->
```bash
bash scripts/suliko-setup.sh --dry-run
```

<!-- D190:WINDOWS -->
```powershell
pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -DryRun
```

The check changes nothing. It lists every problem that would stop an installation, each with one next step in both languages: the computer, disk space, linked folders, a BB that is already there, an earlier Suliko, Node.js and npm, busy ports, your BB data. For the complete check use the install command with `--dry-run` in place of `--install` (`-DryRun` in place of `-Install`); then the plugin file is checked too. Exit codes: `0` no problem, `4` problems found, `2` wrong arguments. The internet connection is not checked.

The CI also reads PowerShell `--help` and refuses any output missing `WSL2`, `GUI` or `NotSigned`. Success is a **synthetic preview**, not a publisher signature, released RC tag or SEC-04 approval.

## D218 — RC tag native 3OS install commands, restricted to reviewed disposable CI

**Source checkpoint, not public beta/install advice:** immutable `suliko-hello/v0.1.0-rc.1` resolves to reviewed source commit `1c7470934ab694ce69ac92e70de300d6f6c50743`. The following literal commands are **CI fixture commands only**. `D218_CANDIDATE_PATH` is an isolated GitHub-runner-local file produced by independent same-tag candidate builders and verified against SHA-256 `8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a`; it is **not** a file users are asked to download. The test uses a temporary owned home on Ubuntu 24.04/macOS 15/Windows 2025, validates the genuine installed GUI/Hello, then uninstalls while preserving user data. Do not run on personal/production devices; Windows official publisher status remains **NotSigned** and BB CLI on Windows requires **WSL2**, while the Desktop GUI is native Windows. Remote remains mock-only.

Linux/macOS (Ubuntu 24.04, macOS 15; execute from pinned tag checkout only):

```bash
bash scripts/suliko-setup.sh --install --plugin-sha 8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a --candidate-file "$D218_CANDIDATE_PATH"
bash scripts/suliko-setup.sh --uninstall
```

Windows 2025 (execute only in isolated non-admin public runner against verified **NotSigned** official BB; never bypass SmartScreen on personal devices):

**Warning for `v0.1.0-rc.1`: on Windows, this install can remove a BB that you already have.** BB's own installer, which Suliko runs, first uninstalls the BB registered for your Windows user, wherever it is. Files that you stored inside that BB folder are lost with it. In the [measured case](https://github.com/dol-1/suliko-ide-ci/actions/runs/51284646882) BB's data outside the program folder was kept. If you install your own BB after Suliko, the uninstall of rc.1 can remove that copy. Do not run rc.1 on a computer that has your own BB. This problem (D293) stays in the published rc.1 tag. The unreleased source refuses in these cases, as described in the uninstall section below.

The Windows commands on this page need PowerShell 7 (`pwsh`). In Windows PowerShell 5.1 the current script stops at once and says so.

```powershell
pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -Install -AllowUnsignedVerified -PluginSha 8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a -CandidateFile $env:D218_CANDIDATE_PATH
pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -Uninstall
```

The D218 regression compares these exact KA/EN commands with the immutable tag's own `scripts/d165-native-one-command.mjs` argv, then actually runs the tag's installer and safe uninstall on all three native runners; the result is NOT a published signed installer, access to Remote, or pilot invitation.

## Uninstall: what is removed, and when Suliko refuses

**Unreleased change (D273/D292/D293), not part of `v0.1.0-rc.1`.** The rc.1 commands above run that tag's own scripts, which do not have the checks and messages described here.

The uninstall checks everything it tracks before the first deletion. Suliko does not delete BB user data (`UserData`).

**Plugin setup folder (unreleased, D299):** if it holds something that Suliko did not put there, the uninstall refuses, deletes nothing in that folder and names the items. Some files of yours are still deleted with it: files inside npm package folders, if the install has no file list (made before this change, including `v0.1.0-rc.1`); your content, if you wrote it over a Suliko file under the same name; and files named like operating-system metadata (`.DS_Store`, `Thumbs.db`, `desktop.ini`) or like BB's build output in the plugin's `dist` folder. Copy your own files elsewhere before you uninstall.

- **macOS:** Suliko removes `~/Applications/bb.app` only if its own marker is there and the app has a valid signature of the pinned BB publisher and BB's bundle identifier. A BB that has updated itself passes this check and **is removed**. **So is your own official BB, if you put it at that same path.** To keep it, move it to another folder before you uninstall.
- **Windows, uninstall:** Suliko removes BB only if the BB registered in Windows is the one in Suliko's folder and that copy still matches the record made at setup. The record covers the SHA-256 of BB's uninstaller and marks that show whether `bb.exe` or the uninstaller was replaced; the contents of `bb.exe` are not compared. A BB that was installed again or updated in that folder no longer matches, so the uninstall is refused and that BB stays. The same applies to a copy installed by an older Suliko script, including rc.1.
- **Windows, install:** Suliko refuses if a BB is already registered in Windows outside its own folder, or if a shortcut named `bb` on your desktop or in your Start menu does not open Suliko's BB. Your BB and the shortcut stay unchanged. Not tested yet: a standard (non-administrator) account, and BB running during the install.
- **Linux (D111):** Suliko now stages BB as `bb-x86_64.AppImage`. BB replaces a file with that name in place when it updates itself, so the Suliko launcher keeps working. After such an update the launcher starts a file that Suliko has not verified. The first install still requires the pinned SHA-256. Suliko removes the AppImage only if it is still that pinned file. Linux AppImages are not signed, so Suliko cannot tell an updated BB from another file: it removes its own files, leaves the changed AppImage and names it. While that file is there, a new install stops. Suliko installs BB 0.49.0, which may not start with data that a newer BB has already used, so keep that file if you want to go on using your BB data.
- **Linux, older installs (including rc.1):** they start BB under a file name with its version, and the launcher stops with "No such file or directory" after BB updates itself. If BB has **not** updated itself yet, the new scripts can move such an install to the new name: run the same install command again or, if you have the plugin setup (`UserSetup`), the uninstall and then the install. If BB **has** updated itself, Suliko cannot repair it: the install stops, changes nothing and names the newer file, because BB 0.49.0 may not start with data that a newer BB has already used. The uninstall still works and keeps `UserData` and the newer file.

If you already deleted the downloaded installer, or the BB app on macOS, the uninstall still works. On Windows it also works if you removed BB in Windows Settings: Suliko then cleans up only its own remaining files. If you only deleted BB's folder by hand, BB is still registered in Windows and the uninstall is refused; the message says how to continue. If you installed your own BB outside Suliko's folder and Suliko's copy is gone, the uninstall cleans up only Suliko's own files and does not touch your BB. If your BB is registered inside Suliko's folder, or its location cannot be determined with certainty, the uninstall is refused and nothing is deleted. These cleanups also work for a copy that rc.1 installed.

**If setup says that a newer version of BB has already used your BB data (unreleased, D112):** nothing was changed. BB 0.49.0, which Suliko installs, cannot open such data, so keep using the newer BB. To start again with empty BB data instead, if the message names Suliko's `UserData` folder: quit BB, run the Suliko uninstall command (it keeps `UserData`), rename that folder without deleting it, and run the same install command again. BB then no longer shows your earlier threads and settings. They stay in the renamed folder and come back when it has its old name again and a newer BB opens it. On Linux, setup can also name a newer BB file that is still in Suliko's folder; follow that message too.

**If the script prints "uninstall refused",** a check failed and nothing was deleted, unless the message says otherwise. **If it prints "uninstall incomplete",** a later step failed; the message lists what is already removed and what is kept. In both cases:

1. Follow only the step that the message gives, for example: quit BB and run the uninstall again, or move the named item to the Trash (Recycle Bin on Windows) and run it again. Suliko does not repair the installation or force a deletion by itself.
2. If the message gives no such step, or the step does not help, use only a matching step under "Manual steps after a refusal" below. If none matches, stop there and leave the remaining files as they are. There is no public support channel yet.
3. Do not edit a Suliko marker, and do not delete `UserData` or a BB that Suliko did not install.

## Manual steps after a refusal

**Unreleased, like the section above.** Use these steps only after the uninstall printed "uninstall refused" or "uninstall incomplete" and the step named in the message did not help. First quit BB completely, wait a minute and run the same uninstall command once more.

Rules for every step:

- Run the commands as your normal user, never with `sudo` or in an administrator shell. Do not edit or create a Suliko marker.
- Each command first checks Suliko's own record and moves nothing if the check fails. Files go to the Trash (Recycle Bin on Windows), so you can restore them. On macOS the name in the Trash gets the date, the time and a number. Do not empty the Trash until you are sure.
- No step removes BB user data (`UserData`, `.bb`) or a BB that you installed yourself. If you put your own BB where Suliko's copy was, stop and leave it.
- **Windows: local desktop session only.** Run these commands in a PowerShell window on the desktop where you are signed in, not over SSH or remote PowerShell and not from a service or scheduled task. There Windows would delete permanently instead of using the Recycle Bin, so the commands refuse and move nothing.
- After a step, run the same uninstall command again. The uninstall makes all its checks again and removes only what passes them.

**Plugin setup folder** (reason `plugin-setup`, Node.js 22.19.0 not available, or the message names `UserSetup`). Copy any files of your own out of `UserSetup` first. Do not use this step if the message says that a BB is inside Suliko's folder.

Linux (if `gio` is missing, move the folder to the Trash in your file manager after checking that `.suliko-owned-v1` in it starts with `SULIKO-IDE-OWN-PROVISION-v1`):

<!-- D295:LINUX-SETUP -->
```bash
[ ! -L ~/.local/share/suliko-ide ] && [ ! -L ~/.local/share/suliko-ide/UserSetup ] && grep -qx 'SULIKO-IDE-OWN-PROVISION-v1 [0-9a-f]\{64\}' ~/.local/share/suliko-ide/UserSetup/.suliko-owned-v1 && gio trash ~/.local/share/suliko-ide/UserSetup || echo 'Nothing was moved.'
```

macOS:

<!-- D295:MACOS-SETUP -->
```bash
[ ! -L ~/.local/share/suliko-ide ] && [ ! -L ~/.local/share/suliko-ide/UserSetup ] && grep -qx 'SULIKO-IDE-OWN-PROVISION-v1 [0-9a-f]\{64\}' ~/.local/share/suliko-ide/UserSetup/.suliko-owned-v1 && mkdir -p ~/.Trash && mv -n ~/.local/share/suliko-ide/UserSetup ~/.Trash/suliko-UserSetup-$(date +%Y%m%d-%H%M%S)-$RANDOM || echo 'Nothing was moved.'
```

Windows (PowerShell 7, local desktop session only). The command also moves nothing if a BB is inside `UserSetup`, or if it cannot tell where the BB registered in Windows is. If Windows offers to delete permanently instead of using the Recycle Bin, answer No:

<!-- D295:WINDOWS-SETUP -->
```powershell
& {
  $ErrorActionPreference = 'Stop'
  $plain = {
    param($path)
    $path = $path.Replace('/', '\') -replace '^\\\\\?\\(?=[A-Za-z]:)', '' -replace '(?<!^)\\+', '\'
    if ($path -notmatch '^[A-Za-z]:\\' -or $path.Substring(2) -match '[<>:"|?*%\x00-\x1f]|~\d|(\.| )(\\|$)') { throw 'A path cannot be compared with certainty.' }
    $path.TrimEnd('\')
  }
  try {
    $s = & $plain "$env:LOCALAPPDATA\SulikoIDE\UserSetup"
    for ($folder = $s; $folder; $folder = Split-Path $folder) {
      if ((Get-Item -LiteralPath $folder -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The folder is a link.' }
    }
    if ((Get-Content -LiteralPath "$s\.suliko-owned-v1" -Raw) -cnotmatch '^SULIKO-IDE-OWN-PROVISION-v1 [0-9a-f]{64}\s*$') { throw 'Suliko''s record does not match.' }
    if (Get-ChildItem -LiteralPath $s -Recurse -Force | Where-Object Name -in 'bb.exe', 'Uninstall bb.exe') { throw 'A BB is inside UserSetup.' }
    foreach ($hive in 'CurrentUser', 'LocalMachine') { foreach ($view in 'Registry64', 'Registry32') {
      $registered = $located = $false
      foreach ($place in 'Software', 'Software\Microsoft\Windows\CurrentVersion\Uninstall') {
        $key = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, $view).OpenSubKey("$place\2d84d6a4-3903-54d3-a782-c944fbc4ea95")
        if ($null -eq $key -or $key.ValueCount -eq 0) { continue }
        $registered = $true
        foreach ($name in 'InstallLocation', 'UninstallString', 'QuietUninstallString', 'DisplayIcon') {
          $value = $key.GetValue($name, $null, 'DoNotExpandEnvironmentNames')
          if ($null -eq $value) { continue }
          if ($name -in 'InstallLocation', 'UninstallString') { $located = $true }
          $form = if ($name -like '*UninstallString') { '^"([^"]+)"(\s.*)?$' } else { '^"?([^"]+?)"?(,\s*-?\d+)?$' }
          if ($value -isnot [string] -or $value -notmatch $form) { throw 'The BB registered in Windows has an unclear location.' }
          $bb = & $plain $Matches[1]
          if ("$bb\".StartsWith("$s\", 'OrdinalIgnoreCase')) { throw 'The BB registered in Windows is inside UserSetup.' }
          for ($up = $bb; $up.Length -gt 3 -and -not "$s\".StartsWith("$up\", 'OrdinalIgnoreCase'); $up = $up.Substring(0, $up.LastIndexOf('\'))) {
            if ((Get-Item -LiteralPath $up -Force -ErrorAction Ignore).LinkType -in 'Junction', 'SymbolicLink') { throw 'The BB registered in Windows is behind a link.' }
          }
        }
      }
      if ($registered -and -not $located) { throw 'The BB registered in Windows has no location.' }
    } }
    if (-not [Environment]::UserInteractive) { throw 'This is not a local desktop session: Windows would delete permanently.' }
  } catch { "Nothing was moved. $_"; return }
  Add-Type -AssemblyName Microsoft.VisualBasic
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($s, 'AllDialogs', 'SendToRecycleBin')
}
```

**Downloaded BB installer** (reason `installer-cache`: the file is no longer the one Suliko saved).

Linux:

<!-- D295:LINUX-INSTALLER -->
```bash
[ ! -L ~/.cache/suliko-ide ] && grep -qx 'SULIKO-IDE-VERIFIED-v1 bb-0.49.0-x86_64.AppImage 8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770' ~/.cache/suliko-ide/.suliko-managed-bb-0.49.0-x86_64.AppImage.sha256 && gio trash ~/.cache/suliko-ide/bb-0.49.0-x86_64.AppImage || echo 'Nothing was moved.'
```

macOS:

<!-- D295:MACOS-INSTALLER -->
```bash
[ ! -L ~/.cache/suliko-ide ] && grep -qx 'SULIKO-IDE-VERIFIED-v1 bb-0.49.0-arm64.dmg 5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17' ~/.cache/suliko-ide/.suliko-managed-bb-0.49.0-arm64.dmg.sha256 && mkdir -p ~/.Trash && mv -n ~/.cache/suliko-ide/bb-0.49.0-arm64.dmg ~/.Trash/suliko-bb-0.49.0-arm64.dmg-$(date +%Y%m%d-%H%M%S)-$RANDOM || echo 'Nothing was moved.'
```

Windows (PowerShell 7, local desktop session only). If Windows offers to delete permanently instead of using the Recycle Bin, answer No:

<!-- D295:WINDOWS-INSTALLER -->
```powershell
& {
  $ErrorActionPreference = 'Stop'
  $c = "$env:LOCALAPPDATA\SulikoIDE\Cache"
  $f = "$c\bb-0.49.0-x64.exe"
  try {
    for ($folder = $c; $folder; $folder = Split-Path $folder) {
      if ((Get-Item -LiteralPath $folder -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The folder is a link.' }
    }
    if ((Get-Content -LiteralPath "$c\.suliko-managed-bb-0.49.0-x64.exe.sha256" -Raw).TrimEnd() -cne 'SULIKO-IDE-VERIFIED-v1 bb-0.49.0-x64.exe 201b38136c30f37d17ee5fea88c7a91dde64e00ca4e583dfd5b3650e65c6aa2f') { throw 'Suliko''s record does not match.' }
    if ((Get-Item -LiteralPath $f -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The file is a link.' }
    if (-not [Environment]::UserInteractive) { throw 'This is not a local desktop session: Windows would delete permanently.' }
  } catch { "Nothing was moved. $_"; return }
  Add-Type -AssemblyName Microsoft.VisualBasic
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($f, 'AllDialogs', 'SendToRecycleBin')
}
```

**macOS only: a hidden `.suliko-uninstall.` folder from an earlier run.** It may hold BB or a part of it. In the Trash its name starts with `suliko-uninstall-`. If there are several such folders and one cannot be moved, the command names it after `Not moved:`; the others are already in the Trash.

<!-- D295:MACOS-LEFTOVER -->
```bash
n=0; grep -qx 'SULIKO-IDE-MAC-USER-APP-v1 bb-0.49.0-arm64.dmg 5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17' ~/Applications/.suliko-owned-bb-0.49.0-arm64.sha256 && mkdir -p ~/.Trash && for d in ~/Applications/.suliko-uninstall.*; do mv -n "$d" ~/.Trash/suliko-uninstall-$(date +%Y%m%d-%H%M%S)-$RANDOM && n=$((n+1)) || echo "Not moved: $d"; done; [ $n != 0 ] || echo 'Nothing was moved.'
```

**macOS only: the message says that `bb.app` carries extra data.** Use this only with that message. It checks the record and the publisher signature before it moves the app.

<!-- D295:MACOS-APP -->
```bash
[ ! -L ~/Applications ] && [ ! -L ~/Applications/bb.app ] && grep -qx 'SULIKO-IDE-MAC-USER-APP-v1 bb-0.49.0-arm64.dmg 5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17' ~/Applications/.suliko-owned-bb-0.49.0-arm64.sha256 && codesign --verify --deep -R '=identifier "dev.bb.desktop" and anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = "9QCU24SXK5"' ~/Applications/bb.app && mkdir -p ~/.Trash && mv -n ~/Applications/bb.app ~/.Trash/suliko-bb.app-$(date +%Y%m%d-%H%M%S)-$RANDOM || echo 'Nothing was moved.'
```

**Everything else stays.** If BB itself cannot be verified (a changed Linux AppImage, an updated or replaced BB on Windows, an app with another signature), Suliko has no safe command for it. Keep it, or remove it yourself in the normal way of your system if you are sure that you no longer want it. If the uninstall still refuses, stop and leave the remaining files as they are. There is no public support channel yet.
