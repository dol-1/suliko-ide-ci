// rc.2 between its record (rc-candidates.mjs) and CI: what may be built, from which checkout, whether
// the record moved one allowed step at a time, and which exact bytes the D-165 gate may install.
// It approves nothing: a person writes each status, in a reviewed MR. No release, tag or signature.
//
// node scripts/rc2-candidate.mjs --transitions     every change of the record on main and in this commit
// node scripts/rc2-candidate.mjs --plan            state=, commit= and build= for the workflow
// node scripts/rc2-candidate.mjs --state           reserved, building or reviewed
// node scripts/rc2-candidate.mjs --source DIR      DIR is the recorded commit, unmodified
// node scripts/rc2-candidate.mjs --archive FILE    FILE is rc.2, and the reviewed one once there is one
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {execFileSync} from "node:child_process";
import {isDeepStrictEqual} from "node:util";
import {fileURLToPath,pathToFileURL} from "node:url";
import {buildableCandidate,candidate,rcCandidates,RC1_VERSION} from "./rc-candidates.mjs";
export const RC2_VERSION="0.1.0-rc.2";
export const archiveName=version=>"suliko-hello-v"+version+".tar.gz";
const RECORD="scripts/rc-candidates.mjs",MAIN="refs/remotes/origin/main";
const fail=reason=>{throw new Error("RC2_FAIL_CLOSED: "+reason)};
const gitIn=cwd=>(...args)=>execFileSync("git",args,{cwd,encoding:"utf8",timeout:60000,maxBuffer:16e6,stdio:["ignore","pipe","pipe"]});

