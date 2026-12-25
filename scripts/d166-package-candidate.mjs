// D166: prepare immutable, reproducible, reviewer-only Hello RC candidate.
// CI-only source packaging: no remote access, credentials, BB upstream edits or release.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {testedRange} from "./d113-tested-bb.mjs";
import {buildableCandidate,candidate,RC1_VERSION} from "./rc-candidates.mjs";
// Optional --head packs the current head for a two-builder comparison only: it keeps the
// source version and is never labelled rc.1. Without it the rc.1 recipe is unchanged.
// --candidate=VERSION packs a later candidate, and only once rc-candidates.mjs records its commit.
// The result is unreviewed until its digest is recorded there; packing it approves nothing.
const [root,stage,mode]=process.argv.slice(2);
const later=/^--candidate=(.+)$/.exec(mode??"")?.[1];
if(process.argv.length>5||(mode!==undefined&&mode!=="--head"&&!later))throw Error("D166 fail-closed: unknown mode");
const packed=later?buildableCandidate(later):candidate(RC1_VERSION);
if(process.env.GITHUB_ACTIONS!=="true"||process.env.CI!=="true"||
 process.env.GITHUB_REPOSITORY!=="dol-1/suliko-ide-ci"||
 !root||!path.isAbsolute(root)||!stage||!path.isAbsolute(stage)||
 !stage.startsWith(path.resolve(process.env.RUNNER_TEMP||os.tmpdir())+path.sep))
 throw Error("D166 fail-closed: requires owned public CI workspace/temp");
const manifest=JSON.parse(fs.readFileSync(path.join(root,"plugins/suliko-hello/package.json"),"utf8"));
if(manifest.name!=="bb-plugin-suliko-hello"||manifest.version!=="0.1.0"||
 manifest.devDependencies?.["@get-bb/plugin-sdk"]!=="0.6.132"||
 // rc.1 is immutable and declares only the BB that setup installs; the head declares every tested one.
 manifest.engines?.bb!==(mode==="--head"?testedRange(root):packed.bbRange)||
 manifest.engines?.bbPluginSdk!==">=0.6.132 <0.6.133")
 throw Error("D166 fail-closed: unreviewed source or BB SDK pin");
if(later){
 const git=(...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",timeout:10000,maxBuffer:1000000}).trim();
 if(git("rev-parse","--show-toplevel")!==fs.realpathSync(root)||git("rev-parse","HEAD")!==packed.sourceCommit||
  git("status","--porcelain","--untracked-files=no")!=="")throw Error("D166 fail-closed: not the recorded candidate source");
}
const out=path.join(stage,"suliko-hello");
fs.mkdirSync(out,{recursive:true,mode:0o755});
const prefix="plugins/suliko-hello/";
const tracked=execFileSync("git",["ls-files","-z","--","plugins/suliko-hello"],{
 cwd:root,encoding:"utf8",timeout:10000,maxBuffer:1000000}).split("\0").filter(Boolean);
if(tracked.length<8)throw Error("D166 fail-closed: missing Git tracked Hello files");
const sources=new Set();
for(const relative of tracked){
 if(!relative.startsWith(prefix))throw Error("D166 fail-closed: escaped source");
 const suffix=relative.slice(prefix.length);
 if(!suffix||suffix.split("/").some(p=>p===""||p==="."||p==="..")||sources.has(suffix))
  throw Error("D166 fail-closed: invalid source path");
 sources.add(suffix);
 const input=path.join(root,relative),st=fs.lstatSync(input);
 if(!st.isFile()||st.isSymbolicLink())throw Error("D166 fail-closed: nonregular source");
 const dest=path.join(out,suffix);
 fs.mkdirSync(path.dirname(dest),{recursive:true});
 fs.copyFileSync(input,dest);
 fs.chmodSync(dest,0o644);
}
for(const name of ["server.js","app.js","app.css","app.meta.json"]){
 const src=path.join(root,"plugins/suliko-hello/dist",name),stat=fs.lstatSync(src);
 if(!stat.isFile()||stat.isSymbolicLink()||!stat.size)
  throw Error("D166 fail-closed: missing regular compiled artifact");
 const dest=path.join(out,"dist",name);
 fs.mkdirSync(path.dirname(dest),{recursive:true});
 fs.copyFileSync(src,dest);
 fs.chmodSync(dest,0o644);
}
if(mode!=="--head"){
 const manifest=JSON.parse(fs.readFileSync(path.join(out,"package.json"),"utf8"));
 manifest.version=packed.version;
 fs.writeFileSync(path.join(out,"package.json"),JSON.stringify(manifest,null,2)+"\n",{mode:0o644});
}
// Normalize tar member directory permissions after the intentionally different
// runner-b umask. Do not normalize archive bytes, plugin contents or digest.
function normalizeDirectoryModes(dir){
 const st=fs.lstatSync(dir);
 if(!st.isDirectory()||st.isSymbolicLink())throw Error("D176 refused non-directory");
 for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
  if(ent.isSymbolicLink())throw Error("D176 refused symlink");
  if(ent.isDirectory())normalizeDirectoryModes(path.join(dir,ent.name));
 }
 fs.chmodSync(dir,0o755);
}
normalizeDirectoryModes(out);
console.log("D166 deterministic "+(mode==="--head"?"head comparison package":"RC candidate")+" prepared from exact checkout, four compiled files.");
