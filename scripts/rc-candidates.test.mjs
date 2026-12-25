// The candidate record, and the real packer and setup reading it. No BB code, network or release.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {execFileSync,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {buildableCandidate,candidate,laterReviewedCandidate,rcCandidates,validateCandidates} from "./rc-candidates.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(dir,"..");
const RC2="0.1.0-rc.2",C="a".repeat(40),D="b".repeat(64);
const rc1={version:"0.1.0-rc.1",tag:"refs/tags/suliko-hello/v0.1.0-rc.1",status:"reviewed",
 sourceCommit:"1c7470934ab694ce69ac92e70de300d6f6c50743",
 digest:"8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a",bbRange:">=0.49.0 <0.49.1"};
// Every test names the whole state that it means, so the committed status can move on without a test change.
const REVIEW="https://gitlab.com/dol-1-group/suliko-ide/-/issues/1#note_1";
const RESERVED={status:"reserved",tag:null,sourceCommit:null,digest:null,review:null};
const building=(sourceCommit=C)=>({...RESERVED,status:"building",sourceCommit});
const reviewed=(digest=D,over)=>({...building(),status:"reviewed",digest,review:REVIEW,...over});
const withRc2=over=>validateCandidates([rc1,{...candidate(RC2),...RESERVED,...over}]);
test("rc.1 record is byte for byte the published candidate and comes first",()=>{
 assert.deepEqual(rcCandidates()[0],rc1);
});
test("rc.2 without a digest is refused; only its exact reviewed digest is accepted",()=>{
 for(const list of [withRc2(RESERVED),withRc2(building())])
  for(const d of [D,null,undefined,"",rc1.digest])assert.equal(laterReviewedCandidate(d,list),undefined);
 const list=withRc2(reviewed());
 assert.equal(laterReviewedCandidate(D,list).version,RC2);
 for(const d of ["c".repeat(64),D.toUpperCase(),D.slice(1),rc1.digest,null])assert.equal(laterReviewedCandidate(d,list),undefined);
});
test("a status without its pins, or pins without their status, is refused",()=>{
 for(const [status,sourceCommit,digest] of [["reviewed",C,null],["reviewed",null,D],["reviewed",C,"0".repeat(64)],["reviewed",C,D.toUpperCase()],
  ["reviewed","0".repeat(40),D],["building",null,null],["building",C,D],["reserved",C,null],["reserved",null,D],["reserved",null,undefined],
  ["approved",C,D],["toString",C,D]])
  for(const review of [null,REVIEW])
   assert.throws(()=>withRc2({status,sourceCommit,digest,review}),/status-does-not-match-pins/,status+" "+sourceCommit+" "+digest);
 assert.throws(()=>withRc2(reviewed(rc1.digest)),/duplicate-digest/);
 assert.throws(()=>validateCandidates([rc1,rc1]),/duplicate-version/);
 assert.throws(()=>withRc2({tag:rc1.tag}),/malformed-candidate/);
 for(const v of ["0.1.0-rc.3","0.1.0","","__proto__"])assert.throws(()=>candidate(v),/unknown-candidate/,v);
 assert.throws(()=>buildableCandidate(rc1.version),/not-approved-for-building/);
});
test("reviewed needs a reference to the independent review, and only then can a public tag exist",()=>{
 const note="https://gitlab.com/dol-1-group/suliko-ide/-/";
 for(const good of [REVIEW,note+"work_items/36#note_12",note.replace("suliko-ide/","suliko-ide-ci/")+"merge_requests/374#note_9"])
  assert.equal(laterReviewedCandidate(D,withRc2(reviewed(D,{review:good}))).review,good);
 for(const bad of [null,undefined,"","yes","TODO",note+"issues/1",note+"issues/1#note_",note+"issues/0#note_1",REVIEW+"\n",REVIEW+" ",
  REVIEW.replace("https","http"),REVIEW.replace("gitlab.com","gitlab.com.example.org"),REVIEW.replace("dol-1-group","other")])
  assert.throws(()=>withRc2(reviewed(D,{review:bad})),/status-does-not-match-review/,String(bad));
 for(const early of [RESERVED,building()])for(const review of [REVIEW,undefined,""])
  assert.throws(()=>withRc2({...early,review}),/status-does-not-match-review/,early.status+" "+review);
 assert.throws(()=>validateCandidates([{...rc1,review:REVIEW}]),/status-does-not-match-review/,"rc.1 stays as published");
 const tag="refs/tags/suliko-hello/v"+RC2;
 for(const early of [RESERVED,building()])assert.throws(()=>withRc2({...early,tag}),/tag-before-review/,early.status);
 assert.equal(withRc2(reviewed(D,{tag})).at(-1).tag,tag);
 for(const bad of [undefined,"",tag+"0"])assert.throws(()=>withRc2(reviewed(D,{tag:bad})),/malformed-candidate/,String(bad));
});
test("marketplace catalogs name rc.1, never a candidate that is not reviewed",()=>{
 const read=f=>fs.readFileSync(path.join(repo,"marketplace",f),"utf8");
 for(const f of ["rc/marketplace.json","marketplace.beta-preview.json"])
  assert.equal(JSON.parse(read(f)).plugins[0].source.git.range,rc1.version,f);
 for(const f of fs.readdirSync(path.join(repo,"marketplace"),{recursive:true}).filter(f=>f.endsWith(".json")))
  for(const [version] of read(f).matchAll(/0\.1\.0-rc[\w.]*/g)){
   assert.equal(candidate(version).status,"reviewed",f+" "+version);
   assert.ok(candidate(version).tag,"a catalog publishes, so the tag must be public: "+f+" "+version);
  }
});
// A copy of the scripts in which only the rc.2 record can be replaced; the rest is the real code.
function copy(t){
 const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"rc-candidates-"))),scripts=path.join(tmp,"repo","scripts");
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 fs.cpSync(dir,scripts,{recursive:true});
 const pristine=fs.readFileSync(path.join(dir,"rc-candidates.mjs"),"utf8"),line=/ \{version:"0\.1\.0-rc\.2"[\s\S]*?\},\n/;
 assert.match(pristine,line);
 return {tmp,scripts,record:over=>fs.writeFileSync(path.join(scripts,"rc-candidates.mjs"),
  pristine.replace(line," "+JSON.stringify({...candidate(RC2),...RESERVED,...over})+",\n"))};
}
const manifest=(version,bb)=>JSON.stringify({name:"bb-plugin-suliko-hello",version,
 engines:{bb,bbPluginSdk:">=0.6.132 <0.6.133"},devDependencies:{"@get-bb/plugin-sdk":"0.6.132"}});
