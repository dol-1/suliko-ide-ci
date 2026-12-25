// D258: the pure parts of the native upgrade proof. No BB, network or installer run.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {ARCHIVES,BROKEN_SERVER_BUILD,EXPECT,brokenServerSource,changedEntries,isBbBuild,judgeRun,prepare,snapshot,
 testReviewedRecord,withVersion} from "./d258-native-upgrade-proof.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url));
const scratch=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"d258-proof-test-")));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const pins={commit:"c".repeat(40),next:"a".repeat(64),broken:"b".repeat(64)};

test("the scratch record adds exactly rc.98 and rc.99 as reviewed in every state of rc.2; the real record accepts neither",async t=>{
 const source=fs.readFileSync(path.join(dir,"rc-candidates.mjs"),"utf8").replaceAll("\r\n","\n"),real=await import("./rc-candidates.mjs");
 const load=async text=>{
  const d=scratch(t);fs.writeFileSync(path.join(d,"rc-candidates.mjs"),text);
  fs.copyFileSync(path.join(dir,"d215-rc-pin.mjs"),path.join(d,"d215-rc-pin.mjs"));
  return import(pathToFileURL(path.join(d,"rc-candidates.mjs")));
 };
 const line=/ \{version:"0\.1\.0-rc\.2"[\s\S]*?\},\n/,rc2=real.candidate("0.1.0-rc.2"),commit="d".repeat(40);
 assert.match(source,line);
 const building={...rc2,...(rc2.status==="reviewed"?{tag:null,review:null}:{}),status:"building",sourceCommit:commit,digest:null};
 const states=[rc2,building,{...building,status:"reviewed",digest:"e".repeat(64),
  tag:"refs/tags/suliko-hello/v0.1.0-rc.2",review:"https://gitlab.com/dol-1-group/suliko-ide/-/issues/1#note_2"}];
 for(const state of states){
  const text=source.replace(line,()=>" "+JSON.stringify(state)+",\n"),before=await load(text),copy=await load(testReviewedRecord(text,pins));
  assert.equal(copy.laterReviewedCandidate(pins.next).version,"0.1.0-rc.98",state.status);
  assert.equal(copy.laterReviewedCandidate(pins.broken).version,"0.1.0-rc.99",state.status);
  assert.equal(copy.laterReviewedCandidate(pins.next).bbRange,JSON.parse(fs.readFileSync(path.join(dir,"..","plugins","suliko-hello","package.json"),"utf8")).engines.bb);
  assert.deepEqual(copy.rcCandidates().slice(0,-2),before.rcCandidates(),"the real entries stay as they are");
 }
 assert.equal(real.laterReviewedCandidate(pins.next),undefined);
 for(const v of ["0.1.0-rc.98","0.1.0-rc.99"])assert.throws(()=>real.candidate(v),/unknown-candidate/,v);
 assert.equal((await load(testReviewedRecord(source.replaceAll("\n","\r\n"),pins))).laterReviewedCandidate(pins.broken).version,"0.1.0-rc.99");
 assert.throws(()=>testReviewedRecord(testReviewedRecord(source,pins),pins),/test-version-is-taken/);
 assert.throws(()=>testReviewedRecord("export {}",pins),/record-shape/);
 assert.throws(()=>testReviewedRecord(source,{...pins,broken:pins.next}),/bad-test-pins/);
});
test("the broken candidate throws both in the source that BB builds and in the built file",async t=>{
 // Only the Linux builder rewrites it; a Windows checkout has CRLF line ends.
 const source=fs.readFileSync(path.join(dir,"..","plugins","suliko-hello","server.ts"),"utf8").replaceAll("\r\n","\n");
 const broken=brokenServerSource(source);
 assert.match(broken,/export default function plugin\(bb: BbPluginApi\) \{\n  if \(Date\.now\(\) > 0\) throw new Error/);
 assert.equal(broken.length-source.length,broken.split("\n").find(l=>l.includes("forced load failure")).length+1);
 assert.throws(()=>brokenServerSource("export default 1"),/entry-not-found/);
 const f=path.join(scratch(t),"server.mjs");fs.writeFileSync(f,BROKEN_SERVER_BUILD);
 assert.throws((await import(pathToFileURL(f))).default,/forced load failure/);
});
test("prepare packs a healthy rc.98 and a throwing rc.99 and puts the stage back",t=>{
 const d=scratch(t),stage=path.join(d,"stage"),plugin=path.join(stage,"suliko-hello"),out=path.join(d,"out");
 fs.mkdirSync(path.join(plugin,"dist"),{recursive:true});
 const files={"package.json":'{"name":"bb-plugin-suliko-hello","version":"0.1.0"}\n',
  "server.ts":"export default function plugin(bb: BbPluginApi) {\n}\n","dist/server.js":"ok\n"};
 for(const [n,text] of Object.entries(files))fs.writeFileSync(path.join(plugin,n),text);
 const old=path.join(d,"rc1");fs.writeFileSync(old,"rc1 bytes");
 const seen={};
 prepare(old,stage,out,(from,file)=>{
  const read=n=>fs.readFileSync(path.join(from,"suliko-hello",n),"utf8");
  seen[path.basename(file)]={version:JSON.parse(read("package.json")).version,throws:read("server.ts").includes("forced load failure"),build:read("dist/server.js")};
 });
 assert.deepEqual(seen,{[ARCHIVES.next]:{version:"0.1.0-rc.98",throws:false,build:"ok\n"},
  [ARCHIVES.broken]:{version:"0.1.0-rc.99",throws:true,build:BROKEN_SERVER_BUILD}});
 assert.equal(fs.readFileSync(path.join(out,ARCHIVES.old),"utf8"),"rc1 bytes");
 for(const [n,text] of Object.entries(files))assert.equal(fs.readFileSync(path.join(plugin,n),"utf8"),text);
 assert.throws(()=>withVersion('{"name":"other"}',"1"),/wrong-plugin/);
});
test("a run is accepted only with the product's own outcome",()=>{
 const output=has=>has.map(h=>h.split("|")[0]).join("\n");
 for(const [name,expect] of Object.entries(EXPECT)){
  const good={status:expect.status,output:output(expect.has)};
  assert.equal(judgeRun(good,expect),null,name);
  assert.equal(judgeRun({...good,status:expect.status?0:1},expect),"exit-status",name);
  for(const h of expect.has)assert.match(judgeRun({...good,output:output(expect.has.filter(x=>x!==h))},expect),/^missing: /,name);
  for(const l of expect.lacks??[])assert.match(judgeRun({...good,output:good.output+l},expect),/^unexpected: /,name);
 }
 // A restore that BB could not confirm, or a failure before the swap, is not a proven rollback.
 assert.match(judgeRun({status:1,output:"D258_STAGE=swapped\nD165_SAFE_PROVISION_CAUSE=new-plugin-not-active\n"+
  "The files of the earlier version are back in place, but Suliko could not confirm that BB runs it."},EXPECT.rolledBack),/^missing: /);
});
test("the outcomes the proof waits for are still the product's own words",()=>{
 const product=fs.readFileSync(path.join(dir,"d165-user-provision.mjs"),"utf8")+fs.readFileSync(path.join(dir,"suliko-setup.ps1"),"utf8");
 const expected=Object.values(EXPECT).flatMap(x=>[...x.has,...(x.lacks??[])]).flatMap(x=>x.split("|"))
  .map(x=>x.replace("D165_SAFE_PROVISION_CAUSE=",""));
 for(const text of [...expected,"D165 candidate digest mismatch","D165_OWNED_CLI_CANDIDATE_LAUNCHER_REMOVED"])
  assert.ok(product.includes(text),text);
});
test("a changed, added or removed user file is reported; only BB's build output is left out",t=>{
 const d=scratch(t);
 fs.mkdirSync(path.join(d,"suliko-hello","dist"),{recursive:true});
 for(const n of ["a","b","suliko-hello/dist/x"])fs.writeFileSync(path.join(d,n),n);
 const before=snapshot(d,isBbBuild);
 fs.writeFileSync(path.join(d,"a"),"changed");fs.rmSync(path.join(d,"b"));fs.writeFileSync(path.join(d,"c"),"new");
 fs.writeFileSync(path.join(d,"suliko-hello","dist","x"),"rebuilt");
 assert.deepEqual(changedEntries(before,snapshot(d,isBbBuild)),["a","b","c"]);
 assert.equal(isBbBuild("suliko-hello/distant"),false);
});
