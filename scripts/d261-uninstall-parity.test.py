"""D261: static KA/EN uninstall guide parity and negative no-bypass fixtures."""
from pathlib import Path
import re

EN = Path("site/docs/uninstall.en.md").read_text(encoding="utf-8")
KA = Path("site/docs/uninstall.ka.md").read_text(encoding="utf-8")
MKDOCS = Path("site/mkdocs.yml").read_text(encoding="utf-8")

EN_HEADINGS = ["Before you start", "Windows", "macOS", "Linux", "What is removed and what stays", "How to verify", "If uninstall refuses"]
KA_HEADINGS = ["დაწყებამდე", "Windows", "macOS", "Linux", "რა იშლება და რა რჩება", "როგორ გადავამოწმოთ", "თუ დეინსტალაცია უარს ამბობს"]
REQUIRED_COMMANDS = [
    "bash scripts/suliko-setup.sh --dry-run",
    "pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -DryRun",
    "pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -Uninstall",
    "bash scripts/suliko-setup.sh --uninstall",
    "node scripts/suliko-doctor.mjs --live --bundle NEWFILE.json",
]
FORBIDDEN_REGEX = (
    r"(?i)step.by.step to disable gatekeeper",
    r"(?i)ignore.*malware warning to proceed",
    r"(?i)run untrusted package regardless",
)
FORBIDDEN_LITERAL = (
    "rm -rf ~",
    "Set-ExecutionPolicy Unrestricted",
    "xattr -d com.apple.quarantine",
    "spctl --master-disable",
    "sudo rm",
)

def fences(text: str) -> list[str]:
    return sorted(m.strip() for m in re.findall(r"(?s)```[a-z]*\n(.*?)```", text))

def headings(text: str) -> list[str]:
    return re.findall(r"(?m)^## (.+)$", text)

def check(en: str, ka: str) -> None:
    for lang, text in (("EN", en), ("KA", ka)):
        assert text.startswith("# ") and len(text) >= 1800, "D261_MISSING_PAGE_" + lang
        for command in REQUIRED_COMMANDS:
            assert command in fences("\n".join("```sh\n" + b + "\n```" for b in fences(text))), "D261_MISSING_COMMAND_" + lang
        for poison in FORBIDDEN_REGEX:
            assert re.search(poison, text) is None, "D261_BYPASS_GUIDANCE_" + lang
        for literal in FORBIDDEN_LITERAL:
            assert literal not in text, "D261_BYPASS_GUIDANCE_" + lang
        assert "sudo" not in "\n".join(fences(text)), "D261_BYPASS_GUIDANCE_" + lang
    assert fences(en) == fences(ka), "D261_COMMAND_PARITY"
    assert len(headings(en)) == len(headings(ka)) == 7, "D261_HEADING_COUNT"
    assert headings(en) == EN_HEADINGS, "D261_EN_SECTIONS"
    assert headings(ka) == KA_HEADINGS, "D261_KA_SECTIONS"
    assert en.lower().count("not a released public beta") == 1, "D261_EN_NO_BETA_CAVEAT"
    assert "საჯარო ბეტა" in ka and "არ გამოქვეყნებულა" in ka, "D261_KA_NO_BETA_CAVEAT"
    assert sum("ა" <= ch <= "ჿ" for ch in ka) >= 300, "D261_KA_TRANSLATION_MISSING"
    assert "uninstall.en.md" in MKDOCS and "uninstall.ka.md" in MKDOCS, "D261_NAV_MISSING"
    assert "stop" in en.lower() and "შეწყვიტეთ" in ka, "D261_REFUSAL_STOP_ACTION"
    assert "[Windows trust](windows-trust.en.md)" in en and "[Windows-ის ნდობა](windows-trust.ka.md)" in ka, "D261_LINKS"

check(EN, KA)
for suffix in ("step-by-step to disable Gatekeeper", "ignore a malware warning to proceed", "run untrusted package regardless",
               "rm -rf ~", "Set-ExecutionPolicy Unrestricted", "xattr -d com.apple.quarantine", "spctl --master-disable"):
    for target in ("EN", "KA"):
        try:
            check(EN + "\n" + suffix if target == "EN" else EN, KA + "\n" + suffix if target == "KA" else KA)
        except AssertionError as exc:
            assert "D261_BYPASS_GUIDANCE" in str(exc), "D261_FAIL_CLOSED_CLASSIFICATION"
        else:
            raise AssertionError("D261_NEGATIVE_FIXTURE_ACCEPTED")
print("D261_UNINSTALL_3OS_KA_EN_PARITY_NO_BYPASS=PASS")
