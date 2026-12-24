import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {verifyRc1Source,RC1_COMMIT,RC1_DIGEST,RC1_TAG} from "./d166-rc1-source.mjs";
const git=(cwd,...args)=>execFileSync("git",["-c","user.name=t","-c","user.email=t@example.invalid",
 "-c","commit.gpgsign=false","-c","tag.gpgsign=false",...args],{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
function fixture(t){
 const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"d166-rc1-")));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const remote=path.join(base,"remote"),source=path.join(base,"source"),pinDir=path.join(base,"pins");
 fs.mkdirSync(remote);fs.mkdirSync(pinDir);
 git(remote,"init","-q");
 fs.writeFileSync(path.join(remote,"plugin.txt"),"rc1\n");
 fs.writeFileSync(path.join(remote,".gitignore"),"dist\n");
 git(remote,"add",".");git(remote,"commit","-qm","rc1");
 const commit=git(remote,"rev-parse","HEAD");
 git(remote,"update-ref",RC1_TAG,commit);
 fs.writeFileSync(path.join(remote,"plugin.txt"),"later\n");
 git(remote,"commit","-qam","later");
 const later=git(remote,"rev-parse","HEAD");
 git(base,"clone","-q",remote,source);git(source,"checkout","-q",commit);
 const pins=(sha,digest=RC1_DIGEST)=>{
  fs.writeFileSync(path.join(pinDir,"EXPECTED_SHA"),sha+"\n");
  fs.writeFileSync(path.join(pinDir,"EXPECTED_SHA.candidate"),"sha256="+digest+"\nstatus=x\n");
 };
 pins(commit);
 return {base,remote,source,commit,later,pins,pinDir,run:(over={})=>verifyRc1Source({source,pinDir,remote,commit,...over})};
}
test("D166 exact tagged checkout accepted even when remote head moved on",t=>{
 const f=fixture(t);assert.equal(f.run(),f.commit);
});
test("D166 committed pin files equal the literal rc.1 commit and digest",()=>{
 const read=n=>fs.readFileSync(new URL("../marketplace/rc/"+n,import.meta.url),"utf8");
 assert.equal(read("EXPECTED_SHA").trim(),RC1_COMMIT);
 assert.equal(/^sha256=(.*)$/m.exec(read("EXPECTED_SHA.candidate"))[1],RC1_DIGEST);
});
test("D166 moved public tag fails closed",t=>{
 const f=fixture(t);git(f.remote,"update-ref",RC1_TAG,f.later);
 assert.throws(()=>f.run(),/public-tag-moved/);
});
test("D166 deleted public tag fails closed",t=>{
 const f=fixture(t);git(f.remote,"update-ref","-d",RC1_TAG);
 assert.throws(()=>f.run(),/public-tag-moved/);
});
test("D166 annotated replacement tag of the same commit fails closed",t=>{
 const f=fixture(t);git(f.remote,"tag","-f","-a","-m","x",RC1_TAG.slice("refs/tags/".length),f.commit);
 assert.throws(()=>f.run(),/public-tag-moved/);
});
test("D166 unreachable remote fails closed",t=>{
 const f=fixture(t);assert.throws(()=>f.run({remote:path.join(f.base,"absent")}));
});
test("D166 other commit fails closed",t=>{
 const f=fixture(t);git(f.source,"checkout","-q",f.later);
 assert.throws(()=>f.run(),/checkout-is-not-rc1-commit/);
});
test("D166 modified, extra or ignored file in tagged checkout fails closed",t=>{
 const f=fixture(t),p=path.join(f.source,"plugin.txt");
 fs.writeFileSync(p,"altered\n");assert.throws(()=>f.run(),/checkout-is-modified/);
 fs.writeFileSync(p,"rc1\n");assert.equal(f.run(),f.commit);
 fs.writeFileSync(path.join(f.source,"extra"),"x");assert.throws(()=>f.run(),/checkout-is-modified/);
 fs.rmSync(path.join(f.source,"extra"));
 fs.writeFileSync(path.join(f.source,"dist"),"x");assert.throws(()=>f.run(),/checkout-is-modified/);
});
test("D166 plain directory inside the head checkout is not a tagged source",t=>{
 const f=fixture(t),nested=path.join(f.source,"nested");fs.mkdirSync(nested);
 assert.throws(()=>f.run({source:nested}),/not-a-separate-checkout/);
});
test("D166 changed commit or digest pin file fails closed",t=>{
 const f=fixture(t);
 f.pins(f.later);assert.throws(()=>f.run(),/approved-commit-pin-changed/);
 f.pins("UNSET");assert.throws(()=>f.run(),/approved-commit-pin-changed/);
 f.pins(f.commit,"f".repeat(64));assert.throws(()=>f.run(),/candidate-source-not-reviewed/);
});
// Workflow source contract: rc.1 is packed only from the pinned checkout; head never carries the rc.1 name.
const RC_JOB=/^  independent_builds:\n([\s\S]*?)^  verify:\n/m,HEAD_JOB=/^  head_builds:\n([\s\S]*?)^  tag-proof:\n/m;
function contract(text,head){
 const rc=RC_JOB.exec(text)?.[1]??"";
 assert(rc.includes("          ref: "+RC1_COMMIT+"\n          path: rc1-source\n"),"RC1_REF");
 const check=rc.indexOf('node scripts/d166-rc1-source.mjs "$GITHUB_WORKSPACE/rc1-source"'),
  build=rc.indexOf("cd rc1-source/plugins/suliko-hello"),
  pack=rc.indexOf('node scripts/d166-package-candidate.mjs "$GITHUB_WORKSPACE/rc1-source" "$stage"\n');
 assert(check>0&&build>check&&pack>build,"RC1_ORDER");
 assert(!/cd plugins\/suliko-hello/.test(rc)&&!/continue-on-error/.test(text),"RC1_HEAD_SOURCE");
 assert(text.includes('test "$reviewed" = "$(cat "$a/candidate.sha256")" || {'),"RC1_EXACT_DIGEST");
 if(!head)return;
 const h=HEAD_JOB.exec(text)?.[1]??"";
 assert(h.includes('node scripts/d166-package-candidate.mjs "$GITHUB_WORKSPACE" "$stage" --head\n'),"HEAD_PACK");
 assert(h.includes('cmp -- "$a/$archive" "$b/$archive"'),"HEAD_COMPARE");
 assert(!h.includes("v0.1.0-rc.1")&&!h.includes("d166-candidate-"),"HEAD_NAMED_RC1");
 assert(/needs: \[independent_builds,verify,head_verify,tag-proof,native\]/.test(text)&&
  text.includes('"$HEAD_RESULT" != success'),"HEAD_FAN_IN");
}
for(const [name,head] of [["d165-e1-one-command-3os.yml",true],["d166-rc-candidate.yml",false]])
 test("D166 workflow contract and negatives: "+name,()=>{
  const s=fs.readFileSync(new URL("../.github/workflows/"+name,import.meta.url),"utf8");
  contract(s,head);
  const bad=[[RC1_COMMIT,"main"],["cd rc1-source/plugins/suliko-hello","cd plugins/suliko-hello"],
   ['"$GITHUB_WORKSPACE/rc1-source" "$stage"','"$GITHUB_WORKSPACE" "$stage"'],
   ['node scripts/d166-rc1-source.mjs "$GITHUB_WORKSPACE/rc1-source"',"true"],
   ['test "$reviewed" = ','test "$reviewed" != ']];
  if(head)bad.push(['"$stage" --head','"$stage"'],['"$HEAD_RESULT" != success','"$HEAD_RESULT" = skipped']);
  for(const [from,to] of bad){assert(s.includes(from),from);assert.throws(()=>contract(s.replace(from,to),head),undefined,from)}
 });
