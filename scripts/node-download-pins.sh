#!/usr/bin/env bash
# CI on Linux only: the check before setup gives people a line that downloads Node.js 22.19.0 and compares
# it with a hash written in suliko-preflight.sh or suliko-preflight.ps1. This proves that these three are
# the hashes that Node.js itself published and signed. It downloads only the list, its signature and the key.
set -euo pipefail
scripts="$(cd -- "$(dirname -- "$0")" && pwd)"
dist='https://nodejs.org/dist/v22.19.0'
# The release key of Antoine du Hamel, who released 22.19.0 (doc/changelogs/CHANGELOG_V22.md). README.md of
# nodejs/node at v22.19.0 names this fingerprint, and the tag v22.19.0 itself is signed with it.
signer='5BE8A3F6C8A5C01D106C0AD820B1A390B168D356'
keys='https://raw.githubusercontent.com/nodejs/release-keys/aa9c60e03ede6da1e133786ee621a6083b3a5e71/keys'
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
get() { curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 --retry 5 --retry-all-errors --max-time 60 --output "$work/$2" "$1"; }
get "$dist/SHASUMS256.txt" list
get "$dist/SHASUMS256.txt.sig" list.sig
get "$keys/$signer.asc" key.asc
mkdir -m 700 "$work/gnupg"
gpg --homedir "$work/gnupg" --batch --quiet --import "$work/key.asc"
# Only this line of gpg says which key made a good signature; its last field is the primary key.
gpg --homedir "$work/gnupg" --batch --status-fd 1 --verify "$work/list.sig" "$work/list" >"$work/status" 2>/dev/null ||
  { printf '%s\n' 'NODE_PINS=FAIL the signature of SHASUMS256.txt is not good' >&2; exit 1; }
[[ "$(awk '$2 == "VALIDSIG" {print $NF}' "$work/status")" = "$signer" ]] ||
  { printf '%s\n' 'NODE_PINS=FAIL SHASUMS256.txt is not signed by the pinned release key' >&2; exit 1; }
for name in sh:linux-x64.tar.gz sh:darwin-arm64.tar.gz ps1:win-x64.zip; do
  line="$(awk -v name="node-v22.19.0-${name#*:}" '$2 == name' "$work/list")"
  [[ "$line" =~ ^[0-9a-f]{64}\ \ node-v22\.19\.0-[a-z0-9.-]+$ ]] || { printf 'NODE_PINS=FAIL no single line for %s\n' "$name" >&2; exit 1; }
  grep -qF -- "'$line'" "$scripts/suliko-preflight.${name%%:*}" || { printf 'NODE_PINS=FAIL another hash is pinned for %s\n' "$name" >&2; exit 1; }
  printf 'NODE_PIN_OK %s\n' "$line"
done
printf '%s\n' 'NODE_PINS=PASS the three pinned hashes are in the list that the Node.js release key signed'
