#!/usr/bin/env node
// Suliko Doctor D-059: OFFLINE SYNTHETIC fixture verifier.
// This preview never touches user credentials, BB runtime, local devices or home directories.
import { readFileSync, writeFileSync } from "node:fs";
import { collectOwnedLiveDoctor, OWNED_PLUGIN_IDS } from "./d198-doctor-live.mjs";
import { readTested } from "./d113-tested-bb.mjs";
import { FORBIDDEN_IDS, OFF_ONCE_IDS } from "./d163-strict-native-plugin-state.mjs";

const guarded = FORBIDDEN_IDS;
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
// D112: plugins that Suliko turns off once and that a user may turn on again, and built-in plugins
// that nobody reviewed. Both are only said: they never change status or exit code.
function notePlugins(plugins, unreviewed) {
  const on = OFF_ONCE_IDS.filter(id => plugins[id] === "enabled").join(", ");
  if (on) process.stderr.write(
    "NOTE: on in BB: " + on + ". Suliko's launcher turns a new one off once; if you turn it on again, it stays on. This note blocks nothing.\n" +
    "შენიშვნა: BB-ში ჩართულია " + on + ". Suliko-ს გამშვები ახალ პლაგინს ერთხელ გამორთავს; თუ მას ისევ ჩართავთ, ჩართული დარჩება. ეს შენიშვნა არაფერს ბლოკავს.\n");
  if (unreviewed) process.stderr.write(
    "WARNING: built-in BB plugins that are on and that Suliko has not reviewed: " + unreviewed + ". This warning blocks nothing.\n" +
    "გაფრთხილება: ჩართულია BB-ის ჩაშენებული პლაგინები, რომლებიც Suliko-ს არ შეუმოწმებია, რაოდენობა: " + unreviewed + ". ეს გაფრთხილება არაფერს ბლოკავს.\n");
}
function inspect(source, running) {
  // Construct ALL output from a constant-key allowlist. Never serialize source or errors.
  const valid = source !== null && typeof source === "object" && !Array.isArray(source) ? source : {};
  const version = numericVersion(valid.bbVersion);
  const listener = valid.listenerHost === "127.0.0.1" || valid.listenerHost === "::1" || valid.listenerHost === "localhost";
  const hardened = valid.profileHardened === true;
  const plugins = {};
  for (const id of [...guarded, ...OFF_ONCE_IDS, ...owned]) {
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
      report.controls.unreviewedBuiltinPlugins = live.unreviewedBuiltins;
      notePlugins(report.plugins, live.unreviewedBuiltins);
      report.schema = "suliko-doctor-live-v1";
      report.evidence = "user-owned-cli-plus-native-os-readonly-not-remote";
      report.controls.providerKeyPresenceSource = "environment-variable-name-only-not-bb-secret-store";
      report.status = report.status === "synthetic-fixture-pass" &&
        report.plugins["suliko-hello"] === "enabled" ? "live-owned-bb-pass" : "review-required";
    } catch (err) {
      const stages=new Set(["platform","owned-root","profile","published-cli","port-contract","native-loopback","plugin-list"]);
      const stage=stages.has(err?.safeStage)?err.safeStage:"unclassified";
      process.stderr.write("D198_SAFE_STAGE="+stage+"; no private state was printed.\n");
      // A newer BB can be what broke a later probe step, so still name it.
      if (err?.safeRunningBbVersion !== undefined) warnBbCompat(bbCompat(numericVersion(err.safeRunningBbVersion)));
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
  notePlugins(report.plugins, 0);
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
