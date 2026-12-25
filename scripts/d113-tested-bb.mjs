// D113: the BB versions that Suliko tested, and what Suliko Hello declares.
// The only place a person edits is "tested" in config/bb-compat/recorded-newer-bb.json: first the
// BB that setup installs, last the newest one, whose built-in plugins that file also records.
// Hello's own files are written from it, because the published package has to stand alone.
// Whether Hello really runs on these versions is proven by d112-bb-upgrade-measure.mjs, not here.
// Usage: node d113-tested-bb.mjs --check | --write   (steps: docs/ops/BB-TESTED-VERSIONS.md)
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const fail=reason=>{throw new Error("D113_FAIL_CLOSED: "+reason)};
// What readTested reads here, as one literal list: the pilot bundle takes these files for the doctor.
export const REPOSITORY_READS=["config/bb-compat/recorded-newer-bb.json","scripts/d197-bb-cli-lock/package.json"];
const read=(root,file)=>fs.readFileSync(path.join(root,file),"utf8");
const newer=(a,b)=>{
 const [x,y]=[a,b].map(v=>v.split(".").map(Number)),i=x.findIndex((n,k)=>n!==y[k]);
 return i>=0&&x[i]>y[i];
};
// Exact releases only: a range such as ">=0.49.0" would admit versions that nobody tested.
export function testedVersions(record,pinned){
 const list=record?.tested;
 if(!Array.isArray(list)||!list.length)fail("no-tested-versions");
 for(const [i,v] of list.entries()){
  if(typeof v!=="string"||!/^(0|[1-9]\d{0,3})(\.(0|[1-9]\d{0,3})){2}$/.test(v))fail("not-an-exact-version");
  if(i&&!newer(v,list[i-1]))fail("versions-not-ascending");
 }
 if(list[0]!==pinned)fail("first-version-is-not-the-one-setup-installs");
 return list;
}
export function readTested(root=repo){
 const [record,lock]=REPOSITORY_READS.map(file=>JSON.parse(read(root,file)));
 return testedVersions(record,lock.dependencies["bb-app"]);
}
// The built-in plugins of the newest tested BB: each one was reviewed, whether it stays on or not.
export const reviewedBuiltins=(root=repo)=>Object.keys(JSON.parse(read(root,REPOSITORY_READS[0])).builtins);
export const testedRange=(root=repo)=>readTested(root).join(" || ");
// The two lines of Hello that name BB versions. Each must exist exactly once.
const places=[
 ["plugins/suliko-hello/package.json",/^( {4}"bb": ").*(",)$/gm,list=>list.join(" || ")],
 ["plugins/suliko-hello/version-compat.ts",/^(export const TESTED_BB_VERSIONS: readonly string\[\] = \[).*(\];)$/gm,list=>list.map(v=>JSON.stringify(v)).join(", ")],
];
export function helloFiles(root=repo){
 const list=readTested(root);
 return places.map(([file,line,text])=>{
  const now=read(root,file);
  if([...now.matchAll(line)].length!==1)fail("version-line-not-found-once: "+file);
  return {file,now,want:now.replace(line,(_,a,b)=>a+text(list)+b)};
 });
}
export function check(root=repo){
 for(const {file,now,want} of helloFiles(root))
  if(now!==want)fail(file+" does not declare the tested BB versions; run: node scripts/d113-tested-bb.mjs --write");
 return testedRange(root);
}
export function write(root=repo){
 for(const {file,now,want} of helloFiles(root))if(now!==want)fs.writeFileSync(path.join(root,file),want);
 return check(root);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const run={"--check":check,"--write":write}[process.argv[2]];
 if(!run||process.argv.length!==3)fail("usage: --check | --write");
 console.log("D113_HELLO_DECLARES_TESTED_BB="+run());
}
