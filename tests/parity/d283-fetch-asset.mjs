// D283 TEST-ONLY: download the official upstream desktop-v0.52.0 asset for this
// runner and identify it by SHA-256. A pinned digest is mandatory once PINS is
// filled; while a pin is empty the digest published by the upstream release
// metadata is the only comparison (discovery mode, printed for pinning).
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const ASSETS = { linux: "bb-0.52.0-x86_64.AppImage", darwin: "bb-0.52.0-arm64.dmg", win32: "bb-0.52.0-x64.exe" };
export const PINS = {
  linux: "0af5d80067a4ff667a585893dde7cf04a02b620edd732e186ec497d79a06cc87",
  darwin: "f6e10bc5dd0ef9fbf8c2282435ecadf83e8e6c0c41ae86e8e1f9bd53554b5a5c",
  win32: "d1a3c084844ad6f255ce2c9511fbd94e2541dc9d4f18255b057cf6d446eeae02",
};

async function publishedDigest(asset) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch("https://api.github.com/repos/get-bb/bb/releases/tags/desktop-v0.52.0", {
        headers: { accept: "application/vnd.github+json", "user-agent": "d283-ci" },
        signal: AbortSignal.timeout(20000),
      });
      if (response.ok) {
        const match = (await response.json()).assets?.find((x) => x.name === asset);
        const digest = /^sha256:([0-9a-f]{64})$/.exec(match?.digest ?? "")?.[1];
        return digest ?? "not-published";
      }
      console.log("D283_RELEASE_METADATA_HTTP=" + response.status);
    } catch {
      console.log("D283_RELEASE_METADATA_HTTP=unreachable");
    }
    await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
  }
  return "unavailable";
}

export async function fetchAsset(directory) {
  const asset = ASSETS[process.platform], pin = PINS[process.platform];
  assert(asset, "D283 unsupported platform");
  const file = path.join(directory, asset);
  const result = spawnSync(process.platform === "win32" ? "curl.exe" : "curl",
    ["--fail", "--location", "--proto", "=https", "--tlsv1.2", "--silent", "--show-error", "--retry", "2", "--output", file,
      "https://github.com/get-bb/bb/releases/download/desktop-v0.52.0/" + asset],
    { stdio: "ignore", timeout: 420000, windowsHide: true });
  assert(!result.error && result.status === 0, "D283 asset download failed");
  const stat = fs.lstatSync(file);
  assert(stat.isFile() && stat.size > 0);
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  const computed = hash.digest("hex");
  const published = await publishedDigest(asset);
  console.log("D283_ASSET name=" + asset + " size=" + stat.size);
  console.log("D283_ASSET_SHA256 computed=" + computed + " published=" + published + " pinned=" + (pin || "none"));
  if (/^[0-9a-f]{64}$/.test(published)) assert.equal(computed, published, "D283 published digest mismatch");
  if (pin) assert.equal(computed, pin, "D283 pinned digest mismatch");
  return { file, computed, published, pinned: Boolean(pin) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await fetchAsset(process.argv[2]);
}
