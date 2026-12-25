# ინსტალაცია — მიმდინარე მდგომარეობა

**Suliko-ს სრული ერთბრძანებიანი ინსტალატორი ჯერ არ გამოქვეყნებულა.** ექსპერიმენტული სკრიპტები რეალურ სამუშაო გარემოში არ გამოიყენოთ.

1. BB-ის ოფიციალური ვერსია 0.49.0 ნახეთ [გამოშვების გვერდზე](https://github.com/get-bb/bb/releases/tag/desktop-v0.49.0). macOS arm64 მხარდაჭერილია; Windows x64-ისა და Linux x86_64-ის Desktop პაკეტები ჯერ **ალფა** ეტაპზეა. Windows-ზე საჭიროა Git for Windows. [ოფიციალური ინსტრუქცია](https://github.com/get-bb/bb/blob/desktop-v0.49.0/README.md).
2. Suliko-ს [საწყისი გადამოწმების სკრიპტები](https://github.com/dol-1/suliko-ide-ci/tree/main/scripts) ჯერ მხოლოდ **preview**-ა: `suliko-setup.sh --dry-run` ან `suliko-setup.ps1 -DryRun`. ჰეშის შემოწმება ავტომატურ ინსტალაციას **არ ნიშნავს**.
3. უსაფრთხო კონფიგურაციის, marketplace-ისა და პლაგინების სრული ინსტალაცია ტესტირებას ელოდება. მანამდე საჯარო ქსელში BB არ გამოიტანოთ.

## BB-ის გაშვება და გამოყენების მონაცემები

BB 0.49.0 ანონიმურ გამოყენების მონაცემებს აგზავნის, თუ არ გამორთავთ. Suliko-ს ექსპერიმენტული დაყენებისას:

- **ჯერ დახურეთ გაშვებული BB, შემდეგ გახსენით Suliko-ს გამშვებით.** დაყენების ბოლოს ეკრანზე გამოჩნდება მისი გაშვების ბრძანება. Linux-ზე და macOS-ზე: `bash ~/.local/share/suliko-ide/UserSetup/launch-suliko.sh`. Windows-ზე, PowerShell 7-ში: `pwsh -NoProfile -File "$env:LOCALAPPDATA\SulikoIDE\UserSetup\launch-suliko.ps1"`. Linux-ის მხოლოდ AppImage-ის რეჟიმში: `~/.local/bin/suliko-bb-desktop`. სრული დაყენება (ჯერ გამოუქვეყნებელი) ქმნის ხატულასაც სახელით **Suliko IDE**, რომელიც ამ გამშვებს ხსნის: Windows-ზე Start მენიუსა და სამუშაო მაგიდაზე, macOS-ზე `~/Applications`-ში, Linux-ზე აპლიკაციების მენიუში. დეინსტალაცია ამ ხატულას შლის, ოღონდ მხოლოდ მაშინ, თუ ის ზუსტად ისეთია, როგორიც Suliko-მ შექმნა.
- **BB-ის პირდაპირ გახსნისას** (აპის ნიშნაკი, Start მენიუ, AppImage ფაილი) მოქმედებს BB-ის საკუთარი პარამეტრი. გამოსართავად BB-ის Settings-ში გამორთეთ **Share anonymous usage data**. მანამდე BB-მ შესაძლოა მონაცემები უკვე გააგზავნოს, გამორთვისას კი ბოლო `telemetry_disabled` მოვლენას აგზავნის.
- სრული დაყენება `BB_TELEMETRY=false`-ს Suliko-ს საკუთარ BB მონაცემებშიც ინახავს (`UserData/env.json`), თუ იქ მნიშვნელობა უკვე არ წერია. წაშლისას ეს ფაილი თქვენს მონაცემებთან ერთად რჩება.

## Windows: CLI მხოლოდ WSL2-ით, GUI — native (D-174)

BB 0.49.0-ის [ოფიციალური bb-app დოკუმენტაციით](https://github.com/get-bb/bb/blob/desktop-v0.49.0/packages/bb-app/README.md), **CLI Windows-ზე მხარდაჭერილია Ubuntu WSL2-ში**, Linux-ის ბილიკებით. Native PowerShell-ის `bb project create` არ არის მხარდაჭერილი გარანტია. **ოფიციალური Windows GUI მუშაობს native რეჟიმში** და იზოლირებულ საჯარო CI-ში რეალურ დაყენებულ `bb.exe`-ში Suliko Hello პანელი გამოჩნდა. D-174-ის ერთბრძანებიანი GUI/SEC-02/loopback/უსაფრთხო წაშლა **მხოლოდ იზოლირებულ საჯარო CI-ში უკვე შემოწმებულია სამივე OS-ზე**: [source 43743127349](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743127349) და [main 43743593613](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743593613) წარმატებულია. ეს **არ ნიშნავს საჯარო ინსტალატორის გამოცემას ან დამოუკიდებელ უსაფრთხოების დამტკიცებას**.

Windows-ის ოფიციალური ინსტალატორი ისევ **NotSigned**-ია: SHA-256 არ არის გამომცემლის ხელმოწერა. არც RC ტეგი, არც Beta, არც დამოუკიდებელი SEC-04 sign-off არ გამოცემულა. პირად ან საწარმოო კომპიუტერზე საცდელი სკრიპტები არ გაუშვათ.

[Windows-ის ნდობა და SHA-256](windows-trust.ka.md) · [პირველი ნაბიჯები](first-steps.ka.md) · [პრობლემების მოგვარება](troubleshooting.ka.md)

**Windows-ის ნდობის გაფრთხილება (BB 0.49.0):** ოფიციალური Windows x64 ფაილის SHA-256 ემთხვევა გამოცემის ოფიციალურ ჰეშს, თუმცა Windows CI-ში Authenticode-ის შედეგია **NotSigned**. upstream-ის დოკუმენტაციით, ხელმოწერის სერტიფიკატის გარეშე პაკეტი ხელმოუწერელია და შესაძლოა SmartScreen-ის გაფრთხილება გამოიწვიოს. SHA-256 არ ადასტურებს გამომცემლის ციფრულ ხელმოწერას. Claude-ის D-090-ის გადაწყვეტილებით, მხოლოდ ერთჯერად **იზოლირებულ, უპრივილეგიო Windows CI ტესტში** დაშვებულია ზუსტად ეს SHA-256-ით დამოწმებული `NotSigned` ფაილი; ეს გამომცემლის ხელმოწერის შემცვლელი **არ არის**. [GitHub 43550483976](https://github.com/dol-1/suliko-ide-ci/actions/runs/43550483976) დასრულდა წარმატებით: NSIS-ის მომხმარებლის ინსტალაცია, 15-წამიანი აპის მუშაობა და წაშლა. [შემდგომი Windows-2022 CI ტესტი 43563716016](https://github.com/dol-1/suliko-ide-ci/actions/runs/43563716016) ადასტურებს, რომ **ოფიციალურად დაყენებულ რეალურ `bb.exe` აპში Suliko Hello პანელი გამოჩნდა**. იმავე ტესტში, მაგრამ **ცალკე, იმავე BB-ის წყაროდან აწყობილ CLI-ზე**, გადამოწმდა loopback SEC-02 და Hello-ს ჩართვა; ეს სრული ინსტალაციის დამტკიცება არ არის. [უფასო Windows-2025 CI ტესტმა 43569975316](https://github.com/dol-1/suliko-ide-ci/actions/runs/43569975316) შემდგომ დაადასტურა იგივე **რეალურად დაყენებულ `bb.exe`-ში Hello პანელი**, იმავე ტესტში **ცალკე stock CLI-ზე SEC-02/Hello**, და მომხმარებლის სივრცეში უსაფრთხო წაშლა 900 წამზე ნაკლებ დროში. BB-ის უცვლელი წყარო დროებითი CI toolchain-ით აიგო; ოფიციალური Windows ფაილი კვლავ **NotSigned**-ია. Windows-ისა და დანარჩენი 2 OS-ის ერთბრძანებიანი ინსტალაციის ინტეგრაცია **დადასტურებულია მხოლოდ სინთეტიკურ CI გარემოში** (D-174, exact postmain [43743593613](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743593613)). მომხმარებლისთვის საჯარო ინსტალატორი **არ გამოცემულა**: Windows-ის გამომცემლის ხელმოწერა კვლავ არ არსებობს, უცვლელი marketplace RC ტეგი არ დამტკიცებულა და დამოუკიდებელი SEC-04 განხილვა არ დასრულებულა. SmartScreen-ის გვერდის ავლას არ გირჩევთ. იხილეთ [upstream-ის Windows ინსტრუქცია](https://github.com/get-bb/bb/blob/desktop-v0.49.0/apps/desktop/README.md).

## სამივე პლატფორმის ტესტირების რეალური მდგომარეობა

ქვემოთ მოცემულია მხოლოდ **GitHub-ის იზოლირებულ ტესტურ გარემოში** ნანახი შედეგები — ეს ჯერ არ არის მომხმარებლისთვის გამოსაყენებელი ინსტალატორი.

| პლატფორმა | რა გადამოწმდა | რა აკლია |
| --- | --- | --- |
| Linux x86_64 | [ოფიციალურ AppImage-ში რეალურად დაყენებული Electron Hello პანელი](https://github.com/dol-1/suliko-ide-ci/actions/runs/43570384603) გამოჩნდა იზოლირებულ, არაპრივილეგირებულ CI-ში; 15-წამიანი მუშაობა, საკუთარი ფაილების წაშლა 900 წამამდე და იმავე ტესტში ცალკე, stock CLI-ზე SEC-02/Hello | სამივე OS-ზე სრული ერთბრძანებიანი პროცედურა დადასტურდა **მხოლოდ სინთეტიკურ CI-ში** ([D-174 main](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743593613)); საჯარო ინსტალატორი, RC tag და დამოუკიდებელი SEC-04 კვლავ დაუმტკიცებელია |
| macOS Apple Silicon | [ოფიციალური, SHA-256-ით დამოწმებული ხელმოწერილი DMG-დან დაყენებულ `bb.app`-ში Hello პანელი](https://github.com/dol-1/suliko-ide-ci/actions/runs/43571275903) გამოჩნდა იზოლირებულ CI-ზე; `codesign --verify` და `spctl --assess` (Gatekeeper) წარმატებით გაიარა, 15-წამიანი მუშაობა და საკუთარი ფაილების წაშლა 900 წამამდე; იმავე ტესტში ცალკე უცვლელი stock CLI-ზე loopback SEC-02/Hello | ერთი სრული ბრძანებით ინსტალაცია, უცვლელი RC marketplace ტეგი და საბოლოო მომხმარებლის macOS ნდობის/ნოტარიზაციის დამოუკიდებელი აუდიტი დაუდასტურებელია |
| Windows x64 | ოფიციალური **NotSigned** NSIS-ის SHA-256 დამოწმებულია; [უფასო `windows-2025` ტესტში](https://github.com/dol-1/suliko-ide-ci/actions/runs/43569975316) არადმინისტრატორულად დაყენებულ რეალურ `bb.exe`-ში Hello პანელი გამოჩნდა, ცალკე იმავე stock CLI-ზე SEC-02/Hello გაიარა, 15-წამიანი მუშაობა და საკუთარი ფაილების წაშლა 900 წამამდე; BB-ის წყარო უცვლელია | გამომცემლის ხელმოწერა, უცვლელი RC marketplace ტეგი, საჯარო გამოშვება და დამოუკიდებელი უსაფრთხოების აუდიტი კვლავ ღიაა; 3OS ერთბრძანებიანი სინთეტიკური CI უკვე მწვანეა |

### D141 — ერთბრძანებიანი საცდელი დაყენება მხოლოდ CI-სთვის

საწყისი ჩამოტვირთვის/შემოწმების გარდა, Linux/macOS-ის `--install` და `--uninstall`, Windows-ის აშკარა ხელმოუწერელი ინსტალაციის თანხმობის `-Install -AllowUnsignedVerified` და `-Uninstall` რეჟიმები არსებობს, მაგრამ **მომხმარებლებისთვის არ გამოქვეყნებულა**. სუფთა იზოლირებულ CI-ში წარმატებით შემოწმდა [Windows-2025 43610379841](https://github.com/dol-1/suliko-ide-ci/actions/runs/43610379841) ოფიციალური SHA-256-ით დამოწმებული **NotSigned** NSIS, [Linux 43611754307](https://github.com/dol-1/suliko-ide-ci/actions/runs/43611754307) AppImage-ის მომხმარებლის დაყენება და [macOS 43612704684](https://github.com/dol-1/suliko-ide-ci/actions/runs/43612704684) ხელმოწერილი DMG-ის დაყენება, quarantine-ის შენარჩუნება, სავალდებულო `codesign` და Gatekeeper `spctl`. ცალკეულ ტესტებში რეალური GUI Hello პანელი ჩანდა და საკუთარი ფაილები 900 წამამდე წაიშალა.

**D-141-ის ისტორიული ნაწილობრივი ფარგლები გაფართოვდა მხოლოდ CI-ში:** D-174-ის [მთავარ ბრენჩზე სინთეტიკური ტესტი](https://github.com/dol-1/suliko-ide-ci/actions/runs/43743593613) ახლა ერთი მომხმარებლის ბრძანებით ამოწმებს ოფიციალურად დაყენებულ BB GUI-ს, იმავე საკუთრებაში მყოფ CLI-ს, Hello პანელს, SEC-02-სა და დაცული მომხმარებლის მონაცემების ხელუხლებელ წაშლას Linux/macOS/Windows-ზე. უცვლელი RC marketplace ტეგი, Windows-ის გამომცემლის ხელმოწერა, დამოუკიდებელი SEC-04 აუდიტი, საჯარო რელიზი და ბეტა **არ არის მიღებული**. ექსპერიმენტული დაყენება პირად ან საწარმოო კომპიუტერზე არ გაუშვათ.

დიაგნოსტიკური ტესტის GREEN **არ ნიშნავს** ინსტალაციის დამტკიცებას. Beta-ს ყველა კრიტერიუმი შესრულებული არ არის. Suliko-ს დაუსრულებელი სკრიპტები სამუშაო კომპიუტერზე არ გაუშვათ.

პროდუქტის გასაღებები მხოლოდ BB-ის ოფიციალურ პარამეტრებში შეიყვანეთ და არასოდეს გააზიაროთ საჯარო issue-ში. იხილეთ [დახმარება](troubleshooting.ka.md) და [ხშირი კითხვები](faq.ka.md).

## CI-ში სიტყვასიტყვით შესამოწმებელი საცდელი ბრძანებები

ეს ბრძანებები D-190-ის იზოლირებულ Windows/macOS/Linux GitHub Actions runner-ებზე **ზუსტად ამ ფორმით** სრულდება. ისინი მხოლოდ წინასწარ ინფორმაციას ბეჭდავს; პროგრამას **არ აყენებს**, სერვისს არ რთავს და Windows-ის ხელმოუწერელ ფაილს ნდობას არ ანიჭებს. ისინი მხოლოდ სინთეტიკურ CI-ს ეკუთვნის, არა პირად ან საწარმოო კომპიუტერს. Windows-ის native GUI ცალკე მოწმდება D-165-ის სამივე OS-ის CI-ით; BB CLI Windows-ზე მხარდაჭერილია **მხოლოდ Ubuntu WSL2-ში**, არა native PowerShell-ში.

<!-- D190:POSIX -->
```bash
bash scripts/suliko-setup.sh --dry-run
```

<!-- D190:WINDOWS -->
```powershell
pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -DryRun
```

ეს შემოწმება არაფერს ცვლის. ის ჩამოთვლის ყველა პრობლემას, რომელიც დაყენებას შეაჩერებდა, თითოეულს ერთი შემდეგი ნაბიჯით ორივე ენაზე: კომპიუტერი, თავისუფალი ადგილი, ბმულად ქცეული საქაღალდეები, უკვე არსებული BB, Suliko-ს წინა დაყენება, Node.js და npm, დაკავებული პორტები, თქვენი BB მონაცემები. სრული შემოწმებისთვის გამოიყენეთ დაყენების ბრძანება, ოღონდ `--install`-ის ნაცვლად `--dry-run` (`-Install`-ის ნაცვლად `-DryRun`); მაშინ პლაგინის ფაილიც მოწმდება. დასრულების კოდები: `0` პრობლემა არ არის, `4` ნაპოვნია პრობლემები, `2` არასწორი არგუმენტები. ინტერნეტთან კავშირი არ მოწმდება.

CI დამატებით ამოწმებს PowerShell `--help`-ში `WSL2`, `GUI` და `NotSigned` ტექსტს. მწვანე შედეგი მხოლოდ **სინთეტიკური preview**-ს ამოწმებს, არა ხელმოწერას, RC ტეგს ან SEC-04-ის დამტკიცებას.

## D218 — rc.1 ტეგის დაყენების ზუსტი ბრძანებები მხოლოდ იზოლირებული CI-სთვის

**ეს არ არის საჯარო ბეტა ან მომხმარებლისთვის ინსტალაციის რეკომენდაცია.** უცვლელი `suliko-hello/v0.1.0-rc.1` მიუთითებს წყაროს commit-ზე `1c7470934ab694ce69ac92e70de300d6f6c50743`. ქვემოთ მოცემული ბრძანებები განკუთვნილია **მხოლოდ დროებითი საჯარო GitHub CI runner-ისთვის**. `D218_CANDIDATE_PATH` იქმნება იმავე ტეგიდან დამოუკიდებელი build-ებით და მოწმდება ზუსტი SHA-256 `8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a`-ით; არ არის მომხმარებლისგან მოთხოვნილი ფაილი. Ubuntu 24.04/macOS 15/Windows 2025-ზე ტესტი ადასტურებს რეალურად დაყენებულ GUI/Hello-ს და შემდგომ უსაფრთხო წაშლას, პირადი მონაცემების შენარჩუნებით. **პირად ან საწარმოო კომპიუტერზე არ გაუშვათ.** Windows-ის ოფიციალური ინსტალატორი კვლავ **NotSigned**-ია, CLI Windows-ზე მხოლოდ **WSL2**-ით არის მხარდაჭერილი, GUI კი მუშაობს უშუალოდ Windows-ზე. Remote მხოლოდ **დემოა**.

Linux/macOS — მხოლოდ ტეგის დადასტურებულ CI checkout-ში:

```bash
bash scripts/suliko-setup.sh --install --plugin-sha 8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a --candidate-file "$D218_CANDIDATE_PATH"
bash scripts/suliko-setup.sh --uninstall
```

Windows 2025 — მხოლოდ იზოლირებულ არადმინისტრატორულ CI-ში, ხელმოუწერელი Windows ინსტალატორის ზუსტი SHA-256-ის კონტროლით (SmartScreen-ის გვერდის ავლის გარეშე):

**გაფრთხილება `v0.1.0-rc.1`-ისთვის: Windows-ზე ამ ინსტალაციამ შეიძლება წაშალოს BB, რომელიც უკვე გაქვთ.** BB-ის ინსტალატორი, რომელსაც Suliko უშვებს, ჯერ თქვენი Windows-ის მომხმარებლისთვის რეგისტრირებულ BB-ს შლის, სადაც არ უნდა იყოს ის. მასთან ერთად იკარგება ფაილები, რომლებიც BB-ის ამ საქაღალდეში შეინახეთ. [შემოწმებულ შემთხვევაში](https://github.com/dol-1/suliko-ide-ci/actions/runs/51284646882) პროგრამის საქაღალდის გარეთ არსებული BB-ის მონაცემები შენარჩუნდა. თუ Suliko-ს შემდეგ საკუთარ BB-ს დააყენებთ, rc.1-ის დეინსტალაციამ შეიძლება ის ასლი წაშალოს. rc.1 არ გაუშვათ კომპიუტერზე, რომელზეც საკუთარი BB გაქვთ. ეს პრობლემა (D293) გამოქვეყნებულ rc.1 ტეგში რჩება. გამოუქვეყნებელი კოდი ასეთ შემთხვევებში უარს ამბობს, როგორც ქვემოთ, დეინსტალაციის ნაწილშია აღწერილი.

ამ გვერდის Windows-ის ბრძანებებს სჭირდება PowerShell 7 (`pwsh`). Windows PowerShell 5.1-ში მიმდინარე სკრიპტი მაშინვე ჩერდება და ამას გატყობინებთ.

```powershell
pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -Install -AllowUnsignedVerified -PluginSha 8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a -CandidateFile $env:D218_CANDIDATE_PATH
pwsh -NoProfile -NonInteractive -File scripts/suliko-setup.ps1 -Uninstall
```

D218 ტესტი ამოწმებს KA/EN ტექსტის ზუსტ ბრძანებებს ტეგის საკუთარ `d165-native-one-command.mjs` არგუმენტებთან, შემდეგ რეალურად უშვებს ტეგის ინსტალაციასა და წაშლას სამივე ოპერაციულ სისტემაზე. ეს **არ** წარმოადგენს გამოქვეყნებულ ინსტალატორს, რეალურ Remote-სერვისს ან პილოტის მოწვევას.

## დეინსტალაცია: რა იშლება და როდის ამბობს Suliko უარს

**გამოუქვეყნებელი ცვლილება (D273/D292/D293); `v0.1.0-rc.1`-ში არ შედის.** ზემოთ მოცემული rc.1-ის ბრძანებები ამ ტეგის საკუთარ სკრიპტებს უშვებს, რომლებშიც აქ აღწერილი შემოწმებები და შეტყობინებები არ არის.

დეინსტალაცია პირველ წაშლამდე ამოწმებს ყველაფერს, რასაც Suliko აღრიცხავს. BB-ის მონაცემებს (`UserData`) Suliko არ შლის.

**პლაგინების საქაღალდე (გამოუქვეყნებელი, D299):** თუ მასში არის რამე, რაც იქ Suliko-ს არ ჩაუდია, დეინსტალაცია უარს ამბობს, ამ საქაღალდეში არაფერს შლის და ასეთ ობიექტებს ასახელებს. თქვენი ზოგიერთი ფაილი მაინც წაიშლება საქაღალდესთან ერთად: npm-ის პაკეტების საქაღალდეებში მოთავსებული ფაილები, თუ ინსტალაციას ფაილების სია არ აქვს (ამ ცვლილებამდე შესრულებული ინსტალაცია, მათ შორის `v0.1.0-rc.1`); თქვენი შიგთავსი, თუ ის Suliko-ს ფაილს იმავე სახელით გადააწერეთ; და ფაილები, რომელთა სახელი ემთხვევა ოპერაციული სისტემის სამსახურებრივ ფაილებს (`.DS_Store`, `Thumbs.db`, `desktop.ini`) ან BB-ის აგების შედეგებს პლაგინის `dist` საქაღალდეში. დეინსტალაციამდე თქვენი ფაილები სხვაგან გადააკოპირეთ.

- **macOS:** Suliko `~/Applications/bb.app`-ს მხოლოდ მაშინ შლის, თუ მისი საკუთარი ჩანაწერი ადგილზეა და აპს აქვს BB-ის დადასტურებული გამომცემლის ვალიდური ხელმოწერა და BB-ის პაკეტის იდენტიფიკატორი (bundle identifier). თვითგანახლებული BB ამ შემოწმებას გადის და **იშლება**. **ასევე წაიშლება თქვენი საკუთარი ოფიციალური BB, თუ ის ზუსტად ამავე ადგილას მოათავსეთ.** თუ მისი შენარჩუნება გსურთ, დეინსტალაციამდე სხვა საქაღალდეში გადაიტანეთ.
- **Windows, დეინსტალაცია:** Suliko BB-ს მხოლოდ მაშინ შლის, თუ Windows-ში რეგისტრირებული BB სწორედ Suliko-ს საქაღალდეშია და ეს ასლი კვლავ ემთხვევა დაყენებისას შექმნილ ჩანაწერს. ჩანაწერი მოიცავს BB-ის დეინსტალატორის SHA-256-ს და ნიშნულებს, რომლებიც აჩვენებს, ჩანაცვლდა თუ არა `bb.exe` ან დეინსტალატორი სხვა ფაილით; თავად `bb.exe`-ის შიგთავსი არ მოწმდება. ამ საქაღალდეში ხელახლა დაყენებული ან განახლებული BB ჩანაწერს აღარ ემთხვევა, ამიტომ დეინსტალაციაზე უარს მიიღებთ და ეს BB დარჩება. იგივე ეხება Suliko-ს უფრო ძველი სკრიპტით, მათ შორის rc.1-ით, დაყენებულ ასლს.
- **Windows, ინსტალაცია:** Suliko უარს ამბობს, თუ Windows-ში უკვე რეგისტრირებულია BB Suliko-ს საქაღალდის გარეთ, ან თუ სამუშაო მაგიდაზე ან Start მენიუში მალსახმობი სახელით `bb` Suliko-ს BB-ს არ ხსნის. თქვენი BB და მალსახმობი უცვლელი რჩება. ჯერ არ შემოწმებულა: სტანდარტული (არაადმინისტრატორის) ანგარიში და ინსტალაცია გაშვებული BB-ის დროს.
- **Linux (D111):** Suliko BB-ს ახლა `bb-x86_64.AppImage` სახელით ინახავს. ამ სახელის ფაილს BB თვითგანახლებისას იმავე ადგილზე ცვლის, ამიტომ Suliko-ს გამშვები კვლავ მუშაობს. ასეთი განახლების შემდეგ გამშვები ხსნის ფაილს, რომელიც Suliko-ს არ შეუმოწმებია. პირველი დაყენება ისევ დაფიქსირებულ SHA-256-ს მოითხოვს. Suliko AppImage-ს მხოლოდ მაშინ შლის, თუ ის კვლავ ეს დაფიქსირებული ფაილია. Linux-ის AppImage ხელმოწერილი არ არის, ამიტომ Suliko განახლებულ BB-ს სხვა ფაილისგან ვერ არჩევს: საკუთარ ფაილებს შლის, შეცვლილ AppImage-ს კი ადგილზე ტოვებს და ასახელებს. სანამ ეს ფაილი იქ არის, ახალი დაყენება ჩერდება. Suliko აყენებს BB 0.49.0-ს, რომელიც უფრო ახალი BB-ის მიერ უკვე გამოყენებული მონაცემებით შეიძლება არ გაიხსნას, ამიტომ, თუ თქვენი BB მონაცემებით სარგებლობის გაგრძელება გსურთ, ეს ფაილი შეინახეთ.
- **Linux, უფრო ძველი დაყენება (მათ შორის rc.1):** ასეთი გამშვები BB-ს ვერსიიანი სახელით ხსნის და BB-ის თვითგანახლების შემდეგ ჩერდება შეცდომით „No such file or directory“. თუ BB ჯერ **არ** განახლებულა, ახალ სკრიპტებს ასეთი დაყენების ახალ სახელზე გადაყვანა შეუძლია: დაყენების იგივე ბრძანება ხელახლა გაუშვით, ხოლო თუ პლაგინების საქაღალდე (`UserSetup`) გაქვთ, ჯერ დეინსტალაცია და შემდეგ დაყენება. თუ BB უკვე **განახლდა**, Suliko მას ვერ გაასწორებს: დაყენება ჩერდება, არაფერს ცვლის და უფრო ახალ ფაილს ასახელებს, რადგან BB 0.49.0 უფრო ახალი BB-ის მიერ უკვე გამოყენებული მონაცემებით შეიძლება არ გაიხსნას. დეინსტალაცია კვლავ მუშაობს და `UserData`-ს და უფრო ახალ ფაილს ინარჩუნებს.

თუ ჩამოტვირთული ინსტალატორი ან macOS-ზე BB-ის აპი თავად უკვე წაშალეთ, დეინსტალაცია მაინც იმუშავებს. Windows-ზე ის მაშინაც იმუშავებს, თუ BB Windows-ის პარამეტრებიდან წაშალეთ: Suliko მხოლოდ საკუთარ დარჩენილ ფაილებს გაასუფთავებს. თუ მხოლოდ BB-ის საქაღალდე წაშალეთ ხელით, BB Windows-ში კვლავ რეგისტრირებულია და დეინსტალაციაზე უარს მიიღებთ; შეტყობინებაში წერია, როგორ გააგრძელოთ. თუ საკუთარი BB Suliko-ს საქაღალდის გარეთ დააყენეთ და Suliko-ს ასლი აღარ არსებობს, დეინსტალაცია მხოლოდ Suliko-ს საკუთარ ფაილებს გაასუფთავებს და თქვენს BB-ს არ შეეხება. თუ თქვენი BB Suliko-ს საქაღალდის შიგნითაა რეგისტრირებული ან მისი მდებარეობა ზუსტად ვერ დგინდება, დეინსტალაციაზე უარს მიიღებთ და არაფერი წაიშლება. ეს გასუფთავება rc.1-ით დაყენებულ ასლზეც მუშაობს.

**თუ დაყენება წერს, რომ თქვენი BB მონაცემები უკვე გამოიყენა BB-ის უფრო ახალმა ვერსიამ (გამოუქვეყნებელი, D112):** არაფერი შეცვლილა. BB 0.49.0, რომელსაც Suliko აყენებს, ასეთ მონაცემებს ვერ ხსნის, ამიტომ გააგრძელეთ უფრო ახალი BB-ის გამოყენება. თუ გსურთ, ცარიელი BB მონაცემებით დაიწყოთ და შეტყობინება Suliko-ს `UserData` საქაღალდეს ასახელებს: დახურეთ BB, გაუშვით Suliko-ს დეინსტალაციის ბრძანება (ის `UserData`-ს ინარჩუნებს), ამ საქაღალდეს სახელი გადაარქვით, არ წაშალოთ, და დაყენების იგივე ბრძანება ხელახლა გაუშვით. ამის შემდეგ BB თქვენს წინა ჩატებსა და პარამეტრებს აღარ აჩვენებს. ისინი გადარქმეულ საქაღალდეში რჩება და კვლავ გამოჩნდება, როცა საქაღალდეს ძველ სახელს დაუბრუნებთ და უფრო ახალი BB-ით გახსნით. Linux-ზე დაყენებამ შეიძლება Suliko-ს საქაღალდეში დარჩენილი უფრო ახალი BB ფაილიც დაასახელოს; მაშინ ის შეტყობინებაც შეასრულეთ.

**თუ სკრიპტი წერს „დეინსტალაციაზე უარი“,** შემოწმება ვერ გავიდა და არაფერი წაშლილა, თუ შეტყობინებაში სხვა რამ არ წერია. **თუ წერს „დეინსტალაცია ბოლომდე ვერ შესრულდა“,** უფრო გვიანდელი ნაბიჯი ვერ შესრულდა; შეტყობინებაში ჩამოთვლილია, რა წაიშალა და რა შენარჩუნდა. ორივე შემთხვევაში:

1. შეასრულეთ მხოლოდ ის ნაბიჯი, რომელსაც შეტყობინება გაძლევთ, მაგალითად: დახურეთ BB და დეინსტალაცია ხელახლა გაუშვით, ან დასახელებული ელემენტი სანაგვეში (Windows-ზე Recycle Bin) გადაიტანეთ და ხელახლა გაუშვით. Suliko ინსტალაციას თავად არ აღადგენს და იძულებით არაფერს შლის.
2. თუ შეტყობინება ასეთ ნაბიჯს არ გაძლევთ, ან ეს ნაბიჯი არ დაგეხმარათ, გამოიყენეთ მხოლოდ შესაბამისი ნაბიჯი ქვემოთ, განყოფილებიდან „ხელით შესასრულებელი ნაბიჯები უარის შემდეგ“. თუ არც ერთი არ ესადაგება, შეჩერდით და დარჩენილი ფაილები უცვლელად დატოვეთ. საჯარო დახმარების არხი ჯერ არ არსებობს.
3. Suliko-ს ჩანაწერი არ შეცვალოთ; არ წაშალოთ `UserData` ან BB, რომელიც Suliko-ს არ დაუყენებია.

## ხელით შესასრულებელი ნაბიჯები უარის შემდეგ

**გამოუქვეყნებელია, ისევე როგორც ზედა განყოფილება.** ეს ნაბიჯები გამოიყენეთ მხოლოდ მაშინ, როცა დეინსტალაციამ დაწერა „დეინსტალაციაზე უარი“ ან „დეინსტალაცია ბოლომდე ვერ შესრულდა“ და შეტყობინებაში დასახელებული ნაბიჯი არ დაგეხმარათ. ჯერ სრულად დახურეთ BB, დაიცადეთ ერთი წუთი და იგივე დეინსტალაციის ბრძანება კიდევ ერთხელ გაუშვით.

ყველა ნაბიჯის წესები:

- ბრძანებები ჩვეულებრივი მომხმარებლით გაუშვით, არასოდეს `sudo`-თი ან ადმინისტრატორის ფანჯარაში. Suliko-ს ჩანაწერი არ შეცვალოთ და არ შექმნათ.
- თითოეული ბრძანება ჯერ Suliko-ს საკუთარ ჩანაწერს ამოწმებს და, თუ შემოწმება ვერ გავიდა, არაფერს გადააქვს. ფაილები სანაგვეში (Windows-ზე Recycle Bin) გადადის, ამიტომ მათი აღდგენა შეგიძლიათ. macOS-ზე სანაგვეში სახელს თარიღი, დრო და რიცხვი ემატება. სანამ დარწმუნებული არ იქნებით, სანაგვე არ დაცალოთ.
- არც ერთი ნაბიჯი არ შლის BB-ის მონაცემებს (`UserData`, `.bb`) ან თქვენ მიერ დაყენებულ BB-ს. თუ Suliko-ს ასლის ადგილას საკუთარი BB მოათავსეთ, შეჩერდით და ის დატოვეთ.
- **Windows: მხოლოდ კომპიუტერის სამუშაო მაგიდიდან (local desktop session only).** ეს ბრძანებები გაუშვით PowerShell-ის ფანჯარაში იმ სამუშაო მაგიდაზე, სადაც შესული ხართ; არა SSH-ით ან დისტანციური PowerShell-ით და არა სერვისიდან ან დაგეგმილი ამოცანიდან. იქ Windows სანაგვეში გადატანის ნაცვლად ფაილებს სამუდამოდ წაშლიდა, ამიტომ ბრძანებები უარს ამბობს და არაფერს გადააქვს.
- ნაბიჯის შემდეგ იგივე დეინსტალაციის ბრძანება ხელახლა გაუშვით. დეინსტალაცია ყველა შემოწმებას თავიდან ასრულებს და მხოლოდ იმას შლის, რაც მათ გადის.

**პლაგინების საქაღალდე** (მიზეზი `plugin-setup`, Node.js 22.19.0 მიუწვდომელია, ან შეტყობინება `UserSetup`-ს ასახელებს). ჯერ თქვენი ფაილები `UserSetup`-იდან სხვაგან გადააკოპირეთ. ეს ნაბიჯი არ გამოიყენოთ, თუ შეტყობინება ამბობს, რომ BB Suliko-ს საქაღალდის შიგნითაა.

Linux (თუ `gio` არ გაქვთ, საქაღალდე ფაილების მენეჯერით გადაიტანეთ სანაგვეში, მას შემდეგ, რაც დარწმუნდებით, რომ მასში `.suliko-owned-v1` იწყება `SULIKO-IDE-OWN-PROVISION-v1`-ით):

<!-- D295:LINUX-SETUP -->
```bash
[ ! -L ~/.local/share/suliko-ide ] && [ ! -L ~/.local/share/suliko-ide/UserSetup ] && grep -qx 'SULIKO-IDE-OWN-PROVISION-v1 [0-9a-f]\{64\}' ~/.local/share/suliko-ide/UserSetup/.suliko-owned-v1 && gio trash ~/.local/share/suliko-ide/UserSetup || echo 'Nothing was moved.'
```

macOS:

<!-- D295:MACOS-SETUP -->
```bash
[ ! -L ~/.local/share/suliko-ide ] && [ ! -L ~/.local/share/suliko-ide/UserSetup ] && grep -qx 'SULIKO-IDE-OWN-PROVISION-v1 [0-9a-f]\{64\}' ~/.local/share/suliko-ide/UserSetup/.suliko-owned-v1 && mkdir -p ~/.Trash && mv -n ~/.local/share/suliko-ide/UserSetup ~/.Trash/suliko-UserSetup-$(date +%Y%m%d-%H%M%S)-$RANDOM || echo 'Nothing was moved.'
```

Windows (PowerShell 7, მხოლოდ კომპიუტერის სამუშაო მაგიდიდან). ბრძანებას არაფერი გადააქვს მაშინაც, თუ BB `UserSetup`-ის შიგნითაა, ან თუ ვერ დგინდება, სად არის Windows-ში რეგისტრირებული BB. თუ Windows სანაგვის ნაცვლად სამუდამო წაშლას შემოგთავაზებთ, უპასუხეთ „არა“:

<!-- D295:WINDOWS-SETUP -->
```powershell
& {
  $ErrorActionPreference = 'Stop'
  $plain = {
    param($path)
    $path = $path.Replace('/', '\') -replace '^\\\\\?\\(?=[A-Za-z]:)', '' -replace '(?<!^)\\+', '\'
    if ($path -notmatch '^[A-Za-z]:\\' -or $path.Substring(2) -match '[<>:"|?*%\x00-\x1f]|~\d|(\.| )(\\|$)') { throw 'A path cannot be compared with certainty.' }
    $path.TrimEnd('\')
  }
  try {
    $s = & $plain "$env:LOCALAPPDATA\SulikoIDE\UserSetup"
    for ($folder = $s; $folder; $folder = Split-Path $folder) {
      if ((Get-Item -LiteralPath $folder -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The folder is a link.' }
    }
    if ((Get-Content -LiteralPath "$s\.suliko-owned-v1" -Raw) -cnotmatch '^SULIKO-IDE-OWN-PROVISION-v1 [0-9a-f]{64}\s*$') { throw 'Suliko''s record does not match.' }
    if (Get-ChildItem -LiteralPath $s -Recurse -Force | Where-Object Name -in 'bb.exe', 'Uninstall bb.exe') { throw 'A BB is inside UserSetup.' }
    foreach ($hive in 'CurrentUser', 'LocalMachine') { foreach ($view in 'Registry64', 'Registry32') {
      $registered = $located = $false
      foreach ($place in 'Software', 'Software\Microsoft\Windows\CurrentVersion\Uninstall') {
        $key = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, $view).OpenSubKey("$place\2d84d6a4-3903-54d3-a782-c944fbc4ea95")
        if ($null -eq $key -or $key.ValueCount -eq 0) { continue }
        $registered = $true
        foreach ($name in 'InstallLocation', 'UninstallString', 'QuietUninstallString', 'DisplayIcon') {
          $value = $key.GetValue($name, $null, 'DoNotExpandEnvironmentNames')
          if ($null -eq $value) { continue }
          if ($name -in 'InstallLocation', 'UninstallString') { $located = $true }
          $form = if ($name -like '*UninstallString') { '^"([^"]+)"(\s.*)?$' } else { '^"?([^"]+?)"?(,\s*-?\d+)?$' }
          if ($value -isnot [string] -or $value -notmatch $form) { throw 'The BB registered in Windows has an unclear location.' }
          $bb = & $plain $Matches[1]
          if ("$bb\".StartsWith("$s\", 'OrdinalIgnoreCase')) { throw 'The BB registered in Windows is inside UserSetup.' }
          for ($up = $bb; $up.Length -gt 3 -and -not "$s\".StartsWith("$up\", 'OrdinalIgnoreCase'); $up = $up.Substring(0, $up.LastIndexOf('\'))) {
            if ((Get-Item -LiteralPath $up -Force -ErrorAction Ignore).LinkType -in 'Junction', 'SymbolicLink') { throw 'The BB registered in Windows is behind a link.' }
          }
        }
      }
      if ($registered -and -not $located) { throw 'The BB registered in Windows has no location.' }
    } }
    if (-not [Environment]::UserInteractive) { throw 'This is not a local desktop session: Windows would delete permanently.' }
  } catch { "Nothing was moved. $_"; return }
  Add-Type -AssemblyName Microsoft.VisualBasic
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($s, 'AllDialogs', 'SendToRecycleBin')
}
```

**BB-ის ჩამოტვირთული ინსტალატორი** (მიზეზი `installer-cache`: ფაილი აღარ არის ის, რაც Suliko-მ შეინახა).

Linux:

<!-- D295:LINUX-INSTALLER -->
```bash
[ ! -L ~/.cache/suliko-ide ] && grep -qx 'SULIKO-IDE-VERIFIED-v1 bb-0.49.0-x86_64.AppImage 8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770' ~/.cache/suliko-ide/.suliko-managed-bb-0.49.0-x86_64.AppImage.sha256 && gio trash ~/.cache/suliko-ide/bb-0.49.0-x86_64.AppImage || echo 'Nothing was moved.'
```

macOS:

<!-- D295:MACOS-INSTALLER -->
```bash
[ ! -L ~/.cache/suliko-ide ] && grep -qx 'SULIKO-IDE-VERIFIED-v1 bb-0.49.0-arm64.dmg 5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17' ~/.cache/suliko-ide/.suliko-managed-bb-0.49.0-arm64.dmg.sha256 && mkdir -p ~/.Trash && mv -n ~/.cache/suliko-ide/bb-0.49.0-arm64.dmg ~/.Trash/suliko-bb-0.49.0-arm64.dmg-$(date +%Y%m%d-%H%M%S)-$RANDOM || echo 'Nothing was moved.'
```

Windows (PowerShell 7, მხოლოდ კომპიუტერის სამუშაო მაგიდიდან). თუ Windows სანაგვის ნაცვლად სამუდამო წაშლას შემოგთავაზებთ, უპასუხეთ „არა“:

<!-- D295:WINDOWS-INSTALLER -->
```powershell
& {
  $ErrorActionPreference = 'Stop'
  $c = "$env:LOCALAPPDATA\SulikoIDE\Cache"
  $f = "$c\bb-0.49.0-x64.exe"
  try {
    for ($folder = $c; $folder; $folder = Split-Path $folder) {
      if ((Get-Item -LiteralPath $folder -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The folder is a link.' }
    }
    if ((Get-Content -LiteralPath "$c\.suliko-managed-bb-0.49.0-x64.exe.sha256" -Raw).TrimEnd() -cne 'SULIKO-IDE-VERIFIED-v1 bb-0.49.0-x64.exe 201b38136c30f37d17ee5fea88c7a91dde64e00ca4e583dfd5b3650e65c6aa2f') { throw 'Suliko''s record does not match.' }
    if ((Get-Item -LiteralPath $f -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The file is a link.' }
    if (-not [Environment]::UserInteractive) { throw 'This is not a local desktop session: Windows would delete permanently.' }
  } catch { "Nothing was moved. $_"; return }
  Add-Type -AssemblyName Microsoft.VisualBasic
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($f, 'AllDialogs', 'SendToRecycleBin')
}
```

**მხოლოდ macOS: წინა გაშვებიდან დარჩენილი დამალული `.suliko-uninstall.` საქაღალდე.** მასში შეიძლება იყოს BB ან მისი ნაწილი. სანაგვეში მისი სახელი იწყება `suliko-uninstall-`-ით. თუ ასეთი საქაღალდე რამდენიმეა და რომელიმე ვერ გადავიდა, ბრძანება მას `Not moved:`-ის შემდეგ ასახელებს; დანარჩენი უკვე სანაგვეშია.

<!-- D295:MACOS-LEFTOVER -->
```bash
n=0; grep -qx 'SULIKO-IDE-MAC-USER-APP-v1 bb-0.49.0-arm64.dmg 5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17' ~/Applications/.suliko-owned-bb-0.49.0-arm64.sha256 && mkdir -p ~/.Trash && for d in ~/Applications/.suliko-uninstall.*; do mv -n "$d" ~/.Trash/suliko-uninstall-$(date +%Y%m%d-%H%M%S)-$RANDOM && n=$((n+1)) || echo "Not moved: $d"; done; [ $n != 0 ] || echo 'Nothing was moved.'
```

**მხოლოდ macOS: შეტყობინება ამბობს, რომ `bb.app`-ს ახლავს დამატებითი მონაცემები.** გამოიყენეთ მხოლოდ ამ შეტყობინებისას. აპის გადატანამდე ბრძანება ამოწმებს ჩანაწერსა და გამომცემლის ხელმოწერას.

<!-- D295:MACOS-APP -->
```bash
[ ! -L ~/Applications ] && [ ! -L ~/Applications/bb.app ] && grep -qx 'SULIKO-IDE-MAC-USER-APP-v1 bb-0.49.0-arm64.dmg 5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17' ~/Applications/.suliko-owned-bb-0.49.0-arm64.sha256 && codesign --verify --deep -R '=identifier "dev.bb.desktop" and anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = "9QCU24SXK5"' ~/Applications/bb.app && mkdir -p ~/.Trash && mv -n ~/Applications/bb.app ~/.Trash/suliko-bb.app-$(date +%Y%m%d-%H%M%S)-$RANDOM || echo 'Nothing was moved.'
```

**დანარჩენი ყველაფერი რჩება.** თუ თავად BB-ის დადასტურება შეუძლებელია (შეცვლილი Linux AppImage, Windows-ზე განახლებული ან ჩანაცვლებული BB, სხვა ხელმოწერის მქონე აპი), Suliko-ს მისთვის უსაფრთხო ბრძანება არ აქვს. დატოვეთ, ან თავად წაშალეთ თქვენი სისტემის ჩვეული გზით, თუ დარწმუნებული ხართ, რომ აღარ გჭირდებათ. თუ დეინსტალაცია კვლავ უარს ამბობს, შეჩერდით და დარჩენილი ფაილები უცვლელად დატოვეთ. საჯარო დახმარების არხი ჯერ არ არსებობს.
