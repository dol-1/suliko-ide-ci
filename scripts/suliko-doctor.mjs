#!/usr/bin/env node
// Suliko Doctor D-059: OFFLINE SYNTHETIC fixture verifier.
// This preview never touches user credentials, BB runtime, local devices or home directories.
import { readFileSync, writeFileSync } from "node:fs";
import { collectOwnedLiveDoctor, OWNED_PLUGIN_IDS } from "./d198-doctor-live.mjs";
import { readTested } from "./d113-tested-bb.mjs";

const guarded = ["account-pool", "bb--mcp", "connect", "bb--connect-next", "memory"];
const owned = OWNED_PLUGIN_IDS;
const allowedState = new Set(["enabled", "disabled", "absent"]);
// Only canonical numeric version components. Arbitrary pre-release strings are
// untrusted text and could carry short secret markers.
const numericVersion = value => typeof value === "string" && value.length <= 18
  && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value) ? value : "unknown";
// D113 record of tested BB versions. A warning only: it never changes status or exit code.
function bbCompat(runningVersion) {
  let testedVersions = [];
  try { testedVersions = readTested(); } catch { /* record not readable: "unknown", no error text */ }
  const status = runningVersion === "unknown" || !testedVersions.length ? "unknown"
    : testedVersions.includes(runningVersion) ? "tested" : "untested";
  return { status, runningVersion, testedVersions };
}
function warnBbCompat({ status, runningVersion, testedVersions }) {
  const list = testedVersions.join(", ");
  if (status === "untested") process.stderr.write(
    "WARNING: BB " + runningVersion + " is running. Suliko tested only BB " + list + ". BB does not load Suliko Hello on an untested version. This warning blocks nothing.\n" +
    "გაფრთხილება: გაშვებულია BB " + runningVersion + ". Suliko შემოწმებულია მხოლოდ BB-ის ამ ვერსიებზე: " + list + ". შეუმოწმებელ ვერსიაზე BB არ უშვებს Suliko Hello-ს. ეს გაფრთხილება არაფერს ბლოკავს.\n");
  if (status === "unknown") process.stderr.write(
    "WARNING: Suliko could not compare the running BB version with the tested ones" + (list ? " (" + list + ")" : "") + ".\n" +
    "გაფრთხილება: Suliko-მ ვერ შეადარა BB-ის გაშვებული ვერსია შემოწმებულ ვერსიებს" + (list ? " (" + list + ")" : "") + ".\n");
}
// Plain words for people, on stderr, so stdout stays the JSON report. Fixed text only:
// no paths, values or operating-system messages of this computer.
const windows = process.platform === "win32";
const launcher = windows ? 'pwsh -NoProfile -File "$env:LOCALAPPDATA\\SulikoIDE\\UserSetup\\launch-suliko.ps1"'
  : 'bash ~/.local/share/suliko-ide/UserSetup/launch-suliko.sh';
const startStep = {
  ka: "დახურეთ BB-ის ყველა ფანჯარა, გახსენით Suliko-ს გამშვებით (" + launcher + ") და ეს შემოწმება ხელახლა გაუშვით.",
  en: "Quit every BB window, start BB with the Suliko launcher (" + launcher + ") and run this check again.",
};
const reinstallStep = {
  ka: "წაშალეთ Suliko მისი დეინსტალაციის ბრძანებით და თავიდან დააყენეთ. თქვენი BB მონაცემები შენარჩუნდება.",
  en: "Remove Suliko with its uninstall command and install it again. Your BB data is kept.",
};
const problemText = (ka, en, step) => ({ ka, en, step });
const stageProblems = {
  platform: problemText("ეს შემოწმება ამ გარემოში ვერ ეშვება.", "This check cannot run in this environment.",
    { ka: "გაუშვით ის Node.js 22.19.0-ით, ჩვეულებრივი მომხმარებლით (არა root).", en: "Run it with Node.js 22.19.0 as a normal user (not root)." }),
  "owned-root": problemText("Suliko-ს დასრულებული დაყენება ვერ მოიძებნა.", "No finished Suliko setup was found.",
    { ka: "დააყენეთ Suliko დაყენების ინსტრუქციით და შემდეგ ხელახლა შეამოწმეთ.", en: "Install Suliko with the install guide, then check again." }),
  environment: problemText("ამ ტერმინალში BB_ პარამეტრები Suliko-ს არ ემთხვევა.", "BB_ settings in this terminal do not match Suliko's.",
    { ka: "გახსენით ახალი ჩვეულებრივი ტერმინალი (არა BB-ის შიგნით) და ხელახლა გაუშვით.", en: "Open a new normal terminal (not one inside BB) and run it again." }),
  "not-running": problemText("Suliko-ს BB არ არის გაშვებული.", "Suliko's BB is not running.", startStep),
  "foreign-bb": problemText("პასუხობს სხვა BB, არა Suliko-სი. ის არ შემოწმებულა.", "Another BB answers, not Suliko's. It was not checked.", startStep),
  profile: problemText("Suliko-ს დაყენების ფაილები არასრულია.", "Suliko's setup files are incomplete.", reinstallStep),
  "published-cli": problemText("Suliko-ს დაყენების ფაილები არასრულია.", "Suliko's setup files are incomplete.", reinstallStep),
  "port-contract": problemText("BB-ის ქსელური პორტები ვერ შემოწმდა.", "BB's network ports could not be checked.", startStep),
  "native-loopback": problemText("BB-ის პლაგინების სია ვერ წაიკითხა.", "BB's plugin list could not be read.", startStep),
  "plugin-list": problemText("BB-ის პლაგინების სია ვერ ამოიცნო.", "BB's plugin list was not understood.", startStep),
  unclassified: problemText("შემოწმება ვერ დასრულდა.", "The check could not finish.", startStep),
};
const savedSettingProblem = problemText(
  "Suliko-ს UserData საქაღალდეში შენახული პარამეტრი ვერ იკითხება ან BB-ის ბრძანებებს სხვაგან აგზავნის. არაფერი შემოწმებულა.",
  "A saved setting in Suliko's UserData folder cannot be read or sends BB commands elsewhere. Nothing was checked.",
  { ka: "დახურეთ BB, UserData საქაღალდეში config.json-იდან წაშალეთ serverUrl, env.json-იდან კი BB_SERVER_URL, BB_CLI და BB_DATA_DIR, და ხელახლა შეამოწმეთ.",
    en: "Quit BB, then in the UserData folder remove serverUrl from config.json, and BB_SERVER_URL, BB_CLI and BB_DATA_DIR from env.json, and check again." });
