# Supporting one more BB version in Suliko Hello (D113)

Setup still installs BB 0.49.0. This is about a newer BB that a user gets when BB updates itself.

1. The daily D-112 check turns red for a new BB release and prints a state to record. Review its points first.
2. Put that state into `config/bb-compat/recorded-newer-bb.json`. Its `tested` list is the only place where a person names the tested versions.
   Recording a new built-in plugin as `running` means that it was reviewed and may stay on. One that Suliko should turn off is recorded as `off` and goes into a list in `scripts/d163-strict-native-plugin-state.mjs`: `OFF_ONCE_IDS` if the user may turn it on again, `FORBIDDEN_IDS` if every check must fail while it is on. `node --test scripts/d112-plugin-policy.test.mjs` names every copy that is left to change. What was decided, and when, goes into `decided`.
3. Run `node scripts/d113-tested-bb.mjs --write`. It copies the list into Hello's `package.json` and `version-compat.ts`. Each version is exact; ranges are refused.
4. Update the tests that name the versions literally: `scripts/d112-*.test.mjs`, `scripts/d113-*.test.mjs` and the tests of `plugins/suliko-hello`. They fail until you do.
5. Push. D-112 is green only if this commit's Hello runs on BB 0.49.0 and then, without a new installation, on every newer version in the list: panel built, server answers, off and on again, no warning in its log. The same steps run on Windows for branches too, and on macOS only for `main` and manual runs (`d112-bb-upgrade-native.yml`); a green branch push says nothing about macOS. These runs start the published `bb-app`, not the desktop app, so the GUI is not measured. What each system blocks differs: Linux has a private loopback, macOS shares the runner's loopback, and Windows blocks outbound connections of selected programs only.

This changes the source only. Users get it with a new release candidate; see [the rc.2 decision](../release/RC2-DECISION.md).
