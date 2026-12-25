#!/usr/bin/env bash
# The menu entry "Suliko IDE" on macOS and Linux. It starts the launcher that setup made, so BB opens
# with Suliko's settings and data folder. suliko-setup.sh sources this file.
# BB's own icon and menu entry are neither read nor changed. An entry counts as Suliko's, and may
# be replaced or removed, only if it holds nothing but exactly what is written here.
shortcut_mac="$HOME/Applications/Suliko IDE.app"
shortcut_linux="$HOME/.local/share/applications/suliko-ide.desktop"
shortcut_launcher="$HOME/.local/share/suliko-ide/UserSetup/launch-suliko.sh"
shortcut_label() { if [[ "$asset" = *.dmg ]]; then printf '~/Applications/Suliko IDE.app'; else printf '~/.local/share/applications/suliko-ide.desktop'; fi; }
shortcut_desktop_text() {
  printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Version=1.0' 'Name=Suliko IDE' \
    "Comment=Opens BB with Suliko's settings and its own data folder" \
    'Comment[ka]=ხსნის BB-ს Suliko-ს პარამეტრებით და საკუთარი მონაცემთა საქაღალდით' \
    "Exec=bash \"$shortcut_launcher\"" 'Icon=applications-development' 'Terminal=false' 'Categories=Development;'
}
# Without LSArchitecturePriority macOS would offer to install Rosetta for a program that is a script.
shortcut_plist_text() {
  printf '%s\n' '<?xml version="1.0" encoding="UTF-8"?>' \
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">' \
    '<plist version="1.0"><dict>' \
    '<key>CFBundleName</key><string>Suliko IDE</string>' \
    '<key>CFBundleDisplayName</key><string>Suliko IDE</string>' \
    '<key>CFBundleIdentifier</key><string>io.github.dol-1.suliko-ide.launcher</string>' \
    '<key>CFBundleExecutable</key><string>suliko-ide</string>' \
    '<key>CFBundlePackageType</key><string>APPL</string>' \
    '<key>CFBundleShortVersionString</key><string>1.0</string>' \
    '<key>LSArchitecturePriority</key><array><string>arm64</string></array>' \
    '<key>LSRequiresNativeExecution</key><true/>' \
    '</dict></plist>'
}
shortcut_program_text() {
  printf '%s\n' '#!/bin/bash' "# Suliko IDE: opens BB through Suliko's launcher." \
    'exec /bin/bash "$HOME/.local/share/suliko-ide/UserSetup/launch-suliko.sh"'
}
# Without cmp, which a small Linux may not have. bash drops zero bytes, so the size is compared as well.
shortcut_holds() { # file, text function
  [[ -f "$1" && ! -L "$1" ]] || return 1
  { [[ "$(wc -c <"$1")" -eq "$("$2" | wc -c)" && "$(cat -- "$1" && printf x)" = "$("$2" && printf x)" ]]; } 2>/dev/null
}
shortcut_state() { # absent, own or foreign
  local item items
  if [[ "$asset" != *.dmg ]]; then
    if [[ ! -e "$shortcut_linux" && ! -L "$shortcut_linux" ]]; then printf absent
    elif shortcut_holds "$shortcut_linux" shortcut_desktop_text; then printf own
    else printf foreign; fi
    return 0
  fi
  if [[ ! -e "$shortcut_mac" && ! -L "$shortcut_mac" ]]; then printf absent; return 0; fi
  if [[ ! -d "$shortcut_mac" || -L "$shortcut_mac" ]] || ! items="$(find "$shortcut_mac" -mindepth 1 2>/dev/null)"; then printf foreign; return 0; fi
  # After an interrupted removal only a part of it can be left. Finder can add .DS_Store.
  while IFS= read -r item; do
    [[ -n "$item" ]] || continue
    case "${item#"$shortcut_mac/"}" in
      Contents | Contents/MacOS) [[ -d "$item" && ! -L "$item" ]] ;;
      Contents/Info.plist) shortcut_holds "$item" shortcut_plist_text ;;
      Contents/MacOS/suliko-ide) shortcut_holds "$item" shortcut_program_text ;;
      .DS_Store | Contents/.DS_Store | Contents/MacOS/.DS_Store) [[ -f "$item" && ! -L "$item" ]] ;;
      *) false ;;
    esac || { printf foreign; return 0; }
  done <<<"$items"
  printf own
}
shortcut_delete() { # only after shortcut_state said own
  if [[ "$asset" != *.dmg ]]; then rm -f -- "$shortcut_linux"; return; fi
  rm -f -- "$shortcut_mac/Contents/MacOS/suliko-ide" "$shortcut_mac/Contents/Info.plist" \
    "$shortcut_mac/.DS_Store" "$shortcut_mac/Contents/.DS_Store" "$shortcut_mac/Contents/MacOS/.DS_Store" || return 1
  local folder
  # rmdir, never rm -r: a file that appeared meanwhile stays, and so does its folder.
  for folder in "$shortcut_mac/Contents/MacOS" "$shortcut_mac/Contents" "$shortcut_mac"; do
    [[ ! -d "$folder" ]] || rmdir -- "$folder" || return 1
  done
}
shortcut_write() {
  local folder temp
  if [[ "$asset" = *.dmg ]]; then
    folder="$HOME/Applications"
    [[ -d "$folder" && ! -L "$folder" ]] || return 1
    temp="$(mktemp -d "$folder/.suliko-shortcut.XXXXXXXX")" || return 1
    # The complete entry appears in one step. mv -n never replaces what appeared meanwhile.
    if mkdir -p "$temp/Contents/MacOS" && shortcut_plist_text >"$temp/Contents/Info.plist" &&
      shortcut_program_text >"$temp/Contents/MacOS/suliko-ide" && chmod 700 "$temp/Contents/MacOS/suliko-ide" &&
      [[ ! -e "$shortcut_mac" && ! -L "$shortcut_mac" ]] && mv -n -- "$temp" "$shortcut_mac" && [[ "$(shortcut_state)" = own ]]; then return 0; fi
    # Only this function's own, just created folder.
    rm -rf -- "$temp"
    return 1
  fi
  # A home folder with one of these would need its own escaping in a menu entry.
  [[ "$HOME" != *[\"\`\$\\%]* && "$HOME" != *$'\n'* ]] || return 1
  for folder in "$HOME/.local" "$HOME/.local/share" "$HOME/.local/share/applications"; do [[ ! -L "$folder" ]] || return 1; done
  mkdir -p -- "$HOME/.local/share/applications" || return 1
  ( set -C; shortcut_desktop_text >"$shortcut_linux" ) 2>/dev/null
}
# Neither of these ever stops setup: the launcher works without the entry.
shortcut_install() {
  local state
  state="$(shortcut_state)"
  if [[ "$state" = own ]]; then shortcut_delete || state=foreign; fi
  if [[ "$state" = foreign ]] || ! shortcut_write; then
    printf '%s\n' "The menu entry \"Suliko IDE\" was not made: $(shortcut_label). Use the launcher command above." \
      "ხატულა „Suliko IDE“ არ შეიქმნა: $(shortcut_label). გამოიყენეთ გამშვების ზემოთ მოცემული ბრძანება." >&2
    return 0
  fi
  printf '%s\n' "Or open \"Suliko IDE\" from your applications. BB's own icon does not use Suliko's settings." \
    "ან გახსენით „Suliko IDE“ თქვენი აპლიკაციებიდან. BB-ის საკუთარი ხატულა Suliko-ს პარამეტრებს არ იყენებს."
}
shortcut_remove() {
  case "$(shortcut_state)" in
    absent) ;;
    own) shortcut_delete || printf '%s\n' "Could not delete: $(shortcut_label)" "ვერ წაიშალა: $(shortcut_label)" >&2 ;;
    *) printf '%s\n' "Left in place, because Suliko did not make it like this: $(shortcut_label)" \
      "ადგილზე დარჩა, რადგან Suliko-ს ის ასეთი არ შეუქმნია: $(shortcut_label)" >&2 ;;
  esac
}
