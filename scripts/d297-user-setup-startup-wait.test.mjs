// D297: the real d165 user setup against a stub of BB's startup load pass. The npm,
// bb-app and ss programs are stand-ins: no download, real BB code or listener is used.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const dir=path.dirname(fileURLToPath(import.meta.url));
const skip=!(process.platform==="linux"&&process.arch==="x64");
const npmStub=`const fs=require("node:fs"),path=require("node:path"),a=process.argv.slice(2),repo=REPO;
if(a[0]==="view"){
 const lock=JSON.parse(fs.readFileSync(path.join(repo,"scripts/d197-bb-cli-lock/package-lock.json"),"utf8"));
 console.log(JSON.stringify({name:"bb-app",version:"0.49.0",dist:{integrity:lock.packages["node_modules/bb-app"].integrity}}));
}else{
 const pkg=path.join(a[1],"node_modules","bb-app");fs.mkdirSync(pkg,{recursive:true});
 fs.writeFileSync(path.join(pkg,"package.json"),JSON.stringify({name:"bb-app",version:"0.49.0",bin:{bb:"bb.js","bb-app":"bb-app.js"}}));
 for(const n of ["bb.js","bb-app.js"])fs.copyFileSync(path.join(repo,"stub-bb.js"),path.join(pkg,n));
}`;
// BB 0.49.0 startup in short: rows are read once, then loaded one by one, and a load uses
// the stale row. Here connect is loaded at the 4th "plugin list" or, at the latest, at stop.
// "start" runs next to the setup's own "plugin list" calls, and each of those writes back what
// it read. So "start" writes its complete state once: a second write there could be lost.
const bbStub=`const fs=require("node:fs"),path=require("node:path"),a=process.argv.slice(2),mode=process.env.D297_MODE;
const f=path.join(process.env.BB_DATA_DIR,"stub.json"),read=()=>JSON.parse(fs.readFileSync(f,"utf8"));
const save=s=>{fs.writeFileSync(f+".tmp",JSON.stringify(s));fs.renameSync(f+".tmp",f)};
const load=s=>{if(!s.loaded){s.loaded=true;s.rows.connect??=true;if(s.stale)s.status.connect="running"}};
if(a[0]==="start"){
 // all-off is a user who turned every plugin off: BB names a row only when its load pass visits it.
 const old=fs.existsSync(f)?read().rows:{},rows=mode==="all-off"?{"agent-annotations":false,connect:false}:
  {"agent-annotations":true,...(mode==="absent"?{}:{connect:true}),...old};
 save({pid:process.pid,rows,stale:rows.connect??true,loaded:false,lists:0,log:[],
  status:mode==="absent"||mode==="all-off"?{}:{"agent-annotations":"running"}});
 setInterval(()=>{},1000);
}else if(a[0]==="env"){
 // "bb-app env set KEY VALUE", which D298 adds to setup before the server starts.
 fs.writeFileSync(path.join(process.env.BB_DATA_DIR,"env.json"),JSON.stringify({env:{[a[2]]:a[3]}}));
}else if(a[0]==="stop"){
 const s=read();if(mode!=="stuck")load(s);save(s);try{process.kill(s.pid)}catch{}
}else{
 const s=read();try{process.kill(s.pid,0)}catch{process.exit(1)}
 if(a[1]==="list"){
  if(++s.lists>=4&&mode!=="stuck"){if(mode!=="all-off")s.status["agent-annotations"]="running";load(s)}
  if(mode==="dies"&&s.lists===2){process.kill(s.pid);process.exit(1)}
  const plugins=Object.entries(s.rows).map(([id,enabled])=>({id,enabled,status:s.status[id]??(enabled?"starting":"disabled")}));
  if(mode==="all-off")for(const p of plugins)Object.assign(p,{provenance:"builtin",name:s.loaded?p.id:null});
  if(mode==="unknown")plugins.find(x=>x.id==="connect").status="held";
  if(mode==="unreadable"&&s.lists>1){save(s);console.log("{");process.exit(0)}
  if(mode==="duplicate")plugins.push(plugins.find(x=>x.id==="connect"));
  console.log(JSON.stringify({plugins}));
 }else{
  s.log.push(a.slice(1).join(" "));
  if(a[1]==="disable"){s.rows[a[2]]=false;s.status[a[2]]="disabled"}
  if(a[1]==="install"){s.rows["suliko-hello"]=true;s.status["suliko-hello"]="running"}
 }
 save(s);
}`;
function fixture(waitMs=5000){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d297-")),repo=path.join(tmp,"repo"),home=path.join(tmp,"home");
 const rc=path.join(repo,"marketplace","rc"),src=path.join(tmp,"suliko-hello"),sub=path.join(home,".local","share","suliko-ide");
 for(const d of [rc,src,path.join(sub,"UserData"),path.join(tmp,"bin"),path.join(tmp,"lib","node_modules","npm","bin")])fs.mkdirSync(d,{recursive:true});
 fs.cpSync(dir,path.join(repo,"scripts"),{recursive:true});
 fs.cpSync(path.join(dir,"..","config","bb-compat"),path.join(repo,"config","bb-compat"),{recursive:true});
 // The only changes to the scripts under test: the Node pin, and a shorter wait limit.
 const patch=(name,from,to)=>{
  const f=path.join(repo,"scripts",name),text=fs.readFileSync(f,"utf8");
  assert.ok(text.includes(from),name+": "+from);fs.writeFileSync(f,text.replace(from,to));
 };
 patch("d165-user-provision.mjs",'process.versions.node!=="22.19.0"','process.versions.node!=="'+process.versions.node+'"');
 patch("d291-stock-startup-settled.mjs","timeoutMs=120000","timeoutMs="+waitMs);
 fs.writeFileSync(path.join(repo,"stub-bb.js"),bbStub);
 fs.writeFileSync(path.join(src,"package.json"),JSON.stringify({name:"bb-plugin-suliko-hello",version:"0.1.0-rc.1",
  devDependencies:{"@get-bb/plugin-sdk":"0.6.132"},engines:{bb:">=0.49.0 <0.49.1"}}));
 for(let i=0;i<10;i++)fs.writeFileSync(path.join(src,"f"+i),"x");
 assert.equal(spawnSync("tar",["-czf","c.tar.gz","suliko-hello"],{cwd:tmp}).status,0);
 const archive=path.join(tmp,"c.tar.gz"),sha=crypto.createHash("sha256").update(fs.readFileSync(archive)).digest("hex");
 fs.writeFileSync(path.join(rc,"EXPECTED_SHA"),"a".repeat(40)+"\n");
 fs.writeFileSync(path.join(rc,"EXPECTED_SHA.candidate"),"sha256="+sha+"\n");
 fs.writeFileSync(path.join(sub,"bb-x86_64.AppImage"),"stand-in, never executed");
 fs.writeFileSync(path.join(sub,"UserData","keep"),"user");
 // Setup finds npm next to the running Node, so a copied Node gets the stand-in npm.
 const node=path.join(tmp,"bin","node");
 fs.copyFileSync(process.execPath,node,fs.constants.COPYFILE_FICLONE);fs.chmodSync(node,0o755);
 fs.writeFileSync(path.join(tmp,"lib","node_modules","npm","bin","npm-cli.js"),npmStub.replace("REPO",JSON.stringify(repo)));
 fs.writeFileSync(path.join(tmp,"bin","ss"),"#!/bin/sh\nfor p in 38906 38907; do echo \"LISTEN 0 511 127.0.0.1:$p 0.0.0.0:*\"; done\n",{mode:0o755});
 // Setup refuses root, so a root test process drops to nobody.
 const root=process.getuid()===0;
 if(root)assert.equal(spawnSync("chown",["-R","65534:65534",tmp]).status,0);
 const data=path.join(sub,"UserData");
 return {tmp,sub,setup:path.join(sub,"UserSetup"),
  stub:()=>JSON.parse(fs.readFileSync(path.join(data,"stub.json"),"utf8")),
  install(mode,args=["--install","--plugin-sha",sha,"--candidate-file",archive]){
   const r=spawnSync(node,[path.join(repo,"scripts","d165-user-provision.mjs"),...args],
    {cwd:tmp,encoding:"utf8",timeout:90000,env:{PATH:path.join(tmp,"bin")+":"+process.env.PATH,HOME:home,D297_MODE:mode},
     ...(root?{uid:65534,gid:65534}:{})});
   assert.equal(fs.readFileSync(path.join(data,"keep"),"utf8"),"user");
   return r;
  },
  remove:()=>fs.rmSync(tmp,{recursive:true,force:true})};
}
const passed=/^D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS$/m;
const cause=c=>new RegExp("^D165_SAFE_PROVISION_CAUSE="+c+" D165_SAFE_PROVISION_ERRNO=other$","m");

