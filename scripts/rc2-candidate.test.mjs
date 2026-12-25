// rc.2: the steps of its record, what CI may build, and which bytes the D-165 gate may install.
// No BB, network or release. Every state is written out here, so the tests hold in each of them.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {execFileSync,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {candidate,rcCandidates,validateCandidates} from "./rc-candidates.mjs";
import {archiveName,assertStep,checkTransitions,installable,plan,RC2_VERSION,verifyArchive,verifySource} from "./rc2-candidate.mjs";
import {matchBranch,matchPath,readPushTrigger} from "./d217-affected-workflows.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(dir,"..");
const C="a".repeat(40),C2="c".repeat(40),D="b".repeat(64),REVIEW="https://gitlab.com/dol-1-group/suliko-ide/-/issues/1#note_1";
const TAG="refs/tags/suliko-hello/v"+RC2_VERSION,rc1=rcCandidates()[0];
const reserved={version:RC2_VERSION,tag:null,status:"reserved",sourceCommit:null,digest:null,review:null,bbRange:"0.49.0 || 0.52.0"};
const building={...reserved,status:"building",sourceCommit:C},reviewed={...building,status:"reviewed",digest:D,review:REVIEW};
const list=(...later)=>validateCandidates([rc1,...later]);
const scratch=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"rc2 test ")));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const gitIn=cwd=>(...a)=>execFileSync("git",["-c","user.name=t","-c","user.email=t@example.invalid","-c","commit.gpgsign=false","-c","core.autocrlf=false",...a],
 {cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();

test("the record goes reserved, building, reviewed, published: one step at a time and never back",()=>{
 const published={...reviewed,tag:TAG},rc3={...reserved,version:"0.1.0-rc.3"};
 for(const [from,to] of [[reserved,reserved],[reserved,building],[building,building],[building,{...building,sourceCommit:C2}],[building,reviewed],
  [reviewed,reviewed],[reviewed,published],[published,published]])
  assertStep(list(from),list(to));
 assertStep(list(reviewed),list(reviewed,rc3));
 for(const [from,to,why] of [[reserved,reviewed,/status-skipped/],[reserved,published,/status-skipped/],[building,reserved,/status-went-back/],
  [reviewed,building,/status-went-back/],[reviewed,reserved,/status-went-back/],[published,reserved,/status-went-back/],
  [building,{...reviewed,sourceCommit:C2},/reviewed-another-source/],[building,{...reviewed,bbRange:"0.49.0"},/reviewed-another-source/],
  [building,published,/tag-in-the-review-step/],[reviewed,{...reviewed,digest:"d".repeat(64)},/reviewed-record-changed/],
  [reviewed,{...reviewed,sourceCommit:C2},/reviewed-record-changed/],[reviewed,{...reviewed,review:REVIEW+"2"},/reviewed-record-changed/],
  [reviewed,{...reviewed,bbRange:"0.49.0"},/reviewed-record-changed/],[published,reviewed,/public-tag-changed/]])
  assert.throws(()=>assertStep(list(from),list(to)),why,from.status+" to "+to.status);
 assert.throws(()=>assertStep(list(reserved),list()),/candidate-removed-or-reordered/);
 assert.throws(()=>assertStep(list(reserved),list(rc3,reserved)),/candidate-removed-or-reordered/);
 for(const early of [{...building,version:rc3.version},{...reviewed,version:rc3.version}])
  assert.throws(()=>assertStep(list(reserved),list(reserved,early)),/new-candidate-is-not-reserved/);
 assert.throws(()=>assertStep(list(reserved),validateCandidates([{...rc1,digest:D},reserved])),/rc1-record-changed/);
});

// A repository whose main got the record in merges, as the real one does. The rest of the record is the real code.
function history(t){
 const root=path.join(scratch(t),"repo"),git=gitIn(root),text=fs.readFileSync(path.join(dir,"rc-candidates.mjs"),"utf8").replaceAll("\r\n","\n");
 fs.mkdirSync(path.join(root,"scripts"),{recursive:true});git("init","-q","-b","main");
 fs.copyFileSync(path.join(dir,"d215-rc-pin.mjs"),path.join(root,"scripts/d215-rc-pin.mjs"));
 const line=/ \{version:"0\.1\.0-rc\.2"[\s\S]*?\},\n/;assert.match(text,line);
 let n=0;
 const commit=(record,change=s=>s)=>{
  if(record)fs.writeFileSync(path.join(root,"scripts/rc-candidates.mjs"),change(text.replace(line,()=>" "+JSON.stringify(record)+",\n")));
  else fs.writeFileSync(path.join(root,"other"),String(n++));
  git("add","-A");git("commit","-qm","x");return git("rev-parse","HEAD");
 };
 const branch=()=>git("checkout","-q","-B","fix/x"),merge=()=>{git("checkout","-q","main");git("merge","-q","--no-ff","-m","m","fix/x");git("update-ref","refs/remotes/origin/main","main")};
 return {root,git,commit,branch,merge,check:()=>checkTransitions(root)};
}
test("every step is compared with main: a branch may be one step ahead, and main's own past counts",async t=>{
 const h=history(t);
 h.commit(null);h.branch();h.commit(reserved);h.merge();
 const source=h.commit(null);h.git("update-ref","refs/remotes/origin/main","main");
 assert.deepEqual(await h.check(),{changes:1,state:"reserved"});
 const at={...building,sourceCommit:source},done={...reviewed,sourceCommit:source};
 h.branch();h.commit(done);
 await assert.rejects(h.check(),/status-skipped 0\.1\.0-rc\.2/);
 // Two commits on one branch are still one step for main, also after the merge.
 h.git("checkout","-q","main");h.branch();h.commit(at);assert.deepEqual(await h.check(),{changes:1,state:"building"});
 h.commit(done);await assert.rejects(h.check(),/status-skipped/);
 h.merge();await assert.rejects(h.check(),/status-skipped/);
});
test("the whole way through two merges is accepted; a step back on main stays visible",async t=>{
 const h=history(t);
 h.commit(reserved);h.git("update-ref","refs/remotes/origin/main","main");
 const source=h.git("rev-parse","HEAD"),at={...building,sourceCommit:source},done={...reviewed,sourceCommit:source};
 h.branch();h.commit(at);h.merge();assert.deepEqual(await h.check(),{changes:2,state:"building"});
 h.branch();h.commit(done);assert.deepEqual(await h.check(),{changes:2,state:"reviewed"});
 h.merge();assert.deepEqual(await h.check(),{changes:3,state:"reviewed"});
 h.commit(null);assert.deepEqual(await h.check(),{changes:3,state:"reviewed"});
 h.branch();h.commit(at);await assert.rejects(h.check(),/status-went-back/);
 h.merge();h.branch();h.commit(done);h.merge();await assert.rejects(h.check(),/status-went-back/);
});
test("a candidate after rc.2 may be named, but not built before it has a gate of its own",async t=>{
 const h=history(t),rc3=c=>s=>s.replace(/(\{"version":"0\.1\.0-rc\.2".*\},\n)/,x=>x+" "+JSON.stringify({...c,version:"0.1.0-rc.3"})+",\n");
 h.commit(reserved,rc3(reserved));h.git("update-ref","refs/remotes/origin/main","main");
 const source=h.git("rev-parse","HEAD");
 assert.deepEqual(await h.check(),{changes:1,state:"reserved"});
 h.branch();h.commit(reserved,rc3({...building,sourceCommit:source}));
 await assert.rejects(h.check(),/no-build-gate-for 0\.1\.0-rc\.3/);
});
test("a source commit outside main, a hidden history, or no record on main is refused",async t=>{
 const h=history(t);
 h.commit(null);h.git("update-ref","refs/remotes/origin/main","main");h.branch();h.commit(reserved);
 await assert.rejects(h.check(),/no-record-on-main/);
 h.merge();h.branch();
 const own=h.commit(null);h.commit({...building,sourceCommit:own});
 await assert.rejects(h.check(),/source-commit-is-not-on-main/);
 h.commit({...building,sourceCommit:C});await assert.rejects(h.check(),/source-commit-is-not-on-main/);
 const shallow=path.join(path.dirname(h.root),"shallow");
 execFileSync("git",["clone","-q","--depth=1","file://"+h.root,shallow],{stdio:"ignore"});
 await assert.rejects(checkTransitions(shallow,"HEAD"),/history-is-shallow/);
});

test("nothing is built while reserved; a manual run then fails instead of passing without a build",()=>{
 assert.deepEqual(plan({list:list(reserved)}),{state:"reserved",commit:"",build:false});
 assert.throws(()=>plan({list:list(reserved),manual:true}),/nothing-to-build/);
 for(const c of [building,reviewed]){
  assert.deepEqual(plan({list:list(c),manual:true}),{state:c.status,commit:C,build:true});
  assert.equal(plan({list:list(c),selected:"0.1.0-rc.1"}).build,false,"the pilot bundle holds rc.1");
 }
 const cli=(mode,env={})=>spawnSync(process.execPath,[path.join(dir,"rc2-candidate.mjs"),...mode],{encoding:"utf8",env:{...process.env,GITHUB_EVENT_NAME:"push",PILOT_ONLY:"",...env}});
 const now=candidate(RC2_VERSION),out=cli(["--plan"]).stdout;
 assert.equal(out,"state="+now.status+"\ncommit="+(now.sourceCommit??"")+"\nbuild="+(now.status!=="reserved")+"\n");
 assert.equal(cli(["--state"]).stdout,now.status+"\n");
 const by=file=>cli(["--plan"],{GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_WORKFLOW_REF:"dol-1/suliko-ide-ci/.github/workflows/"+file+"@refs/heads/main"}).status;
 assert.equal(by("rc2-candidate.yml"),now.status==="reserved"?1:0);
 assert.equal(by("d165-e1-one-command-3os.yml"),0,"a manual run of a caller did not ask for rc.2");
 const pilot=/^export const CANDIDATE="([^"]+)";$/m.exec(fs.readFileSync(path.join(dir,"pilot-bundle.mjs"),"utf8"))[1];
 assert.match(cli(["--plan"],{PILOT_ONLY:"true"}).stdout,new RegExp("\nbuild="+(now.status!=="reserved"&&pilot===RC2_VERSION)+"\n$"));
 for(const bad of [[],["--plan","x"],["--archive"],["--other"]])assert.equal(cli(bad).status,1,bad.join(" "));
});
test("the source is a separate, unmodified checkout of exactly the recorded commit",t=>{
 const root=path.join(scratch(t),"source"),git=gitIn(root);
 fs.mkdirSync(path.join(root,"nested"),{recursive:true});git("init","-q");fs.writeFileSync(path.join(root,"nested","g"),"1");
 fs.writeFileSync(path.join(root,"f"),"1");fs.writeFileSync(path.join(root,".gitignore"),"dist\n");git("add","-A");git("commit","-qm","x");
 const head=git("rev-parse","HEAD"),at=list({...building,sourceCommit:head});
 assert.equal(verifySource(root,at),head);
 assert.throws(()=>verifySource(root,list(reserved)),/not-approved-for-building/);
 assert.throws(()=>verifySource(root,list(building)),/checkout-is-not-the-recorded-commit/);
 assert.throws(()=>verifySource(path.join(root,"nested"),at),/not-a-separate-checkout/);
 for(const [file,bytes] of [["f","2"],["extra","x"],["dist","ignored"]]){
  fs.writeFileSync(path.join(root,file),bytes);assert.throws(()=>verifySource(root,at),/checkout-is-modified/,file);
  git("checkout","-q","--",".");git("clean","-qfdx");
 }
 assert.equal(verifySource(root,at),head);
});
test("an archive must be rc.2, and after the review exactly the reviewed one",t=>{
 const at=scratch(t);
 const pack=(over={},name=archiveName(RC2_VERSION))=>{
  const src=path.join(at,"suliko-hello");fs.mkdirSync(src,{recursive:true});
  fs.writeFileSync(path.join(src,"package.json"),JSON.stringify({name:"bb-plugin-suliko-hello",version:RC2_VERSION,engines:{bb:reserved.bbRange},...over}));
  execFileSync("tar",["-czf",name,"suliko-hello"],{cwd:at});return path.join(at,name);
 };
 const file=pack(),digest=crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
 assert.deepEqual(verifyArchive(file,list(building)),{digest,state:"building",commit:C});
 assert.deepEqual(verifyArchive(file,list({...reviewed,digest})),{digest,state:"reviewed",commit:C});
 assert.throws(()=>verifyArchive(file,list(reviewed)),/not-the-reviewed-digest/);
 assert.throws(()=>verifyArchive(file,list(reserved)),/not-approved-for-building/);
 assert.throws(()=>verifyArchive(pack({},"other.tar.gz"),list(building)),/not-the-rc2-archive/);
 for(const over of [{version:"0.1.0"},{engines:{bb:"0.49.0"}},{name:"other"}])assert.throws(()=>verifyArchive(pack(over),list(building)),/other-manifest/,JSON.stringify(over));
});
test("the install gate takes the digest from the record, and only of a reviewed candidate",()=>{
 const pin="sha256="+rc1.digest+"\nstatus=x\n";
 assert.deepEqual(installable("0.1.0-rc.1",pin,list(reserved)),{version:"0.1.0-rc.1",digest:rc1.digest,file:"suliko-hello-v0.1.0-rc.1.tar.gz"});
 for(const bad of ["","sha256="+D+"\n"])assert.throws(()=>installable("0.1.0-rc.1",bad,list(reviewed)),/rc1-pin-file-differs/);
 assert.deepEqual(installable(RC2_VERSION,pin,list(reviewed)),{version:RC2_VERSION,digest:D,file:"suliko-hello-v0.1.0-rc.2.tar.gz"});
 for(const c of [reserved,building])assert.throws(()=>installable(RC2_VERSION,pin,list(c)),/candidate-not-reviewed/,c.status);
 for(const v of ["","0.1.0-rc.3"])assert.throws(()=>installable(v,pin,list(reviewed)),/unknown-candidate/,v);
});

