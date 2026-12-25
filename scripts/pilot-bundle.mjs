// Pilot bundle: one tar with Suliko's setup scripts, every file they load, and the reviewed candidate.
// Building it publishes nothing. docs/release/PILOT-BUNDLE.md says how the owner can publish it.
//
// node scripts/pilot-bundle.mjs --build CANDIDATE.tar.gz OUT.tar   every byte comes from the commit HEAD
// node scripts/pilot-bundle.mjs --check BUNDLE.tar                 same bytes as a new build of HEAD
// node scripts/pilot-bundle.mjs --candidate                        the version that this commit bundles
//
// The file list is computed from the scripts, never written down here. A reference that this file
// cannot follow stops the build. The tar is written here, uncompressed, because the output of tar and
// gzip differs between systems and versions: the same commit and candidate give the same bytes anywhere.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {candidate,laterReviewedCandidate,RC1_VERSION} from "./rc-candidates.mjs";
import {validateRcPins} from "./d215-rc-pin.mjs";
export const NAME="suliko-pilot-bundle";
// The bundle holds this one candidate. This line alone switches it; one that is not reviewed stops the build.
export const CANDIDATE="0.1.0-rc.1";
export const ENTRIES=["scripts/suliko-setup.sh","scripts/suliko-setup.ps1","scripts/suliko-doctor.mjs"];
const README="docs/release/pilot-bundle-readme.md",MANIFEST="MANIFEST.json";
const fail=reason=>{throw new Error("PILOT_BUNDLE_FAIL_CLOSED: "+reason)};
const sha256=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
const posix=path.posix;
// The one script that may pass the repository folder around. Its uses of that folder, and of fs and read,
// are counted: any new one stops the build until the list and these numbers are reviewed together.
const DECLARED_READS={file:"scripts/d113-tested-bb.mjs",folder:6,reads:7};

