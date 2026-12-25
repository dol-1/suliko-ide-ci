# Suliko IDE pilot bundle / Suliko IDE-ის საპილოტე პაკეტი

Source commit / კოდის ვერსია: `{{COMMIT}}`

## English

This folder holds Suliko's setup scripts, the files they need and the Suliko Hello plugin. It does not hold BB: setup downloads BB 0.49.0 from BB's official release page and checks its SHA-256. This is a test version, not a public beta. Use it only if you were invited to the pilot.

**Before you start.** Check the archive itself, not only this folder: its SHA-256 and its GitHub attestation. The page where you got it gives the commands. If a check failed, do not go on.

**You need** Linux x86_64, macOS on Apple Silicon or Windows x64; Node.js exactly 22.19.0; on Windows also PowerShell 7 (`pwsh`). Do not use an administrator or root account. Run the commands inside this folder and keep the folder: uninstall needs it.

**Good to know.** The Windows installer of BB has no publisher signature; `-AllowUnsignedVerified` means that you accept this. Do not turn off Windows security warnings. BB can update itself to a newer version. This version of Suliko Hello then stops working, BB itself goes on.

Linux and macOS: look first (changes nothing), install, uninstall.

```bash
bash scripts/suliko-setup.sh --dry-run
bash scripts/suliko-setup.sh --install --plugin-sha {{DIGEST}} --candidate-file "$PWD/{{CANDIDATE}}"
bash scripts/suliko-setup.sh --uninstall
```

Windows, in PowerShell 7: the same three steps.

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -DryRun
pwsh -NoProfile -File scripts\suliko-setup.ps1 -Install -AllowUnsignedVerified -PluginSha {{DIGEST}} -CandidateFile "$PWD\{{CANDIDATE_WINDOWS}}"
pwsh -NoProfile -File scripts\suliko-setup.ps1 -Uninstall
```

If setup stops, follow only the step that its message gives. Uninstall keeps your BB data (`UserData`).

## ქართული

ამ საქაღალდეშია Suliko-ს დაყენების სკრიპტები, მათთვის საჭირო ფაილები და პლაგინი Suliko Hello. თავად BB აქ არ არის: დაყენება BB 0.49.0-ს BB-ის ოფიციალური გვერდიდან ჩამოტვირთავს და მის SHA-256-ს შეამოწმებს. ეს საცდელი ვერსიაა და არა საჯარო beta. გამოიყენეთ მხოლოდ მაშინ, თუ პილოტში მიგიწვიეს.

**სანამ დაიწყებთ.** შეამოწმეთ თავად არქივი და არა მხოლოდ ეს საქაღალდე: მისი SHA-256 და GitHub-ის დადასტურება (attestation). ბრძანებები იმ გვერდზეა, საიდანაც არქივი ჩამოტვირთეთ. თუ რომელიმე შემოწმება ვერ გავიდა, აღარ გააგრძელოთ.

**დაგჭირდებათ** Linux x86_64, macOS Apple Silicon-ზე ან Windows x64; Node.js ზუსტად 22.19.0; Windows-ზე ასევე PowerShell 7 (`pwsh`). არ გამოიყენოთ ადმინისტრატორის ან root ანგარიში. ბრძანებები ამ საქაღალდიდან გაუშვით და საქაღალდე შეინახეთ: ის დეინსტალაციისთვისაც საჭიროა.

**გაითვალისწინეთ.** BB-ის Windows-ის ინსტალატორს გამომცემლის ხელმოწერა არ აქვს; `-AllowUnsignedVerified` ნიშნავს, რომ ამას ეთანხმებით. Windows-ის უსაფრთხოების გაფრთხილებები არ გამორთოთ. BB შეიძლება თავად განახლდეს უფრო ახალ ვერსიამდე. ამის შემდეგ Suliko Hello-ს ეს ვერსია აღარ იმუშავებს, თავად BB კი მუშაობას გააგრძელებს.

Linux და macOS: ჯერ ნახეთ (არაფერი იცვლება), დააყენეთ, წაშალეთ. ბრძანებები ზემოთ პირველ ბლოკშია, იმავე თანმიმდევრობით. Windows-ისთვის, PowerShell 7-ში, იგივე სამი ნაბიჯი მეორე ბლოკშია.

თუ დაყენება შეჩერდა, შეასრულეთ მხოლოდ ის ნაბიჯი, რომელსაც შეტყობინება გირჩევთ. დეინსტალაცია თქვენს BB მონაცემებს (`UserData`) ინარჩუნებს.