// Workflow contracts, each with changes that must be noticed.
const flow=n=>fs.readFileSync(path.join(repo,".github/workflows",n),"utf8").replaceAll("\r\n","\n");
const job=(s,name)=>(s.split("\n  "+name+":\n")[1]??"").split(/^ {0,2}[\w#-]/m)[0];
function noticed(check,text,changes){
 check(text);
 for(const [from,to] of changes){assert.ok(text.includes(from),from);assert.throws(()=>check(text.replace(from,()=>to)),undefined,from+" => "+to)}
}
test("the rc.2 workflow builds the recorded commit twice, compares the bytes, and cannot sign, tag or publish",()=>{
 const check=s=>{
  const builds=job(s,"builds"),verify=job(s,"verify"),record=job(s,"record");
  assert.match(s,/^permissions:\n  contents: read\njobs:/m);
  assert.doesNotMatch(s,/: write|write-all|secrets\.|actions\/attest|gh (?:release|api|attestation)|git (?:tag|push)|continue-on-error|\|\| true|set \+e/);
  for(const m of s.matchAll(/uses: (\S+)/g))assert.match(m[1],/@[a-f0-9]{40}$/);
  for(const m of s.matchAll(/runs-on: (.*)/g))assert.equal(m[1],"ubuntu-24.04");
  assert.equal(s.split("actions/checkout@").length,s.split("persist-credentials: false").length);
  assert.ok(record.includes("          fetch-depth: 0\n")&&record.indexOf("--transitions")>0&&record.indexOf("--plan")>record.indexOf("--transitions"));
  assert.ok(builds.includes("        build: [a, b]\n")&&builds.includes("          ref: ${{ needs.record.outputs.commit }}\n          path: rc2-source\n"));
  const order=['--source "$GITHUB_WORKSPACE/rc2-source"','cd rc2-source/plugins/suliko-hello','pnpm install --frozen-lockfile --ignore-scripts','pnpm run typecheck','pnpm test','pnpm run build',
   'd166-package-candidate.mjs "$GITHUB_WORKSPACE/rc2-source" "$stage" --candidate='+RC2_VERSION+"\n",'--archive "$out/'].map(x=>builds.indexOf(x));
  assert.ok(order.every((x,i)=>x>0&&(!i||x>order[i-1])),String(order));
  assert.doesNotMatch(builds,/cd plugins\/suliko-hello/);
  const last=['test "$RECORD" = success\n','test "$BUILDS" = success\n','*) echo \'RC2_FAIL_CLOSED','cmp -- "$a" "$b"\n','--archive "$a"',"name: rc2-verified-candidate"].map(x=>verify.indexOf(x));
  assert.ok(last.every((x,i)=>x>0&&(!i||x>last[i-1])),String(last));
  // A skipped job would silently skip the gates that need this workflow, so the decision is made per step.
  assert.deepEqual([...s.matchAll(/^    if: (.*)$/gm)].map(m=>m[1]),["github.repository == 'dol-1/suliko-ide-ci'","github.repository == 'dol-1/suliko-ide-ci'","always() && github.repository == 'dol-1/suliko-ide-ci'"]);
 };
 noticed(check,flow("rc2-candidate.yml"),[["  contents: read","  contents: write"],["build: [a, b]","build: [a]"],['cmp -- "$a" "$b"',"true"],["ref: ${{ needs.record.outputs.commit }}","ref: main"],
  ["cd rc2-source/plugins","cd plugins"],["          node scripts/rc2-candidate.mjs --transitions\n",""],['test "$BUILDS" = success',"true"],["fetch-depth: 0","fetch-depth: 1"],
  ["    needs: record\n    if: ","    needs: record\n    if: needs.record.outputs.build == 'true' && "],["runs-on: ubuntu-24.04","runs-on: macos-15"]]);
 // The recipe is D-166's own, line for line, from the packing to the compressed file.
 const recipe=s=>/^            tar --sort=name[\s\S]*?^          gzip -n .*$/m.exec(s)[0];
 assert.equal(recipe(flow("rc2-candidate.yml")),recipe(flow("d166-rc-candidate.yml")));
});
test("D-165 installs a reviewed rc.2 on its three machines, one after the other, and says when it did not",()=>{
 const check=s=>{
  const native=job(s,"native");
  assert.equal(job(s,"rc2").trimEnd(),"    uses: ./.github/workflows/rc2-candidate.yml\n    permissions:\n      contents: read");
  assert.match(native,/^    needs: \[verify,tag-proof,rc2\]\n    if: .*&& needs\.rc2\.result == 'success'$/m);
  assert.ok(native.includes("        os: [ubuntu-24.04, macos-15, windows-2025]\n"));
  assert.equal(s.split("macos-15").length,2,"no second macOS job");
  assert.ok(native.includes('          state="$(node scripts/rc2-candidate.mjs --state)"\n          test "$state" = "$CALLED"\n')&&native.includes("CALLED: ${{ needs.rc2.outputs.state }}\n"));
  assert.equal(native.split("        if: steps.rc2.outputs.state == 'reviewed'\n").length,3);
  assert.equal(native.split("node scripts/d165-native-one-command.mjs\n").length,3);
  assert.ok(native.includes("          D165_CANDIDATE: '"+RC2_VERSION+"'\n          D230_REHEARSAL: '0'\n"));
  assert.ok(native.indexOf("D165_CANDIDATE")>native.indexOf("Preserve synthetic 3OS D230 timings"),"rc.1 first, unchanged");
  assert.doesNotMatch(native,/continue-on-error|\|\| true/);
 };
 noticed(check,flow("d165-e1-one-command-3os.yml"),[[" && needs.rc2.result == 'success'",""],['test "$state" = "$CALLED"',"true"],["D165_CANDIDATE: '0.1.0-rc.2'","D165_CANDIDATE: '0.1.0-rc.1'"],
  ["  rc2:\n","  rc2:\n    if: false\n"],["steps.rc2.outputs.state == 'reviewed'","false"]]);
 const driver=fs.readFileSync(path.join(dir,"d165-native-one-command.mjs"),"utf8").replaceAll("\r\n","\n");
 const text=s=>{
  assert.ok(s.includes('const chosen=installable(e.D165_CANDIDATE??"0.1.0-rc.1",fs.readFileSync(pinFile,"utf8"))'));
  assert.ok(s.includes("\nconst digest=chosen.digest;\nif(!digest||!fs.existsSync(archive)||!nonlink(archive).isFile()||sha(archive)!==digest)\n"));
  assert.ok(s.includes('if(!isRc1&&e.D230_REHEARSAL==="1")fail('));
  const installed=s.indexOf('.version!==chosen.version)\n  fail("d165-another-candidate-installed");');
  assert.ok(installed>s.indexOf('"d165-end-user-single-setup-call",750000)')&&installed<s.indexOf('"d165-single-user-uninstall",180000'));
 };
 noticed(text,driver,[["sha(archive)!==digest","false"],["const digest=chosen.digest;","const digest=sha(archive);"],[".version!==chosen.version",".version===undefined"]]);
});
test("a change of the record or of the build starts the workflows that prove it, also on a fix branch",()=>{
 for(const [name,files] of [["rc2-candidate.yml",["scripts/rc-candidates.mjs","scripts/rc2-candidate.mjs","scripts/rc2-candidate.test.mjs","scripts/pilot-bundle.mjs",".github/workflows/rc2-candidate.yml"]],
  ["d165-e1-one-command-3os.yml",["scripts/rc-candidates.mjs","scripts/rc2-candidate.mjs",".github/workflows/rc2-candidate.yml"]],
  ["d152-workflow-expression-guard.yml",["scripts/rc-candidates.mjs","scripts/rc2-candidate.mjs","scripts/rc2-candidate.test.mjs",".github/workflows/rc2-candidate.yml"]]]){
  const on=readPushTrigger(flow(name));
  for(const branch of ["main","fix/x"])assert.ok(matchBranch(branch,on),name+" "+branch);
  for(const f of files)assert.ok(matchPath(f,on.paths),name+" "+f);
 }
 // Everything that the packer loads can change the bytes.
 const used=["d166-package-candidate.mjs"],on=readPushTrigger(flow("rc2-candidate.yml"));
 for(const f of used){
  assert.ok(matchPath("scripts/"+f,on.paths),f);
  for(const [,next] of fs.readFileSync(path.join(dir,f),"utf8").matchAll(/\bfrom\s*["']\.\/([\w.-]+)["']/g))if(!used.includes(next))used.push(next);
 }
 assert.ok(used.includes("d113-tested-bb.mjs")&&used.includes("d215-rc-pin.mjs"));
});
