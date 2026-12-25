# Suliko Hello rc.2: what the owner decides / რას წყვეტს მფლობელი

**Prepared text only. Nothing is published, tagged or signed. rc.1 (tag, digest, release, marketplace pins) stays unchanged.**

| | A. Own private trial / საკუთარი გამოცდა | B. Publishing / გამოქვეყნება |
|---|---|---|
| Who gets it / ვინ იღებს | only the owner, on his own computer / მხოლოდ მფლობელი, საკუთარ კომპიუტერზე | anyone with the tag / ყველა, ვინც ტეგს იყენებს |
| Public tag, release, marketplace / საჯარო ტეგი, რელიზი, marketplace | no / არა | yes / დიახ |
| Decision / გადაწყვეტილება | no publishing decision needed / გამოქვეყნების გადაწყვეტილება არ სჭირდება | **OWNER'S DECISION, not made yet / მფლობელის გადაწყვეტილება, ჯერ არ მიღებულა** |
| Status / მდგომარეობა | being prepared: `status` in `scripts/rc-candidates.mjs` / მზადდება: `status` ფაილში `scripts/rc-candidates.mjs` | not started / არ დაწყებულა |

A never leads to B by itself. / A თავისთავად B-ს არ ნიშნავს.

## English

**Why.** BB 0.49.0 updates itself to 0.52.0. The published rc.1 allows only BB 0.49.0, so BB then refuses Suliko Hello and shows the reason. The newer BB, its data and other plugins go on working. rc.1 cannot be changed; only a new release candidate can help.

### A. Own private trial: no tag, no release, no announcement

The owner tries exact, reviewed rc.2 bytes on his own computer. `scripts/rc-candidates.mjs` records each step; setup refuses rc.2 until step 4 is on `main`.

1. The code to try is on `main`.
2. Merge request: status `building` with the full SHA of that `main` commit. The workflow `rc2-candidate.yml` then builds rc.2 twice on separate machines, compares the bytes and prints the SHA-256. It signs nothing. Only the digest of the run on `main` counts; a branch run is a rehearsal.
3. Someone other than the builder checks the digest of that `main` run and writes the result, the digest and the link to the run in a GitLab note.
4. Merge request: status `reviewed` with the digest and the link to that note, and in `scripts/pilot-bundle.mjs` the one line `CANDIDATE` changed to rc.2. The code checks only the form of the link, so whoever reviews this merge request opens the note and compares its author, its result and its digest with the record. D-165 now installs and removes exactly these bytes on Linux, macOS and Windows; it must be green.
5. The owner gets the link to the `main` run of the pilot bundle, its commit and its SHA-256 directly. The bundle names the source commit and says that there is no public tag.

Steps 2 and 4 cannot share one merge: the check accepts only one step at a time, and none back. While the status is `building`, the commit may still be replaced. After the review nothing in the record may change; a correction becomes rc.3.

**Good to know.** The files are not announced, but they are not secret: this repository and its CI runs are public, and GitHub keeps the files of a run for one day. As for every bundle, the run on `main` signs where the bundle was made; that is not a release. The open points 6 and 7 below also hold for the trial: use no real project, password or key.

### B. Publishing: the owner's decision

**Your decision:** publish `suliko-hello/v0.1.0-rc.2`, which runs on BB 0.49.0 and 0.52.0, or wait.

- **If yes:** new installs keep Suliko Hello after BB updates itself to 0.52.0. Someone who has rc.1 and already uses BB 0.52.0 does not get rc.2 by itself, and Suliko's setup does not run on that data. They need a separate, tested instruction for replacing the plugin.
- **If you wait:** when BB updates itself, rc.1 users lose the Suliko Hello panel. They also cannot go back: BB 0.49.0 cannot open the data that BB 0.52.0 has used, and Suliko's setup refuses it. BB's new built-in plugins, which Suliko's policy does not cover, are on. rc.2 brings back only the panel; it changes neither of the other two points.
- **In both cases:** BB can publish another version at any time. Hello is refused there until we test that version and publish again.

**Architect decision:** D-113 changes the source only. The rule from suliko-ide #103 stays: before an rc.2 for a newer BB is published, SEC-02 must have its allowlist, a list of the built-in plugins that may be on, for that BB version.

**After your yes, not before:** the tag `suliko-hello/v0.1.0-rc.2` on exactly the recorded source commit, then `tag` in the record, in its own merge request. The check refuses a tag in the same step as the review.

**What must be green first, on the exact rc.2 commit:**

