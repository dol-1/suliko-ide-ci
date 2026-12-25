// What the owner meets first: the read-only check (--dry-run) and the menu entry "Suliko IDE".
// Synthetic home folders only: no download, no BB, no real Node.js check is faked in the product.
// Windows runs the source checks here; its native cases are in d293-windows-existing-bb.test.ps1.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {RC1_DIGEST} from "./d166-rc1-source.mjs";
import {LOCK_SHA256,SERVER_PORTS,bundleProblems,npmProblems,settingsProblems} from "./setup-preflight.mjs";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const win=process.platform==="win32",posix={skip:win?"POSIX setup script":false},root=process.getuid?.()===0;
const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"suliko easy ")));
fs.chmodSync(base,0o755);
test.after(()=>fs.rmSync(base,{recursive:true,force:true}));
const text=f=>fs.readFileSync(path.join(repo,f),"utf8").replaceAll("\r\n","\n");
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
// The real scripts; only the digest of rc.1 is replaced by that of a stand-in file, and in
// d165-user-provision.mjs the Node version and the root check, so that it can run here.
const bundle=path.join(base,"bundle"),archive=path.join(bundle,"candidate.tar.gz");
for(const d of ["scripts","marketplace"])fs.cpSync(path.join(repo,d),path.join(bundle,d),{recursive:true});
{
 const src=path.join(base,"src","suliko-hello");fs.mkdirSync(src,{recursive:true});
 for(let i=0;i<12;i++)fs.writeFileSync(path.join(src,"f"+i),"x");
 // Relative names: GNU tar on Windows takes "C:" for the name of a remote computer.
 assert.equal(spawnSync("tar",["-czf","c.tar.gz","suliko-hello"],{cwd:path.dirname(src)}).status,0);
 fs.renameSync(path.join(path.dirname(src),"c.tar.gz"),archive);
}
const digest=sha(fs.readFileSync(archive));
const edit=(f,pairs)=>{
 let s=fs.readFileSync(path.join(bundle,f),"utf8");
 for(const [a,b] of pairs){assert.ok(s.includes(a),f+": "+a);s=s.replaceAll(a,b)}
 fs.writeFileSync(path.join(bundle,f),s);
};
for(const f of ["scripts/rc-candidates.mjs","marketplace/rc/EXPECTED_SHA.candidate"])edit(f,[[RC1_DIGEST,digest]]);
edit("scripts/d165-user-provision.mjs",[['process.versions.node!=="22.19.0"',"false"],["process.getuid()===0","false"]]);

const bin=(name,files)=>{
 const d=path.join(base,"bin-"+name);fs.mkdirSync(d,{recursive:true});
 for(const [f,s] of Object.entries(files))fs.writeFileSync(path.join(d,f),s,{mode:0o755});
 return d;
};
const node=v=>"#!/bin/sh\n[ \"$1\" = --version ] && { echo "+v+"; exit 0; }\nexec '"+process.execPath+"' \"$@\"\n";
const none="#!/bin/sh\nexit 127\n",ok=win?"":bin("node-ok",{node:node("v22.19.0")});
const other=win?"":bin("node-other",{node:node("v24.1.0")}),missing=win?"":bin("node-none",{node:none});
const uname=(s,m)=>"#!/bin/sh\ncase \"$1\" in -s) echo "+s+";; -m) echo "+m+";; esac\n";
const mac=win?"":bin("mac",{uname:uname("Darwin","arm64")}),linux=win?"":bin("linux",{uname:uname("Linux","x86_64"),ss:"#!/bin/sh\n"});
let n=0;
const newHome=()=>{const h=path.join(base,"home "+n++);fs.mkdirSync(h);return h};
const put=(home,rel,bytes)=>{const f=path.join(home,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes);return f};
// Not readdirSync's own recursion: that one follows links, here also back into their own parent.
const names=(d,rel="")=>fs.readdirSync(path.join(d,rel),{withFileTypes:true}).flatMap(x=>[path.join(rel,x.name),...(x.isDirectory()?names(d,path.join(rel,x.name)):[])]).sort();
const tree=d=>names(d).map(f=>{
 const at=path.join(d,f),s=fs.lstatSync(at);
 return f+"|"+s.mode+"|"+s.mtimeMs+"|"+(s.isSymbolicLink()?fs.readlinkSync(at):s.isFile()?sha(fs.readFileSync(at)):"");
});
// Setup refuses root, so a root test process drops to nobody.
function run(home,args,{bins=[ok,linux],asRoot=false,script="suliko-setup.sh",env={}}={}){
 if(root)spawnSync("chown",["-Rh","65534:65534",home]);
 const {BB_DATA_DIR:_unused,...rest}=process.env;
 return spawnSync("bash",[path.join(bundle,"scripts",script),...args],{cwd:base,encoding:"utf8",timeout:60000,
  env:{...rest,HOME:home,TMPDIR:os.tmpdir(),PATH:[...bins,process.env.PATH].join(path.delimiter),...env},...(root&&!asRoot?{uid:65534,gid:65534}:{})});
}
const full=["--dry-run","--plugin-sha",digest,"--candidate-file",archive];
const ids=r=>[...r.stdout.matchAll(/^\d+\. \[([a-z-]+)\]/gm)].map(m=>m[1]).sort();
function check(home,args=full,over){
 if(root)spawnSync("chown",["-Rh","65534:65534",home]);
 const before=tree(home),r=run(home,args,over);
 assert.deepEqual(tree(home),before,"the check changed something");assert.equal(r.stderr,"");
 return r;
}

