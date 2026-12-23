// D283 TEST-ONLY, never merge: runtime evidence for the two Suliko plugins on
// upstream BB 0.52.0. Uses disposable runner directories only. The plugin server
// is the published bb-app@0.52.0 package; the official desktop asset attaches to
// it for the GUI smoke. No upstream code, baseline pin or gate is modified.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fetchAsset } from "./d283-fetch-asset.mjs";
import { FORBIDDEN_IDS, inspectStrictNativePluginState } from "../../scripts/d163-strict-native-plugin-state.mjs";
import { verifyNativeLoopback } from "../../scripts/d164-native-listener-guard.mjs";

const BB = "0.52.0";
const INTEGRITY = "sha512-2EwkbNZceNoGGfTqrbJRYrxbsL/iTsPLrALzS29Gxf0AsdGxHLE6FVdqiJuWuMoLbzRwDtO54XdU39361g5R9g==";
const e = process.env, linux = process.platform === "linux", mac = process.platform === "darwin", win = process.platform === "win32";
assert(e.CI === "true" && e.GITHUB_ACTIONS === "true" && e.GITHUB_REPOSITORY === "dol-1/suliko-ide-ci");
assert(path.isAbsolute(e.RUNNER_TEMP) && path.isAbsolute(e.GITHUB_WORKSPACE) && path.isAbsolute(e.D283_PLUGINS));
const workspace = e.GITHUB_WORKSPACE, patched = e.D283_PLUGINS;
const root = fs.mkdtempSync(path.join(e.RUNNER_TEMP, "d283-native-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = new Map();
function record(key, value) {
  results.set(key, value);
  console.log("D283_CHECK " + key + "=" + value);
}
const fail = (category) => { throw Object.assign(new Error("D283 " + category), { category }); };

function call(env, exe, args, category, timeout = 120000) {
  const r = spawnSync(exe, args, { env, cwd: root, timeout, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true, maxBuffer: 8_000_000 });
  if (r.error || r.status !== 0) fail(category);
  return r.stdout;
}

// ---- Public-output allowlist helpers: never print raw rows, env or paths. ----
const word = (v, pattern = /^[a-z0-9._-]{1,64}$/i) => (typeof v === "string" && pattern.test(v) ? v : "other");
function cleanDetail(v) {
  if (v === null || v === undefined || v === "") return "none";
  return String(v).replace(/\S*[\\/]\S*/g, "<path>").replace(/[^ A-Za-z0-9<>=|.,:;'()\[\]_+-]/g, "?").slice(0, 200);
}
const OWN = [["hello", "suliko-hello"], ["remote", "suliko-remote-mock"]];
const ownRows = (rows, id) => rows.filter((x) => x?.id === id || x?.id === "bb-plugin-" + id);
function describeOwn(label, rows, id) {
  const match = ownRows(rows, id), row = match.length === 1 ? match[0] : null;
  const bundle = row?.app?.bundle;
  const services = Array.isArray(row?.services) ? row.services.map((s) => word(s?.name) + ":" + word(s?.status ?? s?.state)).join(",") : "none";
  console.log("D283_PLUGIN " + label + " count=" + match.length + " status=" + word(row?.status) +
    " enabled=" + (row?.enabled === true) + " provenance=" + word(row?.provenance) + " version=" + word(row?.version) +
    " hasApp=" + (row?.app?.hasApp === true) + " bundle=" + (bundle === null ? "null" : typeof bundle === "object" ? "object" : "absent") +
    " bundleCompatible=" + (typeof bundle?.compatible === "boolean" ? bundle.compatible : "unknown") +
    " services=" + (services || "none") + " statusDetail=\"" + cleanDetail(row?.statusDetail) + "\"");
}
const loaded = (rows, id) => {
  const m = ownRows(rows, id);
  return m.length === 1 && m[0].status === "running" && m[0].enabled === true && Boolean(m[0].app?.bundle);
};

// ---- Listeners ----
function listeners(env) {
  if (linux) return call(env, "ss", ["-ltnH"], "listener-query", 20000);
  if (mac) {
    // lsof exits 1 with no output when this user has no listening socket yet.
    const r = spawnSync("lsof", ["-nP", "-iTCP", "-sTCP:LISTEN"], { env, encoding: "utf8", timeout: 20000, maxBuffer: 8_000_000 });
    if (!r.error && (r.status === 0 || (r.status === 1 && !r.stdout.trim()))) return r.stdout;
    fail("listener-query");
  }
  return call(env, "pwsh", ["-NoProfile", "-NonInteractive", "-Command",
    "ConvertTo-Json -Compress -InputObject @(Get-NetTCPConnection -State Listen | Select-Object LocalAddress,LocalPort)"], "listener-query", 30000);
}
function listenerSet(raw) {
  const found = [];
  if (win) for (const row of JSON.parse(raw.trim() || "[]")) found.push(row.LocalAddress + " " + row.LocalPort);
  else for (const line of raw.split(/\r?\n/)) {
    const m = linux ? /^LISTEN\s+\S+\s+\S+\s+(\S+):(\d+)\s/.exec(line) : /\bTCP\s+(\S+):(\d+)\s+\(LISTEN\)/.exec(line);
    if (m) found.push(m[1] + " " + m[2]);
  }
  return new Set(found);
}
function newExposed(before, env) {
  const local = /^\[?(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)\]?(%[a-z0-9]+)? /;
  return [...listenerSet(listeners(env))].filter((x) => !before.has(x) && !local.test(x)).map((x) => x.split(" ")[1]);
}

// ---- Published CLI and isolated servers ----
const prefix = path.join(root, "cli");
fs.mkdirSync(prefix, { mode: 0o700 });
function environment(name, port) {
  const home = path.join(root, name, "home"), data = path.join(root, name, "data");
  const local = path.join(home, "LocalAppData"), roaming = path.join(home, "RoamingAppData");
  for (const d of [home, data, local, roaming]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  const env = {
    ...e, HOME: home, USERPROFILE: home, LOCALAPPDATA: local, APPDATA: roaming,
    BB_TELEMETRY: "false", BB_DATA_DIR: data, BB_SERVER_BIND_HOST: "127.0.0.1", BB_SERVER_PORT: String(port),
    BB_HOST_DAEMON_PORT: String(port + 1), BB_DESKTOP_APP_URL: "http://127.0.0.1:" + port,
    BB_DESKTOP_ATTACH_WITHOUT_PROMPT: "1", ...(linux ? { APPIMAGE_EXTRACT_AND_RUN: "1" } : {}),
  };
  return { env, home, data, port };
}
let cli = null;
function installCli(env) {
  const npmCli = [path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js"),
    path.resolve(path.dirname(process.execPath), "../lib/node_modules/npm/bin/npm-cli.js")].find((f) => fs.existsSync(f));
  if (!npmCli) fail("node-npm-cli-missing");
  call(env, process.execPath, [npmCli, "--prefix", prefix, "install", "--ignore-scripts", "--no-audit", "--no-fund", "--save-exact", "bb-app@" + BB], "published-npm", 420000);
  const pkg = path.join(prefix, "node_modules", "bb-app");
  const manifest = JSON.parse(fs.readFileSync(path.join(pkg, "package.json"), "utf8"));
  const lock = JSON.parse(fs.readFileSync(path.join(prefix, "package-lock.json"), "utf8"));
  if (manifest.version !== BB || lock.packages?.["node_modules/bb-app"]?.integrity !== INTEGRITY) fail("published-integrity-mismatch");
  const bin = (n) => {
    const file = path.resolve(pkg, String(manifest.bin?.[n]));
    if (!file.startsWith(pkg + path.sep) || !fs.lstatSync(file).isFile()) fail("unsafe-cli-bin");
    return file;
  };
  cli = { bb: bin("bb"), app: bin("bb-app") };
}
const runBB = (server, args, category = "published-cli") => call(server.env, process.execPath, [cli.bb, ...args], category, 180000);
const list = (server) => {
  const rows = JSON.parse(runBB(server, ["plugin", "list", "--json"])).plugins;
  if (!Array.isArray(rows)) fail("plugin-list-shape");
  return rows;
};
const shape = (rows) => JSON.stringify(rows.map((x) => [x.id, x.enabled, x.status]).sort());
async function startServer(server) {
  server.child = spawn(process.execPath, [cli.app, "start", "--data-dir", server.data, "--server-bind-host", "127.0.0.1",
    "--server-port", String(server.port), "--host-daemon-port", String(server.port + 1), "--no-in-app-updates"],
  { env: server.env, cwd: root, stdio: "ignore", windowsHide: true });
  let previous = null;
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    try {
      const rows = list(server), next = shape(rows);
      if (rows.length && next === previous && !rows.some((x) => x.status === "starting")) return rows;
      previous = next;
    } catch { /* not ready yet */ }
  }
  fail("server-not-stable");
}
async function stopServer(server) {
  if (!server?.child) return;
  try { call(server.env, process.execPath, [cli.app, "stop", "--data-dir", server.data], "server-stop", 30000); } catch { console.log("D283_NOTE server-stop-command-failed"); }
  for (let i = 0; i < 20 && server.child.exitCode === null; i++) await sleep(500);
  if (server.child.exitCode === null) server.child.kill();
  server.child = null;
}

// ---- Official desktop asset ----
async function stageDesktop(env) {
  const asset = await fetchAsset(root);
  record("asset-sha256", asset.pinned ? "PASS(pinned)" : /^[0-9a-f]{64}$/.test(asset.published) ? "PASS(published-metadata,unpinned)" : "NOT_VERIFIED(no-reference-digest)");
  if (linux) {
    console.log("D283_SIGNATURE linux=not-applicable-for-AppImage");
    fs.chmodSync(asset.file, 0o700);
    return asset.file;
  }
  if (mac) {
    const mount = path.join(root, "mount"), dest = path.join(root, "bb.app");
    fs.mkdirSync(mount, { mode: 0o700 });
    call(env, "hdiutil", ["attach", "-readonly", "-nobrowse", "-quiet", "-mountpoint", mount, asset.file], "mac-mount");
    try { call(env, "ditto", [path.join(mount, "bb.app"), dest], "mac-copy", 180000); }
    finally { call(env, "hdiutil", ["detach", "-quiet", mount], "mac-detach"); }
    call(env, "codesign", ["--verify", "--deep", "--strict", dest], "mac-signature");
    console.log("D283_SIGNATURE macos-codesign=verified");
    call(env, "spctl", ["--assess", "--type", "execute", dest], "mac-gatekeeper");
    console.log("D283_SIGNATURE macos-gatekeeper=accepted");
    return path.join(dest, "Contents", "MacOS", "bb");
  }
  const target = path.join(root, "InstalledBB");
  if (/[\s"]/.test(target)) fail("windows-ambiguous-install-path");
  const query = path.join(root, "signature.ps1");
  fs.writeFileSync(query, "$ErrorActionPreference='Stop'; Write-Output (Get-AuthenticodeSignature -LiteralPath $args[0]).Status.ToString()");
  const status = word(call(env, "pwsh", ["-NoProfile", "-NonInteractive", "-File", query, asset.file], "windows-signature-query").trim());
  console.log("D283_SIGNATURE windows-authenticode=" + status);
  // NotSigned is a known upstream caveat (not a signing success), tolerated only
  // for a test run on a disposable runner.
  if (status !== "Valid" && status !== "NotSigned") fail("windows-signature-unexpected");
  const install = path.join(root, "install.ps1");
  fs.writeFileSync(install, "$ErrorActionPreference='Stop';" +
    "if ((Get-FileHash -Algorithm SHA256 -LiteralPath $args[0]).Hash.ToLowerInvariant() -ne $args[2]) { throw 'D283 asset changed' };" +
    "$p=Start-Process -FilePath $args[0] -ArgumentList @('/S',('/D='+$args[1])) -Wait -PassThru;" +
    "if ($p.ExitCode -ne 0) { throw 'D283 installer failed' }");
  call(env, "pwsh", ["-NoProfile", "-NonInteractive", "-File", install, asset.file, target, asset.computed], "windows-install", 420000);
  return path.join(target, "bb.exe");
}

async function guiSmoke(server, executable, before) {
  const { _electron, expect } = await import("@playwright/test");
  let app = null, stage = "launch";
  try {
    app = await _electron.launch({ executablePath: executable, args: [], env: server.env, timeout: 90000 });
    const page = await app.firstWindow();
    stage = "shell";
    const setup = page.getByRole("navigation", { name: "Setup steps", exact: true });
    const picker = page.getByRole("button", { name: /^Project: / }).first();
    await setup.or(picker).first().waitFor({ state: "visible", timeout: 90000 });
    if (await setup.isVisible()) {
      for (const [title, button] of [["Connect a coding agent", "Continue"], ["Add your projects", "Continue"],
        ["Make bb yours", "Continue"], ["Use bb away from this computer", "Start using bb"]]) {
        stage = "onboarding-" + title.split(" ")[0].toLowerCase();
        await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible({ timeout: 45000 });
        const next = page.getByRole("button", { name: button, exact: true });
        await expect(next).toBeEnabled({ timeout: 60000 });
        await next.click();
      }
      await expect(setup).toBeHidden({ timeout: 30000 });
    }
    stage = "project-picker";
    await picker.click({ timeout: 45000 });
    await page.getByRole("option", { name: "d283-synthetic", exact: true }).click({ timeout: 30000 });
    await expect(page.getByRole("button", { name: "Project: d283-synthetic", exact: true })).toBeVisible({ timeout: 30000 });
    record("gui-shell-and-project", "PASS");
    for (const [key, pattern, label] of [["hello", /suliko hello/i, "Suliko Hello panel"], ["remote", /suliko remote/i, "Suliko Remote panel"]]) {
      try {
        const entry = page.getByRole("link", { name: pattern }).or(page.getByRole("button", { name: pattern })).first();
        if (await entry.waitFor({ state: "visible", timeout: 15000 }).then(() => true, () => false)) await entry.click();
        else {
          await page.getByRole("button", { name: /^More(?:,.*)?$/ }).filter({ visible: true }).first().click({ timeout: 15000 });
          await page.getByRole("menuitem", { name: pattern }).first().click({ timeout: 15000 });
        }
        await expect(page.getByLabel(label)).toBeVisible({ timeout: 30000 });
        record("gui-panel-" + key, "PASS");
        if (key === "hello") {
          await page.getByRole("button", { name: "Ping server", exact: true }).click({ timeout: 30000 });
          await expect(page.getByLabel(label).getByText(/Connected at \d{4}-/)).toBeVisible({ timeout: 30000 });
          record("gui-hello-rpc-compatibility-and-ping", "PASS");
        }
      } catch {
        record("gui-panel-" + key, results.get("gui-panel-" + key) ?? "FAIL");
        if (key === "hello" && results.get("gui-panel-hello") === "PASS") record("gui-hello-rpc-compatibility-and-ping", "FAIL");
      }
    }
    const exposed = newExposed(before, server.env);
    console.log("D283_LISTENERS_WITH_GUI new-nonloopback=" + exposed.length + (exposed.length ? " ports=" + exposed.join(",") : ""));
    record("no-new-nonloopback-listener-with-gui", exposed.length ? "NOT_VERIFIED(unattributed-new-listener)" : "PASS");
  } catch {
    console.log("D283_GUI_STAGE_FAILED=" + stage);
    record("gui-shell-and-project", results.get("gui-shell-and-project") ?? "FAIL");
  } finally {
    if (app) await app.close().catch(() => console.log("D283_NOTE gui-close-failed"));
  }
}

let stage = "desktop-asset", control = null, main = null;
try {
  const controlEnv = environment("control", 39181), mainEnv = environment("main", 39081);
  let executable = null;
  try {
    executable = await stageDesktop(mainEnv.env);
    record("desktop-stage", "PASS");
  } catch (error) {
    console.log("D283_DESKTOP_FAIL=" + (error?.category || "assertion"));
    record("desktop-stage", "FAIL");
  }
  stage = "published-cli";
  installCli(mainEnv.env);
  record("published-cli-integrity", "PASS");

  // Negative control: the repository's UNCHANGED plugins on a separate server.
  stage = "control-server";
  control = controlEnv;
  await startServer(control);
  for (const [label, id] of OWN) {
    const dir = label === "hello" ? "suliko-hello" : "suliko-remote-panel";
    let outcome = "exit-zero";
    try { runBB(control, ["plugin", "install", path.join(workspace, "plugins", dir), "--yes"]); } catch { outcome = "nonzero-exit"; }
    await sleep(5000);
    const rows = list(control);
    console.log("D283_CONTROL " + label + " install=" + outcome);
    describeOwn("control-" + label, rows, id);
    record("unchanged-plugin-rejected-" + label, loaded(rows, id) ? "FAIL" : "PASS");
  }
  await stopServer(control);

  stage = "main-server";
  main = mainEnv;
  const before = listenerSet(listeners(main.env));
  const stock = await startServer(main);
  console.log("D283_BUILTIN_COUNT=" + stock.length);
  for (const row of [...stock].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    console.log("D283_BUILTIN id=" + word(row.id) + " enabled=" + (row.enabled === true) + " status=" + word(row.status) + " provenance=" + word(row.provenance));
  }
  record("builtin-list-captured", "PASS");
  stage = "disable-forbidden";
  for (const id of FORBIDDEN_IDS) {
    const row = stock.find((x) => x.id === id);
    if (row && (row.enabled !== false || row.status !== "disabled")) runBB(main, ["plugin", "disable", id]);
  }
  stage = "install-overridden-plugins";
  for (const dir of ["suliko-hello", "suliko-remote-panel"]) runBB(main, ["plugin", "install", path.join(patched, dir), "--yes"], "plugin-install");
  let rows = [], stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    await sleep(3000);
    rows = list(main);
    stable = OWN.every(([, id]) => loaded(rows, id)) ? stable + 1 : 0;
  }
  for (const [label, id] of OWN) {
    describeOwn(label, rows, id);
    record("plugin-running-with-bundle-" + label, loaded(rows, id) ? "PASS" : "FAIL");
  }
  record("strict-forbidden-disabled", inspectStrictNativePluginState(rows).safe ? "PASS" : "FAIL");
  stage = "loopback";
  verifyNativeLoopback(win ? "Windows" : mac ? "macOS" : "Linux", listeners(main.env), [main.port, main.port + 1]);
  record("listener-loopback-only", "PASS");
  const exposed = newExposed(before, main.env);
  console.log("D283_LISTENERS_SERVER new-nonloopback=" + exposed.length + (exposed.length ? " ports=" + exposed.join(",") : ""));
  record("no-new-nonloopback-listener-server", exposed.length ? "NOT_VERIFIED(unattributed-new-listener)" : "PASS");

  stage = "synthetic-project";
  const project = path.join(main.home, "d283-synthetic");
  fs.mkdirSync(project, { mode: 0o700 });
  fs.writeFileSync(path.join(project, "README.md"), "D283 synthetic test only\n");
  call(main.env, "git", ["-C", project, "init", "-b", "main"], "synthetic-git");
  call(main.env, "git", ["-C", project, "add", "README.md"], "synthetic-git");
  runBB(main, ["project", "create", "--name", "d283-synthetic", "--root", project]);
  stage = "gui";
  if (executable) await guiSmoke(main, executable, before);
  else record("gui-shell-and-project", "NOT_VERIFIED(desktop-stage-failed)");
  stage = "post-gui";
  const after = list(main);
  for (const [label, id] of OWN) record("plugin-still-running-after-gui-" + label, loaded(after, id) ? "PASS" : "FAIL");
} catch (error) {
  console.log("D283_STAGE=" + stage + " D283_FAIL=" + (error?.category || "assertion-or-runtime"));
  record("harness-completed", "FAIL");
} finally {
  await stopServer(control);
  await stopServer(main);
  console.log("D283_SUMMARY platform=" + process.platform);
  for (const [key, value] of results) console.log("D283_RESULT " + key + "=" + value);
  process.exit([...results.values()].some((v) => v === "FAIL") || !results.has("plugin-still-running-after-gui-hello") ? 1 : 0);
}
