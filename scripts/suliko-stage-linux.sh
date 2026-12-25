#!/usr/bin/env bash
# E1 Linux-x64 PREVIEW: stage a verified official BB AppImage in user space.
# Does not run the installer, configure plugins/providers, or change BB data.
set -euo pipefail
umask 077
if [[ $# -ne 1 || ( "$1" != "--stage" && "$1" != "--remove-stage" && "$1" != "--check-remove-stage" && "$1" != "--refresh-launcher" ) ]]; then
  echo 'Usage: suliko-stage-linux.sh --stage|--remove-stage (PREVIEW ONLY)' >&2
  exit 2
fi
if [[ "$(uname -s)" != Linux || "$(uname -m)" != x86_64 ||
      "$EUID" -eq 0 || -z "$HOME" || "$HOME" = "/" ||
      "$HOME" != /* || -L "$HOME" ]]; then
  echo 'Only nonprivileged Linux x86_64 user staging is supported' >&2
  exit 2
fi
asset='bb-0.49.0-x86_64.AppImage'
sha='8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770'
cache="$HOME/.cache/suliko-ide/$asset"
cache_marker="$HOME/.cache/suliko-ide/.suliko-managed-$asset.sha256"
cache_record="SULIKO-IDE-VERIFIED-v1 $asset $sha"
stage_dir="$HOME/.local/share/suliko-ide"
# D111: BB's updater replaces its AppImage in place only if the file name holds no
# version (electron-updater 6.8.11, AppImageUpdater.doInstall). Otherwise it deletes
# the file and saves the new one under another name, which breaks Suliko's launchers.
app='bb-x86_64.AppImage'
stage="$stage_dir/$app"
owner="$stage_dir/.suliko-owned-stage-$app.sha256"
owner_record="SULIKO-IDE-STAGE-v2 $app $asset $sha"
link_dir="$HOME/.local/bin"
link="$link_dir/suliko-bb-desktop"
# D298: stock BB defaults telemetry to on, so the launcher is a small owned
# wrapper, not a bare symlink. Its exact text is the ownership check.
# After a setup with the plugin it hands over to that setup's own launcher, which uses
# Suliko's UserData; BB's own data folder is then never opened. If that launcher is missing,
# because the setup stopped half way, it says what to do and BB does not start unprotected.
launcher="$(printf '%s\n' '#!/usr/bin/env bash' 'export BB_TELEMETRY=false' 'export BB_SERVER_BIND_HOST=127.0.0.1' 'unset BB_SERVER_URL' \
  'setup="$HOME/.local/share/suliko-ide/UserSetup"' \
  'if [[ -e "$setup" || -L "$setup" ]]; then' \
  '  [[ ! -f "$setup/launch-suliko.sh" ]] || exec bash "$setup/launch-suliko.sh" "$@"' \
  "  printf '%s\\n' \"BB was not started: Suliko's setup is not finished. If it is still running, wait until it ends. Otherwise move this folder to the Trash: ~/.local/share/suliko-ide/UserSetup; then run the Suliko uninstall command, and run the same install command again. Your BB data (UserData) is kept.\" \\" \
  "    'BB არ გაშვებულა: Suliko-ს დაყენება ბოლომდე არ დასრულებულა. თუ ის ჯერ კიდევ მიმდინარეობს, დაიცადეთ დასრულებამდე. თუ არა, გადაიტანეთ ეს საქაღალდე სანაგვეში: ~/.local/share/suliko-ide/UserSetup; შემდეგ გაუშვით Suliko-ს დეინსტალაციის ბრძანება და ხელახლა გაუშვით დაყენების იგივე ბრძანება. თქვენი BB მონაცემები (UserData) შენარჩუნდება.' >&2" \
  '  exit 1' 'fi' \
  "exec \"\$HOME/.local/share/suliko-ide/$app\" \"\$@\"")"
# The texts written before that, still recognized to replace or remove them.
launcher_for() {
  printf '%s\n' '#!/usr/bin/env bash' 'export BB_TELEMETRY=false' "exec \"\$HOME/.local/share/suliko-ide/$1\" \"\$@\""
}
previous_launcher="$(launcher_for "$app")"
silent_launcher="$(printf '%s\n' '#!/usr/bin/env bash' 'export BB_TELEMETRY=false' 'export BB_SERVER_BIND_HOST=127.0.0.1' 'unset BB_SERVER_URL' \
  'setup="$HOME/.local/share/suliko-ide/UserSetup"' \
  '[[ ! -e "$setup" && ! -L "$setup" ]] || exec bash "$setup/launch-suliko.sh" "$@"' \
  "exec \"\$HOME/.local/share/suliko-ide/$app\" \"\$@\"")"
previous_link() { holds "$link" "$previous_launcher" || holds "$link" "$silent_launcher"; }
# What Suliko staged up to D111, rc.1 included: recognized to move or remove it.
old_stage="$stage_dir/$asset"
old_owner="$stage_dir/.suliko-owned-stage-$asset.sha256"
old_record="SULIKO-IDE-STAGE-v1 $asset $sha"
old_launcher="$(launcher_for "$asset")"
safe_dirs() {
  for dir in "$HOME/.local" "$HOME/.local/share" "$stage_dir" "$link_dir" "$HOME/.cache" "$HOME/.cache/suliko-ide"; do
    if [[ -L "$dir" ]]; then echo 'Refusing redirected managed directory' >&2; return 1; fi
  done
}
occupied() { [[ -e "$1" || -L "$1" ]]; }
plain() { [[ -f "$1" && ! -L "$1" ]]; }
holds() { plain "$1" && [[ "$(cat "$1")" == "$2" ]]; }
hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then shasum -a 256 | awk '{print $1}'
  else return 1
  fi
}
check_sha() { plain "$1" && [[ "$(hash_stdin <"$1")" = "$sha" ]]; }
# The bare symlink written before D298 is still recognized, to replace or remove it.
old_link() { [[ -L "$link" && "$(readlink "$link")" = "$old_stage" ]] || holds "$link" "$old_launcher"; }
refuse() { printf '%s\n' "$@" >&2; exit 1; }
# Every ownership decision, for both layouts, before anything is changed. Each
# launcher text counts only together with the marker of its own layout.
check_layout() {
  if occupied "$old_stage" || occupied "$old_owner"; then
    holds "$old_owner" "$old_record" || refuse 'Refusing unowned stage/launcher: missing or invalid ownership marker'
  fi
  if occupied "$owner"; then
    holds "$owner" "$owner_record" || refuse 'Refusing unowned stage/launcher: missing or invalid ownership marker'
    ! occupied "$stage" || plain "$stage" || refuse 'Refusing a staged AppImage that is not a regular file'
  fi
  if occupied "$link"; then
    { occupied "$owner" && { holds "$link" "$launcher" || previous_link; }; } ||
      { occupied "$old_owner" && { old_link || holds "$link" "$launcher"; }; } ||
      refuse 'Refusing unrelated launcher'
  fi
  ! occupied "$old_stage" || check_sha "$old_stage" || refuse 'Refusing modified/unowned AppImage'
}
# Delete a file only if it holds the pinned bytes. BB can replace it at any moment,
# so the name must still lead to the file that was read.
remove_pinned() {
  occupied "$1" || return 0
  plain "$1" || return 1
  exec 9<"$1"
  if [[ "$(hash_stdin <&9)" = "$sha" && ! -L "$1" && "$1" -ef /dev/fd/9 ]]; then
    exec 9<&-
    rm -- "$1" || refuse "Could not delete: $1"
  else
    exec 9<&-
    return 1
  fi
}
name_other_appimages() {
  local other
  # G-03: an update saved under another name is not tracked. Name it; never delete it.
  for other in "$stage_dir"/*.AppImage; do
    occupied "$other" && [[ "$other" != "$stage" ]] || continue
    printf 'Left in place (not tracked by Suliko, not deleted): %s\nადგილზე დარჩა (Suliko მას არ აღრიცხავს და არ წაშალა): %s\n' "$other" "$other" >&2
  done
}
# The newest BB that its updater saved here under a versioned name, if it is newer
# than the pinned one; otherwise empty.
find_newer_bb() {
  local other name highest="$asset"
  newer_bb=""
  for other in "$stage_dir"/bb-*-x86_64.AppImage; do
    name="${other##*/}"
    occupied "$other" && [[ "$name" =~ ^bb-[0-9]+\.[0-9]+\.[0-9]+-x86_64\.AppImage$ && "$name" != "$highest" ]] || continue
    if [[ "$(printf '%s\n' "$name" "$highest" | sort -V | tail -n 1)" = "$name" ]]; then highest="$name" newer_bb="$other"; fi
  done
}
write_launcher() {
  mkdir -p -- "$link_dir"
  temp="$(mktemp "$link_dir/.suliko-launcher.XXXXXXXX")"
  trap 'rm -f -- "$temp"' EXIT
  printf '%s\n' "$launcher" > "$temp"
  chmod 700 "$temp"
}
# D258: an upgrade leaves the BB file alone, but an older suliko-bb-desktop starts it without
# Suliko's data folder. Only a text that Suliko wrote, beside the marker of its layout, is replaced.
if [[ "$1" = "--refresh-launcher" ]]; then
  if safe_dirs 2>/dev/null && { { holds "$old_owner" "$old_record" && old_link; } || { holds "$owner" "$owner_record" && previous_link; }; }; then
    write_launcher
    mv -fT -- "$temp" "$link" || refuse 'Launcher could not be replaced'
    echo 'suliko-bb-desktop was refreshed.'
  fi
  exit 0
fi
safe_dirs
check_layout
if [[ "$1" = "--check-remove-stage" ]]; then exit 0; fi
if [[ "$1" = "--remove-stage" ]]; then
  ! occupied "$link" || rm -- "$link"
  remove_pinned "$old_stage" || refuse 'Refusing modified/unowned AppImage'
  if occupied "$stage" && { ! occupied "$owner" || ! remove_pinned "$stage"; }; then
    printf '%s\n' "Left in place, not deleted: $stage" \
      'It is not the BB file that Suliko installed. BB replaces that file when it updates itself; Suliko could not verify this one. Keep it if you want to go on using your BB data: Suliko installs BB 0.49.0, which may not start with data that a newer BB has already used.' \
      "ადგილზე დარჩა, არ წაშლილა: $stage" \
      'ეს ის BB ფაილი აღარ არის, რომელიც Suliko-მ დააყენა. თვითგანახლებისას BB ამ ფაილს ცვლის; Suliko-მ მისი წარმომავლობა ვერ დაადასტურა. თუ თქვენი BB მონაცემებით სარგებლობის გაგრძელება გსურთ, ეს ფაილი შეინახეთ: Suliko აყენებს BB 0.49.0-ს, რომელიც უფრო ახალი BB-ის მიერ უკვე გამოყენებული მონაცემებით შეიძლება არ გაიხსნას.' >&2
  fi
  rm -f -- "$owner" "$old_owner"
  [[ ! -d "$stage_dir" ]] || rmdir "$stage_dir" 2>/dev/null || true
  name_other_appimages
  echo 'PREVIEW staging removed; unrelated files, official BB data and other software untouched.'
  exit 0
fi
if occupied "$stage" && ! occupied "$owner"; then
  refuse 'Refusing preexisting stage/launcher without verified ownership' \
    'Nothing was changed. This BB file is not tracked by Suliko; an earlier uninstall may have left it.' \
    'Suliko installs BB 0.49.0, which may not start with data that a newer BB has already used. If you still want to install it, keep this file:' \
    "Move it to another folder, then run the same command again: $stage" \
    'არაფერი შეცვლილა. ამ BB ფაილს Suliko არ აღრიცხავს; შესაძლოა ის წინა დეინსტალაციის შემდეგ დარჩა.' \
    'Suliko აყენებს BB 0.49.0-ს, რომელიც უფრო ახალი BB-ის მიერ უკვე გამოყენებული მონაცემებით შეიძლება არ გაიხსნას. თუ მისი დაყენება მაინც გსურთ, ეს ფაილი შეინახეთ:' \
    "გადაიტანეთ ის სხვა საქაღალდეში და იგივე ბრძანება ხელახლა გაუშვით: $stage"
fi
# From here on BB 0.49.0 can be put in place. A newer BB migrates its data in a way
# that 0.49.0 cannot read (suliko-ide#112), so a newer file here is a reason to stop.
# D112: data can be newer without such a file, so the data itself is checked too. This is
# the only way to a new 0.49.0 file below: with a file already in place none is written.
if ! occupied "$stage"; then
  find_newer_bb
  [[ -z "$newer_bb" ]] || refuse \
    "Nothing was changed. A newer BB is already here, most likely because BB updated itself: $newer_bb" \
    'Suliko cannot install or repair BB here: it would put back BB 0.49.0, which may not start with data that a newer BB has already used.' \
    'The uninstall command works: it removes only the files of Suliko and keeps this BB and your BB data. If you open this BB file directly, the settings of Suliko (telemetry off, its own data folder) do not apply.' \
    "არაფერი შეცვლილა. აქ უკვე არის უფრო ახალი BB, სავარაუდოდ იმიტომ, რომ BB თავად განახლდა: $newer_bb" \
    'Suliko აქ BB-ს ვერ დააყენებს და ვერ გაასწორებს: ის ისევ BB 0.49.0-ს დააბრუნებდა, რომელიც უფრო ახალი BB-ის მიერ უკვე გამოყენებული მონაცემებით შეიძლება არ გაიხსნას.' \
    'დეინსტალაციის ბრძანება მუშაობს: ის მხოლოდ Suliko-ს ფაილებს შლის, ეს BB და თქვენი BB მონაცემები კი რჩება. თუ ამ BB ფაილს პირდაპირ გახსნით, Suliko-ს პარამეტრები (გამორთული ტელემეტრია, საკუთარი მონაცემთა საქაღალდე) არ იმოქმედებს.'
  bash "$(cd -- "$(dirname -- "$0")" && pwd)/d112-bb-data-check.sh" "${SULIKO_BB_DATA:-default}"
  # BB opened directly uses its own folder also after a setup with the plugin.
  if [[ "${SULIKO_BB_DATA:-default}" = user-data ]]; then
    bash "$(cd -- "$(dirname -- "$0")" && pwd)/d112-bb-data-check.sh" default-warn
  fi
fi
# The launcher in an older plugin setup starts the old file name. Moving the file
# under it would break it, and only its own uninstall may change that folder.
if occupied "$old_owner" && occupied "$stage_dir/UserSetup"; then
  refuse 'Nothing was changed. An older Suliko script made this setup, and its launcher stops working after BB updates itself.' \
    'Run the uninstall command first, then the same install command again. Your BB data (UserData) is kept.' \
    'არაფერი შეცვლილა. ეს დაყენება Suliko-ს ძველი სკრიპტით შეიქმნა და მისი გამშვები BB-ის თვითგანახლების შემდეგ აღარ მუშაობს.' \
    'ჯერ დეინსტალაციის ბრძანება გაუშვით, შემდეგ კი დაყენების იგივე ბრძანება. თქვენი BB მონაცემები (UserData) შენარჩუნდება.'
fi
result=verified
if occupied "$stage"; then
  check_sha "$stage" || result=changed
else
  source="$old_stage"
  if ! occupied "$old_stage"; then
    source="$cache"
    # Never trust a cached asset without a fresh digest, even when download
    # itself verified the original official GitHub release.
    if [[ ! -f "$cache" ]]; then
      bash "$(cd -- "$(dirname -- "$0")" && pwd)/suliko-setup.sh" --download-verified >/dev/null
    fi
    # Exact verified bytes are not enough to adopt somebody else's existing
    # cache file. The preflight's genuine managed marker is also required.
    holds "$cache_marker" "$cache_record" || refuse 'Refusing cache without genuine Suliko ownership record'
    check_sha "$cache" || refuse 'Pinned official BB asset checksum mismatch'
  fi
  mkdir -p -- "$stage_dir" "$link_dir"
  safe_dirs
  temp="$(mktemp "$stage_dir/.stage.XXXXXXXX")"
  new_owner=""
  trap 'rm -f -- "$temp" ${new_owner:+"$new_owner"}' EXIT
  cp -- "$source" "$temp"
  check_sha "$temp" || refuse 'Staged AppImage copy checksum mismatch'
  chmod 700 "$temp"
  # The marker comes first: a run that is killed here can simply be repeated.
  # Any other failure takes the new marker away again.
  if ! occupied "$owner"; then
    ( set -C; printf '%s\n' "$owner_record" > "$owner" ) || refuse 'Could not write exclusive stage owner record'
    new_owner="$owner"
  fi
  # Atomic same-filesystem, no-clobber hardlink; never replace a foreign asset.
  ln -T -- "$temp" "$stage" || refuse 'Stage target appeared; refusing overwrite'
  new_owner=""
  rm -- "$temp"
  trap - EXIT
fi
if { occupied "$old_owner" && old_link; } || previous_link; then rm -- "$link"; fi
if ! occupied "$link"; then
  write_launcher
  # Hardlink is no-clobber: never replace a file that appeared meanwhile.
  ln -T -- "$temp" "$link" || refuse 'Launcher path appeared; refusing overwrite'
  rm -- "$temp"
  trap - EXIT
fi
if occupied "$old_owner"; then
  remove_pinned "$old_stage" || refuse 'Refusing modified/unowned AppImage'
  rm -- "$old_owner"
  name_other_appimages
fi
if [[ "$result" = changed ]]; then
  printf '%s\n' "Kept the BB that is already there: $stage" \
    'It is no longer the pinned BB 0.49.0 file, most likely because BB updated itself. Suliko could not verify it, and the Suliko launcher starts it as it is. Going back to BB 0.49.0 may not work: it may not start with data that a newer BB has already used.' \
    "უკვე არსებული BB შენარჩუნდა: $stage" \
    'ეს BB 0.49.0-ის თავდაპირველი ფაილი აღარ არის, სავარაუდოდ იმიტომ, რომ BB თავად განახლდა. Suliko-მ ის ვერ დაადასტურა და Suliko-ს გამშვები მას ისე ხსნის, როგორიც არის. BB 0.49.0-ზე დაბრუნებამ შეიძლება არ იმუშაოს: უფრო ახალი BB-ის მიერ უკვე გამოყენებული მონაცემებით ის შეიძლება არ გაიხსნას.' >&2
else
  echo 'PREVIEW: official BB AppImage SHA-256 verified and staged for this user.'
fi
echo 'Not launched; no Suliko plugins, hardened profile, service or real setup performed.'
