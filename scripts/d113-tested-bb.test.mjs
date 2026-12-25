// D113: one record of tested BB versions, and Hello declares exactly those. No BB is started here.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {check,readTested,testedRange,testedVersions,write} from "./d113-tested-bb.mjs";
import {candidate,RC1_VERSION} from "./rc-candidates.mjs";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const record="config/bb-compat/recorded-newer-bb.json",manifest="plugins/suliko-hello/package.json",compat="plugins/suliko-hello/version-compat.ts";
function copy(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"d113-"));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const f of [record,manifest,compat,"scripts/d197-bb-cli-lock/package.json"]){
  fs.mkdirSync(path.dirname(path.join(root,f)),{recursive:true});fs.copyFileSync(path.join(repo,f),path.join(root,f));
 }
 const edit=(f,change)=>{const p=path.join(root,f);fs.writeFileSync(p,change(fs.readFileSync(p,"utf8")))};
 return {root,edit,get:f=>fs.readFileSync(path.join(root,f),"utf8")};
}
test("D113 Hello in this source declares exactly the recorded versions",()=>{
 assert.deepEqual(readTested(),["0.49.0","0.52.0"]);
 assert.equal(check(),"0.49.0 || 0.52.0");
 assert.equal(JSON.parse(fs.readFileSync(path.join(repo,manifest),"utf8")).engines.bb,testedRange());
});
test("D113 adding a version is one edit of the record, then --write",t=>{
 const f=copy(t);
 f.edit(record,s=>{const r=JSON.parse(s);r.tested.push("0.53.0");return JSON.stringify(r,null,1)+"\n"});
 assert.throws(()=>check(f.root),/package\.json does not declare the tested BB versions; run: /);
 assert.equal(write(f.root),"0.49.0 || 0.52.0 || 0.53.0");
 assert.equal(JSON.parse(f.get(manifest)).engines.bb,"0.49.0 || 0.52.0 || 0.53.0");
 assert.match(f.get(compat),/TESTED_BB_VERSIONS: readonly string\[\] = \["0\.49\.0", "0\.52\.0", "0\.53\.0"\];/);
});
test("D113 each of Hello's two places is checked, and a missing line is refused",t=>{
 for(const [file,from,to] of [[manifest,"0.49.0 || 0.52.0",">=0.49.0"],[compat,'"0.52.0"]','"0.52.0", "0.53.0"]']]){
  const f=copy(t);assert.ok(f.get(file).includes(from));
  f.edit(file,s=>s.replace(from,to));
  assert.throws(()=>check(f.root),new RegExp(path.basename(file).replace(".","\\.")+" does not declare"));
 }
 const f=copy(t);f.edit(compat,s=>s.replace("TESTED_BB_VERSIONS:","OTHER:"));
 assert.throws(()=>check(f.root),/version-line-not-found-once/);assert.throws(()=>write(f.root),/version-line-not-found-once/);
});
test("D113 only exact, ascending releases that start with the one setup installs",()=>{
 assert.deepEqual(testedVersions({tested:["0.49.0","0.52.0","0.100.0"]},"0.49.0"),["0.49.0","0.52.0","0.100.0"]);
 for(const [tested,reason] of [[undefined,/no-tested/],[[],/no-tested/],[["0.49.0",">=0.52.0"],/exact/],[["0.49.0","0.52"],/exact/],
  [["0.49.0","0.52.0-rc.1"],/exact/],[["0.49.0","0.52.0 || 0.53.0"],/exact/],[["0.49.0","0.52.x"],/exact/],[["0.49.0",52],/exact/],
  [["0.49.0","0.49.0"],/ascending/],[["0.49.0","0.52.0","0.51.0"],/ascending/],[["0.52.0"],/setup-installs/]])
  assert.throws(()=>testedVersions({tested},"0.49.0"),reason,JSON.stringify(tested));
});
test("D113 gates that build this Hello use the check; what setup installs stays rc.1",()=>{
 for(const f of ["qa01-parity-run","d065-dual-clean-repro","d085-release-dry-run","d065-bundle-preflight","d065-attested-preview","d112-bb-upgrade-measure"])
  assert.match(fs.readFileSync(path.join(repo,".github/workflows",f+".yml"),"utf8"),/^ +node scripts\/d113-tested-bb\.mjs --check$/m,f);
 assert.equal(candidate(RC1_VERSION).bbRange,">=0.49.0 <0.49.1");
 assert.ok(fs.readFileSync(path.join(repo,"scripts/d165-user-provision.mjs"),"utf8").includes("mp.engines?.bb!==reviewed.bbRange)"));
 // The packer runs only on the CI runner, so its condition is held here: rc.1 keeps its own range.
 assert.ok(fs.readFileSync(path.join(repo,"scripts/d166-package-candidate.mjs"),"utf8")
  .includes('\n manifest.engines?.bb!==(mode==="--head"?testedRange(root):packed.bbRange)||\n'));
});
