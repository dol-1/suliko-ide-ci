# Suliko IDE pilot bundle / Suliko IDE-ის საპილოტე პაკეტი

Source commit / კოდის ვერსია: `{{COMMIT}}`

Suliko Hello `{{VERSION}}`: {{ORIGIN}}

## English

This folder holds Suliko's setup scripts, the doctor, the files they need and the Suliko Hello plugin. It does not hold BB: setup downloads BB 0.49.0 from BB's official release page and checks its SHA-256. This is a test version, not a public beta. Use it only if you were invited to the pilot.

**Before you start.** Check the archive itself, not only this folder: its SHA-256 and its GitHub attestation, with the `HASH` and `COMMIT` from your invitation. The page where you got it gives the commands. If a check failed, do not go on.

**You need** Linux x86_64, macOS on Apple Silicon or Windows x64; Node.js exactly 22.19.0; on Windows also PowerShell 7 (`pwsh`). Do not use an administrator or root account. Run the commands inside this folder and keep the folder: uninstall needs it.

**Good to know.** The Windows installer of BB has no publisher signature; `-AllowUnsignedVerified` means that you accept this. Do not turn off Windows security warnings. BB can update itself to a newer version. This version of Suliko Hello works only on BB {{BB}}; on any other version it stops working, BB itself goes on.

### Linux and macOS

Look first; this changes nothing.

```bash
bash scripts/suliko-setup.sh --dry-run
```

Install.

```bash
bash scripts/suliko-setup.sh --install --plugin-sha {{DIGEST}} --candidate-file "$PWD/{{CANDIDATE}}"
```

Uninstall: run this only when you want to remove Suliko.

```bash
bash scripts/suliko-setup.sh --uninstall
```

### Windows (PowerShell 7)

Look first; this changes nothing.

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -DryRun
```

Install.

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -Install -AllowUnsignedVerified -PluginSha {{DIGEST}} -CandidateFile "$PWD\{{CANDIDATE_WINDOWS}}"
```

Uninstall: run this only when you want to remove Suliko.

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -Uninstall
```

If setup stops, follow only the step that its message gives. Uninstall keeps your BB data (`UserData`).

### Check the installation (doctor)

The doctor only reads. It needs Node.js 22.19.0, a finished setup and a running Suliko BB; it also uses `ss` on Linux, `lsof` on macOS and `pwsh` on Windows. You do not need to set any variables. Quit every BB window first, start BB with the Suliko launcher, and run the doctor. It passes when it prints `"status": "live-owned-bb-pass"`. A short summary in Georgian and English names the next step for each problem; `D198_SAFE_STAGE=...` says where the check stopped. If it fails, tell us that line.

#### Linux and macOS

First terminal, in any folder: start BB.

```bash
bash "$HOME/.local/share/suliko-ide/UserSetup/launch-suliko.sh"
```

Second terminal, in this folder: run the doctor.

```bash
node scripts/suliko-doctor.mjs --live
```

#### Windows

First terminal, in any folder: start BB.

```powershell
pwsh -NoProfile -File "$env:LOCALAPPDATA\SulikoIDE\UserSetup\launch-suliko.ps1"
```

Second terminal, in this folder: run the doctor.

```powershell
node scripts/suliko-doctor.mjs --live
```

## ქართული

ამ საქაღალდეშია Suliko-ს დაყენების სკრიპტები, doctor, მათთვის საჭირო ფაილები და პლაგინი Suliko Hello. თავად BB აქ არ არის: დაყენება BB 0.49.0-ს BB-ის ოფიციალური გვერდიდან ჩამოტვირთავს და მის SHA-256-ს შეამოწმებს. ეს საცდელი ვერსიაა და არა საჯარო beta. გამოიყენეთ მხოლოდ მაშინ, თუ პილოტში მიგიწვიეს.

**სანამ დაიწყებთ.** შეამოწმეთ თავად არქივი და არა მხოლოდ ეს საქაღალდე: მისი SHA-256 და GitHub-ის დადასტურება (attestation), მოწვევაში მიღებული `HASH`-ითა და `COMMIT`-ით. ბრძანებები იმ გვერდზეა, საიდანაც არქივი ჩამოტვირთეთ. თუ რომელიმე შემოწმება ვერ გავიდა, აღარ გააგრძელოთ.

**დაგჭირდებათ** Linux x86_64, macOS Apple Silicon-ზე ან Windows x64; Node.js ზუსტად 22.19.0; Windows-ზე ასევე PowerShell 7 (`pwsh`). არ გამოიყენოთ ადმინისტრატორის ან root ანგარიში. ბრძანებები ამ საქაღალდიდან გაუშვით და საქაღალდე შეინახეთ: ის დეინსტალაციისთვისაც საჭიროა.

**გაითვალისწინეთ.** BB-ის Windows-ის ინსტალატორს გამომცემლის ხელმოწერა არ აქვს; `-AllowUnsignedVerified` ნიშნავს, რომ ამას ეთანხმებით. Windows-ის უსაფრთხოების გაფრთხილებები არ გამორთოთ. BB შეიძლება თავად განახლდეს უფრო ახალ ვერსიამდე. Suliko Hello-ს ეს ვერსია მხოლოდ BB {{BB}}-ზე მუშაობს; სხვა ვერსიაზე ის აღარ იმუშავებს, თავად BB კი მუშაობას გააგრძელებს.

### Linux და macOS

ჯერ ნახეთ; ეს არაფერს ცვლის.

```bash
bash scripts/suliko-setup.sh --dry-run
```

დააყენეთ.

```bash
bash scripts/suliko-setup.sh --install --plugin-sha {{DIGEST}} --candidate-file "$PWD/{{CANDIDATE}}"
```

წაშლა (დეინსტალაცია): გაუშვით მხოლოდ მაშინ, როცა Suliko-ს მოშორება გსურთ.

```bash
bash scripts/suliko-setup.sh --uninstall
```

### Windows (PowerShell 7)

ჯერ ნახეთ; ეს არაფერს ცვლის.

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -DryRun
```

