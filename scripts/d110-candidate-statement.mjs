// D110 (suliko-ide#110): what the signature on the rc.1 candidate says about its source.
// GitHub's standard provenance always names the commit of the workflow run. The candidate is
// built from the immutable rc.1 tag, so the gates sign this statement of their own instead.
// The certificate still names the commit of the run: GitHub writes it and nobody can change it.
// Only main signs. No credentials; the crypto check is done by gh before --check reads its result.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {fileURLToPath} from "node:url";
import {RC1_COMMIT,RC1_DIGEST,RC1_TAG} from "./d166-rc1-source.mjs";
// A name, not a page.
export const PREDICATE_TYPE="https://github.com/dol-1/suliko-ide-ci/attestation/candidate-source/v1";
export const ARCHIVE="suliko-hello-v0.1.0-rc.1.tar.gz";
const fail=reason=>{throw new Error("D110_FAIL_CLOSED: "+reason)};
const REPO="dol-1/suliko-ide-ci",MAIN="refs/heads/main";
export function candidateStatement(env,sha256){
 if(sha256!==RC1_DIGEST)fail("archive-is-not-the-reviewed-candidate");
 if(env.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!==MAIN)fail("only-main-signs");
 const workflow=/^dol-1\/suliko-ide-ci\/(\.github\/workflows\/[a-z0-9-]+\.yml)@refs\/heads\/main$/.exec(env.GITHUB_WORKFLOW_REF??"")?.[1];
 if(!workflow||!/^[a-f0-9]{40}$/.test(env.GITHUB_SHA??"")||!/^\d+$/.test(env.GITHUB_RUN_ID??"")||
  !/^\d+$/.test(env.GITHUB_RUN_ATTEMPT??""))fail("incomplete-run-identity");
 return {
  artifact:{name:ARCHIVE,sha256},
  builtFrom:{repository:"https://github.com/"+REPO,commit:RC1_COMMIT,tag:RC1_TAG,path:"plugins/suliko-hello"},
  signedBy:{repository:"https://github.com/"+REPO,workflow,ref:MAIN,commit:env.GITHUB_SHA,
   runId:env.GITHUB_RUN_ID,runAttempt:env.GITHUB_RUN_ATTEMPT},
  note:"The plugin source of this archive is builtFrom.commit. signedBy.commit and the certificate name the CI workflow that built and signed it, not that source. This is not an approval or a release."
 };
}
// results: JSON of "gh attestation verify". A repeated run of the same commit may have signed too:
// every entry must tell the same source, and one must be the statement of this very run.
export function checkResults(results,expected){
 if(!Array.isArray(results)||!results.length)fail("no-verified-attestation");
 let own=0;
 for(const r of results){
  const s=r?.verificationResult?.statement;
  if(s?.predicateType!==PREDICATE_TYPE)fail("other-predicate-type");
  if(s.subject?.length!==1||s.subject[0]?.digest?.sha256!==expected.artifact.sha256)fail("other-artifact");
  const p=s.predicate,run=x=>({...x,signedBy:{...x?.signedBy,runId:"",runAttempt:""}});
  if(!isDeepStrictEqual(run(p),run(expected)))fail("statement-names-another-source-or-signer");
  if(isDeepStrictEqual(p,expected))own++;
 }
 if(!own)fail("statement-of-this-run-missing");
 return own;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [mode,archive,file]=process.argv.slice(2);
 if(process.argv.length!==5||!["--write","--check"].includes(mode))fail("usage: --write|--check archive file");
 const statement=candidateStatement(process.env,createHash("sha256").update(fs.readFileSync(archive)).digest("hex"));
 if(mode==="--write")fs.writeFileSync(file,JSON.stringify(statement,null,1)+"\n",{flag:"wx",mode:0o600});
 else{
  checkResults(JSON.parse(fs.readFileSync(file,"utf8")),statement);
  console.log("D110_SIGNED_SOURCE="+RC1_COMMIT+" ("+RC1_TAG+"); signed by a run on main "+statement.signedBy.commit);
 }
}
