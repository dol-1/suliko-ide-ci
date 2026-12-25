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

The doctor only reads. It needs Node.js 22.19.0, the five settings below with exactly these values for your own account, and a running Suliko BB that listens on those two ports; it also uses `ss` on Linux, `lsof` on macOS and `pwsh` on Windows. Quit BB first. It passes when it prints `"status": "live-owned-bb-pass"`. `D198_SAFE_STAGE=native-loopback` or `port-contract` means that BB is not seen on those ports. The doctor has not been tested with BB started this way, so tell us if it fails.

#### Linux

First terminal, in any folder: set the values and start BB.

```bash
export BB_DATA_DIR="$HOME/.local/share/suliko-ide/UserData"
export BB_SERVER_BIND_HOST=127.0.0.1 BB_TELEMETRY=false
export BB_SERVER_PORT=38906 BB_HOST_DAEMON_PORT=38907
bash "$HOME/.local/share/suliko-ide/UserSetup/launch-suliko.sh"
```

Second terminal, in this folder: set the same values and run the doctor.

```bash
export BB_DATA_DIR="$HOME/.local/share/suliko-ide/UserData"
export BB_SERVER_BIND_HOST=127.0.0.1 BB_TELEMETRY=false
export BB_SERVER_PORT=38906 BB_HOST_DAEMON_PORT=38907
node scripts/suliko-doctor.mjs --live
```

#### macOS

First terminal, in any folder: set the values and start BB.

```bash
export BB_DATA_DIR="$HOME/.local/share/suliko-ide/UserData"
export BB_SERVER_BIND_HOST=127.0.0.1 BB_TELEMETRY=false
export BB_SERVER_PORT=38914 BB_HOST_DAEMON_PORT=38915
bash "$HOME/.local/share/suliko-ide/UserSetup/launch-suliko.sh"
```

Second terminal, in this folder: set the same values and run the doctor.

```bash
export BB_DATA_DIR="$HOME/.local/share/suliko-ide/UserData"
export BB_SERVER_BIND_HOST=127.0.0.1 BB_TELEMETRY=false
export BB_SERVER_PORT=38914 BB_HOST_DAEMON_PORT=38915
node scripts/suliko-doctor.mjs --live
```

#### Windows

First terminal, in any folder: set the values and start BB.

```powershell
$env:BB_DATA_DIR = "$env:LOCALAPPDATA\SulikoIDE\UserData"
$env:BB_SERVER_BIND_HOST = '127.0.0.1'; $env:BB_TELEMETRY = 'false'
$env:BB_SERVER_PORT = '38895'; $env:BB_HOST_DAEMON_PORT = '38896'
pwsh -NoProfile -File "$env:LOCALAPPDATA\SulikoIDE\UserSetup\launch-suliko.ps1"
```

Second terminal, in this folder: set the same values and run the doctor.

```powershell
$env:BB_DATA_DIR = "$env:LOCALAPPDATA\SulikoIDE\UserData"
$env:BB_SERVER_BIND_HOST = '127.0.0.1'; $env:BB_TELEMETRY = 'false'
$env:BB_SERVER_PORT = '38895'; $env:BB_HOST_DAEMON_PORT = '38896'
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

doctor მხოლოდ კითხულობს. მას სჭირდება Node.js 22.19.0, ქვემოთ მოცემული ხუთი პარამეტრი ზუსტად ამ მნიშვნელობებით თქვენივე ანგარიშისთვის და გაშვებული Suliko BB, რომელიც ამ ორ პორტზე უსმენს; ასევე იყენებს `ss`-ს Linux-ზე, `lsof`-ს macOS-ზე და `pwsh`-ს Windows-ზე. ჯერ დახურეთ BB. შემოწმება გავლილია, თუ დაწერს `"status": "live-owned-bb-pass"`. `D198_SAFE_STAGE=native-loopback` ან `port-contract` ნიშნავს, რომ BB ამ პორტებზე არ ჩანს. ამ გზით გაშვებულ BB-ზე doctor ჯერ არ შემოწმებულა, ამიტომ თუ ვერ გავიდა, შეგვატყობინეთ.

#### Linux

პირველი ტერმინალი, ნებისმიერ საქაღალდეში: დააყენეთ მნიშვნელობები და გაუშვით BB.

```bash
export BB_DATA_DIR="$HOME/.local/share/suliko-ide/UserData"
export BB_SERVER_BIND_HOST=127.0.0.1 BB_TELEMETRY=false
export BB_SERVER_PORT=38906 BB_HOST_DAEMON_PORT=38907
bash "$HOME/.local/share/suliko-ide/UserSetup/launch-suliko.sh"
```

მეორე ტერმინალი, ამ საქაღალდეში: დააყენეთ იგივე მნიშვნელობები და გაუშვით doctor.

```bash
export BB_DATA_DIR="$HOME/.local/share/suliko-ide/UserData"
export BB_SERVER_BIND_HOST=127.0.0.1 BB_TELEMETRY=false
export BB_SERVER_PORT=38906 BB_HOST_DAEMON_PORT=38907
node scripts/suliko-doctor.mjs --live
```

#### macOS

პირველი ტერმინალი, ნებისმიერ საქაღალდეში: დააყენეთ მნიშვნელობები და გაუშვით BB.

```bash
export BB_DATA_DIR="$HOME/.local/share/suliko-ide/UserData"
export BB_SERVER_BIND_HOST=127.0.0.1 BB_TELEMETRY=false
export BB_SERVER_PORT=38914 BB_HOST_DAEMON_PORT=38915
bash "$HOME/.local/share/suliko-ide/UserSetup/launch-suliko.sh"
```

მეორე ტერმინალი, ამ საქაღალდეში: დააყენეთ იგივე მნიშვნელობები და გაუშვით doctor.

```bash
export BB_DATA_DIR="$HOME/.local/share/suliko-ide/UserData"
export BB_SERVER_BIND_HOST=127.0.0.1 BB_TELEMETRY=false
export BB_SERVER_PORT=38914 BB_HOST_DAEMON_PORT=38915
node scripts/suliko-doctor.mjs --live
```

#### Windows

პირველი ტერმინალი, ნებისმიერ საქაღალდეში: დააყენეთ მნიშვნელობები და გაუშვით BB.

```powershell
$env:BB_DATA_DIR = "$env:LOCALAPPDATA\SulikoIDE\UserData"
$env:BB_SERVER_BIND_HOST = '127.0.0.1'; $env:BB_TELEMETRY = 'false'
$env:BB_SERVER_PORT = '38895'; $env:BB_HOST_DAEMON_PORT = '38896'
pwsh -NoProfile -File "$env:LOCALAPPDATA\SulikoIDE\UserSetup\launch-suliko.ps1"
```

მეორე ტერმინალი, ამ საქაღალდეში: დააყენეთ იგივე მნიშვნელობები და გაუშვით doctor.

```powershell
$env:BB_DATA_DIR = "$env:LOCALAPPDATA\SulikoIDE\UserData"
$env:BB_SERVER_BIND_HOST = '127.0.0.1'; $env:BB_TELEMETRY = 'false'
$env:BB_SERVER_PORT = '38895'; $env:BB_HOST_DAEMON_PORT = '38896'
node scripts/suliko-doctor.mjs --live
```