// One step of the whole record, from the list before to the list after.
const order=["reserved","building","reviewed"];
export function assertStep(before,after){
 for(const [i,old] of before.entries()){
  const now=after[i],same=(...keys)=>keys.every(k=>old[k]===now[k]);
  if(now?.version!==old.version)fail("candidate-removed-or-reordered "+old.version);
  if(old.version===RC1_VERSION&&!isDeepStrictEqual(now,old))fail("rc1-record-changed");
  const step=order.indexOf(now.status)-order.indexOf(old.status);
  if(step<0)fail("status-went-back "+old.version);
  if(step>1)fail("status-skipped "+old.version);
  // The digest and its review belong to the commit that was built. Only while a candidate is still
  // building may its commit be replaced: until then nobody has accepted any of its bytes.
  if(old.status==="building"&&step===1&&!same("sourceCommit","bbRange"))fail("reviewed-another-source "+old.version);
  if(old.status==="reviewed"&&!same("sourceCommit","digest","review","bbRange"))fail("reviewed-record-changed "+old.version);
  // Review and publication are two decisions, so they are two steps.
  if(now.tag&&step===1)fail("tag-in-the-review-step "+old.version);
  if(old.tag&&old.status==="reviewed"&&now.tag!==old.tag)fail("public-tag-changed "+old.version);
 }
 for(const c of after.slice(before.length))if(c.status!=="reserved")fail("new-candidate-is-not-reserved "+c.version);
}
// The record as each commit of main left it (first parents: one entry for one merge), then as HEAD has it.
export async function checkTransitions(repo,main=MAIN){
 const git=gitIn(repo);
 // A shallow history would silently hide the earlier records.
 if(git("rev-parse","--is-shallow-repository").trim()!=="false")fail("history-is-shallow");
 const base=git("merge-base",main,"HEAD").trim(),head=git("rev-parse","HEAD").trim();
 const commits=git("log","--first-parent","--reverse","--format=%H",base,"--",RECORD).split("\n").filter(Boolean);
 if(!commits.length)fail("no-record-on-main");
 let before;
 for(const commit of new Set([...commits,head])){
  // Each version is read by its own code, so an older format stays readable.
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"rc2-record-"));
  try{
   for(const file of [RECORD,"scripts/d215-rc-pin.mjs"])fs.writeFileSync(path.join(dir,path.basename(file)),git("show",commit+":"+file));
   const list=(await import(pathToFileURL(path.join(dir,path.basename(RECORD))))).rcCandidates();
   if(before)assertStep(before,list);
   before=list;
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
 }
 // The two builds and the installing gate exist for rc.2 only; a later candidate needs its own first.
 for(const x of before)if(![RC1_VERSION,RC2_VERSION].includes(x.version)&&x.status!=="reserved")fail("no-build-gate-for "+x.version);
 // Built bytes must come from code that is in main, not from a branch that can disappear.
 const c=before.find(x=>x.version===RC2_VERSION)??fail("rc2-not-recorded");
 if(c.sourceCommit!==null){
  try{git("merge-base","--is-ancestor",c.sourceCommit,main)}catch{fail("source-commit-is-not-on-main")}
 }
 return {changes:commits.length,state:c.status};
}
// manual: someone started this very workflow to get a build. pilotOnly: a build only for the pilot bundle.
export function plan({list=rcCandidates(),manual=false,selected=RC2_VERSION}={}){
 const c=candidate(RC2_VERSION,list);
 if(manual&&c.status==="reserved")fail("nothing-to-build-the-record-names-no-commit");
 return {state:c.status,commit:c.sourceCommit??"",build:c.status!=="reserved"&&selected===RC2_VERSION};
}
export function verifySource(source,list=rcCandidates()){
 const c=buildableCandidate(RC2_VERSION,list),git=gitIn(source);
 // A missing nested checkout would otherwise resolve to the surrounding repository.
 if(git("rev-parse","--show-toplevel").trim()!==fs.realpathSync(source))fail("not-a-separate-checkout");
 if(git("rev-parse","HEAD").trim()!==c.sourceCommit)fail("checkout-is-not-the-recorded-commit");
 if(git("status","--porcelain","--ignored","--untracked-files=all")!=="")fail("checkout-is-modified");
 return c.sourceCommit;
}
export function verifyArchive(file,list=rcCandidates()){
 const c=buildableCandidate(RC2_VERSION,list);
 if(path.basename(file)!==archiveName(c.version))fail("not-the-rc2-archive");
 // Read once: the hashed bytes are the bytes whose manifest is checked.
 const bytes=fs.readFileSync(file),digest=crypto.createHash("sha256").update(bytes).digest("hex");
 const m=JSON.parse(execFileSync("tar",["-xzOf","-","suliko-hello/package.json"],{input:bytes,encoding:"utf8",timeout:30000}));
 if(m.name!=="bb-plugin-suliko-hello"||m.version!==c.version||m.engines?.bb!==c.bbRange)fail("other-manifest");
 if(c.status==="reviewed"&&digest!==c.digest)fail("not-the-reviewed-digest");
 return {digest,state:c.status,commit:c.sourceCommit};
}
// For the gate that really installs a candidate: only a reviewed one, and rc.1 also by its own pin file.
export function installable(version,rc1PinFile,list=rcCandidates()){
 const c=candidate(version,list);
 if(c.status!=="reviewed")fail("candidate-not-reviewed");
 if(c.version===RC1_VERSION&&/^sha256=([a-f0-9]{64})$/m.exec(rc1PinFile)?.[1]!==c.digest)fail("rc1-pin-file-differs");
 return {version:c.version,digest:c.digest,file:archiveName(c.version)};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [mode,target]=process.argv.slice(2),e=process.env,repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
 if(process.argv.length!==(["--source","--archive"].includes(mode)?4:3))fail("usage");
 if(mode==="--transitions"){
  const {changes,state}=await checkTransitions(repo);
  console.log("RC2_RECORD_STEPS=PASS main-changes="+changes+" state="+state);
 }else if(mode==="--plan"){
  // A called workflow sees the event and workflow of its caller.
  const manual=e.GITHUB_EVENT_NAME==="workflow_dispatch"&&/\/rc2-candidate\.yml@/.test(e.GITHUB_WORKFLOW_REF??"");
  const selected=e.PILOT_ONLY==="true"?(await import("./pilot-bundle.mjs")).CANDIDATE:RC2_VERSION;
  for(const [k,v] of Object.entries(plan({manual,selected})))console.log(k+"="+v);
 }else if(mode==="--state")console.log(candidate(RC2_VERSION).status);
 else if(mode==="--source")console.log("RC2_SOURCE_VERIFIED="+verifySource(target));
 else if(mode==="--archive"){
  const {digest,state,commit}=verifyArchive(target);
  console.log("rc.2 SHA-256 "+digest+", built from "+commit+". "+(state==="reviewed"?"Equal to the reviewed digest.":
   "NOT REVIEWED: setup refuses it until an independent review of this digest is recorded.")+" Unsigned, not a tag or a release.");
 }else fail("usage");
}
