# Supporting one more BB version in Suliko Hello (D113)

Setup still installs BB 0.49.0. This is about a newer BB that a user gets when BB updates itself.

1. The daily D-112 check turns red for a new BB release and prints a state to record. Review its points first.
2. Put that state into `config/bb-compat/recorded-newer-bb.json`. Its `tested` list is the only place where a person names the tested versions.
3. Run `node scripts/d113-tested-bb.mjs --write`. It copies the list into Hello's `package.json` and `version-compat.ts`. Each version is exact; ranges are refused.
4. Update the tests that name the versions literally: `scripts/d112-*.test.mjs`, `scripts/d113-*.test.mjs` and the tests of `plugins/suliko-hello`. They fail until you do.
5. Change the three `QA01_BB` values in `.github/workflows/qa01-parity-run.yml`: the version, npm's `dist.integrity` of that `bb-app`, and the SHA-256 that the BB release shows for its Linux AppImage. The job stays red while they name another version.
6. Push. D-112 is green only if this commit's Hello runs on BB 0.49.0 and then, without a new installation, on every newer version in the list: panel built, server answers, off and on again, no warning in its log. The same steps run on Windows for branches too, and on macOS only for `main` and manual runs (`d112-bb-upgrade-native.yml`); a green branch push says nothing about macOS. These runs start the published `bb-app`, not the desktop app, so they do not measure the GUI. QA-01 does that for the newest version, on Linux only: seven steps in Web and seven in the desktop app. What each system blocks differs: Linux has a private loopback, macOS shares the runner's loopback, and Windows blocks outbound connections of selected programs only.

This changes the source only. Users get it with a new release candidate; see [the rc.2 decision](../release/RC2-DECISION.md).
