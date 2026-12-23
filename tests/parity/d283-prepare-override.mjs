// D283 TEST-ONLY: build a DISPOSABLE copy of both Suliko plugins that admits
// BB 0.52.0 and uses the SDK it ships. Repository plugin sources, the 0.49.0
// pin, baselines and gates are never modified. Every replacement is counted and
// fails closed, so a source change cannot silently skip the override.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const [source, destination] = process.argv.slice(2);
assert(source && destination && !fs.existsSync(destination), "D283 override needs a source and a new destination");
const OLD = ">=0.49.0 <0.49.1";
const NEW = "0.49.0 || 0.52.0";
const SDK = "0.6.255";

for (const name of ["suliko-hello", "suliko-remote-panel"]) {
  const target = path.join(destination, name);
  fs.cpSync(path.join(source, "plugins", name), target, {
    recursive: true,
    filter: (file) => !["node_modules", "dist"].includes(path.basename(file)),
  });
  const manifestPath = path.join(target, "package.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.engines.bb, OLD, "D283 unexpected baseline engines.bb");
  assert.equal(manifest.devDependencies["@get-bb/plugin-sdk"], "0.6.132");
  manifest.engines.bb = NEW;
  manifest.devDependencies["@get-bb/plugin-sdk"] = SDK;
  if (name === "suliko-hello") {
    assert.equal(manifest.devDependencies["bb-app"], "0.49.0");
    manifest.devDependencies["bb-app"] = "0.52.0";
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
}

const hello = path.join(destination, "suliko-hello");
function replace(file, from, to, count) {
  const full = path.join(hello, file);
  const parts = fs.readFileSync(full, "utf8").split(from);
  assert.equal(parts.length - 1, count, "D283 override count changed: " + file);
  fs.writeFileSync(full, parts.join(to));
}
const literal = (file) => fs.readFileSync(path.join(hello, file), "utf8").split(OLD).length - 1;
for (const file of ["app.tsx", "app.test.tsx", "i18n.test.tsx", "server.test.ts", "version-compat.test.ts", "version-compat.ts"]) {
  const found = literal(file);
  if (found) replace(file, OLD, NEW, found);
}
replace("version-compat.ts", "^0\\.49\\.0(", "^0\\.(?:49|52)\\.0(", 1);
console.log("D283_OVERRIDE=APPLIED engines.bb=" + NEW + " sdk=" + SDK + " scope=disposable-copy-only");
