// The pilot bundle: complete, reproducible, tamper-evident, and able to run setup without the repository.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {execFileSync,spawn,spawnSync} from "node:child_process";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {CANDIDATE,closure,ENTRIES,NAME,readBundle,readTar,writeTar} from "./pilot-bundle.mjs";
import {RC1_DIGEST,RC1_TAG} from "./d166-rc1-source.mjs";
import {candidate as recorded} from "./rc-candidates.mjs";
import {matchBranch,matchPath,readPushTrigger} from "./d217-affected-workflows.mjs";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),win=process.platform==="win32";
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"pilot bundle ")));
test.after(()=>fs.rmSync(base,{recursive:true,force:true}));
const env=over=>({...process.env,...over});
const RC1="0.1.0-rc.1",RC2="0.1.0-rc.2",REVIEW="https://gitlab.com/dol-1-group/suliko-ide/-/issues/1#note_1";
function tarball(name,version){
 const at=path.join(base,name),src=path.join(at,"suliko-hello");fs.mkdirSync(src,{recursive:true});
 fs.writeFileSync(path.join(src,"package.json"),JSON.stringify({name:"bb-plugin-suliko-hello",version,
  engines:{bb:recorded(version).bbRange,bbPluginSdk:">=0.6.132 <0.6.133"},devDependencies:{"@get-bb/plugin-sdk":"0.6.132"}}));
 for(let i=0;i<10;i++)fs.writeFileSync(path.join(src,"f"+i),name);
 execFileSync("tar",["-czf","c.tar.gz","suliko-hello"],{cwd:at});
 return path.join(at,"c.tar.gz");
}
// A repository with the real scripts in which only the digest of the bundled candidate is replaced by that of
// a stand-in archive, and for rc.2 the rest of its record. selected: the one line that chooses the candidate.
function repository(name,selected=CANDIDATE){
 const root=path.join(base,name),git=(...a)=>execFileSync("git",["-c","user.name=t","-c","user.email=t@example.invalid","-c","commit.gpgsign=false",...a],{cwd:root,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
 for(const d of ["scripts","marketplace","config"])fs.cpSync(path.join(repo,d),path.join(root,d),{recursive:true});
 const readme="docs/release/pilot-bundle-readme.md";
 fs.mkdirSync(path.join(root,"docs/release"),{recursive:true});fs.copyFileSync(path.join(repo,readme),path.join(root,readme));
 const file=tarball(name+"-candidate",selected),digest=sha(fs.readFileSync(file));
 const edit=(f,change)=>{const p=path.join(root,f),old=fs.readFileSync(p,"utf8"),now=change(old);assert.notEqual(now,old,f);fs.writeFileSync(p,now)};
 const rc2=over=>edit("scripts/rc-candidates.mjs",s=>s.replace(/ \{"?version"?:"0\.1\.0-rc\.2"[\s\S]*?\},\n/,()=>" "+JSON.stringify({...recorded(RC2),
  status:"reserved",tag:null,sourceCommit:null,digest:null,review:null,...over})+",\n"));
 const line=v=>'export const CANDIDATE="'+v+'";\n',select=v=>{if(v!==CANDIDATE)edit("scripts/pilot-bundle.mjs",s=>s.replace(line(CANDIDATE),line(v)))};
 select(selected);
 if(selected===RC1)for(const f of ["scripts/rc-candidates.mjs","marketplace/rc/EXPECTED_SHA.candidate"])edit(f,s=>s.replaceAll(RC1_DIGEST,digest));
 else rc2({status:"reviewed",sourceCommit:"a".repeat(40),digest,review:REVIEW});
 const commit=()=>{git("add","-A");git("commit","-qm","x");return git("rev-parse","HEAD")};
 git("init","-q");git("config","core.autocrlf","false");commit();
 let n=0;
 const cli=(args,over={},umask)=>{
  // The child inherits this process's umask: no shell is needed, so no path becomes shell text.
  const before=umask&&process.umask(parseInt(umask,8));
  try{return spawnSync(process.execPath,[path.join(root,"scripts","pilot-bundle.mjs"),...args],{encoding:"utf8",env:env(over),cwd:base})}
  finally{if(umask)process.umask(before)}
 };
 const build=(candidate=file,over,umask)=>{
  const out=path.join(base,name+"-"+n+++".tar"),r=cli(["--build",candidate,out],over,umask);
  return {...r,out,bytes:fs.existsSync(out)?fs.readFileSync(out):null};
 };
 return {root,git,edit,rc2,commit,file,digest,build,check:f=>cli(["--check",f])};
}
const main=repository("main"),first=main.build();
assert.equal(first.status,0,first.stderr);
// CI passes the real bundle; without it the stand-in bundle is used.
const real=process.env.PILOT_BUNDLE,subject=real?fs.readFileSync(real):first.bytes;

test("two builds of one commit give the same bytes; time zone, umask, file times and line endings do not matter",()=>{
 const other=path.join(base,"clone");
 execFileSync("git",["clone","-q","-c","core.autocrlf=true",main.root,other],{stdio:"ignore"});
 const second=main.build(main.file,{TZ:"Pacific/Kiritimati",LC_ALL:"C"},win?undefined:"077");
 assert.equal(second.status,0,second.stderr);assert.ok(second.bytes.equals(first.bytes));
 assert.ok(fs.readFileSync(path.join(other,ENTRIES[0]),"utf8").includes("\r\n"));
 const out=path.join(base,"clone.tar"),r=spawnSync(process.execPath,[path.join(other,"scripts","pilot-bundle.mjs"),"--build",main.file,out],{encoding:"utf8"});
 assert.equal(r.status,0,r.stderr);assert.ok(fs.readFileSync(out).equals(first.bytes));
});
test("the manifest lists every other file with its real hash, and names commit and candidate",()=>{
 const {members,manifest}=readBundle(first.bytes);
 assert.deepEqual(manifest.files.map(f=>f.path),[...members.keys()].filter(p=>p!=="MANIFEST.json"));
 for(const f of manifest.files)assert.equal(f.sha256,sha(members.get(f.path)),f.path);
 assert.equal(manifest.source.commit,main.git("rev-parse","HEAD"));
 assert.equal(manifest.candidate.sha256,main.digest);
 for(const e of ENTRIES)assert.ok(members.get(e).equals(fs.readFileSync(path.join(main.root,e))),e);
 const readme=members.get("README.md").toString("utf8");
 assert.equal(readme.split(main.digest).length,5);assert.ok(readme.includes(manifest.source.commit)&&/[\u10D0-\u10FF]/.test(readme));
 assert.ok(readme.includes('"$PWD/'+manifest.candidate.path+'"')&&readme.includes('"$PWD\\'+manifest.candidate.path.replaceAll("/","\\")+'"'));
});
test("a changed bundle is refused: one byte, a file, the manifest, an added or removed file, header, trailing data",()=>{
 const refused=(bytes,why)=>{const f=path.join(base,"bad.tar");fs.writeFileSync(f,bytes);const r=main.check(f);
  assert.equal(r.status,1);assert.match(r.stderr,why)};
 assert.equal(main.check(first.out).status,0);
 const flip=at=>{const b=Buffer.from(first.bytes);b[at]^=1;return b};
 for(const at of [0,105,150,260,first.bytes.length-1])refused(flip(at),/damaged-archive/);
 refused(Buffer.concat([first.bytes,Buffer.alloc(512)]),/damaged-archive/);
 refused(first.bytes.subarray(0,-512),/damaged-archive/);
 const setup="scripts/suliko-setup.sh",change=(edit)=>{const m=new Map(readTar(first.bytes));edit(m);return writeTar(m)};
 refused(change(m=>m.set(setup,Buffer.concat([m.get(setup),Buffer.from("\n")]))),/manifest-mismatch/);
 refused(change(m=>m.set("extra.sh",Buffer.from("x"))),/manifest-mismatch/);
 refused(change(m=>m.delete(setup)),/manifest-mismatch/);
 // The attacker also corrects the manifest: only the comparison with the commit can see that.
 refused(change(m=>{
  const evil=Buffer.from("echo changed\n"),doc=JSON.parse(m.get("MANIFEST.json"));
  Object.assign(doc.files.find(f=>f.path===setup),{bytes:evil.length,sha256:sha(evil)});
  m.set(setup,evil);m.set("MANIFEST.json",Buffer.from(JSON.stringify(doc,null,1)+"\n"));
 }),/not-the-bundle-of-this-commit/);
});
test("no bundle from a modified checkout, with an unreviewed or unselected candidate, or with rc.2 before its review",()=>{
 const f=repository("refuse",RC1),two=tarball("two",RC2),digest=sha(fs.readFileSync(two)),commit="a".repeat(40);
 const refused=(why,candidate)=>{const r=f.build(candidate);assert.equal(r.status,1);assert.match(r.stderr,why);assert.equal(r.bytes,null)};
 refused(/candidate-not-reviewed/,two);
 const status=over=>{f.rc2(over);f.commit()};
 f.edit("scripts/pilot-bundle.mjs",s=>s.replace('CANDIDATE="'+RC1+'"','CANDIDATE="'+RC2+'"'));f.commit();
 refused(/candidate-not-reviewed/,two);refused(/candidate-not-selected/);
 status({status:"building",sourceCommit:commit});refused(/candidate-not-reviewed/,two);
 status({status:"reviewed",sourceCommit:commit,digest:"b".repeat(64),review:REVIEW});refused(/candidate-not-reviewed/,two);
 status({status:"reviewed",sourceCommit:commit,digest});refused(/status-does-not-match-review/,two);
 status({status:"reviewed",sourceCommit:commit,digest,review:REVIEW});
 const ok=f.build(two);assert.equal(ok.status,0,ok.stderr);
 assert.equal(readBundle(ok.bytes).manifest.candidate.path,"candidate/suliko-hello-v0.1.0-rc.2.tar.gz");
 f.edit("scripts/pilot-bundle.mjs",s=>s.replace('CANDIDATE="'+RC2+'"','CANDIDATE="'+RC1+'"'));f.commit();
 refused(/candidate-not-selected/,two);
 f.edit("marketplace/rc/EXPECTED_SHA.candidate",t=>t.replace(f.digest,"c".repeat(64)));
 refused(/checkout-is-modified/);f.commit();refused(/candidate-source-not-reviewed/);
});
test("the bundle names a public tag only if there is one, and the BB versions of its own candidate",()=>{
 const look=(name,version,tag)=>{
  const f=repository(name,version);
  if(tag){f.rc2({status:"reviewed",sourceCommit:"a".repeat(40),digest:f.digest,review:REVIEW,tag});f.commit()}
  const r=f.build();assert.equal(r.status,0,r.stderr);
  const {members,manifest}=readBundle(r.bytes);
  return {c:manifest.candidate,readme:members.get("README.md").toString("utf8")};
 };
 const one=look("tagged",RC1);
 assert.equal(one.c.tag,RC1_TAG);assert.equal(one.c.origin,undefined);
 assert.ok(one.readme.includes("Suliko Hello `0.1.0-rc.1`: public tag / საჯარო ტეგი `suliko-hello/v0.1.0-rc.1`, commit `"+one.c.sourceCommit+"`"));
 assert.equal(one.readme.split("BB 0.49.0;").length+one.readme.split("BB 0.49.0-ზე მუშაობს").length,4);
 const two=look("untagged",RC2);
 assert.equal(two.c.tag,null);assert.match(two.c.origin,/^No public tag or release\. Built from sourceCommit;/);assert.equal(two.c.sourceCommit,"a".repeat(40));
 assert.ok(two.readme.includes("Suliko Hello `0.1.0-rc.2`: no public tag, for the owner's own trial only; built from commit"));
 assert.ok(two.readme.includes("commit-იდან `"+two.c.sourceCommit+"`")&&!two.readme.includes("suliko-hello/v")&&!two.readme.includes("rc.1"));
 assert.ok(two.readme.includes("works only on BB 0.49.0 / 0.52.0;")&&two.readme.includes("მხოლოდ BB 0.49.0 / 0.52.0-ზე მუშაობს;"));
 assert.equal(look("published",RC2,"refs/tags/suliko-hello/v0.1.0-rc.2").c.tag,"refs/tags/suliko-hello/v0.1.0-rc.2");
});

// The computed file list.
const list=(tree,entries=["scripts/a.mjs"])=>closure(entries,Object.keys(tree),f=>tree[f]);
test("the file list follows imports, script neighbours and folders, and stops at what it cannot follow",()=>{
 const root='import {b} from "./b.mjs";\nconst r=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");\n';
 const tree={"scripts/a.mjs":root+'path.join(r,"data","x");path.join(r,"lock");',"scripts/b.mjs":'await import("./c.mjs")',"scripts/c.mjs":"",
  "scripts/unused.mjs":"","data/x":"","data/y":"","lock/p.json":"","lock/q.json":""};
 assert.deepEqual(list(tree),["data/x","lock/p.json","lock/q.json","scripts/a.mjs","scripts/b.mjs","scripts/c.mjs"]);
 assert.deepEqual(list({"s/a.sh":'bash "$(cd -- "$(dirname -- "$0")" && pwd)/b.sh"\n# c.mjs',"s/b.sh":'node "$script_dir/c2.mjs"',"s/c.mjs":"","s/c2.mjs":"",
  "s/d.ps1":"& (Join-Path $PSScriptRoot 'e.mjs')","s/e.mjs":""},["s/a.sh","s/d.ps1"]),["s/a.sh","s/b.sh","s/c2.mjs","s/d.ps1","s/e.mjs"]);
 for(const [code,why] of [['import x from "left-pad"',/package-import/],["await import(name)",/unfollowed-load/],['createRequire(x)("./b.mjs")',/unfollowed-load/],
  ["import.meta.dirname",/unfollowed-load/],['import "./none.mjs"',/missing-file/],["read(import.meta.url)",/unfollowed-import.meta.url/],
  [root+"path.join(r,name)",/unfollowed-use-of-the-repository-folder/],[root+'path.join(r,"none")',/missing-file/]])
  assert.throws(()=>list({"scripts/a.mjs":code,"scripts/b.mjs":""}),why,code);
 assert.throws(()=>list({"s/a.sh":'bash "$script_dir/none.sh"'},["s/a.sh"]),/missing-file/);
 assert.throws(()=>list({"s/a.ps1":"Join-Path $PSScriptRoot $name"},["s/a.ps1"]),/unfollowed-PSScriptRoot/);
});

// Setup itself, from the bundle unpacked by the system's tar into a folder that knows no repository.
function unpack(name){
 const at=path.join(base,name);fs.mkdirSync(at);
 fs.writeFileSync(path.join(at,"b.tar"),subject);execFileSync("tar",["-xf","b.tar"],{cwd:at});
 const dir=path.join(at,NAME),{manifest}=readBundle(subject),home=path.join(at,"home");fs.mkdirSync(home);
 const candidate=path.join(dir,...manifest.candidate.path.split("/")),digest=manifest.candidate.sha256;
 const run=(command,args,over={})=>spawnSync(command,args,{cwd:dir,encoding:"utf8",timeout:120000,
  env:env({HOME:home,LOCALAPPDATA:home,USERPROFILE:home,BB_DATA_DIR:"",npm_config_offline:"true",npm_config_cache:path.join(at,"npm"),...over})});
 const provision=(file=candidate,want=digest)=>run(process.execPath,[path.join("scripts","d165-user-provision.mjs"),"--install","--plugin-sha",want,"--candidate-file",file]);
 return {at,dir,home,manifest,candidate,digest,run,provision,pwsh:(...a)=>run("pwsh",["-NoProfile","-NonInteractive","-File",path.join("scripts","suliko-setup.ps1"),...a])};
}
test("the unpacked bundle holds exactly the listed bytes and is outside any Git checkout",()=>{
 const b=unpack("bytes");
 for(const f of b.manifest.files)assert.equal(sha(fs.readFileSync(path.join(b.dir,f.path))),f.sha256,f.path);
 assert.notEqual(spawnSync("git",["rev-parse"],{cwd:b.dir}).status,0);
});
// Setup accepts only this Node and no root user. CI must meet both; elsewhere the reason is shown.
const unsuitable=process.versions.node!=="22.19.0"?"needs Node 22.19.0":process.getuid?.()===0?"needs a normal user":false;
if(process.env.PILOT_REQUIRE)assert.equal(unsuitable,false);
const cause=r=>/^D165_SAFE_PROVISION_CAUSE=(\S+)/m.exec(r.stderr)?.[1]??r.stderr;
test("the plugin part of setup verifies the candidate and the npm lock with the files of the bundle only",{skip:unsuitable},()=>{
 const b=unpack("provision"),sub=win?path.join(b.home,"SulikoIDE"):path.join(b.home,".local","share","suliko-ide");
 const none=b.provision();
 assert.match(none.stdout,/D165_STAGE=candidate-archive-verified/,none.stderr);assert.equal(fs.existsSync(path.join(sub,"UserSetup")),false);
 // A stand-in for BB, never started: setup then goes on to the lock and stops at the network, which is off.
 const app=win?path.join(sub,"InstalledBB","bb.exe"):process.platform==="darwin"?path.join(b.home,"Applications","bb.app","Contents","MacOS","bb"):path.join(sub,"bb-x86_64.AppImage");
 fs.mkdirSync(path.dirname(app),{recursive:true});fs.writeFileSync(app,"stand-in");
 const attempt=()=>{const r=b.provision();fs.rmSync(path.join(sub,"UserSetup"),{recursive:true,force:true});return r};
 assert.equal(cause(attempt()),"published-npm-install");
 // The same run notices every kind of missing or changed file, so its success above means something.
 for(const [file,why] of [["scripts/d197-bb-cli-lock/package-lock.json",/^unclassified$/],["marketplace/rc/EXPECTED_SHA",/^unclassified$/],
  ["scripts/d215-rc-pin.mjs",/ERR_MODULE_NOT_FOUND/]]){
  const p=path.join(b.dir,file),bytes=fs.readFileSync(p);
  fs.rmSync(p);assert.match(cause(attempt()),why,file);
  fs.writeFileSync(p,bytes);
 }
 fs.appendFileSync(path.join(b.dir,"scripts/d197-bb-cli-lock/package-lock.json"),"\n");
 assert.equal(cause(attempt()),"unreviewed-npm-lock-source");
 fs.appendFileSync(b.candidate,"x");
 assert.equal(cause(b.provision()),"candidate-digest-mismatch");
 assert.equal(cause(b.provision(b.candidate,sha(fs.readFileSync(b.candidate)))),"unclassified","its own digest, but no reviewed one");
});
test("suliko-setup.sh from the bundle checks its arguments and data, and reaches the BB download",{skip:win?"Windows uses suliko-setup.ps1":unsuitable},()=>{
 const b=unpack("posix"),log=path.join(b.at,"curl.log"),bin=path.join(b.at,"bin"),setup=(...a)=>b.run("bash",["scripts/suliko-setup.sh",...a],
  {PATH:[bin,path.dirname(process.execPath),process.env.PATH].join(path.delimiter)});
 fs.mkdirSync(bin);fs.writeFileSync(path.join(bin,"curl"),`#!/bin/sh\nprintf '%s\\n' "$*" >>'${log}'\nexit 7\n`,{mode:0o755});
 const dry=setup("--dry-run");assert.equal(dry.status,0,dry.stderr);assert.match(dry.stdout,/^PREVIEW ONLY/);
 assert.match(setup("--install","--plugin-sha","bad","--candidate-file",b.candidate).stderr,/explicit SHA256/);
 assert.match(setup("--install","--plugin-sha",b.digest,"--candidate-file",path.join(b.dir,"none")).stderr,/must be regular/);
 const gone=setup("--uninstall");assert.equal(gone.status,0,gone.stderr);
 if(process.platform!=="linux")return; // On macOS the next step would install the real app.
 const install=()=>setup("--install","--plugin-sha",b.digest,"--candidate-file",b.candidate);
 const r=install();assert.notEqual(r.status,0);
 assert.match(fs.readFileSync(log,"utf8"),/^[^\n]*https:\/\/github\.com\/get-bb\/bb\/releases\/download\/\S+\n$/,r.stderr);
 assert.equal(fs.existsSync(path.join(b.home,".local","share","suliko-ide","UserSetup")),false);
 for(const f of ["d112-bb-data-guard.mjs","d112-bb-data-check.sh","suliko-stage-linux.sh"]){
  const p=path.join(b.dir,"scripts",f),bytes=fs.readFileSync(p);
  fs.rmSync(p);fs.rmSync(log,{force:true});install();assert.equal(fs.existsSync(log),false,f);
  fs.writeFileSync(p,bytes);
 }
});
test("suliko-setup.ps1 from the bundle checks its arguments and the candidate",{skip:!win?"Windows only":unsuitable},()=>{
 const b=unpack("windows"),dry=b.pwsh("-DryRun");
 assert.equal(dry.status,0,dry.stderr);
 const install=(digest,file=b.candidate)=>{const r=b.pwsh("-Install","-PluginSha",digest,"-CandidateFile",file);assert.notEqual(r.status,0);return r.stderr.replace(/\x1b\[[\d;]*m/g,"").replace(/[\s|]+/g," ")};
 assert.match(install("bad"),/lowercase SHA256/);
 assert.match(install("a".repeat(64)),/candidate digest mismatch/);
 // Candidate and Node accepted; without the explicit consent nothing is installed.
 assert.match(install(b.digest),/AllowUnsignedVerified/);
 assert.equal(fs.existsSync(path.join(b.home,"SulikoIDE")),false);
});

// Each mutation is a way to reach a file that the list cannot follow: the build must stop, not omit it.
test("shell script-folder forms are followed to a literal file or stop the build",()=>{
 const own='"$(cd -- "$(dirname -- "$0")" && pwd)"',def="here="+own+"\n";
 assert.deepEqual(list({"s/a.sh":'script_dir='+own+'\nx "$script_dir/pins.json" "${script_dir}/../lib/x"\nbash "$0" --again\n',
  "s/pins.json":"","lib/x":""},["s/a.sh"]),["lib/x","s/a.sh","s/pins.json"]);
 assert.deepEqual(list({"s/a.sh":def+'. "$here"/b.sh',"s/b.sh":""},["s/a.sh"]),["s/a.sh","s/b.sh"]);
 for(const code of ['bash "$script_dir/$name.sh"','bash "$script_dir/pre-$name.sh"','cd "$script_dir"',def+'bash "$here/$name"','bash "${0%/*}/b.sh"',
  'bash "$PWD/b.sh"','bash "$(pwd)/b.sh"','cat "$(dirname -- "$0")/b.sh"','d="${BASH_SOURCE[0]}"','x "$(cd -- "$(dirname -- "$0")" && pwd)/$f"'])
  assert.throws(()=>list({"s/a.sh":code,"s/b.sh":""},["s/a.sh"]),/unfollowed-script-folder/,code);
 assert.throws(()=>list({"s/a.sh":'cat "$script_dir/pins.json"'},["s/a.sh"]),/missing-file/);
});
test("reads by the current folder or argv[1] stop the build; the known harmless forms do not",()=>{
 const main='import.meta.url';
 for(const code of ['if(process.argv[1]?.endsWith("a.mjs"))go(process.argv.slice(2))','if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath('+main+'))go()',
  'spawn(x,[],{cwd:process.cwd()})','run(process.execPath,["-e",code],process.cwd(),64)',`const p="fetch('http://127.0.0.1:'+process.argv[1]+'/v')"`,'readFileSync("/etc/x")'])
  assert.deepEqual(list({"scripts/a.mjs":code}),["scripts/a.mjs"],code);
 for(const code of ['read(path.join(process.cwd(),"pins.json"))','const d=process.cwd();','read(process.cwd()+"/x")','read(path.dirname(process.argv[1]))',
  'read(process.argv[1]+".json")','const [,self]=process.argv;','process.argv.slice(1)','const {argv}=process;','readFileSync("pins.json")','fs.openSync("x/y")','path.resolve("pins.json")'])
  assert.throws(()=>list({"scripts/a.mjs":code}),/unfollowed-cwd-or-argv/,code);
});
test("the doctor's tested-version record is followed from its literal list",()=>{
 const tree=f=>fs.readFileSync(path.join(repo,f),"utf8"),tracked=["scripts/d113-tested-bb.mjs","scripts/d197-bb-cli-lock/package.json","config/bb-compat/recorded-newer-bb.json"];
 assert.deepEqual(closure([tracked[0]],tracked,tree),[...tracked].sort());
 assert.throws(()=>closure([tracked[0]],tracked,f=>tree(f).replace("REPOSITORY_READS=[","OTHER=[")),/unfollowed-use-of-the-repository-folder/);
 assert.throws(()=>closure([tracked[0]],tracked.slice(0,2),tree),/missing-file config/);
 // A read that the list does not name stops the build, by whichever way it reaches the file.
 for(const [extra,why] of [['read(repo,"SECURITY.md");',/unreviewed-use-of-the-repository-folder/],
  ['const more=root=>read(root,"SECURITY.md");',/unreviewed-read/],['const more=root=>fs.readFileSync(path.join(root,"SECURITY.md"));',/unreviewed-read/],
  ['const more=root=>fs["readFileSync"](root+"/SECURITY.md");',/unreviewed-read/]])
  assert.throws(()=>closure([tracked[0]],tracked,f=>f===tracked[0]?tree(f)+extra+"\n":tree(f)),why,extra);
 // No other script may switch the count off with such a list.
 assert.throws(()=>list({"scripts/a.mjs":'const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");\nexport const REPOSITORY_READS=["x.json"];\nread(repo,"y.json");',"x.json":""}),
  /repository-reads-list-not-allowed/);
});
test("the README keeps dry run, install and uninstall in separate blocks, in both languages",()=>{
 const blocks=[...text("docs/release/pilot-bundle-readme.md").matchAll(/^```\w+\n([\s\S]*?)^```$/gm)].map(m=>m[1]);
 for(const step of [/--dry-run|-DryRun/,/--install|-Install /,/--uninstall|-Uninstall/]){
  const holding=blocks.filter(b=>step.test(b));assert.equal(holding.length,4,String(step));
  for(const b of holding)assert.equal(b.trim().split("\n").length,1,b);
 }
});

// The doctor from the unpacked bundle, run by the README's own block against a stand-in for BB on its ports.
test("the doctor of the unpacked bundle passes as the README says, with no repository",{skip:unsuitable||(process.platform==="darwin"&&"CI has no macOS run")},async t=>{
 const b=unpack("doctor"),sub=win?path.join(b.home,"SulikoIDE"):path.join(b.home,".local","share","suliko-ide"),pkg=path.join(sub,"UserSetup","cli","node_modules","bb-app");
 fs.mkdirSync(path.join(sub,"UserData"),{recursive:true});fs.mkdirSync(pkg,{recursive:true});
 fs.writeFileSync(path.join(pkg,"package.json"),JSON.stringify({name:"bb-app",version:"0.49.0",bin:{bb:"bb.js"}}));
 const rows=["suliko-hello"].map(id=>({id,enabled:true,status:"running"}));
 fs.writeFileSync(path.join(pkg,"bb.js"),"console.log("+JSON.stringify(JSON.stringify({plugins:rows}))+")");
 const readme=readBundle(subject).members.get("README.md").toString("utf8");
 const block=[...readme.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].find(m=>m[1]===(win?"powershell":"bash")&&m[2].includes("suliko-doctor.mjs"))[2];
 // What a finished setup and a started BB leave behind: the marker, the saved telemetry choice, the
 // daemon's listener, then the server that names Suliko's data folder, and its runtime record.
 const data=path.join(sub,"UserData"),ports=[];
 fs.writeFileSync(path.join(sub,"UserSetup",".suliko-owned-v1"),"SULIKO-IDE-OWN-PROVISION-v1 "+"a".repeat(64)+"\n");
 fs.writeFileSync(path.join(data,"env.json"),JSON.stringify({env:{BB_TELEMETRY:"false"}}));
 for(let n=0;n<2;n++){
  const server=http.createServer((q,r)=>r.end(JSON.stringify({currentVersion:"0.49.0",dataDir:data,hostDaemonPort:ports[0]})));
  await new Promise((ok,no)=>server.once("error",no).listen(0,"127.0.0.1",ok));
  ports.push(server.address().port);
  fs.writeFileSync(path.join(data,"bb-app-runtime.json"),JSON.stringify({serverUrl:"http://127.0.0.1:"+ports[n]}));
  t.after(()=>{server.closeAllConnections();server.close()});
 }
 const [command,args]=win?["pwsh",["-NoProfile","-NonInteractive","-Command",block]]:["bash",[]];
 // Every BB_ setting comes from the README block, none from this process.
 const clean=Object.fromEntries(Object.entries(env({HOME:b.home,LOCALAPPDATA:b.home,PATH:path.dirname(process.execPath)+path.delimiter+process.env.PATH})).filter(([k])=>!k.startsWith("BB_")));
 const child=spawn(command,args,{cwd:b.dir,env:clean});
 child.stdin.end(win?"":block); // bash reads the README block from stdin, not as a shell command line.
 let out="",err="";child.stdout.on("data",d=>out+=d);child.stderr.on("data",d=>err+=d);
 const status=await new Promise(ok=>child.on("close",ok));
 assert.equal(status,0,err+out);
 const report=JSON.parse(out);assert.equal(report.status,"live-owned-bb-pass");
 // The doctor knows tested versions and must find its record in the bundle.
 assert.equal(report.bbCompat.status,"tested",err);
});

// The workflow that builds and, on main, signs. That only main signs is checked in d110-candidate-statement.test.mjs.
const text=f=>fs.readFileSync(path.join(repo,f),"utf8").replaceAll("\r\n","\n"),FLOW=".github/workflows/pilot-bundle.yml",flow=text(FLOW);
const job=(s,name)=>(s.split("\n  "+name+":\n")[1]??"").split(/^ {0,2}[\w#-]/m)[0];
test("the workflow builds rc.1 exactly as the reviewed D293 job does, and compares two bundles",()=>{
 const plain=s=>s.replace(/@[a-f0-9]{40}/g,"@pin").replace(/name: [\w-]+-candidate\n/,"name: X\n");
 const theirs=job(text(".github/workflows/d293-windows-existing-bb-gate.yml"),"candidate");
 assert.ok(theirs.length>1000);assert.equal(plain(job(flow,"candidate")),plain(theirs));
 const compare=job(flow,"compare");
 assert.ok(compare.includes('cmp -- "$a" "$b"')&&compare.includes('--check "$a"')&&job(flow,"bundle").includes("build: [a, b]"));
 // One workflow of this same commit is called, and every other action is pinned.
 const uses=[...flow.matchAll(/uses: (\S+)/g)].map(m=>m[1]),local=uses.filter(u=>u.startsWith("./"));
 assert.deepEqual(local,["./.github/workflows/rc2-candidate.yml"]);
 for(const u of uses.filter(u=>!local.includes(u)))assert.match(u,/@[a-f0-9]{40}$/);
 assert.equal(flow.split("actions/checkout@").length,flow.split("persist-credentials: false").length);
 for(const m of flow.matchAll(/runs-on: (.*)/g))assert.match(m[1],/^(ubuntu-24\.04|\$\{\{ matrix\.os \}\})$/);
 assert.ok(flow.includes("        os: [ubuntu-24.04, windows-2025]\n"));
 assert.doesNotMatch(flow,/continue-on-error|\|\| true|secrets\./);
});
test("the one line in pilot-bundle.mjs decides which built candidate is bundled",()=>{
 assert.ok(job(flow,"rc2").includes("    uses: ./.github/workflows/rc2-candidate.yml\n    with:\n      pilot_only: true\n"));
 const bundle=job(flow,"bundle");
 assert.match(bundle,/^    needs: \[candidate, rc2\]$/m);
 assert.ok(bundle.includes('version="$(node scripts/pilot-bundle.mjs --candidate)"\n')&&bundle.includes("VERSION: ${{ steps.which.outputs.version }}\n"));
 for(const [version,name] of [[RC1,"pilot-candidate"],[RC2,"rc2-verified-candidate"]])
  assert.ok(bundle.includes("        if: steps.which.outputs.version == '"+version+"'\n        with:\n          name: "+name+"\n"),version);
 assert.ok(bundle.includes('--build "$RUNNER_TEMP/candidate/suliko-hello-v$VERSION.tar.gz" '));
 const r=spawnSync(process.execPath,[path.join(repo,"scripts","pilot-bundle.mjs"),"--candidate"],{encoding:"utf8"});
 assert.equal(r.stdout,CANDIDATE+"\n");assert.ok([RC1,RC2].includes(CANDIDATE));
});
test("signing needs every check, signs the compared bytes, and verifies as the published command does",()=>{
 const sign=job(flow,"attest");
 assert.match(sign,/^    needs: \[compare, native\]$/m);
 assert.doesNotMatch(sign,/actions\/checkout@.*\n(?!.*\n.*persist-credentials: false)/);
 const order=["EXPECTED: ${{ needs.compare.outputs.sha256 }}",`printf '%s  %s\\n' "$EXPECTED" ${NAME}.tar | sha256sum -c -`,"actions/attest@","subject-path: "+NAME+".tar",
  "gh attestation verify "+NAME+".tar","--source-digest \"$GITHUB_SHA\"","d089-attestation-subject.mjs"].map(x=>sign.indexOf(x));
 assert.ok(order.every((x,i)=>x>0&&(!i||x>order[i-1])),String(order));
 const doc=text("docs/release/PILOT-BUNDLE.md");
 const command="gh attestation verify "+NAME+".tar --repo dol-1/suliko-ide-ci --signer-workflow dol-1/suliko-ide-ci/"+FLOW+" --source-ref refs/heads/main --deny-self-hosted-runners --source-digest COMMIT";
 assert.equal(doc.split(command).length,5,"owner, Linux, macOS and Windows");
 const flat=sign.replace(/\s*\\\n\s*/g," ").replaceAll('"',"").replaceAll("$GITHUB_REPOSITORY","dol-1/suliko-ide-ci").replaceAll("$GITHUB_REF","refs/heads/main").replaceAll("$GITHUB_SHA","COMMIT");
 assert.ok(flat.includes(command),"the workflow runs the published command");
});
test("nothing in the workflows can create a release or tag, and every bundled file starts the workflow",()=>{
 assert.doesNotMatch(flow,/gh release|gh api|git (?:tag|push)|contents: write|packages: write|action-gh-release|create-release|^  (?:release|schedule):/m);
 const on=readPushTrigger(flow);
 for(const branch of ["main","fix/x","feat/x","cc/x"])assert.ok(matchBranch(branch,on),branch);
 const own=["scripts/pilot-bundle.mjs","scripts/pilot-bundle.test.mjs","docs/release/pilot-bundle-readme.md","docs/release/PILOT-BUNDLE.md",".github/workflows/rc2-candidate.yml",FLOW];
 const loaded=readBundle(first.bytes).manifest.files.map(f=>f.path).filter(p=>p!=="README.md"&&!p.startsWith("candidate/"));
 for(const f of [...own,...loaded])assert.ok(matchPath(f,on.paths),f);
});