function reportProblems(report) {
  const found = [];
  if (!report.controls.hardenedProfile) found.push(problemText("ტელემეტრიის გამორთვა შენახული არ არის.", "Telemetry is not saved as off.", reinstallStep));
  if (!report.controls.loopbackOnly) found.push(problemText("BB მხოლოდ ამ კომპიუტერიდან არ არის ხელმისაწვდომი.", "BB is not limited to this computer.", startStep));
  for (const id of guarded) if (!["disabled", "absent"].includes(report.plugins[id])) found.push(problemText(
    "BB-ის პლაგინი " + id + " გამორთული არ არის.", "The BB plugin " + id + " is not turned off.",
    { ka: "BB-ში, პლაგინების პარამეტრებში, გამორთეთ " + id + ".", en: "In BB's plugin settings, turn off " + id + "." }));
  if (report.plugins["suliko-hello"] !== "enabled") {
    found.push(report.bbCompat.status === "untested"
      ? problemText("Suliko Hello არ მუშაობს: BB-ის ეს ვერსია შემოწმებული არ არის.", "Suliko Hello is not running: this BB version is not tested.",
        { ka: "დაელოდეთ Suliko-ს განახლებას, რომელიც ამ ვერსიას უჭერს მხარს.", en: "Wait for a Suliko update that supports this version." })
      : problemText("Suliko Hello არ მუშაობს.", "Suliko Hello is not running.",
        { ka: "BB-ში, პლაგინების პარამეტრებში, ჩართეთ Suliko Hello.", en: "In BB's plugin settings, turn on Suliko Hello." }));
  }
  if (report.bbVersion === "unknown") found.push(problemText("BB-ის ვერსია ვერ დადგინდა.", "The BB version could not be read.", reinstallStep));
  return found;
}
// Without a version that is on the tested list, "everything is fine" would claim too much.
function summarize(problems, versionTested = false) {
  const block = (language, title) => title + "\n" + problems.map(p =>
    "- " + p[language] + "\n  " + (language === "ka" ? "შემდეგი ნაბიჯი: " : "Next step: ") + p.step[language] + "\n").join("");
  process.stderr.write("\n" + (problems.length
    ? block("ka", "Suliko Doctor: ნაპოვნია პრობლემა.") + "\n" + block("en", "Suliko Doctor: a problem was found.")
    : versionTested ? "Suliko Doctor: ყველაფერი წესრიგშია. თქვენ არაფერი გჭირდებათ.\nSuliko Doctor: everything is fine. You do not need to do anything.\n"
    : "Suliko Doctor: პრობლემა არ მოიძებნა, მაგრამ BB-ის ვერსია ვერ დადასტურდა როგორც შემოწმებული. იხილეთ გაფრთხილება ზემოთ.\n" +
      "Suliko Doctor: no problem was found, but the BB version was not confirmed as tested. See the warning above.\n"));
}
function inspect(source, running) {
  // Construct ALL output from a constant-key allowlist. Never serialize source or errors.
  const valid = source !== null && typeof source === "object" && !Array.isArray(source) ? source : {};
  const version = numericVersion(valid.bbVersion);
  const listener = valid.listenerHost === "127.0.0.1" || valid.listenerHost === "::1" || valid.listenerHost === "localhost";
  const hardened = valid.profileHardened === true;
  const plugins = {};
  for (const id of [...guarded, ...owned]) {
    const state = valid.plugins && typeof valid.plugins === "object" ? valid.plugins[id] : undefined;
    plugins[id] = allowedState.has(state) ? state : "unknown";
  }
  const forbiddenSafe = guarded.every(id => plugins[id] === "disabled" || plugins[id] === "absent");
  const keyPresent = valid.providerKeyPresent === true;
  const safe = version !== "unknown" && listener && hardened && forbiddenSafe;
  return {
    schema: "suliko-doctor-offline-v1",
    evidence: "synthetic-fixture-only-not-live-bb",
    bbVersion: version,
    // Live: the running server, not the owned CLI in bbVersion.
    bbCompat: bbCompat(running === undefined ? version : numericVersion(running)),
    controls: {
      loopbackOnly: listener,
      hardenedProfile: hardened,
      forbiddenPluginsSafe: forbiddenSafe,
      providerKeyPresent: keyPresent,
    },
    plugins,
    status: safe ? "synthetic-fixture-pass" : "review-required",
  };
}
function main(args) {
  if (args.includes("--help")) {
    process.stdout.write("Usage: node scripts/suliko-doctor.mjs --fixture SYNTHETIC.json [--bundle NEWFILE.json] OR --live [--bundle NEWFILE.json]\nFixture preview is synthetic; live probes only an owned BB CLI, native listeners and provider ENV NAME presence (not actual BB store). No token values, logs or paths are emitted.\n" +
      "After Suliko's setup, --live needs no environment variables: start BB with the Suliko launcher and run it. A short Georgian and English summary goes to stderr; stdout is the JSON report.\n" +
      "Exit codes: 0 = pass; 1 = review-required or live probe failed; 2 = bad arguments or files.\n" +
      "Report field bbCompat.status: tested | untested | unknown (with runningVersion and testedVersions). It only warns on stderr and never changes status or exit code.\n");
    return 0;
  }
  // --live is deliberately narrower than a support-bundle/log exporter.
  // Only user-owned published bb-app metadata, CLI plugin list, native socket
  // listeners and recognized environment VARIABLE NAMES are consulted.
  if (args[0] === "--live") {
    if (args.length !== 1 && !(args.length === 3 && args[1] === "--bundle")) {
      process.stderr.write("Live argument validation failed.\n");
      return 2;
    }
    let report;
    try {
      const live = collectOwnedLiveDoctor();
      // Never fall back to the CLI version: no running version means "unknown".
      report = inspect(live, live.runningBbVersion ?? "unknown");
      warnBbCompat(report.bbCompat);
      report.schema = "suliko-doctor-live-v1";
      report.evidence = "user-owned-cli-plus-native-os-readonly-not-remote";
      report.controls.providerKeyPresenceSource = "environment-variable-name-only-not-bb-secret-store";
      report.status = report.status === "synthetic-fixture-pass" &&
        report.plugins["suliko-hello"] === "enabled" ? "live-owned-bb-pass" : "review-required";
    } catch (err) {
      const stage=Object.hasOwn(stageProblems,err?.safeStage??"")?err.safeStage:"unclassified";
      process.stderr.write("D198_SAFE_STAGE="+stage+"; no private state was printed.\n");
      // A newer BB can be what broke a later probe step, so still name it.
      if (err?.safeRunningBbVersion !== undefined) warnBbCompat(bbCompat(numericVersion(err.safeRunningBbVersion)));
      summarize([err?.safeReason === "saved-setting" ? savedSettingProblem : stageProblems[stage]]);
      return 1;
    }
    const serialized = JSON.stringify(report, null, 2) + "\n";
    if (args.length === 3) {
      try {
        writeFileSync(args[2], serialized, { flag: "wx", mode: 0o600 });
      } catch {
        process.stderr.write("Cannot exclusively create live redacted bundle.\n");
        return 2;
      }
    }
    process.stdout.write(serialized);
    summarize(reportProblems(report), report.bbCompat.status === "tested");
    return report.status === "live-owned-bb-pass" ? 0 : 1;
  }
  if (args.length !== 2 && args.length !== 4) {
    process.stderr.write("Argument validation failed: use --fixture and optional --bundle.\n");
    return 2;
  }
  if (args[0] !== "--fixture" || (args.length === 4 && args[2] !== "--bundle")) {
    process.stderr.write("Unsupported options.\n");
    return 2;
  }
  let source;
  try {
    source = JSON.parse(readFileSync(args[1], "utf8"));
  } catch {
    // Never include operating-system error text: it may include a real private path.
    process.stderr.write("Cannot read valid synthetic fixture.\n");
    return 2;
  }
  const report = inspect(source);
  if (report.bbCompat.status === "untested") warnBbCompat(report.bbCompat);
  const serialized = JSON.stringify(report, null, 2) + "\n";
  if (args.length === 4) {
    try {
      writeFileSync(args[3], serialized, { flag: "wx", mode: 0o600 });
    } catch {
      process.stderr.write("Cannot create a new support bundle. Existing files are not overwritten.\n");
      return 2;
    }
  }
  process.stdout.write(serialized);
  return report.status === "synthetic-fixture-pass" ? 0 : 1;
}
process.exitCode = main(process.argv.slice(2));
