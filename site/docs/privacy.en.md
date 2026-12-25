# Privacy and security

We do **not** ask pilot applicants to provide real names, age, emails, phone numbers, workplace details, private repositories, device IDs, API keys, secrets or screenshots. The [pilot signup issue](pilot.en.md) is **public**: all written responses are visible. Closing an issue does not automatically erase previously public text.

The public documentation CI builds static Markdown; it does not run telemetry or collect visitor identity. GitHub may process normal web requests under GitHub's own policies; this page cannot audit third-party analytics.

No Suliko production backend or public beta enrollment is offered here. **BB's own usage data:** BB 0.49.0 sends anonymous usage data unless it is turned off. In the current (unreleased) source, the launcher that Suliko's setup creates turns it off; opening BB directly leaves BB's own setting in force. The published `v0.1.0-rc.1` launcher did not turn it off. To check or change it, open BB's Settings and look for **Share anonymous usage data**. More on the [installation page](install.en.md). AI providers that you connect in BB handle your data under their own rules.

**Files on your computer:** a full setup keeps BB's data in a `UserData` folder, and the Suliko uninstall does not delete it.

Remote credentials belong only to the authorized Remote service and must never be put in issues, docs or test fixtures.
