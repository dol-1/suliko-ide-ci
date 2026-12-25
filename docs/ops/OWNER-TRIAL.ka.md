# Suliko IDE: ერთჯერადი გამოცდა საკუთარ კომპიუტერზე

**მდგომარეობა:** ჯერ ნუ დაიწყებთ, სანამ `<COMMIT>`, `<HASH>` და `<RUN_URL>` ნამდვილი მნიშვნელობებით არ შეივსება (უსაფრთხოების შესწორებების მთავარ კოდში შეტანის შემდეგ). Suliko გარეთ არავის ეძლევა; ეს საჯარო გამოშვება არ არის.

სიტყვები: **ტერმინალი** - ფანჯარა, სადაც ბრძანებას აკოპირებთ და Enter-ს აჭერთ. **commit** (`<COMMIT>`) - კოდის კონკრეტული ვერსიის ნომერი. **SHA-256** (`<HASH>`) - ფაილის „თითის ანაბეჭდი“. **BB** - სხვისი პროგრამა-რედაქტორი, რომელშიც Suliko პატარა დამატებას (პლაგინს) აყენებს.

## რა არ უნდა გააკეთოთ

- არ გამოსცადოთ სამსახურის, ოფისის სისტემების ან სერვერის კომპიუტერზე.
- სკრიპტები ადმინისტრატორის ან root ანგარიშით არ გაუშვათ (`sudo` არსად გჭირდებათ).
- ანტივირუსი და სისტემის დაცვა არ გამორთოთ, გაფრთხილება არ აირიდოთ.
- BB ხატულით (`bb`) არ გახსნათ, მხოლოდ ქვემოთ მოცემული ბრძანებით. BB-ის განახლების შეთავაზებას არ დაეთანხმოთ.
- BB-ში ნამდვილი პროექტი, პაროლი ან გასაღები არ შეიყვანოთ.
- ხელით არაფერი წაშალოთ, თუ შეტყობინება ამას კონკრეტულად არ გეუბნებათ.

## 1. რა გჭირდებათ

| | Windows | Mac |
|---|---|---|
| კომპიუტერი | ჩვეულებრივი 64-ბიტიანი (ARM არა) | Apple-ის ჩიპით (M1 და ახალი; Intel არა) |
| Node.js (პროგრამა, რომელზეც სკრიპტები მუშაობს) | ზუსტად 22.19.0: `node-v22.19.0-x64.msi` | ზუსტად 22.19.0: `node-v22.19.0.pkg` |
| სხვა | PowerShell 7 (Windows-ის ახალი ტერმინალი) | არაფერი |

Node: <https://nodejs.org/dist/v22.19.0/>. ასევე გჭირდებათ ინტერნეტი და GitHub-ის ანგარიში (ფაილის ჩამოსატვირთად). `git` არ გჭირდებათ.

**Node უკვე გაქვთ?** შეამოწმეთ `node --version`. თუ სხვა ნომერს წერს, **შეჩერდით და მოგვწერეთ**: ახლის დაყენებამ შეიძლება სხვა პროგრამას ხელი შეუშალოს.

PowerShell 7 (Windows), თუ არ გაქვთ:

```powershell
winget install --id Microsoft.PowerShell --source winget
```

შემდეგ Start მენიუში გახსენით **PowerShell 7** (არა „Windows PowerShell“). Mac-ზე გახსენით **Terminal**.

**სანამ გააგრძელებთ, შეამოწმეთ.**

Windows:

```powershell
node --version
$env:PROCESSOR_ARCHITECTURE
$env:LOCALAPPDATA -match '\s'
```

უნდა დაწეროს `v22.19.0`, `AMD64`, `False`. `True` ნიშნავს, რომ Windows-ის მომხმარებლის საქაღალდის სახელში ჰარია და დაყენება არ გამოვა: შეჩერდით.

Mac:

```bash
node --version
uname -m
ls -d ~/Applications/bb.app
```

უნდა დაწეროს `v22.19.0` და `arm64`; ბოლო ბრძანებამ - `No such file or directory`. თუ ფაილი არსებობს, დაყენება უარს იტყვის: ნუ წაშლით, მოგვწერეთ.

**ახლავე** სამუშაო მაგიდაზე შექმენით ფაილი `test.txt` (ბოლოს შეამოწმებთ, რომ ხელუხლებელია).

**თუ საკუთარი BB უკვე გაქვთ.**