დააყენეთ.

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -Install -AllowUnsignedVerified -PluginSha {{DIGEST}} -CandidateFile "$PWD\{{CANDIDATE_WINDOWS}}"
```

წაშლა (დეინსტალაცია): გაუშვით მხოლოდ მაშინ, როცა Suliko-ს მოშორება გსურთ.

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -Uninstall
```

თუ დაყენება შეჩერდა, შეასრულეთ მხოლოდ ის ნაბიჯი, რომელსაც შეტყობინება გირჩევთ. დეინსტალაცია თქვენს BB მონაცემებს (`UserData`) ინარჩუნებს.

### დაყენების შემოწმება (doctor)

doctor მხოლოდ კითხულობს. მას სჭირდება Node.js 22.19.0, დასრულებული დაყენება და გაშვებული Suliko BB; ასევე იყენებს `ss`-ს Linux-ზე, `lsof`-ს macOS-ზე და `pwsh`-ს Windows-ზე. ცვლადების დაყენება არ გჭირდებათ. ჯერ BB-ის ყველა ფანჯარა დახურეთ, BB Suliko-ს გამშვებით გახსენით და doctor გაუშვით. შემოწმება გავლილია, თუ დაწერს `"status": "live-owned-bb-pass"`. მოკლე შეჯამება ქართულად და ინგლისურად თითო პრობლემაზე შემდეგ ნაბიჯს ასახელებს; `D198_SAFE_STAGE=...` აჩვენებს, სად გაჩერდა შემოწმება. თუ ვერ გავიდა, ეს სტრიქონი შეგვატყობინეთ.

#### Linux და macOS

პირველი ტერმინალი, ნებისმიერ საქაღალდეში: გაუშვით BB.

```bash
bash "$HOME/.local/share/suliko-ide/UserSetup/launch-suliko.sh"
```

მეორე ტერმინალი, ამ საქაღალდეში: გაუშვით doctor.

```bash
node scripts/suliko-doctor.mjs --live
```

#### Windows

პირველი ტერმინალი, ნებისმიერ საქაღალდეში: გაუშვით BB.

```powershell
pwsh -NoProfile -File "$env:LOCALAPPDATA\SulikoIDE\UserSetup\launch-suliko.ps1"
```

მეორე ტერმინალი, ამ საქაღალდეში: გაუშვით doctor.

```powershell
node scripts/suliko-doctor.mjs --live
```
