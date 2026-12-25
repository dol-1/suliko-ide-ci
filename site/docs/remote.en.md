# Suliko Remote read-only status panel

What exists today is a **demo (mock) panel** named **Suliko Remote (mock)**. Its devices, pending approvals and operation outcomes are invented sample data. It has no live connection, token or permissions, and the Suliko setup scripts do **not** install it.

The idea for a later version is to show device status, pending approvals and recorded outcomes. Approval decisions would happen **only on the separate authenticated Remote page**, never in an IDE panel. Offline, timeout and unknown outcomes must not be treated as success. The approval link in the demo is a demo link only.

Current CI covers synthetic/mock client contracts only. This preview does **not** connect to a live Remote service and provides no Remote token. Do not paste credentials into the IDE or a public issue.

[Privacy](privacy.en.md) · [Troubleshooting](troubleshooting.en.md)
