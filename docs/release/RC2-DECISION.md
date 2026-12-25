# Suliko Hello rc.2: what the owner decides / რას წყვეტს მფლობელი

**Prepared text only. Nothing is published, tagged or signed. rc.1 (tag, digest, release, marketplace pins) stays unchanged.**

## English

**Why.** BB 0.49.0 updates itself to 0.52.0. The published rc.1 allows only BB 0.49.0, so BB then refuses Suliko Hello and shows the reason. The newer BB, its data and other plugins go on working. rc.1 cannot be changed; only a new release candidate can help.

**Your decision:** publish `suliko-hello/v0.1.0-rc.2`, which runs on BB 0.49.0 and 0.52.0, or wait.

- **If yes:** new installs keep Suliko Hello after BB updates itself to 0.52.0. Someone who has rc.1 and already uses BB 0.52.0 does not get rc.2 by itself, and Suliko's setup does not run on that data. They need a separate, tested instruction for replacing the plugin.
- **If you wait:** when BB updates itself, rc.1 users lose the Suliko Hello panel. They also cannot go back: BB 0.49.0 cannot open the data that BB 0.52.0 has used, and Suliko's setup refuses it. BB's new built-in plugins, which Suliko's policy does not cover, are on. rc.2 brings back only the panel; it changes neither of the other two points.
- **In both cases:** BB can publish another version at any time. Hello is refused there until we test that version and publish again.

**Architect decision:** D-113 changes the source only. The rule from suliko-ide #103 stays: before an rc.2 for a newer BB is published, SEC-02 must have its allowlist, a list of the built-in plugins that may be on, for that BB version.

**What must be green first, on the exact rc.2 commit:**

1. D-112: Hello runs on 0.49.0 and 0.52.0 on Linux.
2. The same check on Windows and macOS. It does not exist yet.
3. Setup and uninstall with rc.2 on all three systems (D-165, D-293, D-218), and the uninstall after BB has updated itself.
4. Two independent builds with the same SHA-256 (D-166), and an independent review of that digest.
5. Setup, D-166 and the marketplace files accept rc.2 beside rc.1. Today they name rc.1 only.
6. QA-01 on BB 0.52.0. It failed there in D-283 and the cause is not known.
7. The SEC-02 allowlist for BB 0.52.0. You decided on BB's new built-in plugins on 2026-12-25: Suliko turns off `bb--mcp-gateway` and `bb--skills` once, `bb--harness` and `bulk-reply` stay on as BB ships them, and a plugin that the user turns on again stays on. The source does this. `bb--tailscale`, which only a user can install, was not decided, and Suliko does not touch it.

## ქართული

**რატომ.** BB 0.49.0 თავს 0.52.0-მდე თავად ანახლებს. გამოქვეყნებული rc.1 მხოლოდ BB 0.49.0-ს უშვებს, ამიტომ განახლების შემდეგ BB Suliko Hello-ს აღარ უშვებს და მიზეზს აჩვენებს. უფრო ახალი BB, მისი მონაცემები და სხვა პლაგინები მუშაობას აგრძელებს. rc.1-ის შეცვლა არ შეიძლება; დახმარება მხოლოდ ახალ კანდიდატ ვერსიას შეუძლია.

**თქვენი გადაწყვეტილება:** გამოქვეყნდეს `suliko-hello/v0.1.0-rc.2`, რომელიც BB 0.49.0-სა და 0.52.0-ზე მუშაობს, თუ დაველოდოთ.

- **თუ კი:** ახალ ინსტალაციებში Suliko Hello იმუშავებს მას შემდეგაც, რაც BB თავს 0.52.0-მდე განაახლებს. ვისაც rc.1 აქვს და უკვე BB 0.52.0-ს იყენებს, rc.2-ს თავისით ვერ მიიღებს, Suliko-ს დაყენება კი ასეთ მონაცემებზე არ სრულდება. მათ პლაგინის შესაცვლელად ცალკე, შემოწმებული ინსტრუქცია სჭირდებათ.
- **თუ ველოდებით:** როცა BB თავს განაახლებს, rc.1-ის მომხმარებლები Suliko Hello-ს პანელს კარგავენ. უკან დაბრუნებაც აღარ შეუძლიათ: BB 0.52.0-ის მიერ გამოყენებულ მონაცემებს BB 0.49.0 ვერ ხსნის და Suliko-ს დაყენებაც მათზე უარს ამბობს. ჩართულია BB-ის ახალი ჩაშენებული პლაგინებიც, რომლებსაც Suliko-ს წესები არ მოიცავს. rc.2 მხოლოდ პანელს აბრუნებს; დანარჩენ ორს ის ვერ ცვლის.
- **ორივე შემთხვევაში:** BB-მ ახალი ვერსია ნებისმიერ დროს შეიძლება გამოუშვას. იქ Hello არ იმუშავებს, სანამ ამ ვერსიას არ შევამოწმებთ და ახალ კანდიდატს არ გამოვაქვეყნებთ.

**არქიტექტორის გადაწყვეტილება:** D-113 მხოლოდ კოდს ცვლის. suliko-ide #103-ის წესი ძალაში რჩება: სანამ rc.2 უფრო ახალი BB-სთვის გამოქვეყნდება, SEC-02-ს ამ BB ვერსიისთვის უნდა ჰქონდეს ნებადართული სია, ანუ იმ ჩაშენებული პლაგინების სია, რომლებიც შეიძლება ჩართული იყოს.

**რა უნდა იყოს ჯერ მწვანე, ზუსტად rc.2-ის კოდზე:**

1. D-112: Hello Linux-ზე მუშაობს BB 0.49.0-სა და 0.52.0-ზე.
2. იგივე შემოწმება Windows-სა და macOS-ზე. ის ჯერ არ არსებობს.
3. rc.2-ის დაყენება და წაშლა სამივე სისტემაზე (D-165, D-293, D-218), და წაშლა მას შემდეგ, რაც BB-მ თავი განაახლა.
4. ორი დამოუკიდებელი აწყობა ერთი და იმავე SHA-256-ით (D-166) და ამ SHA-256-ის დამოუკიდებელი შემოწმება.
5. დაყენება, D-166 და marketplace-ის ფაილები rc.1-ის გვერდით rc.2-საც იღებს. დღეს ისინი მხოლოდ rc.1-ს ასახელებს.
6. QA-01 BB 0.52.0-ზე. D-283-ში ის იქ ვერ გავიდა და მიზეზი უცნობია.
7. SEC-02-ის ნებადართული სია BB 0.52.0-სთვის. BB-ის ახალ ჩაშენებულ პლაგინებზე გადაწყვეტილება 2026-12-25-ს მიიღეთ: Suliko `bb--mcp-gateway`-სა და `bb--skills`-ს ერთხელ გამორთავს, `bb--harness` და `bulk-reply` ჩართული რჩება, როგორც BB-ს მოჰყვება, და პლაგინი, რომელსაც მომხმარებელი ისევ ჩართავს, ჩართული დარჩება. კოდი ასე მუშაობს. `bb--tailscale`-ზე, რომელსაც მხოლოდ მომხმარებელი აყენებს, გადაწყვეტილება არ მიღებულა და Suliko მას არ ეხება.