const table=new Map(text("scripts/setup-preflight.tsv").trimEnd().split("\n").map(l=>{const [id,...rest]=l.split("\t");return [id,rest]}));
test("every text exists in both languages, and every id that is used has a text",()=>{
 for(const [id,cols] of table){
  assert.equal(cols.length,4,id);const [en,enNext,ka,kaNext]=cols;
  assert.ok(cols.every(c=>c.trim()===c&&c),id);
  assert.match(ka,/[\u10D0-\u10FF]/,id);assert.doesNotMatch(en+enNext,/[\u10D0-\u10FF]/,id);
  assert.equal(enNext==="-",kaNext==="-",id);assert.equal(enNext==="-",id.startsWith("note-"),id+": every problem has a next step");
  if(enNext!=="-")assert.match(kaNext,/[\u10D0-\u10FF]/,id);
  for(const [a,b] of [[en,ka],[enNext,kaNext]])assert.equal(a.split("{}").length,b.split("{}").length,id);
 }
 const used=new Set([...text("scripts/suliko-preflight.sh").matchAll(/preflight_(?:problem (?:all|plugin)|say -) ([a-z-]+)/g)].map(m=>m[1]));
 const ps=[...text("scripts/suliko-preflight.ps1").matchAll(/(?:Add-Problem '(?:all|plugin)'|Write-Note) '([a-z-]+)'(?! '' \$said)/g)].map(m=>m[1]);
 const js=[...text("scripts/setup-preflight.mjs").matchAll(/\["([a-z]+-[a-z-]+)",/g)].map(m=>m[1]).filter(x=>!x.includes("."));
 assert.ok(used.size>15&&ps.length>12&&js.length>4);
 for(const id of [...used,...ps,...js])assert.ok(table.has(id),id);
 const all=new Set([...used,...ps,...js]);for(const id of table.keys())assert.ok(all.has(id),"unused text "+id);
});
test("a clean computer: no problem, exit 0, nothing changed",posix,()=>{
 for(const bins of [[ok,linux],[ok,mac]]){
  const r=check(newHome(),full,{bins});
  assert.equal(r.status,0,r.stdout);assert.deepEqual(ids(r),[]);
  assert.match(r.stdout,/^PREVIEW ONLY \| official BB 0\.49\.0/);assert.match(r.stdout,/SULIKO_PREFLIGHT problems=0\nNo problem was found/);
  assert.match(r.stdout,/პრობლემა ვერ მოიძებნა/);
 }
});
test("all problems are listed in one run, each in both languages with a next step",posix,async t=>{
 const home=newHome(),foreign=path.join(base,"elsewhere");fs.mkdirSync(foreign);
 put(home,".local/share/suliko-ide/UserData/env.json","[]");put(home,".local/share/suliko-ide/UserData/config.json",'{"serverUrl":"http://127.0.0.1:1"}');
 put(home,".local/share/suliko-ide/UserSetup/x","x");
 put(home,".local/bin/suliko-bb-desktop","my own script");
 put(home,".cache/suliko-ide/bb-0.49.0-x86_64.AppImage","not BB");
 const server=net.createServer();await new Promise((good,bad)=>server.once("error",bad).listen(+SERVER_PORTS.linux+1,"127.0.0.1",good));
 t.after(()=>server.close());
 const args=["--dry-run","--plugin-sha","a".repeat(64),"--candidate-file",archive];
 // spawnSync would block the listener's accept, but not the kernel's: the connection still succeeds.
 const r=check(home,args,{bins:[other,linux]});
 assert.equal(r.status,4,r.stdout);
 assert.deepEqual(ids(r),["bb-files","bb-redirected","bb-settings-unusable","cache-unusable","candidate-digest","node-other","port-busy","suliko-installed"]);
 assert.match(r.stdout,/SULIKO_PREFLIGHT problems=8\n/);
 assert.equal(r.stdout.match(/What to do: /g).length,7);assert.equal(r.stdout.match(/რა გააკეთოთ: /g).length,7);
 assert.match(r.stdout,/\[bb-files\] Refusing unrelated launcher/);
 assert.match(r.stdout,/port 38907/);assert.ok(!r.stdout.includes(home),"no path of the user");
});
test("macOS: a BB in ~/Applications, an earlier Suliko and linked folders are named",posix,()=>{
 const bins=[ok,mac],owner="Applications/.suliko-owned-bb-0.49.0-arm64.sha256";
 const record="SULIKO-IDE-MAC-USER-APP-v1 bb-0.49.0-arm64.dmg 5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17\n";
 let h=newHome();put(h,"Applications/bb.app/Contents/x","x");
 for(const args of [["--dry-run"],full]){const r=check(h,args,{bins});assert.equal(r.status,4);assert.deepEqual(ids(r),["bb-exists"]);assert.match(r.stdout,/keep it and do not install Suliko/)}
 put(h,owner,record);assert.deepEqual(ids(check(h,full,{bins})),["suliko-installed"]);
 fs.rmSync(path.join(h,"Applications/bb.app"),{recursive:true});assert.deepEqual(ids(check(h,full,{bins})),["suliko-installed"]);
 h=newHome();fs.symlinkSync(base,path.join(h,"Applications"));fs.symlinkSync(base,path.join(h,".cache"));
 assert.deepEqual(ids(check(h,full,{bins})),["folder-linked","folder-linked"]);
});
test("Node.js: missing or another version has one next step that leaves the user's own Node.js alone",posix,()=>{
 for(const system of [linux,mac]){
  let r=check(newHome(),full,{bins:[missing,system]});
  assert.equal(r.status,4);assert.deepEqual(ids(r),["node-missing"]);assert.match(r.stdout,/Not checked, because it needs Node\.js 22\.19\.0/);
  assert.match(r.stdout,system===mac?/node-v22\.19\.0\.pkg/:/https:\/\/nodejs\.org\/dist\/v22\.19\.0\//);
  r=check(newHome(),full,{bins:[other,system]});
  assert.equal(r.status,4);assert.deepEqual(ids(r),["node-other"]);assert.doesNotMatch(r.stdout,/Not checked, because it needs Node/);
  const line=/also before an uninstall: (.*)$/m.exec(r.stdout)[1];
  assert.equal(spawnSync("bash",["-nc",line]).status,0);assert.match(line,system===mac?/darwin-arm64\.tar\.gz/:/linux-x64\.tar\.gz/);
  // Run it with a stand-in for curl: the new Node.js is first in PATH, and the check accepts it.
  const at=fs.mkdtempSync(path.join(base,"node ")),pack=path.join(at,"node-v22.19.0-x","bin");fs.mkdirSync(pack,{recursive:true});
  fs.writeFileSync(path.join(pack,"node"),node("v22.19.0"),{mode:0o755});
  assert.equal(spawnSync("tar",["-czf",path.join(at,"n.tar.gz"),"node-v22.19.0-x"],{cwd:at}).status,0);
  const fake=bin("curl-"+path.basename(at).replaceAll(" ",""),{curl:"#!/bin/sh\ncat '"+path.join(at,"n.tar.gz")+"'\n"}),h=path.join(at,"home");fs.mkdirSync(h);
  const out=spawnSync("bash",["-c",line+"\nnode --version"],{encoding:"utf8",env:{...process.env,HOME:h,PATH:[fake,other,process.env.PATH].join(path.delimiter)}});
  assert.equal(out.stdout,"v22.19.0\n",out.stderr);
 }
});
test("without a candidate the same check is about BB alone; Node.js and the plugin folder are listed, but do not count",posix,()=>{
 const h=newHome();put(h,".local/share/suliko-ide/UserSetup/x","x");
 let r=check(h,["--dry-run"],{bins:[missing,linux]});
 assert.equal(r.status,0,r.stdout);assert.deepEqual(ids(r),["node-missing","suliko-installed"]);
 assert.match(r.stdout,/SULIKO_PREFLIGHT problems=0 plugin-only=2\n/);assert.match(r.stdout,/stop only the setup with the Suliko plugin/);
 assert.match(r.stdout,/--dry-run in place of --install/);
 r=check(newHome(),[],{});assert.equal(r.status,0);assert.match(r.stdout,/plugin-only=0/);
});
test("unsupported computers, root and an unusable home folder are problems too",posix,()=>{
 let r=check(newHome(),full,{bins:[ok,bin("arm",{uname:uname("Linux","aarch64"),ss:"#!/bin/sh\n"})]});
 assert.equal(r.status,4);assert.deepEqual(ids(r),["unsupported-computer"]);assert.match(r.stdout,/Linux aarch64/);
 for(const home of ["","relative",path.join(base,"no such home")]){
  r=run(newHome(),full,{env:{HOME:home}});assert.equal(r.status,4,r.stderr);assert.deepEqual(ids(r),["home-unusable"]);
 }
 r=spawnSync("bash",["-c",'unset HOME; exec bash "$@"',"x",path.join(bundle,"scripts","suliko-setup.sh"),"--dry-run"],{encoding:"utf8"});
 assert.equal(r.status,4,r.stderr);assert.ok(ids(r).includes("home-unusable"));
 if(root)assert.deepEqual(ids(run(newHome(),full,{asRoot:true})),["admin-account"]);
});
test("wrong arguments: exit 2 and no check",posix,()=>{
 for(const args of [["--dry-run","--other"],["--dry-run","--plugin-sha"],["--dry-run","--plugin-sha","bad","--candidate-file",archive],
  ["--dry-run","--plugin-sha",digest],["--dry-run","--plugin-sha",digest,"--candidate-file","relative"],[...full,"--plugin-sha",digest],["--dry-run","--install"]]){
  const r=run(newHome(),args);assert.equal(r.status,2,args.join(" "));assert.doesNotMatch(r.stdout,/SULIKO_PREFLIGHT/);
 }
});
// The same broken folder for both sides: what d165-user-provision.mjs refuses, the check must name.
const sub=".local/share/suliko-ide/";
const refusals={
 "env.json that is a list":[h=>put(h,sub+"UserData/env.json","[]"),"unusable-bb-env-file","bb-settings-unusable"],
 "env.json with another key":[h=>put(h,sub+"UserData/env.json",'{"env":{},"x":1}'),"unusable-bb-env-file","bb-settings-unusable"],
 "env.json with a number":[h=>put(h,sub+"UserData/env.json",'{"env":{"A":1}}'),"unusable-bb-env-file","bb-settings-unusable"],
 "env.json as a link":[h=>{const f=put(h,"mine.json",'{"env":{}}');fs.mkdirSync(path.join(h,sub+"UserData"),{recursive:true});fs.symlinkSync(f,path.join(h,sub+"UserData/env.json"))},null,"bb-settings-unusable"],
 "config.json that is broken":[h=>put(h,sub+"UserData/config.json","{"),"unusable-bb-config-file","bb-settings-unusable"],
 "config.json with another server":[h=>put(h,sub+"UserData/config.json",'{"serverUrl":"http://127.0.0.1:9"}'),"bb-server-redirected","bb-redirected"],
 "env.json with another server":[h=>put(h,sub+"UserData/env.json",'{"env":{"BB_SERVER_URL":"http://x"}}'),"bb-server-redirected","bb-redirected"],
 "env.json with another program":[h=>put(h,sub+"UserData/env.json",'{"env":{"BB_CLI":"/x"}}'),"bb-server-redirected","bb-redirected"],
 "env.json with another data folder":[h=>put(h,sub+"UserData/env.json",'{"env":{"BB_DATA_DIR":"/x"}}'),"bb-server-redirected","bb-redirected"],
 "UserData as a link":[h=>{fs.mkdirSync(path.join(h,sub),{recursive:true});fs.symlinkSync(base,path.join(h,sub+"UserData"))},"redirected-user-data","folder-linked"],
 "an earlier plugin setup":[h=>fs.mkdirSync(path.join(h,sub+"UserSetup"),{recursive:true}),"existing-provision-root-refused","suliko-installed"],
 "a busy port":[()=>{},"bb-port-in-use","port-busy",true],
 "nothing wrong":[()=>{},"published-npm-install",null],
 "settings that BB accepts":[h=>{put(h,sub+"UserData/env.json",'{"env":{"BB_TELEMETRY":"true","BB_CLI":""}}');put(h,sub+"UserData/config.json",'{"theme":"dark"}')},"published-npm-install",null],
};
const supported=process.platform==="linux"&&process.arch==="x64"||process.platform==="darwin"&&process.arch==="arm64";
test("whatever the plugin setup refuses before its first change, the check has named",{skip:!supported&&"not a system that Suliko supports"},async t=>{
 const darwin=process.platform==="darwin",gui=darwin?"Applications/bb.app/Contents/MacOS/bb":sub+"bb-x86_64.AppImage",bins=[ok,darwin?mac:linux];
 for(const [name,[make,category,id,busy]] of Object.entries(refusals)){
  const port=+SERVER_PORTS[process.platform];let server;
  if(busy){server=net.createServer();await new Promise((good,bad)=>server.once("error",bad).listen(port,"127.0.0.1",good));t.after(()=>server.close())}
  const checked=newHome();make(checked);
  const r=check(checked,full,{bins});
  assert.deepEqual([...new Set(ids(r))],id?[id]:[],name);
  // The installation gets the same folder and a stand-in for BB, which it does not start here.
  const real=newHome();make(real);put(real,gui,"stand-in");
  const p=spawn(process.execPath,[path.join(bundle,"scripts","d165-user-provision.mjs"),"--install","--plugin-sha",digest,"--candidate-file",archive],
   {env:{...process.env,HOME:real,npm_config_offline:"true",npm_config_cache:path.join(real,"npm")},stdio:["ignore","ignore","pipe"]});
  let err="";p.stderr.on("data",d=>err+=d);await new Promise(good=>p.on("close",good));
  const got=/D165_SAFE_PROVISION_CAUSE=(\S+)/.exec(err)?.[1];
  // The stand-in archive is not a plugin, so a setup that passes its checks stops at the manifest.
  if(category==="published-npm-install")assert.ok(["unclassified","unreviewed-candidate-manifest"].includes(got)&&fs.existsSync(path.join(real,sub,"UserSetup")),name+": "+got);
  else{if(category)assert.equal(got,category,name);assert.ok(name==="an earlier plugin setup"||!fs.existsSync(path.join(real,sub,"UserSetup")),name)}
  server?.close();
 }
});
test("the numbers that the check repeats are those of the installation",()=>{
 const setup=text("scripts/d165-user-provision.mjs"),sh=text("scripts/suliko-preflight.sh"),ps=text("scripts/suliko-preflight.ps1");
 assert.ok(setup.includes(LOCK_SHA256));
 const [,w,m,l,wd,md,ld]=/serverPort=win\?"(\d+)":mac\?"(\d+)":"(\d+)",daemonPort=win\?"(\d+)":mac\?"(\d+)":"(\d+)"/.exec(setup);
 assert.deepEqual(SERVER_PORTS,{win32:w,darwin:m,linux:l});
 assert.ok(sh.includes(`ports='${m} ${md}'`)&&sh.includes(`ports='${l} ${ld}'`)&&ps.includes(`${w}, ${wd}`));
 for(const f of [sh,ps])assert.ok(f.includes("22.19.0"));
 assert.deepEqual(bundleProblems(RC1_DIGEST),[]);assert.deepEqual(bundleProblems("b".repeat(64)),[["candidate-not-reviewed",""]]);
 assert.deepEqual(settingsProblems(path.join(base,"none"),"win32"),[]);
 assert.deepEqual(npmProblems(path.join(base,"none","node")),[["npm-missing",""]]);
});
test("a damaged bundle and a candidate that is not reviewed are named",posix,()=>{
 const lock=path.join(bundle,"scripts/d197-bb-cli-lock/package-lock.json"),bytes=fs.readFileSync(lock);
 fs.appendFileSync(lock,"\n");
 let r=check(newHome());assert.deepEqual(ids(r),["bundle-damaged"]);assert.match(r.stdout,/package-lock\.json/);
 fs.writeFileSync(lock,bytes);
 const mine=path.join(base,"mine.tar.gz");fs.writeFileSync(mine,"mine");
 r=check(newHome(),["--dry-run","--plugin-sha",sha("mine"),"--candidate-file",mine]);assert.deepEqual(ids(r),["candidate-not-reviewed"]);
 r=check(newHome(),["--dry-run","--plugin-sha",sha("mine"),"--candidate-file",mine+"x"]);assert.ok(ids(r).includes("candidate-missing"));
 const link=path.join(base,"link.tar.gz");fs.symlinkSync(archive,link);
 r=check(newHome(),["--dry-run","--plugin-sha",digest,"--candidate-file",link]);assert.deepEqual(ids(r),["candidate-missing"]);
});
test("Linux: --check-stage refuses exactly what --stage refuses, and changes nothing",{skip:process.platform!=="linux"||process.arch!=="x64"},()=>{
 const own="SULIKO-IDE-STAGE-v2 bb-x86_64.AppImage bb-0.49.0-x86_64.AppImage 8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770\n";
 const cases={
  "a BB file without a record":h=>put(h,sub+"bb-x86_64.AppImage","x"),
  "a newer BB":h=>put(h,sub+"bb-0.60.0-x86_64.AppImage","x"),
  "a foreign launcher":h=>put(h,".local/bin/suliko-bb-desktop","x"),
  "a linked folder":h=>fs.symlinkSync(base,path.join(h,".local")),
 };
 for(const [name,make] of Object.entries(cases)){
  const a=newHome(),b=newHome();make(a);make(b);
  if(root)spawnSync("chown",["-Rh","65534:65534",a]);
  const before=tree(a),checked=run(a,["--check-stage"],{script:"suliko-stage-linux.sh"}),staged=run(b,["--stage"],{script:"suliko-stage-linux.sh"});
  assert.deepEqual(tree(a),before,name);assert.notEqual(checked.status,0,name);assert.equal(checked.status,staged.status,name);
  assert.equal(checked.stderr.replaceAll(a,""),staged.stderr.replaceAll(b,""),name);
 }
 const h=newHome();put(h,sub+".suliko-owned-stage-bb-x86_64.AppImage.sha256",own);put(h,sub+"bb-x86_64.AppImage","updated by BB itself");
 assert.equal(run(h,["--check-stage"],{script:"suliko-stage-linux.sh"}).status,0);
});

// The menu entry.
const entry={linux:".local/share/applications/suliko-ide.desktop",mac:"Applications/Suliko IDE.app"};
function shortcut(home,system,call){
 if(root)spawnSync("chown",["-Rh","65534:65534",home]);
 const r=spawnSync("bash",["-euo","pipefail","-c",'umask 077; asset="$1"; . "$2"; '+call,"x",system==="mac"?"x.dmg":"x.AppImage",path.join(bundle,"scripts","suliko-shortcut.sh")],
  {encoding:"utf8",env:{...process.env,HOME:home},...(root?{uid:65534,gid:65534}:{})});
 assert.equal(r.status,0,r.stderr);return r;
}
test("the entry is named Suliko IDE, starts exactly Suliko's launcher, and is removed completely",posix,()=>{
 for(const system of ["linux","mac"]){
  const h=newHome();fs.mkdirSync(path.join(h,"Applications"));put(h,".local/share/applications/bb.desktop","BB's own");put(h,"Applications/bb.app/Contents/MacOS/bb","BB");
  put(h,sub+"UserSetup/launch-suliko.sh",'printf "%s\\n" "launched $0 $#" >"$HOME/launched"\n');
  if(root)spawnSync("chown",["-Rh","65534:65534",h]);
  const before=names(h);
  const r=shortcut(h,system,"shortcut_install");assert.match(r.stdout,/"Suliko IDE"[\s\S]*„Suliko IDE“/);
  const at=path.join(h,entry[system]);
  let command;
  if(system==="linux"){
   const doc=fs.readFileSync(at,"utf8");assert.match(doc,/^\[Desktop Entry\]\n/);assert.match(doc,/^Name=Suliko IDE$/m);assert.match(doc,/^Type=Application$/m);
   command=/^Exec=(.*)$/m.exec(doc)[1];assert.doesNotMatch(command,/%/);
  }else{
   const plist=fs.readFileSync(path.join(at,"Contents/Info.plist"),"utf8");
   for(const [k,v] of [["CFBundleDisplayName","Suliko IDE"],["CFBundleExecutable","suliko-ide"],["CFBundlePackageType","APPL"]])assert.ok(plist.includes(`<key>${k}</key><string>${v}</string>`),k);
   if(process.platform==="darwin")assert.equal(spawnSync("plutil",["-lint",path.join(at,"Contents/Info.plist")]).status,0);
   assert.ok(fs.statSync(path.join(at,"Contents/MacOS/suliko-ide")).mode&0o100);command="'"+path.join(at,"Contents/MacOS/suliko-ide")+"'";
  }
  assert.equal(spawnSync("bash",["-c",command],{env:{PATH:process.env.PATH,HOME:h},cwd:"/"}).status,0);
  assert.equal(fs.readFileSync(path.join(h,"launched"),"utf8"),"launched "+path.join(h,sub,"UserSetup/launch-suliko.sh")+" 0\n");fs.rmSync(path.join(h,"launched"));
  shortcut(h,system,"shortcut_install");assert.ok(fs.existsSync(at),"a second setup writes it again");
  if(system==="mac")put(h,entry.mac+"/.DS_Store","Finder");
  shortcut(h,system,"shortcut_remove");assert.ok(!fs.existsSync(at));
  assert.deepEqual(names(h),before,"nothing else was made or removed");
 }
});
test("an entry that Suliko did not make exactly like this is never replaced or removed",posix,()=>{
 const foreign={
  linux:[h=>put(h,entry.linux,"mine"),h=>{shortcut(h,"linux","shortcut_install");fs.appendFileSync(path.join(h,entry.linux),"X=1\n")},
   h=>{const f=put(h,"mine.desktop","mine");fs.mkdirSync(path.join(h,path.dirname(entry.linux)),{recursive:true});fs.symlinkSync(f,path.join(h,entry.linux))},h=>fs.mkdirSync(path.join(h,entry.linux),{recursive:true})],
  mac:[h=>put(h,entry.mac+"/Contents/MacOS/other","mine"),h=>{shortcut(h,"mac","shortcut_install");put(h,entry.mac+"/notes.txt","mine")},
   h=>{shortcut(h,"mac","shortcut_install");fs.appendFileSync(path.join(h,entry.mac,"Contents/Info.plist"),"\n")},h=>fs.symlinkSync(base,path.join(h,entry.mac))],
 };
 for(const system of ["linux","mac"])for(const [i,make] of foreign[system].entries()){
  const h=newHome();fs.mkdirSync(path.join(h,"Applications"));make(h);if(root)spawnSync("chown",["-Rh","65534:65534",h]);
  const before=tree(h);
  assert.match(shortcut(h,system,"shortcut_remove").stderr,/Left in place[\s\S]*ადგილზე დარჩა/,system+i);
  assert.match(shortcut(h,system,"shortcut_install").stderr,/was not made[\s\S]*არ შეიქმნა/,system+i);
  assert.deepEqual(tree(h),before,system+i);
  const r=check(h,full,{bins:[ok,system==="mac"?mac:linux]});assert.equal(r.status,0);assert.match(r.stdout,/named Suliko IDE is already here/);
 }
});
// Opens it as the Finder does, in the real account: only on a disposable CI computer.
test("macOS starts the entry like any application",{skip:process.platform!=="darwin"||process.env.GITHUB_ACTIONS!=="true"||process.env.RUNNER_ENVIRONMENT!=="github-hosted"},async()=>{
 const h=os.userInfo().homedir,app=path.join(h,entry.mac),place=path.join(h,".local/share/suliko-ide"),apps=fs.existsSync(path.join(h,"Applications"));
 for(const f of [app,place])assert.ok(!fs.existsSync(f),f);
 try{
  if(!apps)fs.mkdirSync(path.join(h,"Applications"));
  put(h,sub+"UserSetup/launch-suliko.sh",'printf opened >"$HOME/.local/share/suliko-ide/opened"\n');
  shortcut(h,"mac","shortcut_install");
  const r=spawnSync("open",[app],{encoding:"utf8",timeout:60000});assert.equal(r.status,0,r.stderr);
  for(let i=0;i<120&&!fs.existsSync(path.join(place,"opened"));i++)await new Promise(good=>setTimeout(good,500));
  assert.equal(fs.readFileSync(path.join(place,"opened"),"utf8"),"opened");
  shortcut(h,"mac","shortcut_remove");assert.ok(!fs.existsSync(app));
 }finally{fs.rmSync(app,{recursive:true,force:true});fs.rmSync(place,{recursive:true,force:true});if(!apps)fs.rmSync(path.join(h,"Applications"),{recursive:true,force:true})}
});
test("a home folder that a menu entry cannot name gets none, and setup goes on",posix,()=>{
 for(const c of ['a"b',"a$b","a%b","a\\b","a`b"]){
  const h=path.join(base,"odd "+c);fs.mkdirSync(h);
  assert.match(shortcut(h,"linux","shortcut_install").stderr,/was not made/);assert.ok(!fs.existsSync(path.join(h,entry.linux)));
 }
});
test("setup makes the entry after the plugin setup succeeded, and uninstall removes it",posix,()=>{
 const setup=text("scripts/suliko-setup.sh");
 assert.equal(setup.split(/d165-user-provision\.mjs" --install [^\n]*\n(?:\s*printf[^\n]*\n)?\s*\. "[^\n]*suliko-shortcut\.sh"\n\s*shortcut_install\n/).length,3,"macOS and Linux");
 for(const [system,bins] of [["linux",[ok,linux]],["mac",[ok,mac]]]){
  const h=newHome();fs.mkdirSync(path.join(h,"Applications"));put(h,".local/share/applications/bb.desktop","BB's own");
  shortcut(h,system,"shortcut_install");
  const r=run(h,["--uninstall"],{bins});assert.equal(r.status,0,r.stderr);
  assert.ok(!fs.existsSync(path.join(h,entry[system])));assert.ok(fs.existsSync(path.join(h,".local/share/applications/bb.desktop")));
  // A setup folder without Suliko's record is kept, and so is the entry that starts its launcher.
  shortcut(h,system,"shortcut_install");put(h,sub+"UserSetup/mine.txt","mine");
  const kept=run(h,["--uninstall"],{bins});assert.equal(kept.status,0,kept.stderr);
  assert.ok(fs.existsSync(path.join(h,entry[system])),system);
 }
});

// Windows, from the source; the native cases are in the D293 scripts.
test("Windows: the install path may hold ordinary spaces, and nothing that is ambiguous for BB's installer",()=>{
 const setup=text("scripts/suliko-setup.ps1"),found=[...setup.matchAll(/\$installTarget -match '([^']+)'/g)].map(m=>m[1]);
 assert.equal(found.length,1);const bad=new RegExp(found[0]),tail="\\AppData\\Local\\SulikoIDE\\InstalledBB";
 for(const user of ["C:\\Users\\david","C:\\Users\\David Kapanadze","C:\\Users\\დავით კ","D:\\My  Users\\a b.c","C:\\Users\\O'Neil & Co"])assert.ok(!bad.test(user+tail),user);
 for(const user of ["C:\\Users\\a\tb","C:\\Users\\a\u00a0b","C:\\Users\\a\u2003b","C:\\Users\\a\nb","C:\\Users\\a\"b","C:\\Users\\a ","C:\\Users\\ a","C:\\Users\\a.","C:\\Users\\a\u0001b"])assert.ok(bad.test(user+tail),JSON.stringify(user));
 // NSIS takes everything after /D= as the folder: it is the last argument and has no quotes.
 assert.match(setup,/-ArgumentList @\('\/S',\("\/D=" \+ \$installTarget\)\) -Wait/);
});
test("Windows: no quotes that PowerShell would take for the end of a text, and the script that people run keeps its byte order mark",()=>{
 // Windows PowerShell 5.1 needs the mark to read the text that asks for PowerShell 7; the other two files are loaded after that.
 assert.deepEqual([...fs.readFileSync(path.join(repo,"scripts","suliko-setup.ps1")).subarray(0,3)],[0xef,0xbb,0xbf]);
 // PowerShell reads typographic quotes and dashes as plain ones: in a string they would end it.
 for(const f of ["suliko-setup.ps1","suliko-preflight.ps1","suliko-shortcut.ps1"])assert.doesNotMatch(text("scripts/"+f),/[\u2018-\u201f\u2013-\u2015]/,f);
});