1. D-112: Hello runs on 0.49.0 and 0.52.0 on Linux.
2. The same check on Windows and macOS. It exists now; its macOS part runs only on `main`.
3. Setup and uninstall with rc.2 on all three systems: D-165 does it once rc.2 is `reviewed`. The uninstall after BB has updated itself (D-111, Linux only). D-293 and D-218 use rc.1 only; D-218 needs a public tag.
4. Two independent builds with the same SHA-256 (`rc2-candidate.yml`), and an independent review of that digest: steps 2 to 4 of the trial.
5. The marketplace files, D-166 and D-218 name rc.2. Today they name rc.1 only, and they change only with the publication.
6. QA-01 on BB 0.52.0: the job `parity-newest-tested-bb`. It failed in D-283 because the test could not get through BB 0.52.0's new first-run setup, not because of Suliko Hello.
7. The SEC-02 allowlist for BB 0.52.0, including your separate decision on BB's new built-in plugins (`bb--harness`, `bb--mcp-gateway`, `bb--skills`, `bulk-reply`). It does not exist yet.

## ქართული

**რატომ.** BB 0.49.0 თავს 0.52.0-მდე თავად ანახლებს. გამოქვეყნებული rc.1 მხოლოდ BB 0.49.0-ს უშვებს, ამიტომ განახლების შემდეგ BB Suliko Hello-ს აღარ უშვებს და მიზეზს აჩვენებს. უფრო ახალი BB, მისი მონაცემები და სხვა პლაგინები მუშაობას აგრძელებს. rc.1-ის შეცვლა არ შეიძლება; დახმარება მხოლოდ ახალ კანდიდატ ვერსიას შეუძლია.

### A. საკუთარი გამოცდა: ტეგის, რელიზისა და განცხადების გარეშე

მფლობელი rc.2-ის ზუსტად შემოწმებულ ფაილს საკუთარ კომპიუტერზე ცდის. თითოეულ ნაბიჯს `scripts/rc-candidates.mjs` ინახავს; დაყენება rc.2-ზე უარს ამბობს, სანამ მე-4 ნაბიჯი `main`-ში არ შევა.

1. კოდი, რომელიც უნდა გამოიცადოს, `main`-შია.
2. Merge request: მდგომარეობა `building` და ამ `main` commit-ის სრული SHA. შემდეგ `rc2-candidate.yml` rc.2-ს ორჯერ, სხვადასხვა მანქანაზე ააწყობს, ფაილებს ერთმანეთს შეადარებს და SHA-256-ს დაბეჭდავს. ის არაფერს აწერს ხელს. ითვლება მხოლოდ `main`-ზე გაშვების SHA-256; ბრენჩზე გაშვება რეპეტიციაა.
3. `main`-ის ამ გაშვების SHA-256-ს ამოწმებს ის, ვისაც ის არ აუწყვია, და GitLab-ის კომენტარში წერს შედეგს, SHA-256-სა და გაშვების ბმულს.
4. Merge request: მდგომარეობა `reviewed`, SHA-256 და ამ კომენტარის ბმული; `scripts/pilot-bundle.mjs`-ში კი ერთი ხაზი, `CANDIDATE`, rc.2-ზე იცვლება. კოდი ბმულის მხოლოდ ფორმას ამოწმებს, ამიტომ ამ merge request-ის შემმოწმებელი კომენტარს ხსნის და მის ავტორს, შედეგსა და SHA-256-ს ჩანაწერს ადარებს. D-165 სწორედ ამ ფაილს აყენებს და შლის Linux-ზე, macOS-სა და Windows-ზე; ის მწვანე უნდა იყოს.
5. მფლობელი პირდაპირ იღებს საპილოტე პაკეტის `main`-ზე გაშვების ბმულს, commit-სა და SHA-256-ს. პაკეტში წერია საწყისი commit და ის, რომ საჯარო ტეგი არ არსებობს.

მე-2 და მე-4 ნაბიჯი ერთ merge-ში ვერ მოხვდება: შემოწმება ერთ ჯერზე მხოლოდ ერთ ნაბიჯს უშვებს, უკან კი არცერთს. სანამ მდგომარეობა `building`-ია, commit-ის შეცვლა ჯერ კიდევ შეიძლება. შემოწმების შემდეგ ჩანაწერში აღარაფერი იცვლება; შესწორება უკვე rc.3 იქნება.

**გაითვალისწინეთ.** ფაილები არსად ცხადდება, მაგრამ საიდუმლო არ არის: ეს რეპოზიტორია და მისი CI საჯაროა, GitHub კი გაშვების ფაილებს ერთი დღე ინახავს. როგორც ყველა პაკეტზე, `main`-ზე გაშვება ხელს აწერს იმას, თუ სად აეწყო პაკეტი; ეს რელიზი არ არის. ქვემოთ მოცემული მე-6 და მე-7 ღია საკითხი გამოცდასაც ეხება: ნამდვილი პროექტი, პაროლი ან გასაღები არ გამოიყენოთ.

