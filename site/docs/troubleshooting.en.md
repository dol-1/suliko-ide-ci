# Troubleshooting (non-sensitive)

Suliko IDE is pre-release. There is no support service and no promised reply.

## Common problems

- **BB updated itself to a newer version (for example 0.52.0).** See the next section.
- **Windows warns about the publisher.** This is expected: the official BB 0.49.0 installer is `NotSigned`. Do not bypass the warning; read [Windows trust](windows-trust.en.md).
- **The script stopped with a message.** Do only the step that the message names. If it names none, stop and change nothing by hand. Some technical messages are in English only.
- **A message about `Node 22.19.0`.** The full setup, its uninstall and the doctor all need exactly Node.js 22.19.0. Check with `node --version`; it should print `v22.19.0`.
- **`needs PowerShell 7 (pwsh)`.** Windows PowerShell 5.1 is not enough; nothing was changed.
- **Server unreachable:** check that BB is started. It should be reachable only from your own computer; do **not** open firewall ports or disable protections.
- **Plugin panel missing:** only the full setup with a plugin file adds Suliko Hello. Setup never installs the Remote demo panel.
- **AI provider unavailable:** check it in BB's own settings. Never paste keys or tokens into a GitHub issue.
- **Remote unknown outcome:** check in the authorized Remote service. A missing receipt is **not success**; do not repeat a write operation to find out.

## After BB updates itself

The points below about data and uninstall describe the current, unreleased source. They do **not** apply to `v0.1.0-rc.1`: do not run rc.1 on a Windows computer that has your own BB, because its install or uninstall can remove that BB.

- Suliko Hello: the current source runs on **0.49.0** and **0.52.0** only. The published `v0.1.0-rc.1` Hello runs on 0.49.0 only; on 0.52.0 BB refuses it and says so. Setup currently installs only the rc.1 Hello, so after BB updates to 0.52.0 Hello stops working.
- Your BB data: once a newer BB has used it, BB 0.49.0 cannot open it. Keep using the newer BB. Suliko setup refuses such data and leaves it untouched.
- Windows: the Suliko uninstall refuses to remove a BB that has updated itself.
- macOS: the Suliko uninstall **removes** `~/Applications/bb.app` even after BB updated itself.
- Linux: the Suliko uninstall keeps the updated BB file and tells you its name.

Details are on the [installation page](install.en.md).

## BB version is not tested by Suliko

- **What it means:** Suliko Hello has not been tested with the BB version you are running, so Hello stays off.
- **BB itself:** Suliko does not block BB. Do not go back to an older BB with the same data (see above).
- **Tested versions:** the Hello message lists them. In the published `v0.1.0-rc.1` it is 0.49.0; in the current source they are 0.49.0 and 0.52.0.
- **Reporting:** follow the steps below and include the BB version.

## How to report a problem

1. If it is **not** a security problem, you may open an issue at [GitHub issues](https://github.com/dol-1/suliko-ide-ci/issues) (a GitHub account is needed). Issues are **public**, and nobody is guaranteed to reply.
2. If it **is** a security problem, do not describe it publicly. Follow the [security policy](https://github.com/dol-1/suliko-ide-ci/blob/main/SECURITY.md).

Write only: your operating system and processor type, the BB version, how you installed (source or `v0.1.0-rc.1`), what you did, what you expected, and what happened. A short error message is useful after you remove your user name and folder paths from it.

Do not attach raw logs, keys, private code, doctor reports, unredacted screenshots or device identifiers. The [pilot signup form](pilot.en.md) is for interest in a pilot, not for reporting problems.

## Doctor: a check tool for testers

The doctor is experimental and is not needed for normal use. It runs from a copy of the source code; there is no `suliko doctor` command.

`node scripts/suliko-doctor.mjs --live [--bundle NEWFILE.json]` reads the state of a **full Suliko setup** that is running. It needs:

- Node.js 22.19.0, and not the root account;
- a finished Suliko setup;
- BB started with the Suliko launcher (quit every BB window first).

You do not need to set any variables: the doctor finds Suliko's folders and ports itself. It prints a short summary in Georgian and English with one next step for each problem. A line such as `D198_SAFE_STAGE=not-running` or `foreign-bb` says where the check stopped; it alone does not mean BB is broken.

Results: `live-owned-bb-pass` (the checks passed) or `review-required` (something could not be confirmed). The `bbVersion` it shows is that of the command-line copy inside Suliko's setup, **not** of a desktop app that has updated itself. It does not contact Suliko Remote or read your projects or key values; for keys it only looks at whether certain variable names exist.

`--bundle` writes the report to a **new** file and never overwrites one. Do not post that file publicly. `--fixture SYNTHETIC.json` checks made-up test data only, not your computer.

See also the [FAQ](faq.en.md).
