# Suliko IDE source changelog (KA / EN)

**Source revision record, not a published distribution.** The only immutable RC source tag reviewed here is `suliko-hello/v0.1.0-rc.1` → `1c7470934ab694ce69ac92e70de300d6f6c50743`. Its independent two-builder archive digest is `8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a`, proven by [actual tag-ref D166 run 43787354480](https://github.com/dol-1/suliko-ide-ci/actions/runs/43787354480).

## 2026-11-16 — v0.1.0-rc.1 source tag (NOT a public GitHub release)

English: tagged proprietary Suliko-owned plugin/config work includes Hello, SEC02 protected loopback, KA/EN docs, synthetic Remote mock state panel, and reviewed setup/uninstall for disposable CI; [full bilingual notes](v0.1.0-rc.1.md). The official BB Windows installer is **NotSigned** and SHA256 is NOT publisher signing; Windows CLI is **WSL2 only** (native Windows GUI separately); Remote is a **mock**, not actual authenticated service. **No public beta or real-user installation invitation.**

ქართული: უცვლელ ტეგშია ჩვენი Hello პლაგინი, SEC02 ლოკალური უსაფრთხოების შემოწმებები, KA/EN დოკუმენტაცია, Remote-ის მხოლოდ **mock** პანელი და იზოლირებულ CI-ში შემოწმებული დაყენება/წაშლა. Windows-ის ოფიციალური ინსტალერი **NotSigned**-ია; SHA256 ხელმოწერა არ არის, BB CLI Windows-ზე მხოლოდ **WSL2**-ში მუშაობს. ეს **არ არის საჯარო ბეტა** და მომხმარებლების მოწვევა.

## After rc.1 — unreleased main only

Later main-only source changes include D197 pinned dependency installation, D198 doctor, D203/D204 live GitHub Pages, D215 exact source-SHA-versus-artifact-SHA contract and marketplace SVG icon fix, D217 affected workflow inventory and D218 exact tagged source 3OS docs-as-test. The D202 Windows uninstaller hash protection is separately **draft / unmerged**; none of these proposals change that immutable rc.1 tag or replace its reviewed digest. See [D218 reviewed exact-source GH run 43879289994](https://github.com/dol-1/suliko-ide-ci/actions/runs/43879289994); D218 feature CI is not an actual user installation. No publicly downloadable release has been approved.

## Unreleased D273 — known limitation / ცნობილი შეზღუდვა

Known limitation: BB may update its packaged executable after installation. If ownership or integrity checks fail, Suliko refuses automatic uninstall. Keep the original marker, stop cleanup, back up UserData and consult support to verify which individual Suliko-owned files may be removed manually. Do not change the marker, force execution, remove foreign BB installations, or delete UserData. No automatic recovery is approved.

ცნობილი შეზღუდვა: ინსტალაციის შემდეგ BB-მა შესაძლოა თავისი გამშვები ფაილი განაახლოს. მფლობელობის ან მთლიანობის შემოწმების ჩავარდნისას Suliko ავტომატურ დეინსტალაციაზე უარს ამბობს. შეინახეთ თავდაპირველი ჩანაწერი, შეწყვიტეთ გასუფთავება, შექმენით UserData-ს სარეზერვო ასლი და დახმარების გზით გადაამოწმეთ, რომელი კონკრეტული Suliko-ს კუთვნილი ფაილის წაშლა შეიძლება ხელით. არ შეცვალოთ ჩანაწერი, არ გაუშვათ იძულებით და არ წაშალოთ უცხო BB ან UserData. ავტომატური აღდგენა ჯერ დამტკიცებული არ არის.
