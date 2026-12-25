#!/usr/bin/env bash
# D058 preflight for Linux and macOS CI runners: never runs an installer. Needs RUNNER_TEMP.
set -euo pipefail
test_home="$RUNNER_TEMP/d058-home"
mkdir -p "$test_home"
HOME="$test_home" bash scripts/suliko-setup.sh --dry-run
printf 'non-official-fixture' > "$RUNNER_TEMP/d058-bad.bin"
if HOME="$test_home" bash scripts/suliko-setup.sh --verify-file "$RUNNER_TEMP/d058-bad.bin"; then
  echo 'FAIL: bad checksum accepted'; exit 1
fi
# Exercise the REAL pinned official asset digest; never execute the downloaded file.
HOME="$test_home" bash scripts/suliko-setup.sh --download-verified
if [[ "$(uname -s)" == Darwin ]]; then expected_asset=bb-0.49.0-arm64.dmg; else expected_asset=bb-0.49.0-x86_64.AppImage; fi
test -s "$test_home/.cache/suliko-ide/$expected_asset"
HOME="$test_home" bash scripts/suliko-setup.sh --uninstall
test ! -e "$test_home/.cache/suliko-ide"
# Uninstall may delete ONLY its own downloaded cache asset.
# Never remove an unrelated cache entry or the user's BB data.
mkdir -p "$test_home/.cache/suliko-ide" "$test_home/.config/bb"
printf 'unrelated-synthetic-cache' > "$test_home/.cache/suliko-ide/unrelated.txt"
printf 'synthetic-user-data' > "$test_home/.config/bb/user-data.txt"
HOME="$test_home" bash scripts/suliko-setup.sh --uninstall
test "$(cat "$test_home/.cache/suliko-ide/unrelated.txt")" = unrelated-synthetic-cache
test "$(cat "$test_home/.config/bb/user-data.txt")" = synthetic-user-data
# A redirected parent/cache must never make uninstall delete foreign files.
diverted="$RUNNER_TEMP/d058-foreign-cache"
symlink_home="$RUNNER_TEMP/d058-symlink-home"
mkdir -p "$diverted/suliko-ide" "$symlink_home"
printf 'preserve-foreign-asset' > "$diverted/suliko-ide/$expected_asset"
ln -s "$diverted" "$symlink_home/.cache"
if HOME="$symlink_home" bash scripts/suliko-setup.sh --uninstall >/dev/null 2>&1; then
  echo 'FAIL: uninstall followed a foreign cache symlink'; exit 1
fi
test "$(cat "$diverted/suliko-ide/$expected_asset")" = preserve-foreign-asset
if HOME="$symlink_home" bash scripts/suliko-setup.sh --download-verified >/dev/null 2>&1; then
  echo 'FAIL: download followed a foreign cache symlink'; exit 1
fi
test "$(cat "$diverted/suliko-ide/$expected_asset")" = preserve-foreign-asset
# Direct Suliko cache symlink (rather than parent) must also be refused.
direct_home="$RUNNER_TEMP/d058-direct-home"
mkdir -p "$direct_home/.cache"
ln -s "$diverted/suliko-ide" "$direct_home/.cache/suliko-ide"
if HOME="$direct_home" bash scripts/suliko-setup.sh --uninstall >/dev/null 2>&1; then
  echo 'FAIL: uninstall followed a linked managed cache'; exit 1
fi
test "$(cat "$diverted/suliko-ide/$expected_asset")" = preserve-foreign-asset
# No cached item may be verified through a symlink, even if its
# target happens to be a regular file.
ln -s "$RUNNER_TEMP/d058-bad.bin" "$RUNNER_TEMP/d058-link.bin"
if HOME="$test_home" bash scripts/suliko-setup.sh --verify-file "$RUNNER_TEMP/d058-link.bin"; then
  echo 'FAIL: symlink verification was allowed'; exit 1
fi
