#!/usr/bin/env bash
# D112: setup calls this before any change. It refuses BB data that a newer BB has used. Read-only.
# user-data: what Suliko's launcher opens; default: what BB opens without it.
set -euo pipefail
mode="${1:-}"
[[ $# -eq 1 && ( "$mode" = user-data || "$mode" = default ) ]] || { printf '%s\n' 'Usage: d112-bb-data-check.sh user-data|default' >&2; exit 2; }
# D111: with a BB already staged and tracked, a BB-only run only repairs Suliko's launcher and
# never puts 0.49.0 back, so older or newer data is no reason to stop. The stage script checks
# again before it puts a BB in place. A run with the plugin starts 0.49.0's own CLI: always checked.
stage="$HOME/.local/share/suliko-ide"
if [[ "$mode" = default && "$(uname -s)" = Linux && -f "$stage/bb-x86_64.AppImage" &&
      -f "$stage/.suliko-owned-stage-bb-x86_64.AppImage.sha256" ]]; then exit 0; fi
code=5
if command -v node >/dev/null 2>&1; then
  # A database that BB left open is read from a private copy: never leave that behind.
  copy="$(mktemp -d "${TMPDIR:-/tmp}/suliko-d112.XXXXXXXX")" || copy=/dev/null
  trap '[[ "$copy" = /dev/null ]] || rm -rf -- "$copy"' EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  code=0
  node "$(cd -- "$(dirname -- "$0")" && pwd)/d112-bb-data-guard.mjs" "$mode" "$copy" || code=$?
fi
# 4: refused, and the reason has been printed.
case "$code" in 0) exit 0 ;; 4) exit 1 ;; esac
if [[ "$mode" = user-data ]]; then
  printf '%s\n' 'Setup stopped before any change: the check of your BB data did not run.' \
    'დაყენება შეჩერდა, სანამ რამე შეიცვლებოდა: თქვენი BB მონაცემების შემოწმება ვერ გაეშვა.' >&2
  exit 1
fi
# Without --plugin-sha setup requires no Node, and it does not open or change BB data itself.
db="${BB_DATA_DIR:-$HOME/.bb}/bb.db"
[[ -e "$db" || -L "$db" ]] || exit 0
printf '%s\n' 'Warning: Suliko could not check whether a newer version of BB has already used your BB data; the check needs Node.js 22.19.0. Setup itself does not open or change that data. If you have used a BB newer than 0.49.0 on this computer, do not open this older one with the same data; keep using the newer BB.' \
  'გაფრთხილება: Suliko-მ ვერ შეამოწმა, გამოიყენა თუ არა თქვენი BB მონაცემები BB-ის უფრო ახალმა ვერსიამ; შემოწმებას Node.js 22.19.0 სჭირდება. დაყენება ამ მონაცემებს თავად არ ხსნის და არ ცვლის. თუ ამ კომპიუტერზე 0.49.0-ზე ახალი BB გამოგიყენებიათ, იმავე მონაცემებით ეს უფრო ძველი ვერსია არ გახსნათ; გააგრძელეთ უფრო ახალი BB-ის გამოყენება.' >&2
