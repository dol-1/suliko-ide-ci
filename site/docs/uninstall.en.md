# Uninstalling the Suliko IDE preview — Windows, macOS and Linux

**Source-only preview. Suliko IDE is not a released public beta.** This page describes what the repository's own `suliko-setup` scripts do when asked to uninstall. It is an informational guide, not a download or installation invitation. The scripts are run from a checkout of the repository, the same way as the documented preview commands.

## Before you start

The uninstall command removes only what the Suliko setup scripts themselves created and can prove they own. Supported platforms are Windows x64, macOS arm64 and Linux x86_64, as a normal (non-administrator) user. Run the dry-run first. It only prints a preview line and changes nothing; it does **not** list what an uninstall would remove.

```sh
bash scripts/suliko-setup.sh --dry-run
```

```powershell
pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -DryRun
```

If you also installed the Suliko plugin candidate with the setup script, uninstall needs the reviewed Node 22.19.0 on your path to remove it. Without it the script stops with an error instead of guessing.

## Windows

Run in PowerShell, from the repository checkout:

```powershell
pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -Uninstall
```

The script first removes the Suliko-owned plugin/CLI setup (if one exists), then checks the installed-app owner marker. It runs the official BB uninstaller (`Uninstall bb.exe`, silent mode) only if that file's SHA-256 still equals the digest recorded in the owner marker when it was installed. Finally it removes the cached official installer and its marker, but only if the marker text is the expected one and the installer's SHA-256 still matches.

## macOS

Run in Terminal, from the repository checkout:

```sh
bash scripts/suliko-setup.sh --uninstall
```

The script removes the Suliko-owned plugin/CLI setup (if one exists). For the app, it removes `bb.app` from your own `Applications` folder only if the owner marker has the exact expected content, the app is a regular, unmodified bundle and its code signature still verifies. If an app exists without that marker, it is preserved and never adopted. The cached official installer is removed only with its matching marker and SHA-256.

## Linux

Run in a terminal, from the repository checkout, as a normal user (not root):

```sh
bash scripts/suliko-setup.sh --uninstall
```

The script removes the Suliko-owned plugin/CLI setup (if one exists), then removes the staged AppImage, its owner marker and the `suliko-bb-desktop` launcher link, but only when the owner marker is valid, the launcher points at that staged file and the AppImage's SHA-256 still matches. The cached official installer is removed only with its matching marker and SHA-256.

## What is removed and what stays

**Removed, only when ownership is proven:** the Suliko-owned plugin/CLI setup folder and launcher, the staged or installed official BB app that Suliko itself placed, and the cached official installer download with its marker. Empty Suliko folders are then tidied up.

**Kept:** your BB user data and projects (the scripts never delete the user data folder), any BB installation that was already there before Suliko or that has no valid Suliko owner marker, and any other file in the Suliko cache folder. The scripts do not read or delete provider keys. What the official BB uninstaller removes on Windows is decided by BB and is not described here.

## How to verify

These commands only read. A missing path is the expected result; "No such file" or `False` means it is gone. A path that still exists was either not Suliko-owned (kept on purpose) or belongs to data that is preserved.

Windows:

```powershell
Test-Path -LiteralPath "$env:LOCALAPPDATA\SulikoIDE\InstalledBB"
Test-Path -LiteralPath "$env:LOCALAPPDATA\SulikoIDE\UserSetup"
```

macOS:

```sh
ls -ld "$HOME/Applications/bb.app" "$HOME/Applications/.suliko-owned-bb-0.49.0-arm64.sha256" "$HOME/.local/share/suliko-ide/UserSetup"
```

Linux:

```sh
ls -l "$HOME/.local/bin/suliko-bb-desktop" "$HOME/.local/share/suliko-ide" "$HOME/.cache/suliko-ide"
```

On Linux and macOS the `suliko-ide` folder may still contain your preserved `UserData`. The scripts end with a line saying that untracked files and BB data are untouched.

## If uninstall refuses

The scripts fail closed. Typical refusal messages are `Invalid ownership marker; refusing removal`, `Refusing unowned stage/launcher: missing or invalid ownership marker`, `Refusing to remove tampered signed app bundle` and `D202 refused changed uninstaller executable; no execution or deletion`. A refusal means the file did not match what Suliko recorded, so it is not safe to treat as Suliko's.

Safe action: **stop**, keep all data and files as they are, and do not repeat the command with changes. Steps run in order and each step checks ownership on its own, so a step that ran before the refusing one is not undone. Do not edit or recreate marker files and do not delete unfamiliar folders by hand to make the command pass. Collect a redacted read-only report, which writes only a new file and contains no logs, credentials or private paths:

```sh
node scripts/suliko-doctor.mjs --live --bundle NEWFILE.json
```

Then contact the maintainers with that report, the OS and the refusal message only, using the non-sensitive [pilot feedback](pilot.en.md) path. Never attach credentials, raw logs or private paths.

[Install status](install.en.md) · [Windows trust](windows-trust.en.md) · [macOS and Linux trust](macos-linux-trust.en.md) · [Privacy](privacy.en.md) · [Troubleshooting](troubleshooting.en.md)
