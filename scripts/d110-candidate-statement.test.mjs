import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {ARCHIVE,PREDICATE_TYPE,candidateStatement,checkResults} from "./d110-candidate-statement.mjs";
import {RC1_COMMIT,RC1_DIGEST,RC1_TAG} from "./d166-rc1-source.mjs";
const HEAD="b".repeat(40);
const env={GITHUB_REPOSITORY:"dol-1/suliko-ide-ci",GITHUB_REF:"refs/heads/main",GITHUB_SHA:HEAD,GITHUB_RUN_ID:"12",GITHUB_RUN_ATTEMPT:"1",
 GITHUB_WORKFLOW_REF:"dol-1/suliko-ide-ci/.github/workflows/d166-rc-candidate.yml@refs/heads/main"};
const good=candidateStatement(env,RC1_DIGEST);
const entry=(predicate=good,over={})=>({verificationResult:{statement:{predicateType:PREDICATE_TYPE,subject:[{name:ARCHIVE,digest:{sha256:RC1_DIGEST}}],predicate,...over}}});
test("D110 the statement names the tagged source and, apart from it, the signing run",()=>{
 assert.equal(good.builtFrom.commit,RC1_COMMIT);assert.equal(good.builtFrom.tag,RC1_TAG);
 assert.equal(good.signedBy.commit,HEAD);assert.equal(good.signedBy.workflow,".github/workflows/d166-rc-candidate.yml");
});
test("D110 no statement for other bytes, another ref or repository, or an incomplete run",()=>{
 assert.throws(()=>candidateStatement(env,"c".repeat(64)),/not-the-reviewed-candidate/);
 for(const over of [{GITHUB_REF:"refs/heads/fix/x"},{GITHUB_REF:"refs/tags/suliko-hello/v0.1.0-rc.1"},{GITHUB_REPOSITORY:"other/fork"}])
  assert.throws(()=>candidateStatement({...env,...over},RC1_DIGEST),/only-main-signs/);
 for(const key of ["GITHUB_SHA","GITHUB_RUN_ID","GITHUB_RUN_ATTEMPT","GITHUB_WORKFLOW_REF"])
  assert.throws(()=>candidateStatement({...env,[key]:undefined},RC1_DIGEST),/incomplete-run-identity/,key);
});
test("D110 a verified result counts only with the true source and this run",()=>{
 const rerun=candidateStatement({...env,GITHUB_RUN_ID:"11"},RC1_DIGEST);
 assert.equal(checkResults([entry()],good),1);
 assert.equal(checkResults([entry(rerun),entry()],good),1);
 const bad=[[],null,[entry(rerun)],[entry(),entry({...good,builtFrom:{...good.builtFrom,commit:HEAD}})],
  [entry({...good,signedBy:{...good.signedBy,commit:RC1_COMMIT}})],[entry(undefined,{predicate:undefined})],
  [entry(good,{predicateType:"https://slsa.dev/provenance/v1"})],[entry(good,{subject:[]})],
  [entry(good,{subject:[{digest:{sha256:"c".repeat(64)}}]})]];
 for(const results of bad)assert.throws(()=>checkResults(results,good),/D110_FAIL_CLOSED/,JSON.stringify(results));
});
// Workflow contract: signing rights and the signing step exist only in a job that runs on main.
const flows=new URL("../.github/workflows/",import.meta.url);
const read=name=>fs.readFileSync(new URL(name,flows),"utf8");
function jobs(text){
 const out={};let name=null;
 for(const line of text.slice(text.search(/^jobs:/m)).split("\n").slice(1)){
  const hit=/^  ([A-Za-z0-9_-]+):\s*$/.exec(line);
  if(hit)out[name=hit[1]]="";else if(name)out[name]+=line+"\n";
 }
 return out;
}
const MAIN="github.ref == 'refs/heads/main'";
function onlyMainSigns(text){
 assert.equal(text.split("actions/attest@").length,2,"ONE_SIGNING_STEP");
 // jobs: also catches rights that the whole workflow would hand to every job.
 assert(!/^permissions:\s*write-all|^  (id-token|attestations):/m.test(text),"WORKFLOW_LEVEL_RIGHTS");
 for(const [name,body] of Object.entries(jobs(text))){
  if(name==="attest"){
   const condition=/^    if: (.*)$/m.exec(body)?.[1]??"";
   assert(condition.split(" && ").includes(MAIN)&&!/\|\||always\(|failure\(|cancelled\(/.test(condition),"SIGNS_OFF_MAIN");
   assert(!/continue-on-error|\|\| true/.test(body),"IGNORED_FAILURE");
   assert(body.indexOf("gh attestation verify")>body.indexOf("actions/attest@"),"NOT_VERIFIED");
  }else assert(!/actions\/attest@|gh attestation|(id-token|attestations): write|write-all/.test(body),"SIGNING_OUTSIDE_ATTEST "+name);
 }
}
const CANDIDATE=["d165-e1-one-command-3os.yml","d166-rc-candidate.yml","d218-tag-install-3os.yml"];
test("D110 these are all workflows that can sign, and each signs on main only",()=>{
 const found=fs.readdirSync(flows).filter(name=>/actions\/attest[@-]|attestations: write/.test(read(name))).sort();
 assert.deepEqual(found,["d065-attested-preview.yml","d085-release-dry-run.yml",...CANDIDATE,"pilot-bundle.yml"]);
 for(const name of found){
  const s=read(name);onlyMainSigns(s);
  for(const [from,to] of [[MAIN,"github.ref != ''"],[MAIN,MAIN+" || true"],["  attest:\n","  sign:\n"]]){
   assert(s.includes(from),name+from);assert.throws(()=>onlyMainSigns(s.replace(from,to)),undefined,name+" "+to)}
 }
});
test("D110 every candidate signature carries the true source and is checked for it",()=>{
 for(const name of CANDIDATE){
  const all=jobs(read(name)),a=all.attest;
  assert(all.independent_builds.includes("          ref: "+RC1_COMMIT+"\n"),name);
  const order=["d110-candidate-statement.mjs --write","actions/attest@","predicate-path: ${{ runner.temp }}/d110-statement.json",
   "gh attestation verify","--source-digest \"$GITHUB_SHA\"","--source-ref \"$GITHUB_REF\"","/.github/workflows/"+name+'"',"d110-candidate-statement.mjs --check"].map(x=>a.indexOf(x));
  assert(order.every((x,i)=>x>0&&(!i||x>order[i-1])),name+order);
  assert.equal(a.split(PREDICATE_TYPE).length,3,name+": signed and verified with the same type");
 }
});
test("D110 the rehearsal archives are signed only as the bytes that the build job hashed",()=>{
 for(const [name,build] of [["d065-attested-preview.yml","preview"],["d085-release-dry-run.yml","dry-run"]]){
  const all=jobs(read(name)),file="d065-own-plugins-preview.tar.gz";
  assert(all[build].includes("      sha256: ${{ steps.build.outputs.sha256 }}\n"),name);
  assert(all[build].includes(`printf 'sha256=%s\\n' "$(sha256sum "$archive.gz" | cut -d' ' -f1)" >> "$GITHUB_OUTPUT"\n`),name);
  const order=["EXPECTED: ${{ needs."+build+".outputs.sha256 }}\n",'[[ "$EXPECTED" =~ ^[a-f0-9]{64}$ ]]\n',
   `printf '%s  %s\\n' "$EXPECTED" ${file} | sha256sum -c -\n`,"actions/attest@","subject-path: "+file+"\n","PREVIEW: "+file+"\n",'gh attestation verify "$PREVIEW"'].map(x=>all.attest.indexOf(x));
  assert(order.every((x,i)=>x>0&&(!i||x>order[i-1])),name+order);
 }
 const a=jobs(read("d085-release-dry-run.yml")).attest;
 assert(a.includes(['          gh attestation verify "$PREVIEW" \\','--repo "$GITHUB_REPOSITORY" \\','--source-digest "$GITHUB_SHA" \\',
  '--source-ref "$GITHUB_REF" \\','--signer-workflow "$GITHUB_REPOSITORY/.github/workflows/d085-release-dry-run.yml" \\',
  '--format=json >"$report"'].join("\n            ")+'\n          node scripts/d089-attestation-subject.mjs "$report" "$PREVIEW"'),"D085_VERIFY");
});
test("D110 the summary jobs demand a signature on main and name a run without one",()=>{
 for(const name of ["d165-e1-one-command-3os.yml","d218-tag-install-3os.yml"]){
  const fan=jobs(read(name)).strict_three_os_fan_in;
  assert.match(fan,/^    if: always\(\) &&/m);assert.match(fan,/^    needs: \[[^\]]*\battest\b[^\]]*\]$/m);
  for(const line of ["ATTEST_RESULT: ${{ needs.attest.result }}",
   "wanted=skipped; if [[ \"$GITHUB_REF\" = refs/heads/main ]]; then wanted=success; fi",
   "if [[ \"$ATTEST_RESULT\" != \"$wanted\" ]]; then"])assert(fan.includes(line),name+": "+line);
 }
 assert.match(jobs(read("d166-rc-candidate.yml")).verify,/NOT signed/);
 assert.match(jobs(read("d085-release-dry-run.yml"))["dry-run"],/NOT signed/);
});
