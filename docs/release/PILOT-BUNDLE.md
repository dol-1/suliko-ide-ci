# Pilot bundle: one verifiable download / საპილოტე პაკეტი: ერთი შემოწმებადი ფაილი

**Status: NOT PUBLISHED YET / ჯერ არ გამოქვეყნებულა.** There is no download link, release or tag. The commands for users below work only after the owner has published the bundle.

## What it is

`suliko-pilot-bundle.tar` holds Suliko's setup scripts for the three systems, every file that they load, the npm lock, the reviewed Suliko Hello candidate, a short KA/EN README and `MANIFEST.json` with the SHA-256 of every file and both source commits. It does not hold BB. `scripts/pilot-bundle.mjs` computes the file list from the scripts and stops if it cannot follow a reference.

The same commit and candidate always give the same bytes. The workflow `.github/workflows/pilot-bundle.yml` builds the bundle twice, compares the two, and runs the first checks of setup from the unpacked bundle on Linux and Windows. Only a run on `main` signs it. The workflow cannot create a release or a tag.

The bundle accepts the same candidates as setup: today only rc.1. rc.2 is refused until its digest is reviewed ([RC2-DECISION.md](RC2-DECISION.md)).

**Limits.** The signature proves which commit and workflow made the file. It is not an approval, a security review or a publisher signature. The full installation is tested by D-165 from the repository, not from the bundle. The bundle's checks do not run on macOS. rc.1 allows only BB 0.49.0: when BB updates itself, the Suliko Hello panel stops working. `suliko-doctor.mjs`, which the pilot guide D-230 uses, is not in the bundle.

## For the owner: how to publish

Publishing needs the owner's explicit GO for the pilot. No step here runs by itself.

1. Open the newest run of **Pilot bundle** on `main` on GitHub Actions. All jobs, `attest` too, must be green. Its file is kept for one day; later, start the workflow again on `main` with **Run workflow**. While `main` has not moved, the file is the same. Note the run number.
2. Download the file into an empty folder and check it. The second command must succeed. Write down the hash that the third one prints.

   ```bash
   gh run download RUN_NUMBER --repo dol-1/suliko-ide-ci --name pilot-bundle-verified
   gh attestation verify suliko-pilot-bundle.tar --repo dol-1/suliko-ide-ci --signer-workflow dol-1/suliko-ide-ci/.github/workflows/pilot-bundle.yml --source-ref refs/heads/main --deny-self-hosted-runners
   sha256sum suliko-pilot-bundle.tar
   tar -xOf suliko-pilot-bundle.tar suliko-pilot-bundle/MANIFEST.json
   ```

   On macOS use `shasum -a 256` instead of `sha256sum`. `source.commit` in the last output is the commit for the tag.
3. In **GitLab** (`dol-1-group/suliko-ide-ci`), create the tag `suliko-pilot/v0.1.0-rc.1-1` on exactly that commit and wait until GitHub shows it. GitLab is the source of the mirror, so do not create the tag on GitHub. Do not begin the name with `suliko-hello/`: those tags belong to the plugin. For a later bundle, raise the last number; never move a tag or replace a published file.
4. Create the release as a pre-release. Replace `HASH` with the hash from step 2:

   ```bash
   gh release create suliko-pilot/v0.1.0-rc.1-1 suliko-pilot-bundle.tar --repo dol-1/suliko-ide-ci --verify-tag --prerelease --title "Suliko IDE pilot bundle 1 (test version)" --notes "SHA-256: HASH. For invited pilot users only. How to check and use it: docs/release/PILOT-BUNDLE.md"
   ```

5. Download it once from the release page like a user, and run the commands below. Then put the hash and the link into the sections below and into the site's install pages, in place of the link to `tree/main/scripts`, and remove "not published yet".

To withdraw a bundle, mark the release as withdrawn in its text and delete the file from it. The tag and the signature stay public.

## For users: check before you unpack (not published yet)

Get `HASH` from the release page. The hash shows that the download is complete. The second check shows that Suliko's own workflow made the file from the `main` branch; it needs the [GitHub CLI](https://cli.github.com) and, if it asks, `gh auth login`. **If either check fails, do not unpack or run the file.** Run the commands in the folder with the download.

### Linux

```bash
echo "HASH  suliko-pilot-bundle.tar" | sha256sum -c -
gh attestation verify suliko-pilot-bundle.tar --repo dol-1/suliko-ide-ci --signer-workflow dol-1/suliko-ide-ci/.github/workflows/pilot-bundle.yml --source-ref refs/heads/main --deny-self-hosted-runners
```

### macOS

```bash
echo "HASH  suliko-pilot-bundle.tar" | shasum -a 256 -c -
gh attestation verify suliko-pilot-bundle.tar --repo dol-1/suliko-ide-ci --signer-workflow dol-1/suliko-ide-ci/.github/workflows/pilot-bundle.yml --source-ref refs/heads/main --deny-self-hosted-runners
```

### Windows (PowerShell 7)

The first command must print `True`.

```powershell
(Get-FileHash suliko-pilot-bundle.tar -Algorithm SHA256).Hash -eq 'HASH'
gh attestation verify suliko-pilot-bundle.tar --repo dol-1/suliko-ide-ci --signer-workflow dol-1/suliko-ide-ci/.github/workflows/pilot-bundle.yml --source-ref refs/heads/main --deny-self-hosted-runners
```

### Then, on all three systems

```
tar -xf suliko-pilot-bundle.tar
cd suliko-pilot-bundle
```

Go on with `README.md` in that folder.

## მომხმარებლისთვის: შეამოწმეთ, სანამ გახსნით (ჯერ არ გამოქვეყნებულა)

`HASH` აიღეთ გამოშვების გვერდიდან. ჰეშის შემოწმება აჩვენებს, რომ ფაილი სრულად ჩამოიტვირთა. მეორე შემოწმება აჩვენებს, რომ ფაილი Suliko-ს საკუთარმა პროცესმა `main` ბრენჩიდან ააწყო; მას [GitHub CLI](https://cli.github.com) სჭირდება და, თუ მოითხოვს, `gh auth login`. **თუ რომელიმე შემოწმება ვერ გავიდა, ფაილი არ გახსნათ და არ გაუშვათ.** ბრძანებები გაუშვით იმ საქაღალდეში, სადაც ფაილი ჩამოტვირთეთ.

ბრძანებები ზემოთაა, თქვენი სისტემის სათაურის ქვეშ: Linux, macOS ან Windows (PowerShell 7). Windows-ზე პირველმა ბრძანებამ `True` უნდა დაწეროს. შემდეგ გახსენით არქივი ბოლო ბლოკის ორი ბრძანებით და გააგრძელეთ იმ საქაღალდეში არსებული `README.md`-ით.
