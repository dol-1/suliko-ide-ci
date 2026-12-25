import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { OWNED_PLUGIN_IDS, runningBbVersion } from "../../scripts/d198-doctor-live.mjs";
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
