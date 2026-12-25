# First steps (after approved installation)

This page is for a disposable or approved test computer only. No public installer or beta is offered.

1. **Quit BB if it is running, then start it with the Suliko launcher.** Setup prints the exact command when it finishes; see the [installation page](install.en.md). If you open BB from its own icon, Suliko's settings (telemetry off, Suliko's own data folder) do not apply. This applies to the full setup. A BB-only setup on macOS or Windows creates no launcher.
2. **Check which BB version you have.** Suliko installs **0.49.0**. BB can update itself. The current source of Suliko Hello runs only on **0.49.0** and **0.52.0**; the Hello in the published `v0.1.0-rc.1` tag runs only on **0.49.0**. On any other version, stop and read [troubleshooting](troubleshooting.en.md). Setup currently installs only the rc.1 Hello, so after BB updates to 0.52.0 Hello stops working.
3. **Keep BB on your own computer only** (the address `127.0.0.1`). Do not change network settings or open ports to make it reachable from elsewhere.
4. **Use an example project** that is public or made up. Do not enter passwords, API keys or real work.
5. **Try Suliko Hello.** The full one-command setup (the one with a plugin file) adds it; a BB-only setup does not. Open **Suliko Hello** in BB and press **Ping server**. The panel is currently in English. Expected: `Connected at` followed by a time (UTC), and `Disposable secret configured:` with `yes` or `no`. If you see `RPC check failed.` or `Suliko Hello disabled: BB ... is unsupported.`, the check did not succeed.
6. **Remote** is a separate demo (mock) panel with invented data. Setup does not install it. See [Remote status](remote.en.md).

Hello and the three-system setup have been tested in isolated CI (automated test computers), not on users' own computers. Something wrong? See [how to report a problem](troubleshooting.en.md).

Independent security review (SEC-04) is not complete.

The [interest form](pilot.en.md) registers interest in a future pilot. It is not a download and does not give access.
