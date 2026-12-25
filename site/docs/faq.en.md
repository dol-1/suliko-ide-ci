# Frequently asked questions

**Is Suliko IDE a replacement for BB?** No. It builds own plugins, configuration and testable setup tooling around the unchanged upstream BB application.

**Can I install a finished beta now?** No. There is no public installer or beta. This guide is public, and the one-command setup has been verified on Windows, macOS and Linux in CI (automated test computers), not on users' own computers. Independent security review (SEC-04) is not complete.

**What if BB updates itself?** Suliko installs BB 0.49.0, and BB can update itself. Setup currently installs only the rc.1 Hello, so after BB updates to 0.52.0 Hello stops working. BB 0.49.0 cannot open data that a newer BB has used. See [troubleshooting](troubleshooting.en.md).

**Why does Windows show a warning?** The official BB 0.49.0 Windows x64 EXE has a verified release SHA-256 but currently reports Authenticode `NotSigned` in public CI. A matching hash does not establish a signed publisher. Do not bypass OS security warnings to test Suliko.

**Does Suliko ask for an API key?** No public signup or GitHub issue should ever contain API keys. BB's normal provider setup is independent; the Remote mock uses no live credentials.

**Can I approve Remote actions inside the IDE?** No. Remote in Suliko IDE is only a demo (mock) with invented data, and setup does not install it. The panel is read-only; authorization stays on the separate authenticated Remote service. An unknown outcome is neither approval nor success. The mock panel cannot confirm the state of a real device.

**How do I report a problem?** For a non-security problem you may open a public [GitHub issue](https://github.com/dol-1/suliko-ide-ci/issues); a reply is not guaranteed. Do not describe security problems publicly. What to include and what to leave out: [troubleshooting](troubleshooting.en.md) and [privacy](privacy.en.md).

**Can I join a pilot?** The [public signup form](pilot.en.md) is optional, and signing up is not a beta invitation or guaranteed access.
