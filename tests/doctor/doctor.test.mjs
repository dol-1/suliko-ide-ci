import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, symlinkSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { OWNED_PLUGIN_IDS, readOwned, runningBbVersion } from "../../scripts/d198-doctor-live.mjs";
import { readTested } from "../../scripts/d113-tested-bb.mjs";

const executable = new URL("../../scripts/suliko-doctor.mjs", import.meta.url);
const fixture = {
  bbVersion: "0.49.0",
  listenerHost: "127.0.0.1",
  profileHardened: true,
  providerKeyPresent: true,
  plugins: {
    "account-pool": "disabled",
    "bb--mcp": "absent",
    connect: "disabled",
    "bb--connect-next": "absent",
    memory: "disabled",
    "suliko-hello": "enabled",
    "suliko-remote-mock": "disabled",
  },
};
const needles = [
  "sk-test-super-secret-do-not-show",
  "person.private@example.org",
  "/home/testprivate/.config/suliko",
  "C:\\Users\\testprivate\\Projects",
  "token_value_never_publish",
];
function run(f, opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), "suliko-doctor-test-"));
  try {
    const path = join(dir, "fake-input.json");
    const bundle = join(dir, "safe-bundle.json");
    writeFileSync(path, JSON.stringify(f));
    const args = [fileURLToPath(executable), "--fixture", path, ...(opts.bundle ? ["--bundle", bundle] : [])];
    const res = spawnSync(process.execPath, args, { encoding: "utf8" });
    return { ...res, output: res.stdout + res.stderr, bundle: opts.bundle && res.status !== 2 ? readFileSync(bundle, "utf8") : null, mode: opts.bundle && res.status !== 2 ? (statSync(bundle).mode & 0o777) : null };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
test("schema allowlist makes synthetic secrets unrepresentable in stdout and bundle", () => {
  const f = { ...fixture, user: { apiKey: needles[0], email: needles[1], home: needles[2], windows: needles[3] }, extra: needles[4] };
  const result = run(f, { bundle: true });
  assert.equal(result.status, 0, result.output);
  for (const secret of needles) {
    assert.ok(!result.output.includes(secret), "secret present in stdout");
    assert.ok(!result.bundle.includes(secret), "secret present in bundle");
  }
  assert.equal(JSON.parse(result.bundle).status, "synthetic-fixture-pass");
  if (process.platform !== "win32") assert.equal(result.mode, 0o600);
});
test("the doctor's own plugin ids are exactly the ids of the shipped manifests", () => {
  const plugins = new URL("../../plugins/", import.meta.url);
  // BB derives a plugin id from the package name without its bb-plugin- prefix.
  const ids = readdirSync(plugins).map(dir => JSON.parse(readFileSync(new URL(dir + "/package.json", plugins), "utf8")).name.replace(/^bb-plugin-/, "")).sort();
  assert.deepEqual([...OWNED_PLUGIN_IDS].sort(), ids);
  const reported = Object.keys(JSON.parse(run(fixture).stdout).plugins);
  assert.deepEqual(reported.filter(id => id.startsWith("suliko-")).sort(), ids);
});
test("every tested BB version is silent; an untested one is named with the tested ones but still passes", () => {
  const tested = readTested();
  for (const version of tested) {
    const ok = run({ ...fixture, bbVersion: version });
    assert.equal(ok.status, 0, ok.output);
    assert.equal(ok.stderr, "");
    assert.deepEqual(JSON.parse(ok.stdout).bbCompat, { status: "tested", runningVersion: version, testedVersions: tested });
  }
  const newer = run({ ...fixture, bbVersion: "9999.0.0" }, { bundle: true });
  assert.equal(newer.status, 0, newer.output);
  assert.equal(newer.bundle, newer.stdout);
  const report = JSON.parse(newer.stdout);
  assert.equal(report.status, "synthetic-fixture-pass");
  assert.deepEqual(report.bbCompat, { status: "untested", runningVersion: "9999.0.0", testedVersions: tested });
  const list = tested.join(", ");
  assert.ok(newer.stderr.includes("WARNING: BB 9999.0.0 is running. Suliko tested only BB " + list + "."), newer.stderr);
  assert.ok(newer.stderr.includes("გაშვებულია BB 9999.0.0") && newer.stderr.includes("ვერსიებზე: " + list + "."), newer.stderr);
  const odd = JSON.parse(run({ ...fixture, bbVersion: "9.9.9-sk-SYNTH" }).stdout);
  assert.equal(odd.bbCompat.status, "unknown");
  assert.equal(odd.bbCompat.runningVersion, "unknown");
});
test("running version probe keeps only a plain x.y.z from the loopback server", async () => {
  // A separate server process: the probe blocks this one.
  const server = spawn(process.execPath, ["-e", "const s=require('node:http').createServer((q,r)=>{if(q.url!=='/api/v1/system/version')return r.writeHead(404).end();r.end(JSON.stringify({currentVersion:process.argv[1]}))});s.listen(0,'127.0.0.1',()=>console.log(s.address().port))", "0.53.0"], { stdio: ["ignore", "pipe", "ignore"] });
  const odd = spawn(process.execPath, ["-e", "const s=require('node:http').createServer((q,r)=>r.end(JSON.stringify({currentVersion:'0.53.0-sk-SYNTH'})));s.listen(0,'127.0.0.1',()=>console.log(s.address().port))"], { stdio: ["ignore", "pipe", "ignore"] });
  try {
    const port = child => new Promise(resolve => child.stdout.once("data", d => resolve(Number(String(d).trim()))));
    const [good, bad] = await Promise.all([port(server), port(odd)]);
    assert.equal(runningBbVersion(good), "0.53.0");
    assert.equal(runningBbVersion(bad), "unknown");
    server.kill();
    await new Promise(resolve => server.once("exit", resolve));
    assert.equal(runningBbVersion(good), "unknown");
  } finally {
    server.kill();
    odd.kill();
  }
});
import { chmodSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
test("a version answer whose body never ends is given up after its own limit", { timeout: 60000 }, async () => {
  const server = spawn(process.execPath, ["-e", "const s=require('node:http').createServer((q,r)=>r.write('{'));s.listen(0,'127.0.0.1',()=>console.log(s.address().port))"], { stdio: ["ignore", "pipe", "ignore"] });
  try {
    const port = await new Promise(resolve => server.stdout.once("data", d => resolve(Number(String(d).trim()))));
    const started = Date.now();
    assert.equal(runningBbVersion(port), "unknown");
    const took = Date.now() - started;
    assert.ok(took < 22000, "took " + took + " ms");
  } finally {
    server.kill();
  }
});
// The stand-in CLI records the BB_* variables that it was given and what its data folder holds.
const recordingCli = out => "const fs=require('node:fs');fs.writeFileSync(" + JSON.stringify(out) +
  ",JSON.stringify({env:Object.fromEntries(Object.entries(process.env).filter(([k])=>/^BB_/i.test(k)).sort()),held:fs.readdirSync(process.env.BB_DATA_DIR)}));";
// The BB command reads no saved settings: its data folder is a private empty one, removed afterwards.
function assertPrivateCliData({ env, held }, data, home, others) {
  const { BB_DATA_DIR: folder, ...rest } = env;
  assert.deepEqual(rest, others);
  assert.ok(folder !== data && !folder.startsWith(home), folder);
  assert.deepEqual(held, []);
  assert.equal(existsSync(folder), false);
}
// The real --live collector on a synthetic owned install: the CLI is 0.49.0, the running server is not.
test("--live reports the RUNNING server's version, not the owned CLI's", { timeout: 60000,
  skip: process.platform === "win32" && "the synthetic listener table is a POSIX script" }, async () => {
  const home = mkdtempSync(join(tmpdir(), "suliko-doctor-live-"));
  const server = spawn(process.execPath, ["-e", "const s=require('node:http').createServer((q,r)=>r.end(JSON.stringify({currentVersion:'9999.0.0'})));s.listen(0,'127.0.0.1',()=>console.log(s.address().port))"], { stdio: ["ignore", "pipe", "ignore"] });
  try {
    const port = await new Promise(resolve => server.stdout.once("data", d => resolve(Number(String(d).trim()))));
    const daemon = await new Promise(resolve => {
      const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
    });
    const sub = join(home, ".local", "share", "suliko-ide");
    const pkg = join(sub, "UserSetup", "cli", "node_modules", "bb-app");
    const data = join(sub, "UserData"), tools = join(home, "tools");
    for (const dir of [pkg, data, tools]) mkdirSync(dir, { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "bb-app", version: "0.49.0", bin: { bb: "bb.js" } }));
    // Both record the BB_* variables that they were given.
    writeFileSync(join(pkg, "bb.js"), recordingCli(join(home, "cli-env.json")) + "console.log(JSON.stringify({plugins:[{id:'suliko-hello',enabled:true,status:'running'}]}))");
    const table = {
      ss: [port, daemon].map(p => "LISTEN 0 511 127.0.0.1:" + p + " 0.0.0.0:*"),
      lsof: [port, daemon].map(p => "node 1 ci 1u IPv4 1 0t0 TCP 127.0.0.1:" + p + " (LISTEN)"),
    };
    for (const [name, lines] of Object.entries(table)) {
      writeFileSync(join(tools, name), "#!/bin/sh\nenv | grep -i '^BB_' >> '" + join(home, "tool-env.txt") + "'\n" + lines.map(l => "echo '" + l + "'\n").join(""));
      chmodSync(join(tools, name), 0o755);
    }
    // The collector wants the pinned Node and a non-root user; only these two facts are faked.
    const preload = join(home, "preload.mjs");
    writeFileSync(preload, "Object.defineProperty(process.versions,'node',{value:'22.19.0'});process.getuid=()=>1000;\n");
    const res = spawnSync(process.execPath, ["--import", preload, fileURLToPath(executable), "--live"], {
      encoding: "utf8", timeout: 45000,
      env: { PATH: tools + ":" + process.env.PATH, HOME: home, BB_DATA_DIR: data, BB_SERVER_BIND_HOST: "127.0.0.1",
        BB_TELEMETRY: "false", BB_SERVER_PORT: String(port), BB_HOST_DAEMON_PORT: String(daemon),
        // As a terminal inside the user's own BB would hand them down.
        BB_SERVER_URL: "http://127.0.0.1:9", BB_CLI: "/foreign/bb", bb_token: "SYNTH" },
    });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const report = JSON.parse(res.stdout);
    assert.equal(report.bbVersion, "0.49.0");
    assert.equal(report.bbCompat.runningVersion, "9999.0.0");
    assert.equal(report.bbCompat.status, "untested");
    // The BB command talks to Suliko's own server only, whatever the terminal handed down.
    assertPrivateCliData(JSON.parse(readFileSync(join(home, "cli-env.json"), "utf8")), data, home, {
      BB_HOST_DAEMON_PORT: String(daemon), BB_SERVER_BIND_HOST: "127.0.0.1",
      BB_SERVER_PORT: String(port), BB_SERVER_URL: "http://127.0.0.1:" + port, BB_TELEMETRY: "false",
    });
    assert.equal(readFileSync(join(home, "tool-env.txt"), "utf8"), "");
  } finally {
    server.kill();
    rmSync(home, { recursive: true, force: true });
  }
});
import { pwshProgram } from "../../scripts/d198-doctor-live.mjs";
test("Windows starts pwsh by an absolute path, never by its bare name or from a relative folder", () => {
  const exists = (...files) => f => { if (!files.includes(f)) throw Error("ENOENT"); return { isDirectory: () => false }; };
  const installed = "C:\\Program Files\\PowerShell\\7\\pwsh.exe", store = "D:\\Store Apps\\pwsh.exe";
  const env = { ProgramFiles: "C:\\Program Files", PATH: '.;;tools;\\planted;"D:\\Store Apps"' };
  assert.equal(pwshProgram(env, exists(installed, store)), installed);
  assert.equal(pwshProgram(env, exists(store)), store);
  assert.throws(() => pwshProgram(env, exists("pwsh.exe", "tools\\pwsh.exe", "\\planted\\pwsh.exe")), /D198_SAFE_LIVE_PROBE_NOT_VERIFIED/);
  const source = readFileSync(new URL("../../scripts/d198-doctor-live.mjs", import.meta.url), "utf8");
  assert.ok(source.includes("run(pwshProgram(),[") && !/run\(\s*['"]pwsh/.test(source));
});
test("the installed-product run requires proof that the running version was read", () => {
  const runner = readFileSync(new URL("../../scripts/d165-native-one-command.mjs", import.meta.url), "utf8");
  for (const need of ["safeReport.bbCompat?.status!=='tested'||", "safeReport.bbCompat?.runningVersion!=='0.49.0'||"]) {
    assert.ok(runner.includes(need), need);
  }
});
test("version-shaped secret suffix is never copied into output or support bundle", () => {
  const marker = "sk-SYNTH12";
  const result = run({ ...fixture, bbVersion: "0.49.0-" + marker }, { bundle: true });
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).bbVersion, "unknown");
  assert.ok(!result.output.includes(marker), "marker leaked into stdout");
  assert.ok(!result.bundle.includes(marker), "marker leaked into bundle");
});
test("pre-release version must be reviewed, not certified by synthetic fixture", () => {
  const result = run({ ...fixture, bbVersion: "0.49.0-rc.1" });
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).bbVersion, "unknown");
});
test("malicious version and disabled plugin prevent synthetic pass without echoing values", () => {
  const result = run({ ...fixture, bbVersion: needles[0], listenerHost: "0.0.0.0", plugins: { ...fixture.plugins, "bb--mcp": "enabled" }, error: needles[1] });
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).status, "review-required");
  for (const secret of needles) assert.ok(!result.output.includes(secret));
});
test("unknown plugin status fails closed, no false success", () => {
  const result = run({ ...fixture, plugins: { ...fixture.plugins, "account-pool": "weird" } });
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).plugins["account-pool"], "unknown");
});
test("invalid file path does not leak private filesystem path in diagnostic", () => {
  const bad = join(tmpdir(), "secret-person-path-321", "missing.json");
  const res = spawnSync(process.execPath, [fileURLToPath(executable), "--fixture", bad], { encoding: "utf8" });
  assert.equal(res.status, 2);
  assert.ok(!res.stderr.includes("secret-person-path-321"));
});
// D244: seeded fuzz. Only synthetic markers; the same seed gives the same cases every run.
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
test("seeded fuzz: a secret in any fixture position never reaches stdout, stderr or bundle", { timeout: 120000 }, () => {
  const random = mulberry32(244);
  const pick = list => list[Math.floor(random() * list.length)];
  const wraps = [s => s, s => "sk-" + s, s => "Bearer " + s, s => "0.49.0-" + s, s => "0.49.0\n" + s,
    s => "127.0.0.1:" + s, s => "/home/" + s + "/.env", s => "C:\\Users\\" + s, s => "https://x.invalid/?token=" + s,
    s => encodeURIComponent("key=" + s), s => [s], s => ({ nested: { token: s } })];
  const places = [
    (f, v) => { f.bbVersion = v; }, (f, v) => { f.listenerHost = v; }, (f, v) => { f.profileHardened = v; },
    (f, v) => { f.providerKeyPresent = v; }, (f, v) => { f.plugins[pick(Object.keys(fixture.plugins))] = v; },
    (f, v) => { f.plugins = v; }, (f, v) => { f["extra" + Math.floor(random() * 100)] = v; },
    (f, v, raw) => { f.plugins[raw] = "enabled"; },
  ];
  const keys = Object.keys(JSON.parse(run(fixture).stdout)).sort();
  for (let i = 0; i < 64; i++) {
    const marker = "SYNTHD244x" + Math.floor(random() * 1e9).toString(36) + "x" + i;
    const input = structuredClone(fixture);
    places[i % places.length](input, pick(wraps)(marker), marker);
    const result = run(input, { bundle: true });
    const note = "case " + i + " of seed 244";
    assert.ok(result.status === 0 || result.status === 1, note);
    assert.ok(!(result.output + result.bundle).includes(marker), "marker leaked, " + note);
    assert.equal(result.bundle, result.stdout, note);
    assert.deepEqual(Object.keys(JSON.parse(result.stdout)).sort(), keys, note);
  }
});
test("broken JSON holding a secret is not echoed, and an existing bundle is never replaced", () => {
  const dir = mkdtempSync(join(tmpdir(), "suliko-doctor-test-"));
  try {
    const input = join(dir, "in.json"), bundle = join(dir, "bundle.json");
    const call = () => spawnSync(process.execPath, [fileURLToPath(executable), "--fixture", input, "--bundle", bundle], { encoding: "utf8" });
    writeFileSync(input, needles[0]);
    const broken = call();
    assert.equal(broken.status, 2);
    assert.ok(!(broken.stdout + broken.stderr).includes("sk-test"), "parse error echoed input");
    writeFileSync(input, JSON.stringify(fixture));
    writeFileSync(bundle, "KEEP");
    const again = call();
    assert.equal(again.status, 2);
    assert.equal(readFileSync(bundle, "utf8"), "KEEP");
    assert.ok(!again.stderr.includes(dir), "private path echoed");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
// A synthetic finished Suliko setup: marker, runtime record, saved telemetry choice and a
// loopback server that says which data folder it serves. No BB_* variable is given.
async function liveAfterSetup(t, { serves, record = true, marker = true, telemetry = "false", env = {}, hello = "running", version = "0.49.0", saved = () => ({}) } = {}) {
  const home = mkdtempSync(join(tmpdir(), "suliko-doctor-setup-"));
  const sub = join(home, ".local", "share", "suliko-ide");
  const root = join(sub, "UserSetup"), pkg = join(root, "cli", "node_modules", "bb-app");
  const data = join(sub, "UserData"), tools = join(home, "tools");
  for (const dir of [pkg, data, tools]) mkdirSync(dir, { recursive: true });
  const daemon = await new Promise(resolve => {
    const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
  const answer = { currentVersion: version, dataDir: serves ?? data, hostDaemonPort: daemon };
  const server = spawn(process.execPath, ["-e", "const s=require('node:http').createServer((q,r)=>r.end(process.argv[1]));s.listen(0,'127.0.0.1',()=>console.log(s.address().port))", JSON.stringify(answer)], { stdio: ["ignore", "pipe", "ignore"] });
  t.after(() => { server.kill(); rmSync(home, { recursive: true, force: true }); });
  const port = await new Promise(resolve => server.stdout.once("data", d => resolve(Number(String(d).trim()))));
  if (marker) writeFileSync(join(root, ".suliko-owned-v1"), "SULIKO-IDE-OWN-PROVISION-v1 " + "a".repeat(64) + "\n");
  if (record) writeFileSync(join(data, "bb-app-runtime.json"), JSON.stringify({ serverUrl: "http://127.0.0.1:" + port }));
  if (telemetry !== null) writeFileSync(join(data, "env.json"), JSON.stringify({ env: { BB_TELEMETRY: telemetry } }));
  // saved(data, url) returns further files for Suliko's BB data folder.
  for (const [name, value] of Object.entries(saved(data, "http://127.0.0.1:" + port))) writeFileSync(join(data, name), JSON.stringify(value));
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "bb-app", version: "0.49.0", bin: { bb: "bb.js" } }));
  writeFileSync(join(pkg, "bb.js"), recordingCli(join(home, "cli-env.json")) + "console.log(JSON.stringify({plugins:[{id:'suliko-hello',enabled:true,status:'" + hello + "'}]}))");
  const table = {
    ss: [port, daemon].map(p => "LISTEN 0 511 127.0.0.1:" + p + " 0.0.0.0:*"),
    lsof: [port, daemon].map(p => "node 1 ci 1u IPv4 1 0t0 TCP 127.0.0.1:" + p + " (LISTEN)"),
  };
  for (const [name, lines] of Object.entries(table)) {
    writeFileSync(join(tools, name), "#!/bin/sh\n" + lines.map(l => "echo '" + l + "'\n").join(""));
    chmodSync(join(tools, name), 0o755);
  }
  const preload = join(home, "preload.mjs");
  writeFileSync(preload, "Object.defineProperty(process.versions,'node',{value:'22.19.0'});process.getuid=()=>1000;\n");
  const res = spawnSync(process.execPath, ["--import", preload, fileURLToPath(executable), "--live"], {
    encoding: "utf8", timeout: 45000, env: { PATH: tools + ":" + process.env.PATH, HOME: home, ...env },
  });
  let cli = null;
  try { cli = JSON.parse(readFileSync(join(home, "cli-env.json"), "utf8")); } catch {}
  // Fixed text only: no folder or port of this computer in the people's summary.
  assert.ok(!res.stderr.includes(home) && !res.stderr.includes(String(port)), res.stderr);
  return { ...res, cli, data, home, port, daemon };
}
const posixOnly = { timeout: 120000, skip: process.platform === "win32" && "the synthetic listener table is a POSIX script" };
test("--live after Suliko's setup needs no variables and says so in Georgian and English", posixOnly, async t => {
  const r = await liveAfterSetup(t);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(r.stdout).status, "live-owned-bb-pass");
  assertPrivateCliData(r.cli, r.data, r.home, { BB_HOST_DAEMON_PORT: String(r.daemon), BB_SERVER_BIND_HOST: "127.0.0.1",
    BB_SERVER_PORT: String(r.port), BB_SERVER_URL: "http://127.0.0.1:" + r.port, BB_TELEMETRY: "false" });
  assert.ok(r.stderr.includes("ყველაფერი წესრიგშია") && r.stderr.includes("everything is fine"), r.stderr);
});
test("--live never inspects a BB that is not Suliko's, and gives one next step", posixOnly, async t => {
  for (const [options, stage] of [
    [{ serves: join(tmpdir(), "someone-else-bb") }, "foreign-bb"],
    [{ record: false }, "not-running"],
    [{ marker: false }, "owned-root"],
    [{ env: { BB_DATA_DIR: join(tmpdir(), "someone-else-bb") } }, "environment"],
    [{ env: { BB_TELEMETRY: "true" } }, "environment"],
    [{ env: { BB_SERVER_BIND_HOST: "0.0.0.0" } }, "environment"],
    [{ env: { BB_HOST_DAEMON_PORT: "1025" } }, "environment"],
  ]) {
    const r = await liveAfterSetup(t, options);
    assert.equal(r.status, 1, stage + r.stderr);
    assert.equal(r.stdout, "", stage);
    assert.equal(r.cli, null, stage + ": no BB command may run");
    assert.ok(r.stderr.includes("D198_SAFE_STAGE=" + stage + ";"), stage + r.stderr);
    assert.equal(r.stderr.split("Next step:").length, 2, stage);
    assert.equal(r.stderr.split("შემდეგი ნაბიჯი:").length, 2, stage);
  }
});
test("--live reports telemetry that is not saved as off, and a stopped Suliko Hello", posixOnly, async t => {
  for (const telemetry of ["true", null]) {
    const r = await liveAfterSetup(t, { telemetry });
    assert.equal(r.status, 1, r.stderr);
    assert.equal(JSON.parse(r.stdout).controls.hardenedProfile, false);
    assert.ok(r.stderr.includes("Telemetry is not saved as off."), r.stderr);
  }
  const r = await liveAfterSetup(t, { hello: "error" });
  assert.equal(r.status, 1, r.stderr);
  assert.ok(r.stderr.includes("Suliko Hello is not running."), r.stderr);
});
const fine = text => text.includes("everything is fine") || text.includes("ყველაფერი წესრიგშია");
test("an unreadable running version is never summed up as everything being fine", posixOnly, async t => {
  const r = await liveAfterSetup(t, { version: null });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(r.stdout).bbCompat.status, "unknown");
  assert.ok(!fine(r.stderr), r.stderr);
  assert.ok(r.stderr.includes("Suliko Doctor: no problem was found, but the BB version was not confirmed"), r.stderr);
  assert.ok(r.stderr.includes("Suliko Doctor: პრობლემა არ მოიძებნა, მაგრამ BB-ის ვერსია ვერ დადასტურდა"), r.stderr);
});
test("a saved setting that sends BB commands elsewhere is refused as a foreign BB", posixOnly, async t => {
  const elsewhere = "http://127.0.0.1:9";
  for (const files of [
    { "env.json": { env: { BB_TELEMETRY: "false", BB_SERVER_URL: elsewhere } } },
    { "config.json": { serverUrl: elsewhere } },
    { "env.json": { env: { BB_TELEMETRY: "false", BB_CLI: "/foreign/bb" } } },
    { "env.json": { env: { BB_TELEMETRY: "false", BB_DATA_DIR: "/foreign/data" } } },
  ]) {
    const r = await liveAfterSetup(t, { saved: () => files }), said = JSON.stringify(files);
    assert.equal(r.status, 1, said + r.stdout + r.stderr);
    assert.match(r.stderr, /D198_SAFE_STAGE=foreign-bb;/, said);
    assert.equal(r.stdout, "", said);
    assert.equal(r.cli, null, said + ": no BB command may run");
    assert.ok(!r.stderr.includes("/foreign/") && !r.stderr.includes(elsewhere), r.stderr);
    assert.ok(r.stderr.includes("remove serverUrl from config.json"), r.stderr);
    assert.equal(r.stderr.split("Next step:").length, 2, said);
  }
  // The address of the inspected server itself redirects nothing.
  const same = await liveAfterSetup(t, { saved: (data, url) => ({ "config.json": { serverUrl: url },
    "env.json": { env: { BB_TELEMETRY: "false", BB_SERVER_URL: url, BB_DATA_DIR: data } } }) });
  assert.equal(same.status, 0, same.stdout + same.stderr);
});
test("files are read by their open descriptor, and a link is refused", () => {
  // CodeQL js/file-system-race: a path that was checked must not be opened by name again.
  const source = readFileSync(new URL("../../scripts/d198-doctor-live.mjs", import.meta.url), "utf8");
  assert.deepEqual([...source.matchAll(/readFileSync\(\s*([^,)]*)/g)].map(m => m[1]), ["fd"]);
  const dir = mkdtempSync(join(tmpdir(), "suliko-doctor-read-"));
  try {
    const file = join(dir, "file");
    writeFileSync(file, "abc");
    assert.equal(readOwned(file, 3), "abc");
    assert.throws(() => readOwned(file, 2));
    assert.throws(() => readOwned(dir, 100000));
    assert.throws(() => readOwned(join(dir, "none"), 10), { code: "ENOENT" });
    if (process.platform !== "win32") {
      symlinkSync(file, join(dir, "link"));
      assert.throws(() => readOwned(join(dir, "link"), 10));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
