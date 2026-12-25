#!/usr/bin/env bash
# suliko-setup.sh --dry-run: finds, in one run, everything that would stop a real installation.
# suliko-setup.sh sources this file; it uses the functions and variables defined there. Read-only.
# Texts: setup-preflight.tsv (id, problem and next step in English, the same in Georgian).
# Exit: 0 nothing found that stops the installation, 4 problems found, 2 wrong arguments.
preflight_count=0 preflight_plugin=0 preflight_full=0
preflight_fill() { # text, detail
  local mark='{}'
  if [[ "$1" = *"$mark"* ]]; then printf '%s%s%s' "${1%%"$mark"*}" "$2" "${1#*"$mark"}"; else printf '%s' "$1"; fi
}
preflight_say() { # number or -, id, detail for English, detail for Georgian
  local id en en_next ka ka_next head='Note: ' head_ka='შენიშვნა: '
  if [[ "$1" != - ]]; then head="$1. [$2] " head_ka='   '; fi
  while IFS=$'\t' read -r id en en_next ka ka_next; do
    [[ "$id" = "$2" ]] || continue
    printf '%s%s\n' "$head" "$(preflight_fill "$en" "$3")"
    [[ "$en_next" = - ]] || printf '   What to do: %s\n' "$(preflight_fill "$en_next" "$3")"
    printf '%s%s\n' "$head_ka" "$(preflight_fill "$ka" "${4:-$3}")"
    [[ "$ka_next" = - ]] || printf '   რა გააკეთოთ: %s\n' "$(preflight_fill "$ka_next" "${4:-$3}")"
    return 0
  done <"$(cd -- "$(dirname -- "$0")" && pwd)/setup-preflight.tsv"
  printf '%s%s\n' "$head" "$2"
}
preflight_number() { # all: also the BB-only setup stops here; plugin: only the setup with the plugin
  if [[ "$1" = all || "$preflight_full" = 1 ]]; then preflight_count=$((preflight_count + 1)); else preflight_plugin=$((preflight_plugin + 1)); fi
}
preflight_problem() { # all or plugin, id, detail
  preflight_number "$1"
  preflight_say "$((preflight_count + preflight_plugin))" "$2" "${3:-}"
}
preflight_quote() { # all or plugin, id, the complete text that the installation itself would print
  preflight_number "$1"
  printf '%s. [%s] %s\n' "$((preflight_count + preflight_plugin))" "$2" "$3"
}
preflight_plain_folder() { [[ ! -L "$1" && ( ! -e "$1" || -d "$1" ) ]]; }
preflight_node() {
  # ok, other or missing. Another Node.js can still do most of the checks below.
  local version
  version="$(node --version 2>/dev/null)" || version=""
  case "$version" in v22.19.0) printf ok ;; v[0-9]*) printf other ;; *) printf missing ;; esac
}
preflight_cache() {
  # Setup needs both the download and its record, or neither.
  [[ -e "$destination" || -L "$destination" || -e "$marker" || -L "$marker" ]] || return 0
  [[ ( -e "$destination" || -L "$destination" ) && ( -e "$marker" || -L "$marker" ) ]] && cache_check 2>/dev/null
}
preflight() {
  local file="" digest="" folder node port ports="" text code id detail home_ok=1 linked=0 checked=1 url line data_mode=default
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --plugin-sha) [[ -z "$digest" && $# -ge 2 ]] || { usage; return 2; }; digest="$2"; shift 2 ;;
      --candidate-file) [[ -z "$file" && $# -ge 2 ]] || { usage; return 2; }; file="$2"; shift 2 ;;
      *) usage; return 2 ;;
    esac
  done
  if [[ -n "$digest$file" ]]; then
    [[ "$digest" =~ ^[a-f0-9]{64}$ && "$file" = /* ]] ||
      { printf '%s\n' 'D165 fail closed: explicit SHA256 and absolute candidate path required' >&2; return 2; }
    preflight_full=1 data_mode=user-data
  fi
  printf '%s\n' 'This only checks. Nothing is downloaded, installed or changed.' 'ეს მხოლოდ შემოწმებაა. არაფერი ჩამოიტვირთება, დაყენდება ან შეიცვლება.' ''
  [[ -n "$asset" ]] || preflight_problem all unsupported-computer "$(uname -s) $(uname -m)"
  [[ "$EUID" -ne 0 ]] || preflight_problem all admin-account
  if [[ "$HOME" != /* || "$HOME" = / || ! -d "$HOME" || -L "$HOME" ]]; then home_ok=0; preflight_problem all home-unusable; fi

  if [[ "$home_ok" = 1 ]]; then
    for folder in .cache .cache/suliko-ide .local .local/share .local/share/suliko-ide; do
      preflight_plain_folder "$HOME/$folder" || { linked=1; preflight_problem all folder-linked "~/$folder"; }
    done
    case "$asset" in
      *.dmg)
        if ! preflight_plain_folder "$HOME/Applications"; then preflight_problem all folder-linked '~/Applications'
        elif [[ -f "$mac_owner" && ! -L "$mac_owner" && "$(cat "$mac_owner")" = "$mac_record" ]]; then preflight_problem all suliko-installed '~/Applications'
        elif [[ -e "$mac_app" || -L "$mac_app" || -e "$mac_owner" || -L "$mac_owner" ]]; then preflight_problem all bb-exists '~/Applications/bb.app'; fi ;;
      *.AppImage)
        preflight_plain_folder "$HOME/.local/bin" || { linked=1; preflight_problem all folder-linked '~/.local/bin'; }
        # The stage script makes its own decisions and says them itself. Root and links are said above,
        # BB's data below.
        if [[ "$EUID" -ne 0 && "$linked" = 0 ]] &&
           ! text="$(SULIKO_BB_DATA=default-warn bash "$(cd -- "$(dirname -- "$0")" && pwd)/suliko-stage-linux.sh" --check-stage 2>&1)"; then
          preflight_quote all bb-files "$text"
        fi ;;
    esac
    [[ -z "$asset" ]] || preflight_cache || preflight_problem all cache-unusable '~/.cache/suliko-ide'
    preflight_plain_folder "$HOME/.local/share/suliko-ide/UserData" || preflight_problem plugin folder-linked '~/.local/share/suliko-ide/UserData'
    folder="$HOME/.local/share/suliko-ide/UserSetup"
    [[ ! -e "$folder" && ! -L "$folder" ]] || preflight_problem plugin suliko-installed '~/.local/share/suliko-ide/UserSetup'
    # A BB takes about 0.6 GB, its command line tool 0.2 GB, and the download is kept beside them.
    text="$(df -Pk "$HOME" 2>/dev/null | awk 'NR==2 {print $4}')" || text=""
    [[ ! "$text" =~ ^[0-9]+$ || "$text" -ge 2097152 ]] || preflight_problem all disk-low
  fi
  [[ -z "$asset" || -e "$destination" ]] || command -v curl >/dev/null 2>&1 || preflight_problem all tool-missing curl
  command -v shasum >/dev/null 2>&1 || command -v sha256sum >/dev/null 2>&1 || preflight_problem all tool-missing sha256sum
  command -v tar >/dev/null 2>&1 || preflight_problem plugin tool-missing tar
  case "$asset" in
    *.dmg) ports='38914 38915' ;;
    *.AppImage)
      ports='38906 38907'
      command -v ss >/dev/null 2>&1 || preflight_problem plugin tool-missing 'ss (iproute2)' ;;
  esac
  for port in $ports; do
    if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then preflight_problem plugin port-busy "$port"; fi
  done

  node="$(preflight_node)"
  url='https://nodejs.org/dist/v22.19.0/' line=node-v22.19.0-linux-x64
  if [[ "$asset" = *.dmg ]]; then line=node-v22.19.0-darwin-arm64; fi
  case "$node" in
    missing)
      if [[ "$asset" = *.dmg ]]; then preflight_problem plugin node-missing "${url}node-v22.19.0.pkg"; else preflight_problem plugin node-missing "$url"; fi ;;
    other) preflight_problem plugin node-other "mkdir -p ~/suliko-node && curl -fL $url$line.tar.gz | tar -xz -C ~/suliko-node --strip-components 1 && export PATH=\"\$HOME/suliko-node/bin:\$PATH\"" ;;
  esac
  if [[ "$preflight_full" = 1 ]]; then
    if [[ ! -f "$file" || -L "$file" || ! -r "$file" ]]; then preflight_problem plugin candidate-missing
    elif [[ "$(hash_file "$file" 2>/dev/null)" != "$digest" ]]; then preflight_problem plugin candidate-digest; digest=""; fi
  fi
  if [[ "$home_ok" = 1 ]]; then
    # On Linux a BB that is already in place is not replaced, so setup does not ask about its data.
    if [[ "$asset" != *.AppImage || ! -e "$HOME/.local/share/suliko-ide/bb-x86_64.AppImage" ]]; then
      code=0
      text="$(node "$(cd -- "$(dirname -- "$0")" && pwd)/d112-bb-data-guard.mjs" "$data_mode" 2>&1 >/dev/null)" || code=$?
      if [[ "$code" = 4 ]]; then preflight_quote all bb-data "$text"; elif [[ "$code" != 0 ]]; then checked=0; fi
    fi
    if [[ "$preflight_full" = 1 ]]; then
      # Not a problem for setup with the plugin, which does not use BB's own folder: only a warning.
      text="$(node "$(cd -- "$(dirname -- "$0")" && pwd)/d112-bb-data-guard.mjs" default-warn 2>&1 >/dev/null)" || text=""
      [[ -z "$text" ]] || printf '%s\n' "$text"
    fi
    code=0
    text="$(node "$(cd -- "$(dirname -- "$0")" && pwd)/setup-preflight.mjs" ${digest:+"$digest"} 2>/dev/null)" || code=$?
    if [[ "$code" = 0 && "$text" = *'SETUP_PREFLIGHT_DONE' ]]; then
      while IFS=$'\t' read -r id detail; do
        [[ "$id" = SETUP_PREFLIGHT_DONE ]] || preflight_problem plugin "$id" "$detail"
      done <<<"$text"
    elif [[ "$node" = ok ]]; then preflight_problem plugin bundle-damaged scripts
    else checked=0; fi
    if [[ "$checked" = 0 ]]; then preflight_say - note-unchecked ''; fi
    if [[ -n "$asset" ]]; then
      . "$(cd -- "$(dirname -- "$0")" && pwd)/suliko-shortcut.sh"
      [[ "$(shortcut_state)" != foreign ]] || preflight_say - note-shortcut "$(shortcut_label)"
    fi
  fi
  [[ "$preflight_full" = 1 ]] || preflight_say - note-no-candidate '--dry-run in place of --install' '--install-ის ნაცვლად --dry-run-ით'
  preflight_say - note-network ''
  printf '\n'
  if [[ "$preflight_full" = 1 ]]; then
    printf 'SULIKO_PREFLIGHT problems=%s\n' "$preflight_count"
  else
    printf 'SULIKO_PREFLIGHT problems=%s plugin-only=%s\n' "$preflight_count" "$preflight_plugin"
  fi
  if [[ "$((preflight_count + preflight_plugin))" = 0 ]]; then
    printf '%s\n' 'No problem was found. Nothing was changed.' 'პრობლემა ვერ მოიძებნა. არაფერი შეცვლილა.'
    return 0
  fi
  printf '%s\n' 'Solve these first, then run this check again. Nothing was changed.' 'ჯერ ესენი მოაგვარეთ და შემოწმება ხელახლა გაუშვით. არაფერი შეცვლილა.'
  if [[ "$preflight_count" = 0 ]]; then
    printf '%s\n' 'They stop only the setup with the Suliko plugin.' 'ისინი მხოლოდ Suliko-ს პლაგინიან დაყენებას აჩერებს.'
    return 0
  fi
  return 4
}