### B. გამოქვეყნება: მფლობელის გადაწყვეტილება

**თქვენი გადაწყვეტილება:** გამოქვეყნდეს `suliko-hello/v0.1.0-rc.2`, რომელიც BB 0.49.0-სა და 0.52.0-ზე მუშაობს, თუ დაველოდოთ.

- **თუ კი:** ახალ ინსტალაციებში Suliko Hello იმუშავებს მას შემდეგაც, რაც BB თავს 0.52.0-მდე განაახლებს. ვისაც rc.1 აქვს და უკვე BB 0.52.0-ს იყენებს, rc.2-ს თავისით ვერ მიიღებს, Suliko-ს დაყენება კი ასეთ მონაცემებზე არ სრულდება. მათ პლაგინის შესაცვლელად ცალკე, შემოწმებული ინსტრუქცია სჭირდებათ.
- **თუ ველოდებით:** როცა BB თავს განაახლებს, rc.1-ის მომხმარებლები Suliko Hello-ს პანელს კარგავენ. უკან დაბრუნებაც აღარ შეუძლიათ: BB 0.52.0-ის მიერ გამოყენებულ მონაცემებს BB 0.49.0 ვერ ხსნის და Suliko-ს დაყენებაც მათზე უარს ამბობს. ჩართულია BB-ის ახალი ჩაშენებული პლაგინებიც, რომლებსაც Suliko-ს წესები არ მოიცავს. rc.2 მხოლოდ პანელს აბრუნებს; დანარჩენ ორს ის ვერ ცვლის.
- **ორივე შემთხვევაში:** BB-მ ახალი ვერსია ნებისმიერ დროს შეიძლება გამოუშვას. იქ Hello არ იმუშავებს, სანამ ამ ვერსიას არ შევამოწმებთ და ახალ კანდიდატს არ გამოვაქვეყნებთ.

**არქიტექტორის გადაწყვეტილება:** D-113 მხოლოდ კოდს ცვლის. suliko-ide #103-ის წესი ძალაში რჩება: სანამ rc.2 უფრო ახალი BB-სთვის გამოქვეყნდება, SEC-02-ს ამ BB ვერსიისთვის უნდა ჰქონდეს ნებადართული სია, ანუ იმ ჩაშენებული პლაგინების სია, რომლებიც შეიძლება ჩართული იყოს.

**მხოლოდ თქვენი თანხმობის შემდეგ:** ტეგი `suliko-hello/v0.1.0-rc.2` ზუსტად ჩანაწერში მითითებულ საწყის commit-ზე, შემდეგ კი ჩანაწერის ველი `tag`, ცალკე merge request-ით. შემოწმება არ უშვებს ტეგს იმავე ნაბიჯში, რომელშიც ფაილი მოწმდება.

**რა უნდა იყოს ჯერ მწვანე, ზუსტად rc.2-ის კოდზე:**

1. D-112: Hello Linux-ზე მუშაობს BB 0.49.0-სა და 0.52.0-ზე.
2. იგივე შემოწმება Windows-სა და macOS-ზე. ის უკვე არსებობს; მისი macOS-ის ნაწილი მხოლოდ `main`-ზე ეშვება.
3. rc.2-ის დაყენება და წაშლა სამივე სისტემაზე: ამას D-165 აკეთებს, როგორც კი rc.2 `reviewed` გახდება. წაშლა მას შემდეგ, რაც BB-მ თავი განაახლა (D-111, მხოლოდ Linux). D-293 და D-218 მხოლოდ rc.1-ს იყენებს; D-218-ს საჯარო ტეგი სჭირდება.
4. ორი დამოუკიდებელი აწყობა ერთი და იმავე SHA-256-ით (`rc2-candidate.yml`) და ამ SHA-256-ის დამოუკიდებელი შემოწმება: გამოცდის ნაბიჯები 2-დან 4-მდე.
5. marketplace-ის ფაილები, D-166 და D-218 rc.2-ს ასახელებს. დღეს ისინი მხოლოდ rc.1-ს ასახელებს და მხოლოდ გამოქვეყნებასთან ერთად შეიცვლება.
6. QA-01 BB 0.52.0-ზე: შემოწმება `parity-newest-tested-bb`. D-283-ში ის იმიტომ ვერ გავიდა, რომ ტესტმა BB 0.52.0-ის პირველი გაშვების ახალი ნაბიჯები ვერ გაიარა; მიზეზი Suliko Hello არ იყო.
7. SEC-02-ის ნებადართული სია BB 0.52.0-სთვის, მათ შორის თქვენი ცალკე გადაწყვეტილება BB-ის ახალ ჩაშენებულ პლაგინებზე (`bb--harness`, `bb--mcp-gateway`, `bb--skills`, `bulk-reply`). ეს სია ჯერ არ არსებობს.
