"""D203 static fail-closed check: Pages can deploy only by official API on main push."""
from pathlib import Path
import re

workflow = Path(".github/workflows/d062-docs.yml").read_text(encoding="utf-8")
owner_pack = Path("docs/owner-pack/ENABLE-PAGES.md").read_text(encoding="utf-8")

assert "vars.PAGES_ENABLED" not in workflow
assert "if: github.ref == 'refs/heads/main' && github.event_name == 'push'" in workflow
assert workflow.count("if: github.ref == 'refs/heads/main' && github.event_name == 'push'") == 3
assert 'gh api "repos/$GITHUB_REPOSITORY/pages"' in workflow
assert "gh api --silent" not in workflow
assert 'test -s "$result"' in workflow
assert 'j.build_type==="workflow"' in workflow
assert 'j.html_url.startsWith("https://")' in workflow
assert 'enabled=false' in workflow
assert 'echo "enabled=$enabled" >> "$GITHUB_OUTPUT"' in workflow
assert "steps.pages_probe.outputs.enabled == 'true'" in workflow
assert "needs.site.outputs.deploy_enabled == 'true'" in workflow
assert "if: github.ref == 'refs/heads/main' && github.event_name == 'push' && needs.site.outputs.deploy_enabled == 'true'" in workflow
assert "PAGES_ENABLED" in owner_pack and "აღარ გჭირდებათ" in owner_pack
assert "https://github.com/dol-1/suliko-ide-ci/settings/pages" in owner_pack
assert not re.search(r"(?m)^\s*pull_request_target:", workflow)
# The publisher waits for the clean build AND every check, and both consumers of the
# built site refuse any bytes other than the ones the build job hashed.
jobs = dict(re.findall(r"(?ms)^  ([a-z][a-z-]*):\n(.*?)(?=^  [a-z][a-z-]*:\n|\Z)", workflow.split("\njobs:\n", 1)[1]))
assert "\n    needs: [build, checks]\n" in "\n" + jobs["site"]
assert "\n    needs: build\n" in "\n" + jobs["checks"]
assert not re.search(r"(?m)^    (if|continue-on-error):", jobs["site"] + jobs["checks"])
assert "\n      sha256: ${{ steps.pack.outputs.sha256 }}\n" in jobs["build"]
verify = """      - name: Require and unpack the exact site bytes that the clean build job hashed
        shell: bash
        env:
          EXPECTED: ${{ needs.build.outputs.sha256 }}
        run: |
          set -euo pipefail
          [[ "$EXPECTED" =~ ^[a-f0-9]{64}$ ]]
          archive="$RUNNER_TEMP/d062-site-archive/d062-site.tar"
          printf '%s  %s\\n' "$EXPECTED" "$archive" | sha256sum -c -
          mkdir "$RUNNER_TEMP/suliko-docs-built"
          tar -C "$RUNNER_TEMP/suliko-docs-built" -xf "$archive"
"""
for name in ("checks", "site"):
    # The whole step, ending where the next step or the job ends: nothing may be added to it.
    steps = ["      - " + part.rstrip() + "\n" for part in jobs[name].split("      - ")[1:]]
    assert steps.count(verify) == 1, name + " does not verify the built site's SHA-256"
# Pages gets exactly the folder that was unpacked from those verified bytes.
upload = "        uses: actions/upload-pages-artifact@56afc609e74202658d3ffba0e8f6dda462b719fa\n"
assert workflow.count("actions/upload-pages-artifact@") == 1 and upload in jobs["site"]
step = jobs["site"].split(upload, 1)[1].split("      - ")[0]
assert re.findall(r"(?m)^ +path: .*$", step) == ["          path: ${{ runner.temp }}/suliko-docs-built"], "Pages upload path changed"
print("D203 API-only main-push Pages gate + explicit disabled-SKIP and owner one-step contract PASS")
