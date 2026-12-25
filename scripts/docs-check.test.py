#!/usr/bin/env python3
"""Negative security regressions for the public-only MkDocs source validator."""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

repository = Path(__file__).resolve().parent.parent
validator = repository / "scripts/docs-check.py"
site = repository / "site"

def fixture(mutator=None, refusal=None):
    """Exit code; with `refusal`, 0 unless the validator failed for that very reason."""
    with tempfile.TemporaryDirectory(prefix="d062-public-doc-") as folder:
        root = Path(folder)
        shutil.copytree(site, root / "site")
        if mutator is not None:
            mutator(root)
        result = subprocess.run([sys.executable, str(validator)], cwd=root,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                timeout=20, check=False)
        if refusal is not None and refusal.encode() not in result.stderr:
            return 0
        return result.returncode

assert fixture() == 0, "Public documentation baseline unexpectedly failed"
def append_index(root, extra):
    page = root / "site/docs/index.md"
    page.write_text(page.read_text(encoding="utf-8") + "\n" + extra + "\n", encoding="utf-8")
assert fixture(lambda root: append_index(root, "[unsafe](javascript:alert(1))")) != 0, "Javascript link accepted"
def escaped(root):
    (root / "outside.txt").write_text("FOREIGN", encoding="utf-8")
    append_index(root, "[unsafe](../../outside.txt)")
assert fixture(escaped) != 0, "Out-of-tree local link accepted"
assert fixture(lambda root: append_index(root, "[unsafe](https://%67itlab.com/dol-1-group/suliko-ide)")) != 0, "Encoded private repo URL accepted"
def symlinked(root):
    page = root / "site/docs/install.en.md"
    outside = root / "external.md"
    outside.write_text("# External\n" + "No real secrets. " * 35, encoding="utf-8")
    page.unlink()
    page.symlink_to(outside)
assert fixture(symlinked) != 0, "Public source symlink accepted"
def pilot_contact(root):
    page = root / "site/docs/pilot-metrics.en.md"
    page.write_text(page.read_text(encoding="utf-8") + "\nSYN-001: fake-contact@example.invalid\n", encoding="utf-8")
assert fixture(pilot_contact) != 0, "Pilot template accepted email-shaped private contact"
def pilot_unlabelled(root):
    page = root / "site/docs/pilot-metrics.en.md"
    page.write_text(page.read_text(encoding="utf-8").replace("SYNTHETIC EXAMPLE", "REAL RESULTS"), encoding="utf-8")
assert fixture(pilot_unlabelled) != 0, "Pilot sample accepted without synthetic disclaimer"
def add(name, extra):
    def mutate(root):
        page = root / "site/docs" / name
        old = page.read_text(encoding="utf-8") if page.exists() else "# Page\n"
        page.write_text(old + "\n" + extra + "\n", encoding="utf-8")
    return mutate
assert fixture(add("changelog.en.md", "[gone](missing.en.md)")) != 0, "Broken link outside the fixed page set accepted"
assert fixture(add("orphan.en.md", "No translation.")) != 0, "Page without its Georgian pair accepted"
assert fixture(add("release.ka.md", "[plain](http://github.com/get-bb/bb)")) != 0, "Plain HTTP link accepted"
assert fixture(add("release.en.md", "[other](https://example.invalid/x)")) != 0, "Unreviewed external host accepted"
def linked_extra(root):
    outside = root / "external.md"
    outside.write_text("# External\n", encoding="utf-8")
    (root / "site/docs/linked.en.md").symlink_to(outside)
    add("linked.ka.md", "Text.")(root)
assert fixture(linked_extra, "linked public docs source refused: linked.en.md") != 0, "Symlinked page outside the fixed set accepted"
assert fixture(add("notes.md", "Text."), "page without a language suffix: notes.md") != 0, "Page without a language suffix accepted"
def extra_pair(extra):
    def mutate(root):
        add("extra.en.md", extra)(root)
        add("extra.ka.md", "Text.")(root)
    return mutate
# Assembled at runtime so that secret scanners do not fire on this file.
fake_token = "sk-" + "test-" + "0" * 24
private_repo = "https://gitlab.com/dol-1-group/" + "suliko-ide"
refused = "private token/reference: extra.en.md"
assert fixture(extra_pair(fake_token), refused) != 0, "Token outside the fixed page set accepted"
for suffix in ("", "/-/issues/1", ".git"):
    assert fixture(extra_pair(f"[repo]({private_repo}{suffix})"), refused) != 0, "Private repo link outside the fixed page set accepted"
def public_mirror(root):
    link = f"[mirror]({private_repo}-ci/-/pipelines)"
    append_index(root, link)
    extra_pair(link)(root)
assert fixture(public_mirror) == 0, "Public CI mirror link refused"
print("D147 public docs baseline, public-mirror link and 14 negative URL/path/symlink/suffix/private/synthetic-label regressions PASS.")
