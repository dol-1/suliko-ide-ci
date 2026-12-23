# Changelog — reviewed source, not a public release

## 2026-11-16 · v0.1.0-rc.1 source candidate

Canonical immutable tag: `suliko-hello/v0.1.0-rc.1` at `1c7470934ab694ce69ac92e70de300d6f6c50743`. Independent candidate SHA256: `8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a`. [Actual tag-ref D166 CI proof](https://github.com/dol-1/suliko-ide-ci/actions/runs/43787354480) confirms two builders, but not a public release. [Read RC1 source release notes](release.en.md).

**Included in tagged source:** our own Hello plugin, local SEC02 safety checks, installation/uninstall contract for disposable CI, KA/EN documentation, and Web/Desktop synthetic Remote **mock** panel.

**Unreleased main-only work after this tag:** D197 dependency pinning, D198 doctor hardening, D203/D204 Pages, D215 SHA provenance fix/icon, D217 workflow reporting, D218 native3OS tagged-install docs, tracked separately. Proposed D202 Windows uninstaller protection is **still draft, not merged**. None were backported to the tag.

**Known limitations:** official Windows package **NotSigned** (digest is not publisher signature); BB CLI on Windows runs in **WSL2**, while desktop GUI is native; Remote remains a **mock**, not authenticated live service. This is **not a public beta** or permission to install on personal devices; no GitHub release object or user invitation.

[ქართული](changelog.ka.md) · [Installation](install.en.md) · [RC1 notes](release.en.md)

**Unreleased, not part of `v0.1.0-rc.1` (D273/D292):** the uninstall now checks everything it tracks before the first deletion, and says in Georgian and English what was removed and what was kept if a later step fails. On macOS it removes `~/Applications/bb.app` only with Suliko's marker and a valid signature of the pinned BB publisher. That includes a BB that updated itself **and your own official BB placed at that same path**. Windows compares the hash of BB's uninstaller, Linux the hash of the AppImage; a mismatch is refused. Suliko does not delete `UserData`. Known limits: a renamed Linux update is left in place without a message; on Windows, Suliko's install can remove a BB that you already had, and its uninstall can remove one that you installed after Suliko. This problem (D293) is open and also affects `v0.1.0-rc.1`; do not install on a Windows computer that has your own BB. After a refusal, follow only the step that the script prints; there is no public support channel yet. [Details](install.en.md)
