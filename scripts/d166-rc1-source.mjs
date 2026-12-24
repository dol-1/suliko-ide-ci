// D166: prove that a checkout really is the immutable rc.1 source before it is built.
// The commit and the archive digest are literal in rc-candidates.mjs AND in marketplace/rc, so editing
// only one side fails closed. The public tag is read again on every run: a moved,
// deleted or re-created (annotated) tag also fails closed. Read-only, no credentials.
//
// Coverage of the rc.1 gates since they build the tagged source:
// - Nothing in them now requires approval of the head package's contents: an extra file, new
//   dependency or changed output passes D-165 if two head builds agree (and typecheck, tests and
//   the manifest name, version, SDK and BB pins still hold).
// - D-166 and D-293's candidate job have no head-plugin coverage.
// - D-165 and D-293's candidate job do not run the plugin's dependency install scripts;
//   D-085 still does.
// - rc.2 needs its own reviewed digest and is not checked here; see rc-candidates.mjs.
import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {validateRcPins} from "./d215-rc-pin.mjs";
import {candidate,RC1_VERSION} from "./rc-candidates.mjs";
const rc1=candidate(RC1_VERSION);
export const RC1_TAG=rc1.tag;
export const RC1_COMMIT=rc1.sourceCommit;
export const RC1_DIGEST=rc1.digest;
export const RC1_REMOTE="https://github.com/dol-1/suliko-ide-ci.git";
const git=(args,cwd)=>execFileSync("git",args,{cwd,encoding:"utf8",timeout:60000,maxBuffer:1000000,
 stdio:["ignore","pipe","pipe"],env:{...process.env,GIT_TERMINAL_PROMPT:"0"}});
const fail=reason=>{throw new Error("D166_RC1_SOURCE_FAIL_CLOSED: "+reason)};
function pin(file){
 // Open once and judge the opened file; Windows has no O_NOFOLLOW, so the link check stays.
 let fd;
 try{fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0))}
 catch(err){if(err.code==="ELOOP")fail("nonregular-pin-file");throw err}
 try{
  if(!fs.fstatSync(fd).isFile()||fs.lstatSync(file).isSymbolicLink())fail("nonregular-pin-file");
  return fs.readFileSync(fd,"utf8");
 }finally{fs.closeSync(fd)}
}
export function verifyRc1Source({source,pinDir,remote=RC1_REMOTE,commit=RC1_COMMIT,digest=RC1_DIGEST}){
 const approved=pin(path.join(pinDir,"EXPECTED_SHA")).trim();
 const candidates=[...pin(path.join(pinDir,"EXPECTED_SHA.candidate")).matchAll(/^sha256=(.*)$/gm)].map(m=>m[1]);
 if(candidates.length!==1)fail("ambiguous-candidate-pin");
 validateRcPins(approved,candidates[0],digest);
 if(approved!==commit)fail("approved-commit-pin-changed");
 // A missing nested checkout would otherwise resolve to the surrounding head repository.
 if(git(["rev-parse","--show-toplevel"],source).trim()!==fs.realpathSync(source))fail("not-a-separate-checkout");
 if(git(["rev-parse","HEAD"],source).trim()!==commit)fail("checkout-is-not-rc1-commit");
 if(git(["status","--porcelain","--ignored","--untracked-files=all"],source)!=="")fail("checkout-is-modified");
 const ref=git(["ls-remote",remote,RC1_TAG,RC1_TAG+"^{}"],source);
 if(ref!==commit+"\t"+RC1_TAG+"\n")fail("public-tag-moved-missing-or-annotated");
 return commit;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const source=process.argv[2];
 if(process.argv.length!==3||!path.isAbsolute(source))fail("requires-one-absolute-source-path");
 const pinDir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..","marketplace","rc");
 console.log("D166_RC1_TAGGED_SOURCE_VERIFIED="+verifyRc1Source({source,pinDir}));
}