const skip=process.platform!=="linux";
test("packer: rc.1 by default; rc.2 only from its recorded, unmodified commit",{skip},t=>{
 const f=copy(t),source=path.join(f.tmp,"source"),hello=path.join(source,"plugins","suliko-hello");
 fs.mkdirSync(path.join(hello,"dist"),{recursive:true});
 for(let i=0;i<8;i++)fs.writeFileSync(path.join(hello,"f"+i),"x");
 for(const n of ["server.js","app.js","app.css","app.meta.json"])fs.writeFileSync(path.join(hello,"dist",n),"x");
 fs.writeFileSync(path.join(source,".gitignore"),"dist\n");
 const git=(...a)=>execFileSync("git",["-c","user.name=t","-c","user.email=t@example.invalid","-c","commit.gpgsign=false",...a],
  {cwd:source,encoding:"utf8"}).trim();
 const commit=bb=>{fs.writeFileSync(path.join(hello,"package.json"),manifest("0.1.0",bb));git("add",".");git("commit","-qm","x");return git("rev-parse","HEAD")};
 let n=0;
 const pack=(...mode)=>{
  const stage=path.join(f.tmp,"stage"+n++);
  const r=spawnSync(process.execPath,[path.join(f.scripts,"d166-package-candidate.mjs"),source,stage,...mode],
   {encoding:"utf8",env:{...process.env,CI:"true",GITHUB_ACTIONS:"true",GITHUB_REPOSITORY:"dol-1/suliko-ide-ci",RUNNER_TEMP:f.tmp}});
  if(r.status===0)return JSON.parse(fs.readFileSync(path.join(stage,"suliko-hello","package.json"),"utf8")).version;
  assert.equal(fs.existsSync(stage),false);return r.stderr;
 };
 const rc2="--candidate="+RC2;
 git("init","-q");commit(rc1.bbRange);
 assert.equal(pack(),"0.1.0-rc.1");
 const head=commit(candidate(RC2).bbRange);
 assert.match(pack(),/unreviewed source or BB SDK pin/);
 // As committed: no build of a source that the record does not name, whatever its status is by now.
 assert.match(pack(rc2),candidate(RC2).status==="reserved"?/not-approved-for-building/:/not the recorded candidate source/);
 f.record(RESERVED);
 assert.match(pack(rc2),/not-approved-for-building/,"reserved");
 assert.match(pack("--candidate=0.1.0-rc.3"),/unknown-candidate/);
 for(const mode of ["--candidate","--candidate=","--rc2"])assert.match(pack(mode),/unknown mode/,mode);
 f.record(building());
 assert.match(pack(rc2),/not the recorded candidate source/);
 f.record(building(head));
 assert.equal(pack(rc2),RC2);
 fs.writeFileSync(path.join(hello,"f0"),"changed");
 assert.match(pack(rc2),/not the recorded candidate source/);
});
function setup(t){
 const f=copy(t),provision=path.join(f.scripts,"d165-user-provision.mjs"),pins=path.join(f.tmp,"repo","marketplace","rc");
 // Changes to the copy: the Node pin and root refusal of the test host, and an npm lock that is
 // refused, so an accepted candidate stops right after the manifest check and before npm.
 let text=fs.readFileSync(provision,"utf8");
 for(const [from,to] of [['process.versions.node!=="22.19.0"',"false"],["process.getuid()===0","false"]]){
  assert.ok(text.includes(from));text=text.replace(from,to);
 }
 fs.writeFileSync(provision,text);
 fs.appendFileSync(path.join(f.scripts,"d197-bb-cli-lock","package-lock.json"),"\n");
 const sub=path.join(f.tmp,"home",".local","share","suliko-ide"),root=path.join(sub,"UserSetup");
 fs.mkdirSync(sub,{recursive:true});fs.mkdirSync(pins,{recursive:true});
 fs.writeFileSync(path.join(sub,"bb-x86_64.AppImage"),"stand-in, never executed");
 const archive=(name,version,bb)=>{
  const at=path.join(f.tmp,name),src=path.join(at,"suliko-hello");fs.mkdirSync(src,{recursive:true});
  fs.writeFileSync(path.join(src,"package.json"),manifest(version,bb));
  for(let i=0;i<10;i++)fs.writeFileSync(path.join(src,"f"+i),name);
  assert.equal(spawnSync("tar",["-czf","c.tar.gz","suliko-hello"],{cwd:at}).status,0);
  const file=path.join(at,"c.tar.gz");
  return {file,sha:crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex")};
 };
 const range2=candidate(RC2).bbRange;
 const one=archive("one",rc1.version,rc1.bbRange),two=archive("two",RC2,range2),mixed=archive("mixed",rc1.version,rc1.bbRange),
  oneAs2=archive("one-as-2",RC2,range2);
 const pin=(sha,commit=rc1.sourceCommit)=>{fs.writeFileSync(path.join(pins,"EXPECTED_SHA"),commit+"\n");
  fs.writeFileSync(path.join(pins,"EXPECTED_SHA.candidate"),"sha256="+sha+"\n")};
 // Verified stage reached, and whether the manifest was accepted too.
 const run=(args,node=[])=>spawnSync(process.execPath,[...node,provision,...args],
  {encoding:"utf8",timeout:60000,env:{...process.env,HOME:path.join(f.tmp,"home")}});
 const install=(a,sha=a.sha,node=[])=>{
  const r=run(["--install","--plugin-sha",sha,"--candidate-file",a.file],node);
  assert.equal(r.status,1,r.stdout);
  const cause=/^D165_SAFE_PROVISION_CAUSE=(\S+)/m.exec(r.stderr)[1];
  if(!r.stdout.includes("D165_STAGE=candidate-sha-verified")){assert.equal(fs.existsSync(root),false);return "refused: "+cause}
  fs.rmSync(root,{recursive:true,force:true});
  return ["unreviewed-npm-lock-source","pinned-npm-not-found"].includes(cause)?"accepted":cause;
 };
 return {f,one,two,mixed,oneAs2,pin,run,install,archive};
}
// What setup prints when a digest matches no pin (unchanged from before rc.2).
const unpinned="refused: unclassified";
test("setup: rc.2 refused without its reviewed digest, a wrong digest refused, rc.1 unchanged",{skip},t=>{
 const {f,one,two,mixed,oneAs2,pin,install}=setup(t);
 pin(one.sha);
 assert.equal(install(one),"accepted");
 assert.equal(install(two),unpinned,"as committed: this archive is not a reviewed one");
 f.record(RESERVED);
 assert.equal(install(two),unpinned,"reserved");
 f.record(building());
 assert.equal(install(two),unpinned,"building");
 f.record(reviewed());
 assert.equal(install(two),unpinned,"another digest is the reviewed one");
 assert.equal(install(two,D),"refused: candidate-digest-mismatch","claimed digest is not the archive's");
 f.record(reviewed(two.sha,{review:null}));
 assert.equal(install(two),"refused: candidate-source-not-reviewed","its digest, but no independent review");
 f.record(reviewed(two.sha));
 assert.equal(install(two),"accepted");
 assert.equal(install(one),"accepted","rc.1 stays accepted beside rc.2");
 f.record(reviewed(mixed.sha));
 assert.equal(install(mixed),"unreviewed-candidate-manifest","rc.2 digest with an rc.1 manifest");
 pin(oneAs2.sha);
 assert.equal(install(oneAs2),"unreviewed-candidate-manifest","rc.1 pin with an rc.2 manifest");
 f.record(reviewed(two.sha));
 pin("UNSET");assert.equal(install(two),unpinned,"damaged rc.1 pin");
 pin(one.sha,"broken");assert.equal(install(two),unpinned,"damaged rc.1 commit pin");
});
test("setup: an archive swapped after its check is refused before extraction",{skip},t=>{
 const {f,one,pin,install,archive}=setup(t),other=archive("swapped",rc1.version,rc1.bbRange),hook=path.join(f.tmp,"swap.cjs");
 pin(one.sha);
 // Setup opens the archive once to check it and once to stage it; the swap happens in between.
 fs.writeFileSync(hook,`const fs=require("node:fs"),open=fs.openSync;let n=0;
fs.openSync=(p,...a)=>{if(p===${JSON.stringify(one.file)}&&++n===2)fs.copyFileSync(${JSON.stringify(other.file)},p);return open(p,...a)};`);
 assert.equal(install(one,one.sha,["--require",hook]),"staged-candidate-digest-mismatch");
});
test("setup: a damaged record refuses every install with the normal message, and uninstall still works",{skip},t=>{
 const {f,one,two,pin,run,install}=setup(t);
 pin(one.sha);
 for(const over of [reviewed(null),reviewed(two.sha,{tag:"refs/tags/other"}),reviewed(two.sha,{review:"none"}),{status:"approved"},{version:null}]){
  f.record(over);
  for(const a of [one,two])assert.equal(install(a),"refused: candidate-source-not-reviewed",JSON.stringify(over));
  for(const mode of ["--check-uninstall","--uninstall"]){
   const r=run([mode]);
   assert.equal(r.status,0,r.stderr);assert.equal(r.stderr,"");assert.match(r.stdout,/^D165_NO_MANAGED_PROVISION_TO_REMOVE/);
  }
 }
});