- **Windows:** დაყენება **უარს იტყვის** (`D293 install refused`). მიზეზი: BB-ის საინსტალაციო პროგრამამ შეიძლება თქვენი BB წაშალოს. შეამოწმეთ Settings → Apps → ძებნა `bb`. თუ არის, გამოცდისთვის **ნუ წაშლით**: შეჩერდით ან სხვა კომპიუტერი აიღეთ.
- **Mac:** `/Applications`-ში მდგომი BB ხელს არ უშლის. გახსენით, ჩაიწერეთ ვერსია და პროექტების სია, შემდეგ **სრულად დახურეთ** (Cmd+Q).

## 2. ფაილის ჩამოტვირთვა და შემოწმება

1. გახსენით `<RUN_URL>` (GitHub-ზე, ანგარიშით შესული). გვერდის ბოლოს, **Artifacts**-ში, ჩამოტვირთეთ `pilot-bundle-verified`. ის ერთ დღეს ინახება; თუ აღარ არის, მოგვწერეთ.
2. გახსენით ჩამოტვირთული zip (Windows: მარჯვენა ღილაკი → Extract All; Mac: ორჯერ დაწკაპუნება). შიგნითაა `suliko-pilot-bundle.tar`.
3. შეამოწმეთ. `<HASH>` ჩაანაცვლეთ იმ მნიშვნელობით, რომელსაც **ჩვენ ჩატში გამოგიგზავნით** (და არა ჩამოტვირთვის გვერდიდან).

Windows - უნდა დაწეროს `True`:

```powershell
cd "$HOME\Downloads\pilot-bundle-verified"
(Get-FileHash suliko-pilot-bundle.tar -Algorithm SHA256).Hash -eq '<HASH>'
tar -xf suliko-pilot-bundle.tar
cd suliko-pilot-bundle
Get-Content MANIFEST.json -TotalCount 8
```

Mac - უნდა დაწეროს `OK` (თუ `.tar` პირდაპირ Downloads-შია, პირველი ბრძანება იქნება `cd ~/Downloads`):

```bash
cd ~/Downloads/pilot-bundle-verified
echo "<HASH>  suliko-pilot-bundle.tar" | shasum -a 256 -c -
tar -xf suliko-pilot-bundle.tar
cd suliko-pilot-bundle
head -8 MANIFEST.json
```

`"commit"`-ის გასწვრივ უნდა ეწეროს `<COMMIT>`. თუ რომელიმე არ ემთხვევა, **შეჩერდით** და ფაილები არ გაუშვათ. საქაღალდე `suliko-pilot-bundle` შეინახეთ: წასაშლელადაც გჭირდებათ.

## 3. საცდელი გაშვება (არაფერს ცვლის)

Windows:

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -DryRun
```

Mac:

```bash
bash scripts/suliko-setup.sh --dry-run
```

დაწერს `PREVIEW ONLY | official BB 0.49.0 ...` და ინგლისურ წინადადებას, რომ ნამდვილი დაყენება „NOT implemented“. ეს მხოლოდ იმას ნიშნავს, რომ **ამ ბრძანებამ არაფერი გააკეთა**. ის არც თქვენს კომპიუტერს ამოწმებს.

## 4. დაყენება

რამდენიმე წუთი გრძელდება; ფანჯარა არ დახუროთ.

Windows:

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -Install -AllowUnsignedVerified -PluginSha 8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a -CandidateFile "$PWD\candidate\suliko-hello-v0.1.0-rc.1.tar.gz"
```

`-AllowUnsignedVerified`: BB-ის Windows-ის საინსტალაციო ფაილს ავტორის ციფრული ხელმოწერა არ აქვს (`NotSigned`). ამ სიტყვით ამას ეთანხმებით; სკრიპტი მხოლოდ ფაილის „თითის ანაბეჭდს“ ამოწმებს. თუ Windows-ის ან ანტივირუსის გაფრთხილება მაინც გამოჩნდა, ან ეწერა `is not digitally signed`, შეჩერდით და მოგვწერეთ.

Mac:

```bash
bash scripts/suliko-setup.sh --install --plugin-sha 8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a --candidate-file "$PWD/candidate/suliko-hello-v0.1.0-rc.1.tar.gz"
```

**წარმატება:** ტექსტში ჩანს `D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS`. წითელი ტექსტი ან `refused` / `stopped` / `fail` - იხილეთ „შეჩერება და უკან დაბრუნება“.

## 5. რა ნახოთ და რა სცადოთ

BB გახსენით **ასე** (ეს ფანჯარა ღია დატოვეთ).

Windows:

```powershell
$env:BB_SERVER_PORT = '38895'; $env:BB_HOST_DAEMON_PORT = '38896'
pwsh -NoProfile -File "$env:LOCALAPPDATA\SulikoIDE\UserSetup\launch-suliko.ps1"
```

Mac:

```bash
export BB_SERVER_PORT=38914 BB_HOST_DAEMON_PORT=38915
bash "$HOME/.local/share/suliko-ide/UserSetup/launch-suliko.sh"
```

1. BB გაიხსნა შეცდომის გარეშე.
2. BB-ის მენიუში ჩანს **Suliko Hello**; გახსენით. პანელი **ინგლისურადაა** - ასეც უნდა იყოს.
3. დააჭირეთ **Ping server**-ს (პლაგინის შიდა კავშირის შემოწმება): ჩნდება `Connected at` და დრო (UTC, ქართულ დროს 4 საათით ჩამორჩება), ასევე `Disposable secret configured: yes` ან `no`.
4. ერთი წუთის შემდეგ კვლავ დააჭირეთ: დრო შეიცვალა.
5. დახურეთ BB სრულად და იმავე ბრძანებით გახსენით: Suliko Hello ისევ ადგილზეა და Ping მუშაობს.
6. კომპიუტერის გადატვირთვის შემდეგ გახსენით კიდევ ერთხელ.
7. **doctor** (შემოწმება, რომელიც მხოლოდ კითხულობს). BB ღია დატოვეთ და **ახალ** ტერმინალში, `suliko-pilot-bundle` საქაღალდეში შესულმა, გაუშვით:

```powershell
cd "$HOME\Downloads\pilot-bundle-verified\suliko-pilot-bundle"
$env:BB_DATA_DIR = "$env:LOCALAPPDATA\SulikoIDE\UserData"
$env:BB_SERVER_BIND_HOST = '127.0.0.1'; $env:BB_TELEMETRY = 'false'
$env:BB_SERVER_PORT = '38895'; $env:BB_HOST_DAEMON_PORT = '38896'
node scripts/suliko-doctor.mjs --live
```

```bash
cd ~/Downloads/pilot-bundle-verified/suliko-pilot-bundle
export BB_DATA_DIR="$HOME/.local/share/suliko-ide/UserData"
export BB_SERVER_BIND_HOST=127.0.0.1 BB_TELEMETRY=false
export BB_SERVER_PORT=38914 BB_HOST_DAEMON_PORT=38915
node scripts/suliko-doctor.mjs --live
```

კარგი შედეგი: `"status": "live-owned-bb-pass"`. ამ გზით გახსნილ BB-ზე doctor ჯერ არ შემოწმებულა; თუ `D198_SAFE_STAGE=...` დაწერა, უბრალოდ ჩაიწერეთ.

8. წაშლა (ქვემოთ, ნაბიჯი 6).
9. საკუთარი ფაილები: წაშლის შემდეგ `test.txt` და თქვენი ჩვეული საქაღალდეები უცვლელად უნდა იყოს.
10. საკუთარი BB (თუ გქონდათ): გახსენით ჩვეულებრივად - იგივე ვერსია და იგივე პროექტები.

## 6. წაშლა

ჯერ BB სრულად დახურეთ. იმავე `suliko-pilot-bundle` საქაღალდეში:

```powershell
pwsh -NoProfile -File scripts\suliko-setup.ps1 -Uninstall
```

```bash
bash scripts/suliko-setup.sh --uninstall
```

რჩება მხოლოდ Suliko-ს BB-ის მონაცემები (Windows: `%LOCALAPPDATA%\SulikoIDE\UserData`; Mac: `~/.local/share/suliko-ide/UserData`) და ჩამოტვირთული საქაღალდე. ასეც უნდა იყოს.

## შეჩერება და უკან დაბრუნება

- **დაყენებამდე:** უბრალოდ შეჩერდით; წაშალეთ მხოლოდ ჩამოტვირთული ფაილები.
- **დაყენება შეჩერდა შეცდომით:** შეინახეთ ტექსტი, შეასრულეთ ის, რასაც შეტყობინება გეუბნებათ, და გაუშვით წაშლის ბრძანება.
- **დაყენება გაიჭედა (15 წუთზე მეტი):** `Ctrl+C`, შემდეგ წაშლის ბრძანება.
- **წაშლამ უარი თქვა:** არაფერი წაშალოთ ხელით; გამოგვიგზავნეთ სრული ტექსტი.

## რა ჩაიწეროთ

სისტემა და მისი ვერსია; თითო ნაბიჯზე „გამოვიდა / არ გამოვიდა“; შეცდომის სრული ტექსტი ან ეკრანის სურათი; რა იყო გაუგებარი; რამდენ ხანს გაგრძელდა. გამოგვიგზავნეთ პირად ჩატში: ტექსტში შეიძლება თქვენი მომხმარებლის სახელი ჩანდეს, ამიტომ საჯაროდ არ გამოაქვეყნოთ.
