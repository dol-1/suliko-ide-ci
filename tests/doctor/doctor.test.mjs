import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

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
    "suliko-remote-panel": "disabled",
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