test("D166 workflow contract and negatives: d293-windows-existing-bb-gate.yml",()=>{
 const s=fs.readFileSync(new URL("../.github/workflows/d293-windows-existing-bb-gate.yml",import.meta.url),"utf8");
 const check='node scripts/d166-rc1-source.mjs "$GITHUB_WORKSPACE/rc1-source"',
  cd="cd rc1-source/plugins/suliko-hello",
  pack='node scripts/d166-package-candidate.mjs "$GITHUB_WORKSPACE/rc1-source" "$stage"\n',
  digest='/candidate.tar.gz" "$out/suliko-hello-v0.1.0-rc.1.tar.gz"',
  exact="| cut -d' ' -f1)\" = \"$reviewed\"";
 const gate=text=>{
  const job=/^  candidate:\n([\s\S]*?)^  native:\n/m.exec(text)?.[1]??"";
  assert(job.includes("          ref: "+RC1_COMMIT+"\n          path: rc1-source\n"),"RC1_REF");
  assert(job.indexOf(check)>0&&job.indexOf(cd)>job.indexOf(check)&&job.indexOf(pack)>job.indexOf(cd),"RC1_ORDER");
  assert(!/cd plugins\/suliko-hello/.test(job)&&!/continue-on-error/.test(text),"RC1_HEAD_SOURCE");
  assert(job.includes(digest)&&job.includes(exact),"RC1_EXACT_DIGEST");
 };
 gate(s);
 for(const [from,to] of [[RC1_COMMIT,"main"],[cd,"cd plugins/suliko-hello"],[check,"true"],
  ['"$GITHUB_WORKSPACE/rc1-source" "$stage"','"$GITHUB_WORKSPACE" "$stage"'],[exact,"| cut -d' ' -f1)\" != \"$reviewed\""]]){
  assert(s.includes(from),from);assert.throws(()=>gate(s.replace(from,to)),undefined,from)}
});