// tracked: every path of the commit; read: its text. Returns all files that the entries can load.
export function closure(entries,tracked,read){
 const files=new Set(tracked),found=new Set(),queue=[];
 const add=(target,from)=>{
  const hits=files.has(target)?[target]:tracked.filter(f=>f.startsWith(target+"/"));
  if(!hits.length||target.startsWith(".."))fail("missing-file "+target+" named in "+from);
  for(const f of hits)if(!found.has(f)){found.add(f);queue.push(f)}
 };
 for(const e of entries)add(e,"the entry list");
 while(queue.length){
  const file=queue.pop(),dir=posix.dirname(file),kind=posix.extname(file);
  if(![".mjs",".sh",".ps1"].includes(kind)){
   if([".js",".cjs",".ts",".psm1",".psd1",".bash"].includes(kind))fail("unsupported-script-type "+file);
   continue;
  }
  const code=read(file).split("\n").filter(l=>!/^\s*(\/\/|#)/.test(l)).join("\n");
  const each=(pattern,use)=>{let n=0;for(const m of code.matchAll(pattern)){n++;use(m)}return n};
  const same=(a,b,what)=>{if(a!==b)fail(what+" in "+file)};
  if(kind===".mjs"){
   each(/\b(?:from|import)\s*\(?\s*["']([^"'\n]+)["']/g,([,spec])=>{
    if(/^\.\.?\//.test(spec))add(posix.join(dir,spec),file);
    else if(!spec.startsWith("node:"))fail("package-import "+spec+" in "+file);
   });
   if(/\bimport\s*\(\s*(?!["'][^"'\n]+["']\s*\))/.test(code)||/\brequire\s*\(|\bcreateRequire\b|import\.meta\.(?!url\b)/.test(code))
    fail("unfollowed-load in "+file);
   // import.meta.url is how a script finds its neighbours: every use has to be understood.
   const roots=[];
   const uses=each(/new URL\(\s*["']([^"'\n]+)["']\s*,\s*import\.meta\.url\s*\)/g,m=>add(posix.join(dir,m[1]),file))+
    each(/(\w+)\s*=\s*path\.resolve\(path\.dirname\(fileURLToPath\(import\.meta\.url\)\),\s*"\.\."\)/g,m=>roots.push(m[1]))+
    each(/===?\s*fileURLToPath\(import\.meta\.url\)|import\.meta\.url\s*===?/g,()=>{});
   same(uses,code.split("import.meta.url").length-1,"unfollowed-import.meta.url");
   // The current folder and argv[1] can name any file. Only these forms, which read no file by it, are known.
   const left=code.replace(/(?:(?:fs\.)?realpathSync\(|path\.resolve\()?process\.argv\[1\]\)?\s*===?\s*fileURLToPath\(import\.meta\.url\)/g,"")
    .replace(/process\.argv\[1\](?:\s*&&|\?\.endsWith\(\s*["'][^"'\n]+["']\s*\))/g,"")
    .replace(/(https?:\/\/[^"'`\s]*["']\s*\+\s*)process\.argv\[1\]/g,"$1")
    .replace(/(?:\bcwd\s*:\s*|\b(?:run|spawn|spawnSync|execFile|execFileSync)\([^;\n]*\],\s*)process\.cwd\(\)(?=\s*[,)}])/g,"");
   if(/process\.argv(?!\.slice\(2\)|\.length\b|\[(?:[2-9]|\d\d)\])|\bprocess\.cwd\b|\}\s*=\s*process\b(?!\.)/.test(left)||
    /\b(?:readFileSync|readFile|openSync|readdirSync|opendirSync|createReadStream|readRegular|path\.resolve)\(\s*["'`](?!\/)/.test(left))
    fail("unfollowed-cwd-or-argv in "+file);
   // A script that passes the repository folder around names what it reads there in one literal list.
   const declared=[...code.matchAll(/^export const REPOSITORY_READS=\[((?:\s*"[^"\n]+",?)+)\s*\];$/gm)];
   if(declared.length&&file!==DECLARED_READS.file)fail("repository-reads-list-not-allowed in "+file);
   for(const [,list] of declared)for(const [,name] of list.matchAll(/"([^"]+)"/g))add(posix.join(posix.dirname(dir),name),file);
   // One mention of the repository folder is its definition; every other one must be a join of literal names.
   let joins=0;
   each(/path\.(?:join|resolve)\(\s*(\w+)((?:\s*,\s*["'][^"'\n]+["'])+)\s*\)/g,([,name,parts])=>{
    if(!roots.includes(name))return;
    joins++;add(posix.join(posix.dirname(dir),...[...parts.matchAll(/["']([^"']+)["']/g)].map(x=>x[1])),file);
   });
   const mentions=code.match(/\w+/g)?.filter(word=>roots.includes(word)).length??0;
   if(declared.length){
    same(mentions,DECLARED_READS.folder,"unreviewed-use-of-the-repository-folder");
    same(code.match(/\b(?:fs|read)\b/g)?.length??0,DECLARED_READS.reads,"unreviewed-read");
   }else same(joins+roots.length,mentions,"unfollowed-use-of-the-repository-folder");
  }else if(kind===".sh"){
   // Every way to the script's own or the current folder is either followed to a literal file or refused.
   const own=String.raw`\$\(cd -- "\$\(dirname -- "\$0"\)" && pwd(?: -P)?\)`;
   const definition=new RegExp(String.raw`\b(\w+)="?`+own+`"?(?=[\\s;]|$)`,"gm");
   const names=["script_dir",...[...code.matchAll(definition)].map(m=>m[1])].join("|");
   const left=code.replace(definition,"").replace(/\bbash "\$0"(?=[\s;]|$)/gm,"")
    .replace(new RegExp(String.raw`(?:`+own+String.raw`|\$(?:(?:`+names+String.raw`)\b|\{(?:`+names+String.raw`)\}))["']?\/([\w./-]+)(?=["'\s;|&)<>]|$)`,"gm"),
     (_,target)=>{add(posix.join(dir,target),file);return ""});
   if(new RegExp(String.raw`\$\{?0\b|BASH_SOURCE|\bdirname\b|\bpwd\b|\bPWD\b|\$\{?(?:`+names+String.raw`)\b`).test(left))fail("unfollowed-script-folder in "+file);
  }else same(each(/\$PSScriptRoot["']?\s*,?\s*["']?[\\/]?([\w.-]+\.(?:mjs|sh|ps1))\b/g,m=>add(posix.join(dir,m[1]),file)),
   code.split("PSScriptRoot").length-1,"unfollowed-PSScriptRoot");
  // Any other mention of a neighbouring script counts too: one file too many is harmless.
  each(/[\w.-]+\.(?:mjs|sh|ps1)\b/g,([name])=>{if(files.has(posix.join(dir,name)))add(posix.join(dir,name),file)});
 }
 return [...found].sort();
}

function header(name,size,directory){
 if(!/^[\x21-\x7e]{1,99}$/.test(name))fail("unsupported-path "+name);
 const h=Buffer.alloc(512),put=(at,text)=>h.write(text,at,"latin1"),oct=(n,width)=>n.toString(8).padStart(width-1,"0");
 put(0,name);put(100,oct(directory?0o755:0o644,8));put(108,oct(0,8));put(116,oct(0,8));put(124,oct(size,12));
 put(136,oct(0,12));put(148," ".repeat(8));put(156,directory?"5":"0");put(257,"ustar\0"+"00");
 put(148,oct(h.reduce((a,b)=>a+b,0),7)+"\0 ");
 return h;
}
export function writeTar(members){
 const out=[],dirs=new Set();
 for(const [name,bytes] of [...members].sort(([a],[b])=>a<b?-1:1)){
  const parts=(NAME+"/"+name).split("/");
  for(let i=1;i<parts.length;i++){
   const dir=parts.slice(0,i).join("/")+"/";
   if(!dirs.has(dir)){dirs.add(dir);out.push(header(dir,0,true))}
  }
  out.push(header(parts.join("/"),bytes.length,false),bytes,Buffer.alloc((512-bytes.length%512)%512));
 }
 return Buffer.concat([...out,Buffer.alloc(1024)]);
}
// Reads only what writeTar writes: any other header, order, padding or trailing byte is refused.
export function readTar(tar){
 const members=new Map();
 for(let at=0;at+512<=tar.length&&tar[at]!==0;){
  const text=(from,to)=>tar.toString("latin1",at+from,at+to).replace(/\0[\s\S]*$/,"");
  const name=text(0,100),size=/^[0-7]{11}$/.test(text(124,136))?parseInt(text(124,136),8):fail("damaged-archive");
  if(at+512+size>tar.length)fail("damaged-archive");
  if(!name.endsWith("/")){
   if(!name.startsWith(NAME+"/")||name.split("/").includes("..")||members.has(name.slice(NAME.length+1)))fail("damaged-archive");
   members.set(name.slice(NAME.length+1),tar.subarray(at+512,at+512+size));
  }
  at+=512+Math.ceil(size/512)*512;
 }
 if(!members.size||!writeTar(members).equals(tar))fail("damaged-archive");
 return members;
}
// The archive alone: complete, and every file has the hash that its manifest records.
export function readBundle(tar){
 const members=readTar(tar);
 let manifest;
 try{manifest=JSON.parse(members.get(MANIFEST).toString("utf8"))}catch{fail("damaged-manifest")}
 const rest=[...members].filter(([p])=>p!==MANIFEST);
 if(!Array.isArray(manifest?.files)||JSON.stringify(manifest.files)!==JSON.stringify(rest.map(describe)))fail("manifest-mismatch");
 return {members,manifest};
}
const describe=([p,bytes])=>({path:p,bytes:bytes.length,sha256:sha256(bytes)});

// The same decision as setup: rc.1 through its marketplace/rc pins, a later one through its reviewed record.
export function reviewedCandidate(digest,read){
 const rc1=candidate(RC1_VERSION),later=laterReviewedCandidate(digest);
 const pins=[...read("marketplace/rc/EXPECTED_SHA.candidate").matchAll(/^sha256=(.*)$/gm)].map(m=>m[1].trim());
 if(pins.length!==1)fail("ambiguous-candidate-pin");
 validateRcPins(read("marketplace/rc/EXPECTED_SHA").trim(),pins[0],rc1.digest);
 const c=digest===rc1.digest?rc1:later??fail("candidate-not-reviewed");
 return c.version===CANDIDATE?c:fail("candidate-not-selected");
}
// The tested BB versions of a candidate for people: rc.1 has a range that admits only 0.49.0.
function bbVersions({bbRange}){
 const text=bbRange===">=0.49.0 <0.49.1"?"0.49.0":bbRange;
 return /^\d+\.\d+\.\d+( \|\| \d+\.\d+\.\d+)*$/.test(text)?text.replaceAll(" || "," / "):fail("unreadable-bb-range");
}
// A tag is named only if it exists in public. Otherwise the source commit is the whole origin.
const origin=c=>c.tag?"public tag / საჯარო ტეგი `"+c.tag.slice("refs/tags/".length)+"`, commit `"+c.sourceCommit+"`":
 "no public tag, for the owner's own trial only; built from commit / საჯარო ტეგი არ აქვს, მხოლოდ მფლობელის საკუთარი გამოცდისთვის; აწყობილია commit-იდან `"+c.sourceCommit+"`";
export function buildBundle(root,archive){
 const git=(...args)=>execFileSync("git",args,{cwd:root,timeout:60000,maxBuffer:64e6,stdio:["ignore","pipe","pipe"]});
 if(git("status","--porcelain","--untracked-files=no").length)fail("checkout-is-modified");
 const commit=git("rev-parse","HEAD").toString().trim(),modes=new Map();
 for(const line of git("ls-tree","-r","-z","--full-tree",commit).toString("utf8").split("\0").filter(Boolean)){
  const [,mode,name]=/^(\d+) \w+ \w+\t([\s\S]*)$/.exec(line);modes.set(name,mode);
 }
 // From Git, not from the disk: line endings and file modes of the checkout do not matter.
 const blobs=new Map(),blob=file=>{
  if(!/^100(644|755)$/.test(modes.get(file)??""))fail("not-a-regular-tracked-file "+file);
  if(!blobs.has(file))blobs.set(file,git("cat-file","blob",commit+":"+file));
  return blobs.get(file);
 };
 const read=file=>blob(file).toString("utf8"),digest=sha256(archive),c=reviewedCandidate(digest,read);
 const file="candidate/suliko-hello-v"+c.version+".tar.gz",members=new Map([[file,archive]]);
 for(const f of closure(ENTRIES,[...modes.keys()],read))members.set(f,blob(f));
 members.set("README.md",Buffer.from(read(README).replaceAll("{{CANDIDATE}}",file).replaceAll("{{CANDIDATE_WINDOWS}}",file.replaceAll("/","\\"))
  .replaceAll("{{DIGEST}}",digest).replaceAll("{{COMMIT}}",commit)
  .replaceAll("{{VERSION}}",c.version).replaceAll("{{ORIGIN}}",origin(c)).replaceAll("{{BB}}",bbVersions(c))));
 if(members.get("README.md").includes("{{"))fail("unfilled-readme");
 members.set(MANIFEST,Buffer.from(JSON.stringify({schema:"suliko-pilot-bundle-v1",
  note:"Not an approval. The SHA-256 of the whole archive and its GitHub attestation prove its origin; this list alone does not.",
  source:{repository:"https://github.com/dol-1/suliko-ide-ci",commit},
  candidate:{path:file,version:c.version,sha256:digest,sourceCommit:c.sourceCommit,tag:c.tag,
   ...(c.tag?{}:{origin:"No public tag or release. Built from sourceCommit; for the owner's own trial only."}),bb:c.bbRange},
  files:[...members].sort(([a],[b])=>a<b?-1:1).map(describe)},null,1)+"\n"));
 return writeTar(members);
}
export function checkBundle(root,tar){
 const {members,manifest}=readBundle(tar),archive=members.get(manifest.candidate?.path)??fail("damaged-manifest");
 if(!buildBundle(root,archive).equals(tar))fail("not-the-bundle-of-this-commit");
 return manifest;
}
function regular(file){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
 try{
  const st=fs.fstatSync(fd);
  if(!st.isFile()||st.size>20e6||fs.lstatSync(file).isSymbolicLink())fail("not-a-regular-file");
  return fs.readFileSync(fd);
 }finally{fs.closeSync(fd)}
}
if(process.argv[1]&&fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
 const [mode,input,out]=process.argv.slice(2),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
 if(mode==="--candidate"&&process.argv.length===3){console.log(CANDIDATE);process.exit()}
 if(!(mode==="--build"&&process.argv.length===5||mode==="--check"&&process.argv.length===4))
  fail("usage: --build CANDIDATE.tar.gz OUT.tar | --check BUNDLE.tar | --candidate");
 let tar=regular(input);
 if(mode==="--build"){tar=buildBundle(root,tar);fs.writeFileSync(out,tar,{flag:"wx",mode:0o644})}
 const manifest=checkBundle(root,tar);
 for(const f of manifest.files)console.log(f.sha256+"  "+f.path);
 console.log("PILOT_BUNDLE_COMMIT="+manifest.source.commit+"\nPILOT_BUNDLE_SHA256="+sha256(tar)+"\nNot published, not a release.");
}