for(const mode of ["starting","absent"])
test("D297 user setup reports PASS only with connect really off: connect first "+mode,{skip},()=>{
 const f=fixture();
 try{
  const r=f.install(mode),s=f.stub();
  assert.equal(r.status,0,r.stderr);assert.match(r.stdout,passed);
  assert.deepEqual([s.rows.connect,s.status.connect],[false,"disabled"],"connect after BB finished its startup");
  assert.equal(s.log[0],"disable connect");
  assert.match(s.log[1],/^install /);assert.equal(s.log.length,2,"no repair was needed");
 }finally{f.remove()}
});
test("D297 user setup passes for a user who had turned every plugin off",{skip},()=>{
 const f=fixture();
 try{
  const r=f.install("all-off"),s=f.stub();
  assert.equal(r.status,0,r.stderr);assert.match(r.stdout,passed);
  assert.deepEqual([s.rows.connect,s.rows["agent-annotations"]],[false,false]);
  // D112: "off" is stored as the user's choice also when it was off already. The other
  // forbidden plugins are unknown to this BB: no command and no error.
  assert.equal(s.log.length,2);assert.equal(s.log[0],"disable connect");assert.match(s.log[1],/^install /);
  // D112: what the launcher's plugin protection needs is there, and uninstall knows it.
  const keep=path.join(f.setup,"cli","suliko-protection"),json=x=>JSON.parse(fs.readFileSync(path.join(keep,x),"utf8"));
  assert.deepEqual(fs.readdirSync(keep).sort(),["d112-keep-plugins-off.mjs","d163-strict-native-plugin-state.mjs","d291-stock-startup-settled.mjs","node-path","reviewed.json","state.json"]);
  assert.deepEqual(json("state.json"),{handled:["connect"],announced:[]});assert.ok(json("reviewed.json").includes("bb--skills"));
  const u=f.install("all-off",["--uninstall"]);assert.equal(u.status,0,u.stderr);assert.equal(fs.existsSync(f.setup),false);
 }finally{f.remove()}
});
test("D299 the setup records what it made, and its uninstall refuses anything added later",{skip},()=>{
 const f=fixture();
 try{
  assert.equal(f.install("starting").status,0);
  const added=path.join(f.setup,"cli","node_modules","bb-app","my-bb");
  fs.writeFileSync(added,"user");
  const refusal=f.install("starting",["--uninstall"]);
  assert.match(refusal.stderr,cause("unexpected-setup-content-preserved"));
  assert.ok(refusal.stderr.includes('"cli/node_modules/bb-app/my-bb"'),refusal.stderr);
  assert.equal(fs.readFileSync(added,"utf8"),"user");
  fs.unlinkSync(added);
  const r=f.install("starting",["--uninstall"]);
  assert.equal(r.status,0,r.stderr);assert.equal(fs.existsSync(f.setup),false);
 }finally{f.remove()}
});
test("D297 unfinished startup stops the setup with a fixed cause and steps that work",{skip},()=>{
 const f=fixture();
 try{
  const r=f.install("stuck");
  assert.equal(r.status,1);assert.doesNotMatch(r.stdout,passed);
  assert.match(r.stderr,cause("stock-startup-not-settled"));
  assert.match(r.stderr,/^D291_STARTUP_NOT_SETTLED reason=forbidden-still-starting$/m);
  assert.match(r.stderr,/~\/\.local\/share\/suliko-ide\/UserSetup/);
  assert.match(r.stderr,/To try again:.*uninstall command, and run the same install/);
  assert.match(r.stderr,/ხელახლა საცდელად:.*დეინსტალაციის/);assert.doesNotMatch(r.stderr,/support/i);
  assert.ok(!(r.stdout+r.stderr).includes(f.tmp),"no user path in the output");
  assert.deepEqual(f.stub().log,[],"nothing was disabled or installed");
  assert.equal(fs.existsSync(path.join(f.setup,".suliko-owned-v1")),false);
  // Without the folder step the retry is refused by name; with it the retry succeeds.
  assert.match(f.install("starting").stderr,cause("existing-provision-root-refused"));
  fs.renameSync(f.setup,path.join(f.tmp,"trash"));
  assert.equal(f.install("starting",["--uninstall"]).status,0);
  const again=f.install("starting");
  assert.equal(again.status,0,again.stderr);assert.match(again.stdout,passed);
 }finally{f.remove()}
});
test("D297 a state Suliko cannot judge gets its own cause and no retry advice",{skip},()=>{
 const f=fixture();
 try{
  const r=f.install("unknown");
  assert.equal(r.status,1);assert.match(r.stderr,cause("stock-plugin-state-unrecognized"));
  assert.ok(r.stderr.includes("D291_STARTUP_NOT_SETTLED reason=forbidden-unknown-status\n"));
  assert.match(r.stderr,/Running setup again does not help\. Do not change/);assert.match(r.stderr,/ხელით არ შეცვალოთ/);
  assert.doesNotMatch(r.stderr,/To try again|ხელახლა საცდელად|did not finish|support/i);
  assert.deepEqual(f.stub().log,[]);
 }finally{f.remove()}
});
test("D297 a plugin state not read in time gets retry steps without claiming BB was still loading",{skip},()=>{
 const f=fixture();
 try{
  const r=f.install("unreadable");
  assert.equal(r.status,1);assert.match(r.stderr,cause("stock-plugin-state-unreadable"));
  assert.ok(r.stderr.includes("D291_STARTUP_NOT_SETTLED reason=json-or-cli-unavailable\n"));
  assert.match(r.stderr,/could not read BB's plugin state in time, so it could not confirm its protection settings\. Your BB data \(UserData\) was not deleted\./);
  assert.match(r.stderr,/To try again:.*uninstall command, and run the same install/);
  assert.match(r.stderr,/პლაგინების მდგომარეობა დროულად ვერ წაიკითხა, ამიტომ დაცვის პარამეტრები ვერ დაადასტურა/);
  assert.match(r.stderr,/ხელახლა საცდელად:.*დეინსტალაციის/);
  assert.doesNotMatch(r.stderr,/did not finish|არ დაასრულა|does not help|support/i);
  assert.deepEqual(f.stub().log,[]);
 }finally{f.remove()}
});
test("D297 the one-command wrapper reports every startup cause of the user setup",()=>{
 const wrapper=fs.readFileSync(path.join(dir,"d165-native-one-command.mjs"),"utf8");
 const bounded=wrapper.match(/const boundedCause=new Set\(\[(.*)\]\);/)[1];
 for(const c of ["stock-startup-not-settled","stock-plugin-state-unreadable","stock-plugin-state-unrecognized"])
  assert.ok(bounded.includes('"'+c+'"'),c);
});
// The full 120 s limit stays here: the test's own 90 s limit proves that a dead server ends the wait early.
for(const [mode,expected] of [["dies","published-cli-server-exited"],["duplicate","duplicate-forbidden-stock-plugin"]])
test("D297 other refusals during the wait keep their own cause: "+mode,{skip},()=>{
 const f=fixture(120000);
 try{
  const r=f.install(mode);
  assert.equal(r.status,1);assert.match(r.stderr,cause(expected));
  assert.deepEqual(f.stub().log,[]);
 }finally{f.remove()}
});
test("D297 every file the user setup imports is part of the published source",()=>{
 const seen=new Set(),walk=name=>{
  if(seen.has(name))return;
  seen.add(name);
  for(const m of fs.readFileSync(path.join(dir,name),"utf8").matchAll(/from\s*["']\.\/([^"']+)["']/g))walk(m[1]);
 };
 walk("d165-user-provision.mjs");
 assert.ok(seen.has("d291-stock-startup-settled.mjs"));
 const git=spawnSync("git",["ls-files","-z","."],{cwd:dir,encoding:"utf8"});
 assert.equal(git.status,0,git.stderr);
 const tracked=git.stdout.split("\0");
 assert.deepEqual([...seen].filter(x=>!tracked.includes(x)),[]);
 const attributes=path.join(dir,"..",".gitattributes");
 assert.doesNotMatch(fs.readFileSync(attributes,"utf8"),/export-ignore/);
});
