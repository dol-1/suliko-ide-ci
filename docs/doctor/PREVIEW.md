# D-059 Doctor preview — local synthetic data only

Run `node scripts/suliko-doctor.mjs --fixture synthetic.json [--bundle new-report.json]`. The script reads ONLY the explicitly supplied synthetic fixture; it neither probes the live BB instance nor copies any logs/environment variables, local paths, credentials, provider tokens, user names, device identifiers, network endpoints or repositories. This makes private data impossible to leak through unsupported input fields. A bundle is created with `wx`, never overwrites an existing file; POSIX mode 0600. The 3-OS CI tests invented secrets and verifies no values are emitted.

**This is not a live security verifier or support diagnostics integration yet.** Its generated report is labeled `synthetic-fixture-only-not-live-bb`. Unknown BB versions, plugins or non-loopback listeners fail closed. **Only canonical numeric stable versions** (for example `0.49.0`) are echoed in synthetic support bundles: pre-release/build suffixes are classified as `unknown` rather than copying arbitrary text, because version-like fixture fields could contain short sensitive markers. A real-version probe must validate provenance independently. It cannot claim a real SEC-02 installation passes. Future live mode must use an approved, sanitized machine-readable CLI interface and never output raw logs or provider secret content. Source approved E2 D-059 project roadmap.

## Untested BB version: a warning, not a block (suliko-ide #112)

BB refuses to load a plugin outside its `engines` range, so Suliko Hello cannot warn inside an untested BB. The doctor warns instead, in English and Georgian on stderr. The tested versions come from the D113 record ([BB-TESTED-VERSIONS](../ops/BB-TESTED-VERSIONS.md)).

The report field `bbCompat` has `status` (`tested`, `untested` or `unknown`), `runningVersion` and `testedVersions`. With `--fixture` the running version is the fixture's `bbVersion`. With `--live` it is what the running server answers on loopback (`/api/v1/system/version`); `bbVersion` stays the version of the owned CLI.

Exit codes are unchanged and `bbCompat` never changes them: `0` pass, `1` review required or the live probe failed, `2` bad arguments or files. A live run on an untested BB can still end with `1` because Suliko Hello does not run there.

Proposal only, not built: the Suliko launcher, which also starts from the GUI, could show a desktop notification for an untested version.
