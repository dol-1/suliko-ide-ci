#!/usr/bin/env bash
# Suliko E1 user-only partial native stage: verified official BB asset, not a released setup.
# Full SEC02 and own plugin are independent until the unified E1 matrix passes.
set -euo pipefail
umask 077
version="0.49.0"
tag="desktop-v0.49.0"
mode="dry-run"
verify_path=""
plugin_sha=""
candidate_file=""
usage() {
  printf '%s\n' 'Usage: suliko-setup.sh [--dry-run|--download-verified|--install|--upgrade|--verify-file PATH|--uninstall]'
  printf '%s\n' 'Complete E1 candidate setup: --install --plugin-sha <64hex> --candidate-file /absolute/path/to/suliko-hello-v0.1.0-rc.1.tar.gz (Node 22.19.0 required).'
  printf '%s\n' 'Replace the installed Suliko Hello with another reviewed candidate, or go back: quit BB, then --upgrade --plugin-sha <64hex> --candidate-file /absolute/path. A candidate that is not reviewed is refused.'
  printf '%s\n' 'Without candidate flags, --install is legacy official-GUI-only PREVIEW; no beta/release claim.'
}
if [[ $# -gt 0 ]]; then
  case "$1" in
    --dry-run) mode="dry-run"; shift ;;
    --download-verified) mode="download-verified"; shift ;;
    --install) mode="install"; shift ;;
    --upgrade) mode="upgrade"; shift ;;
    --uninstall) mode="uninstall"; shift ;;
    --verify-file) mode="verify-file"; shift; [[ $# -gt 0 ]] || { usage; exit 2; }; verify_path="$1"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage; exit 2 ;;
  esac
fi
if [[ "$mode" = install || "$mode" = upgrade ]]; then
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --plugin-sha) [[ -z "$plugin_sha" && $# -ge 2 ]] || { usage; exit 2; }; plugin_sha="$2"; shift 2 ;;
      --candidate-file) [[ -z "$candidate_file" && $# -ge 2 ]] || { usage; exit 2; }; candidate_file="$2"; shift 2 ;;
      *) usage; exit 2 ;;
    esac
  done
fi
[[ $# -eq 0 ]] || { usage; exit 2; }
if [[ "$mode" = upgrade || -n "$plugin_sha" || -n "$candidate_file" ]]; then
  [[ ( "$mode" = install || "$mode" = upgrade ) && "$plugin_sha" =~ ^[a-f0-9]{64}$ && "$candidate_file" = /* ]] ||
    { printf '%s\n' 'D165 fail closed: explicit SHA256 and absolute candidate path required' >&2; exit 2; }
  [[ -f "$candidate_file" && ! -L "$candidate_file" ]] ||
    { printf '%s\n' 'D165 fail closed: candidate file must be regular' >&2; exit 2; }
  [[ "$(node --version 2>/dev/null)" = "v22.19.0" ]] ||
    { printf '%s\n' 'D165 fail closed: reviewed Node 22.19.0 required' >&2; exit 2; }
fi
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) asset="bb-0.49.0-x86_64.AppImage"; sha="8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770" ;;
  Darwin-arm64) asset="bb-0.49.0-arm64.dmg"; sha="5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17" ;;
  *) printf '%s\n' 'Unsupported platform/CPU. See official BB README for npx fallback.' >&2; exit 2 ;;
esac
# --dry-run and --verify-file read nothing under HOME, so an empty one stays accepted there.
[[ -n "${HOME:-}" || ( -n "${HOME+set}" && ( "$mode" = dry-run || "$mode" = verify-file ) ) ]] ||
  { printf '%s\n' 'HOME is not set, so Suliko cannot tell where your files are. Nothing was changed. Set HOME to your home folder and run the same command again.' 'HOME ცვლადი მითითებული არ არის, ამიტომ Suliko ვერ ადგენს, სად არის თქვენი ფაილები. არაფერი შეცვლილა. HOME-ში თქვენი საშინაო საქაღალდე მიუთითეთ და იგივე ბრძანება ხელახლა გაუშვით.' >&2; exit 2; }
cache="$HOME/.cache/suliko-ide"
destination="$cache/$asset"
marker="$cache/.suliko-managed-$asset.sha256"
marker_record="SULIKO-IDE-VERIFIED-v1 $asset $sha"
url="https://github.com/get-bb/bb/releases/download/$tag/$asset"
hash_file() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}';
  elif command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}';
  else printf '%s\n' 'No SHA-256 utility available' >&2; return 2; fi
}
# Never follow a redirected cache tree during download or cleanup.
ensure_managed_cache_path() {
  for candidate in "$HOME/.cache" "$cache"; do
    if [[ -L "$candidate" ]]; then
      printf '%s\n' 'Refusing symlinked Suliko cache path' >&2
      return 1
    fi
  done
}
check_file() {
  [[ -f "$1" && ! -L "$1" ]] || { printf '%s\n' 'Missing regular file or symlink refused' >&2; return 1; }
  local digest
  digest="$(hash_file "$1")" || return
  [[ "$digest" == "$sha" ]] || { printf '%s\n' 'SHA-256 mismatch; file rejected' >&2; return 1; }
  printf '%s\n' 'Official release SHA-256 verified'
}
mac_user_root_check() {
  [[ "$(uname -s)-$(uname -m)" = "Darwin-arm64" && "$EUID" -ne 0 &&
     -n "$HOME" && "$HOME" = /* && "$HOME" != "/" &&
     -d "$HOME" && ! -L "$HOME" ]] ||
    { printf '%s\n' 'macOS signed user-only install requires nonprivileged arm64 user and unlinked HOME' >&2; return 2; }
  local app_dir="$HOME/Applications"
  [[ ! -L "$app_dir" && ( ! -e "$app_dir" || -d "$app_dir" ) ]] ||
    { printf '%s\n' 'Refusing symlinked or non-directory user Applications' >&2; return 1; }
}
mac_app="$HOME/Applications/bb.app"
mac_owner="$HOME/Applications/.suliko-owned-bb-0.49.0-arm64.sha256"
mac_record="SULIKO-IDE-MAC-USER-APP-v1 $asset $sha"
mac_install_user() {
  mac_user_root_check
  ensure_managed_cache_path
  local app_dir="$HOME/Applications" dmg="$destination" owner="$mac_owner" app="$mac_app"
  [[ ! -e "$app" && ! -L "$app" && ! -e "$owner" && ! -L "$owner" ]] ||
    { printf '%s\n' 'User app/ownership record already occupied; refusing overwrite' >&2; return 1; }
  if [[ ! -e "$dmg" && ! -L "$dmg" && ! -e "$marker" && ! -L "$marker" ]]; then
    bash "$0" --download-verified >/dev/null
  fi
  [[ -f "$marker" && ! -L "$marker" && "$(cat "$marker")" = "$marker_record" ]] ||
    { printf '%s\n' 'Refusing unowned official DMG cache' >&2; return 1; }
  check_file "$dmg" >/dev/null || return
  mkdir -m 700 -p "$app_dir"
  mac_user_root_check
  local source_app
  # Mount state deliberately survives function return so the EXIT trap can
  # detach even when a preceding command fails under set -e.
  mac_mount_target="$(mktemp -d "$HOME/.suliko-dmg-readonly.XXXXXXXX")" || return
  mac_mounted=0
  mac_detach() {
    if [[ "${mac_mounted:-0}" = 1 ]]; then
      hdiutil detach -quiet "$mac_mount_target" >/dev/null 2>&1 ||
        { printf '%s\n' 'Could not safely detach official DMG' >&2; return 1; }
      mac_mounted=0
    fi
    rmdir "$mac_mount_target" >/dev/null 2>&1 || return 1
  }
  trap mac_detach EXIT
  hdiutil attach -readonly -nobrowse -quiet -mountpoint "$mac_mount_target" "$dmg" || return
  mac_mounted=1
  source_app="$(find "$mac_mount_target" -maxdepth 2 -type d -name 'bb.app' -print -quit)"
  [[ -n "$source_app" && -d "$source_app" && ! -L "$source_app" ]] ||
    { printf '%s\n' 'Verified DMG did not contain regular bb.app' >&2; return 1; }
  [[ ! -e "$app" && ! -L "$app" ]] ||
    { printf '%s\n' 'User app target appeared during mount; refusing overwrite' >&2; return 1; }
  # Copy preserves quarantine; never pass ditto --noqtn or bypass Gatekeeper.
  ditto "$source_app" "$app" || return
  [[ -d "$app" && ! -L "$app" && -x "$app/Contents/MacOS/bb" && ! -L "$app/Contents/MacOS/bb" ]] ||
    { printf '%s\n' 'Installed app missing regular launcher; preserving untracked bundle' >&2; return 1; }
  codesign --verify --deep --strict "$app" >/dev/null 2>&1 ||
    { printf '%s\n' 'macOS code-signature rejected; preserving untracked app' >&2; return 1; }
  spctl --assess --type execute "$app" >/dev/null 2>&1 ||
    { printf '%s\n' 'Gatekeeper rejected app; preserving untracked app without launch' >&2; return 1; }
  # Exact own marker is created EXCLUSIVELY after official signature and OS trust pass.
  # If marker creation fails the orphan is preserved, never silently adopted.
  ( set -C; printf '%s\n' "$mac_record" > "$owner" ) ||
    { printf '%s\n' 'Mac app owner marker unavailable; app preserved without uninstall right' >&2; return 1; }
  mac_detach
  trap - EXIT
  printf '%s\n' 'D141 signed official macOS BB app installed current-user only, code-signature and Gatekeeper PASS; SEC02/Hello/RC not provisioned by setup.'
}
# 1 = bb.app is the genuine app, and only the strict signature check rejects it.
mac_extra_data=0
d273_refusal() {
  if [[ "$mac_extra_data" = 1 ]]; then
    printf '%s\n' 'D273 uninstall refused: bb.app comes from the pinned BB publisher and its signed content still verifies, but it carries extra data, for example Finder information, that the strict check does not allow. Nothing was deleted. If this is the BB you want to remove: quit BB, move bb.app from ~/Applications to the Trash yourself, then run the same uninstall again; it removes only the remaining Suliko files. Keep the Suliko marker and UserData.' 'D273 დეინსტალაციაზე უარი: bb.app BB-ის დადასტურებული გამომცემლისგანაა და მისი ხელმოწერილი შიგთავსის შემოწმება კვლავ წარმატებით სრულდება, მაგრამ აპს ახლავს დამატებითი მონაცემები, მაგალითად Finder-ის ინფორმაცია, რომლებსაც მკაცრი შემოწმება არ უშვებს. არაფერი წაშლილა. თუ სწორედ ამ BB-ის წაშლა გსურთ: დახურეთ BB, თავად გადაიტანეთ bb.app საქაღალდიდან ~/Applications სანაგვეში და იგივე დეინსტალაცია ხელახლა გაუშვით; ის მხოლოდ Suliko-ს დარჩენილ ფაილებს წაშლის. Suliko-ს ჩანაწერი და UserData შეინარჩუნეთ.' >&2
    return 0
  fi
  # D294: $1 is the reason code of a check before the first deletion; only then is
  # "Nothing was deleted" certain. Without it a later step stopped with nothing noted.
  local reason="${1:-later-step}" none_en='No removal authorized by this check.' none_ka='ეს შემოწმება წაშლის უფლებას არ იძლევა.'
  if [[ -n "${1:-}" ]]; then none_en='Nothing was deleted.' none_ka='არაფერი წაშლილა.'; fi
  printf 'D273 uninstall refused: Suliko could not verify that it may remove these files (reason: %s). A file or a Suliko record may have changed; BB self-update is one possible cause. %s Preserve the marker, BB and UserData, and delete nothing by hand unless this output or the manual steps name it. Never delete foreign BB or UserData. Manual steps: https://github.com/dol-1/suliko-ide-ci/blob/main/site/docs/install.en.md (section "Manual steps after a refusal"). There is no Suliko support channel yet.\n' "$reason" "$none_en" >&2
  printf 'D273 დეინსტალაციაზე უარი: Suliko-მ ვერ დაადასტურა, რომ ამ ფაილების წაშლის უფლება აქვს (მიზეზი: %s). შესაძლოა, ფაილი ან Suliko-ს ჩანაწერი შეიცვალა; ერთ-ერთი შესაძლო მიზეზია BB-ის თვითგანახლება. %s შეინახეთ ჩანაწერი, BB და UserData; ხელით არაფერი წაშალოთ, თუ ის აქ ან ხელით შესასრულებელ ნაბიჯებში არ წერია. უცხო BB და UserData არასოდეს წაშალოთ. ხელით შესასრულებელი ნაბიჯები: https://github.com/dol-1/suliko-ide-ci/blob/main/site/docs/install.ka.md (განყოფილება „ხელით შესასრულებელი ნაბიჯები უარის შემდეგ“). Suliko-ს მხარდაჭერის არხი ჯერ არ არსებობს.\n' "$reason" "$none_ka" >&2
}
# D292 macOS removal rule: exact Suliko marker + pinned Developer ID Team +
# pinned bundle identifier + valid signature. A complete self-update by the same
# publisher satisfies it; ad-hoc, unsigned and foreign-signed bundles never do.
# Bundle identifier and Team ID were read from the signature of the SHA-pinned
# official app 0.49.0: probe run 51408564946, job 158846339684, on public CI.
# An EMPTY Team ID refuses every tracked macOS app removal, nothing deleted.
mac_team_id='9QCU24SXK5'
mac_requirement="identifier \"dev.bb.desktop\" and anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = \"$mac_team_id\""
mac_app_shape_ok() {
  [[ -d "$1" && ! -L "$1" && -x "$1/Contents/MacOS/bb" && ! -L "$1/Contents/MacOS/bb" ]] ||
    { printf '%s\n' 'Refusing modified/nonregular owned app path' >&2; return 1; }
}
mac_app_identity_ok() {
  [[ "$mac_team_id" =~ ^[A-Z0-9]{10}$ ]] ||
    { printf '%s\n' 'Refusing to remove app bundle: the BB publisher Team ID is not pinned in this build, so Suliko cannot verify the app. This does not mean that BB was changed.' 'აპის წაშლაზე უარი: Suliko-ს ამ ვერსიაში BB-ის გამომცემლის Team ID მითითებული არ არის, ამიტომ აპის შემოწმება შეუძლებელია. ეს არ ნიშნავს, რომ BB შეიცვალა.' >&2; return 1; }
  # Known and accepted (architect decision, R-03): the marker is not bound to one
  # copy. If the user replaced Suliko's bb.app with their own official BB at this
  # path, marker and signer still match and that copy is removed. Binding the
  # marker to the installed copy would turn every BB self-update into a refusal.
  # UserData is never touched.
  codesign --verify --deep --strict -R "=$mac_requirement" "$1" >/dev/null 2>&1 ||
    { printf '%s\n' 'Refusing to remove app bundle: signature is invalid or is not the pinned BB publisher and bundle identifier' >&2; return 1; }
}
# F-05: same publisher, same bundle identifier and an intact seal, so only extra
# data that --strict rejects is left as the cause. Decides the text, never a deletion.
mac_only_strict_fails() {
  [[ "$mac_team_id" =~ ^[A-Z0-9]{10}$ ]] || return 1
  codesign --verify --deep -R "=$mac_requirement" "$1" >/dev/null 2>&1
}
# Folders of an earlier uninstall that was killed or could not finish. They may
# hold the whole app, so they are only reported, never deleted.
mac_leftover=""
mac_find_leftover() {
  local found
  mac_leftover=""
  for found in "$HOME/Applications/.suliko-uninstall."*; do
    if [[ -e "$found" || -L "$found" ]]; then mac_leftover="$found"; return 0; fi
  done
  return 1
}
mac_leftover_note() {
  printf 'A folder from an earlier uninstall is still there. BB, or a part of it, may be in this hidden folder: %s\nTo see hidden folders in Finder, press Command+Shift+Period. Suliko does not delete it. You may move that folder to the Trash and then run the uninstall again.\n' "$mac_leftover" >&2
  printf 'წინა დეინსტალაციის საქაღალდე ჯერ კიდევ ადგილზეა. BB ან მისი ნაწილი შეიძლება იყოს ამ დამალულ საქაღალდეში: %s\nFinder-ში დამალული საქაღალდეების სანახავად დააჭირეთ Command+Shift+წერტილს. Suliko მას არ წაშლის. შეგიძლიათ ეს საქაღალდე სანაგვეში გადაიტანოთ და დეინსტალაცია ხელახლა გაუშვათ.\n' "$mac_leftover" >&2
}
# mac_tracked: 0 = no marker, 1 = marker and app, 2 = marker but the app is gone.
mac_tracked=0
mac_owner_check() {
  mac_user_root_check || return 1
  mac_tracked=0
  if [[ -e "$mac_owner" || -L "$mac_owner" ]]; then
    [[ -f "$mac_owner" && ! -L "$mac_owner" && "$(cat "$mac_owner")" = "$mac_record" ]] ||
      { printf '%s\n' 'Refusing unexpected macOS app ownership marker' >&2; return 1; }
    if mac_find_leftover; then mac_leftover_note; return 1; fi
    if [[ ! -e "$mac_app" && ! -L "$mac_app" ]]; then mac_tracked=2; return 0; fi
    mac_app_shape_ok "$mac_app" || return 1
    mac_tracked=1
  fi
}
mac_uninstall_check() {
  mac_owner_check || return 1
  if [[ "$mac_tracked" = 1 ]]; then
    local reason
    reason="$(mac_app_identity_ok "$mac_app" 2>&1)" || {
      if mac_only_strict_fails "$mac_app"; then mac_extra_data=1; else printf '%s\n' "$reason" >&2; fi
      return 1
    }
  elif [[ "$mac_tracked" = 2 ]]; then
    printf '%s\n' 'bb.app is already gone; only its Suliko marker will be removed.' 'bb.app უკვე აღარ არის; წაიშლება მხოლოდ Suliko-ს ჩანაწერი.'
  else
    if mac_find_leftover; then mac_leftover_note; fi
    if [[ -e "$mac_app" || -L "$mac_app" ]]; then
      printf '%s\n' 'Untracked macOS app preserved; never adopt a foreign installation.' 'Suliko-ს ჩანაწერის გარეშე არსებული macOS აპი შენარჩუნებულია; უცხო ინსტალაციას Suliko არ ეხება.'
    fi
  fi
}
mac_aside=""
mac_deleting=0
# Put a claimed but undeleted app back. Never overwrites whatever appeared meanwhile.
mac_restore_aside() {
  [[ -n "$mac_aside" && "$mac_deleting" = 0 ]] || return 0
  if [[ -e "$mac_aside/bb.app" || -L "$mac_aside/bb.app" ]]; then
    if [[ -e "$mac_app" || -L "$mac_app" ]] || ! mv -- "$mac_aside/bb.app" "$mac_app"; then
      printf 'App could not be moved back; it is kept, not deleted, at: %s\nაპი უკან ვერ დაბრუნდა; ის არ წაშლილა და ინახება აქ: %s\n' "$mac_aside/bb.app" "$mac_aside/bb.app" >&2
      mac_aside=""
      return 1
    fi
    # mv puts the app inside a bb.app folder that appeared after the check above.
    if [[ -e "$mac_app/bb.app" ]]; then
      printf 'Another bb.app appeared; the earlier app was not deleted and is now inside it: %s\nგაჩნდა სხვა bb.app; წინა აპი არ წაშლილა და ახლა მის შიგნით არის: %s\n' "$mac_app/bb.app" "$mac_app/bb.app" >&2
      rmdir -- "$mac_aside" 2>/dev/null || true
      mac_aside=""
      return 1
    fi
  fi
  rmdir -- "$mac_aside" 2>/dev/null || true
  mac_aside=""
}
# Claim by same-directory rename, verify the renamed bundle, delete only that
# bundle. BB's own updater can replace the original path at any moment.
mac_uninstall_remove() {
  local checked="$mac_tracked"
  mac_owner_check || return 1
  [[ "$mac_tracked" = "$checked" ]] ||
    { printf '%s\n' 'bb.app or its marker changed during uninstall; stopping' >&2; return 1; }
  [[ "$mac_tracked" != 0 ]] || return 0
  if [[ "$mac_tracked" = 2 ]]; then
    rm -f -- "$mac_owner" || return 1
    note_removed "Suliko's record of the BB app" 'Suliko-ს ჩანაწერი BB აპზე'
    # BB's updater can have had the app moved away during both checks.
    if [[ -e "$mac_app" || -L "$mac_app" ]]; then
      printf '%s\n' 'bb.app appeared again after its Suliko marker was removed. It was not deleted; Suliko no longer tracks it.' 'Suliko-ს ჩანაწერის წაშლის შემდეგ bb.app კვლავ გაჩნდა. ის არ წაშლილა; Suliko მას აღარ აღრიცხავს.' >&2
    fi
    return 0
  fi
  mac_aside="$(mktemp -d "$HOME/Applications/.suliko-uninstall.XXXXXXXX")" || { mac_aside=""; return 1; }
  if ! mv -- "$mac_app" "$mac_aside/bb.app" ||
     ! mac_app_shape_ok "$mac_aside/bb.app" ||
     ! mac_app_identity_ok "$mac_aside/bb.app"; then
    mac_restore_aside || true
    return 1
  fi
  mac_deleting=1
  rm -rf -- "$mac_aside/bb.app" || return 1
  note_removed 'the BB app (bb.app)' 'BB აპი (bb.app)'
  rmdir -- "$mac_aside" 2>/dev/null || true
  mac_aside=""
  if [[ -e "$mac_app" || -L "$mac_app" ]]; then
    printf '%s\n' 'Another bb.app appeared during uninstall; it was preserved' >&2
    return 1
  fi
  rm -f -- "$mac_owner" || return 1
}
d273_removed_en="" d273_removed_ka="" d273_kept_en="" d273_kept_ka=""
note_removed() { d273_removed_en="${d273_removed_en:+$d273_removed_en; }$1"; d273_removed_ka="${d273_removed_ka:+$d273_removed_ka; }$2"; }
note_kept() { d273_kept_en="${d273_kept_en:+$d273_kept_en; }$1"; d273_kept_ka="${d273_kept_ka:+$d273_kept_ka; }$2"; }
# A step after the ownership check stopped. If nothing was deleted this is a
# plain refusal; otherwise say exactly what is gone and what is still there.
d273_stop() {
  local code="${1:-1}" advice_en advice_ka
  trap '' HUP INT QUIT TERM
  # rm may have failed before it removed anything. A bundle that still passes the
  # full check is whole and goes back; a damaged one stays where it is.
  if [[ "$mac_deleting" = 1 && -n "$mac_aside" ]] &&
     mac_app_shape_ok "$mac_aside/bb.app" 2>/dev/null && mac_app_identity_ok "$mac_aside/bb.app" 2>/dev/null; then
    mac_deleting=0
  fi
  if [[ "$mac_deleting" = 0 ]]; then mac_restore_aside || true; fi
  if [[ "$mac_deleting" = 1 && -n "$mac_aside" ]]; then
    if [[ -e "$mac_aside/bb.app" ]]; then note_removed "part of the BB app; the rest is in $mac_aside" "BB აპის ნაწილი; დანარჩენი არის საქაღალდეში $mac_aside"
    elif [[ "$d273_removed_en" != *'the BB app (bb.app)'* ]]; then note_removed 'the BB app (bb.app)' 'BB აპი (bb.app)'; fi
  fi
  # A signal can arrive between a removal and its note: add a missing one, never one twice.
  if [[ "$mac_tracked" = 2 && ! -e "$mac_owner" && ! -L "$mac_owner" && "$d273_removed_en" != *'record of the BB app'* ]]; then note_removed "Suliko's record of the BB app" 'Suliko-ს ჩანაწერი BB აპზე'; fi
  [[ "$d273_removed_en" != *'(UserSetup)'* ]] || d165_started=0
  if [[ "$d165_started" = 1 && ! -e "$d165_root" ]]; then note_removed 'the Suliko plugin setup (UserSetup)' 'Suliko-ს პლაგინების საქაღალდე (UserSetup)'
  elif [[ "$d165_started" = 1 ]]; then note_removed 'the Suliko plugin setup (UserSetup), possibly only in part' 'Suliko-ს პლაგინების საქაღალდე (UserSetup), შესაძლოა მხოლოდ ნაწილობრივ'; fi
  if [[ "$linux_link" = 1 && ! -e "$HOME/.local/bin/suliko-bb-desktop" && ! -L "$HOME/.local/bin/suliko-bb-desktop" ]]; then note_removed 'the Suliko launcher (suliko-bb-desktop)' 'Suliko-ს გამშვები (suliko-bb-desktop)'; fi
  if [[ -n "$linux_app" && ! -e "$linux_app" ]]; then note_removed 'the BB AppImage' 'BB-ის AppImage ფაილი'; fi
  if [[ "$cache_present" = 1 && ! -e "$destination" ]]; then note_removed 'the downloaded BB installer' 'BB-ის ჩამოტვირთული ინსტალერი'; fi
  if [[ -z "$d273_removed_en" ]]; then [[ "$code" = 3 ]] || d273_refusal; exit "$code"; fi
  if [[ "$asset" = *.dmg && ( -e "$mac_app" || -L "$mac_app" ) ]]; then note_kept 'bb.app in ~/Applications' 'bb.app საქაღალდეში ~/Applications'; fi
  if [[ -n "$linux_app" && ( -e "$linux_app" || -L "$linux_app" ) ]]; then note_kept 'the BB AppImage' 'BB-ის AppImage ფაილი'; fi
  if [[ "$linux_link" = 1 && ( -e "$HOME/.local/bin/suliko-bb-desktop" || -L "$HOME/.local/bin/suliko-bb-desktop" ) ]]; then note_kept 'the Suliko launcher (suliko-bb-desktop)' 'Suliko-ს გამშვები (suliko-bb-desktop)'; fi
  if [[ "$d165_started" = 0 && -d "$d165_root" ]]; then note_kept 'the Suliko plugin setup (UserSetup)' 'Suliko-ს პლაგინების საქაღალდე (UserSetup)'; fi
  if [[ -e "$destination" || -L "$destination" ]]; then note_kept 'the downloaded BB installer' 'BB-ის ჩამოტვირთული ინსტალერი'; fi
  note_kept 'BB user data (UserData) and any foreign BB' 'BB-ის მონაცემები (UserData) და უცხო BB'
  # Advise a rerun only where it can succeed.
  advice_en='Quit BB completely, wait a minute and run the same uninstall command again; if it is refused again, leave the remaining files as they are. There is no Suliko support channel yet.'
  advice_ka='სრულად დახურეთ BB, დაიცადეთ ერთი წუთი და იგივე ბრძანება ხელახლა გაუშვით; თუ კვლავ უარს მიიღებთ, დარჩენილი ფაილები უცვლელად დატოვეთ. Suliko-ს მხარდაჭერის არხი ჯერ არ არსებობს.'
  local setup_check=0
  d165_check 2>/dev/null || setup_check=$?
  if [[ "$asset" = *.dmg ]] && mac_find_leftover; then
    advice_en="Move this folder to the Trash, then run the uninstall again: $mac_leftover"
    advice_ka="გადაიტანეთ ეს საქაღალდე სანაგვეში და შემდეგ დეინსტალაცია ხელახლა გაუშვით: $mac_leftover"
  elif [[ "$setup_check" = 3 ]]; then
    advice_en='Follow the step in the plugin setup message above, then run the same uninstall command again.'
    advice_ka='შეასრულეთ ზემოთ, პლაგინების საქაღალდის შესახებ შეტყობინებაში მითითებული ნაბიჯი და იგივე დეინსტალაციის ბრძანება ხელახლა გაუშვით.'
  elif [[ "$setup_check" != 0 ]]; then
    advice_en="A new run would be refused because the plugin setup is incomplete or changed. If you keep no files of your own in it, move this folder to the Trash, then run the uninstall again: $d165_root"
    advice_ka="ხელახალ გაშვებაზე უარს მიიღებთ, რადგან პლაგინების საქაღალდე არასრულია ან შეცვლილია. თუ მასში თქვენი ფაილები არ გაქვთ, გადაიტანეთ ეს საქაღალდე სანაგვეში და შემდეგ დეინსტალაცია ხელახლა გაუშვით: $d165_root"
  elif ! cache_check 2>/dev/null || ! linux_check 2>/dev/null; then
    advice_en='A new run would be refused; leave the remaining files as they are. There is no Suliko support channel yet.'
    advice_ka='ხელახალ გაშვებაზე უარს მიიღებთ; დარჩენილი ფაილები უცვლელად დატოვეთ. Suliko-ს მხარდაჭერის არხი ჯერ არ არსებობს.'
  fi
  printf 'D273 uninstall incomplete: a later step could not be verified or finished, so removal stopped. Already removed: %s. Preserved: %s. Do not change the remaining Suliko marker files. %s\n' "$d273_removed_en" "$d273_kept_en" "$advice_en" >&2
  printf 'D273 დეინსტალაცია ბოლომდე ვერ შესრულდა: ერთ-ერთი შემდეგი ნაბიჯი ვერ დადასტურდა ან ვერ დასრულდა, ამიტომ წაშლა შეჩერდა. უკვე წაშლილია: %s. შენარჩუნებულია: %s. Suliko-ს დარჩენილი ჩანაწერები არ შეცვალოთ. %s\n' "$d273_removed_ka" "$d273_kept_ka" "$advice_ka" >&2
  exit "$code"
}
# Read-only ownership checks, used before the first deletion and by d273_stop.
cache_check() {
  ensure_managed_cache_path || return 1
  if [[ -e "$marker" || -L "$marker" ]]; then
    [[ -f "$marker" && ! -L "$marker" && "$(cat "$marker")" == "$marker_record" ]] || return 1
    if [[ -e "$destination" || -L "$destination" ]]; then check_file "$destination" >/dev/null || return 1; fi
  fi
}
d165_check() {
  [[ -d "$d165_root" && ! -L "$d165_root" ]] || return 0
  node "$script_dir/d165-user-provision.mjs" --check-uninstall >/dev/null
}
linux_check() {
  [[ "$asset" = *.AppImage ]] || return 0
  bash "$script_dir/suliko-stage-linux.sh" --check-remove-stage >/dev/null
}

case "$mode" in
  upgrade)
    # D258: replaces only the plugin; BB itself is not touched. The helper makes every check and
    # prints every outcome.
    exec node "$(cd -- "$(dirname -- "$0")" && pwd)/d165-user-provision.mjs" --upgrade --plugin-sha "$plugin_sha" --candidate-file "$candidate_file"
    ;;
  install)
    # D112: before any change, refuse BB data that a newer BB has used. A BB-only run on Linux
    # leaves this to the stage script: it asks only when it would put 0.49.0 in place, also
    # before any change, and not when it just repairs the launcher of an updated BB (D111).
    data_mode=default; if [[ -n "$plugin_sha" ]]; then data_mode=user-data; fi
    if [[ "$data_mode" = user-data || "$(uname -s)" != Linux ]]; then
      bash "$(cd -- "$(dirname -- "$0")" && pwd)/d112-bb-data-check.sh" "$data_mode"
    fi
    # With the plugin, BB's own folder gets only a warning; on Linux from the stage script.
    if [[ "$data_mode" = user-data && "$(uname -s)" = Darwin ]]; then
      bash "$(cd -- "$(dirname -- "$0")" && pwd)/d112-bb-data-check.sh" default-warn
    fi
    # What can stop the plugin setup is checked while nothing is downloaded or installed yet, so
    # that the same command can simply be repeated. The helper prints the reason and the steps.
    if [[ -n "$plugin_sha" && "$EUID" -ne 0 ]]; then
      node "$(cd -- "$(dirname -- "$0")" && pwd)/d165-user-provision.mjs" --check-install >/dev/null
    fi
    # Both OSes stage/execute exact signed/hashed official BB user binaries
    # only. Real user SEC02/plugin installation remains a separate next gate.
    if [[ "$(uname -s)-$(uname -m)" = "Darwin-arm64" ]]; then
      mac_install_user
      if [[ -n "$plugin_sha" ]]; then
        node "$(cd -- "$(dirname -- "$0")" && pwd)/d165-user-provision.mjs" --install --plugin-sha "$plugin_sha" --candidate-file "$candidate_file"
      else
        printf '%s\n' "No Suliko launcher in this mode: opening BB directly uses BB's own telemetry setting." \
          'ამ რეჟიმში Suliko-ს გამშვები არ იქმნება: მოქმედებს BB-ის საკუთარი ტელემეტრიის პარამეტრი.'
      fi
      exit 0
    fi
    [[ "$(uname -s)-$(uname -m)" = "Linux-x86_64" ]] ||
      { printf '%s\n' 'Unsupported user setup platform/CPU' >&2; exit 2; }
    [[ "$EUID" -ne 0 ]] || { printf '%s\n' 'Non-privileged user required; no sudo or service creation.' >&2; exit 2; }
    ensure_managed_cache_path
    # The stage script downloads the verified file itself, after its own refusals.
    SULIKO_BB_DATA="$data_mode" bash "$(cd -- "$(dirname -- "$0")" && pwd)/suliko-stage-linux.sh" --stage
    if [[ -n "$plugin_sha" ]]; then
      node "$(cd -- "$(dirname -- "$0")" && pwd)/d165-user-provision.mjs" --install --plugin-sha "$plugin_sha" --candidate-file "$candidate_file"
      printf '%s\n' 'D165 Linux GUI + strict published CLI SEC02/Hello same owned BB data installed from explicit digest. Reviewer-only candidate; NOT released beta.'
    else
      printf '%s\n' 'D141 Linux AppImage staged user-only; SEC02/Hello/RC are NOT installed by this command.'
      printf '%s\n' "Quit any running BB, then start it with the Suliko launcher: $HOME/.local/bin/suliko-bb-desktop" \
        "დახურეთ გაშვებული BB და გახსენით Suliko-ს გამშვებით: $HOME/.local/bin/suliko-bb-desktop"
    fi
    ;;
  dry-run)
    printf 'PREVIEW ONLY | official BB %s | asset: %s\n' "$version" "$asset"
    printf '%s\n' 'A real install, plugin configuration, and service changes are NOT implemented.'
    ;;
  verify-file) check_file "$verify_path" ;;
  download-verified)
    ensure_managed_cache_path
    # Never replace a same-named file that might belong to the user.
    [[ ! -e "$destination" && ! -L "$destination" && ! -e "$marker" && ! -L "$marker" ]] ||
      { printf '%s\n' 'Cache target already exists; refusing overwrite' >&2; exit 1; }
    command -v curl >/dev/null 2>&1 || { printf '%s\n' 'curl required' >&2; exit 2; }
    mkdir -p "$cache"
    tmp="$(mktemp "$cache/.bb-verified.XXXXXXXX")"
    trap 'rm -f "$tmp"' EXIT
    curl --fail --location --proto '=https' --tlsv1.2 --retry 2 --silent --show-error --output "$tmp" "$url"
    check_file "$tmp"
    # Hard-link creation is no-clobber even if another process won a race.
    ln "$tmp" "$destination" || { printf '%s\n' 'Cache target appeared; refusing overwrite' >&2; exit 1; }
    rm -f -- "$tmp"
    # Exclusive marker creation; a failure leaves an untracked file, never
    # an authorization to delete that file on a subsequent --uninstall.
    ( set -C; printf '%s\n' "$marker_record" > "$marker" ) ||
      { printf '%s\n' 'Ownership marker creation failed' >&2; exit 1; }
    trap - EXIT
    printf 'Verified official BB asset saved at: %s\n' "$destination"
    printf '%s\n' 'It was NOT executed or installed.'
    ;;
  uninstall)
    # D292 phase 1: every ownership decision for every tracked item. No deletion.
    script_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
    d165_root="$HOME/.local/share/suliko-ide/UserSetup"
    d165_present=0 d165_started=0 linux_app="" linux_link=0 cache_present=0
    cache_check || { d273_refusal installer-cache; exit 1; }
    if [[ -d "$d165_root" && ! -L "$d165_root" ]]; then
      d165_present=1
      [[ "$(node --version 2>/dev/null)" = "v22.19.0" ]] ||
        { printf '%s\n' 'D165 cannot safely uninstall owned plugin: reviewed Node unavailable' \
            'D273 uninstall refused: the Suliko plugin setup can only be removed with Node.js 22.19.0, which was not found. This does not mean that BB or any Suliko file changed. Nothing was deleted. Install or select Node.js 22.19.0 and run the same uninstall command again.' \
            'D273 დეინსტალაციაზე უარი: Suliko-ს პლაგინების საქაღალდის წასაშლელად საჭიროა Node.js 22.19.0, რომელიც ვერ მოიძებნა. ეს არ ნიშნავს, რომ BB ან Suliko-ს რომელიმე ფაილი შეიცვალა. არაფერი წაშლილა. დააყენეთ ან აირჩიეთ Node.js 22.19.0 და იგივე დეინსტალაციის ბრძანება ხელახლა გაუშვით.' >&2; exit 2; }
      # D299: after exit 3 the plugin helper has already said all there is to say.
      d165_check || { [[ $? != 3 ]] || exit 3; d273_refusal plugin-setup; exit 1; }
    fi
    if [[ "$asset" = *.dmg ]]; then
      mac_uninstall_check || { d273_refusal macos-app; exit 1; }
    else
      linux_check || { d273_refusal linux-stage; exit 1; }
    fi
    # Phase 2: deletion. The macOS app is decided and removed first, because BB's
    # updater can still change it; any later stop reports what is already gone.
    # The traps cover every OS and marker state: no silent partial uninstall.
    if [[ "$asset" = *.AppImage ]]; then
      # The staged BB: its name since D111, or the older one.
      for candidate in "$HOME/.local/share/suliko-ide/$asset" "$HOME/.local/share/suliko-ide/bb-x86_64.AppImage"; do
        if [[ -e "$candidate" || -L "$candidate" ]]; then linux_app="$candidate"; fi
      done
    fi
    if [[ "$asset" = *.AppImage && ( -e "$HOME/.local/bin/suliko-bb-desktop" || -L "$HOME/.local/bin/suliko-bb-desktop" ) ]]; then linux_link=1; fi
    if [[ -e "$marker" && -e "$destination" ]]; then cache_present=1; fi
    trap mac_restore_aside EXIT
    trap 'd273_stop 129' HUP
    trap 'd273_stop 130' INT
    trap 'd273_stop 131' QUIT
    trap 'd273_stop 143' TERM
    if [[ "$asset" = *.dmg ]]; then
      mac_uninstall_remove || d273_stop
    fi
    if [[ "$d165_present" = 1 ]]; then
      d165_started=1
      node "$script_dir/d165-user-provision.mjs" --uninstall ||
        { [[ $? != 3 ]] || { d165_started=0; d273_stop 3; }; d273_stop; }
      # An unmarked setup folder is preserved by the helper; do not claim it is gone.
      if [[ ! -e "$d165_root" ]]; then note_removed 'the Suliko plugin setup (UserSetup)' 'Suliko-ს პლაგინების საქაღალდე (UserSetup)'; fi
      d165_started=0
    fi
    if [[ "$asset" = *.AppImage ]]; then
      bash "$script_dir/suliko-stage-linux.sh" --remove-stage >/dev/null || d273_stop
    fi
    # A matching marker is required: filename alone never establishes ownership.
    if [[ -e "$marker" || -L "$marker" ]]; then
      [[ -f "$marker" && ! -L "$marker" && "$(cat "$marker")" == "$marker_record" ]] ||
        { printf '%s\n' 'Invalid ownership marker; refusing removal' >&2; d273_stop; }
      if [[ -e "$destination" || -L "$destination" ]]; then
        check_file "$destination" >/dev/null ||
          { printf '%s\n' 'Managed installer changed; refusing removal' >&2; d273_stop; }
        rm -f -- "$destination" || d273_stop
      fi
      rm -f -- "$marker" || d273_stop
    fi
    trap - HUP INT QUIT TERM
    if [[ -d "$cache" && ! -L "$cache" ]]; then rmdir "$cache" 2>/dev/null || true; fi
    printf '%s\n' 'Suliko tracked cache cleanup finished; untracked files and BB data untouched.'
    ;;
esac
