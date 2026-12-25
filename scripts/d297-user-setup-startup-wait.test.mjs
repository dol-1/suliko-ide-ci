// D297: the real d165 user setup against a stub of BB's startup load pass. The npm,
// bb-app and ss programs are stand-ins: no download, real BB code or listener is used.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const dir=path.dirname(fileURLToPath(import.meta.url));
const skip=!(process.platform==="linux"&&process.arch==="x64");
const npmStub=`const fs=require("node:fs"),path=require("node:path"),a=process.argv.slice(2),repo=REPO,mode=process.env.D297_MODE;
if(a[0]!=="view"&&mode==="port-taken-by-npm-time")require(process.env.D297_TAKE_PORT)();
if(a[0]!=="view"&&mode==="redirect-at-npm-time")fs.writeFileSync(process.env.D297_CONFIG,process.env.D297_REDIRECT);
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
// Which server a command reaches follows BB 0.49.0: config.json, env.json, environment, default.
// So do the runtime record, which a live process of an older record keeps, and the ready line,
// which BB prints only after its server answered with the launch id that bb-app gave it.
const bbStub=`const fs=require("node:fs"),path=require("node:path"),a=process.argv.slice(2),mode=process.env.D297_MODE;
const json=n=>{try{return JSON.parse(fs.readFileSync(path.join(process.env.BB_DATA_DIR,n),"utf8"))}catch{return {}}};
const env={...process.env,...json("env.json").env},own="http://127.0.0.1:PORT",url=json("config.json").serverUrl??env.BB_SERVER_URL??own;
if(!["start","stop"].includes(a[0])&&env.BB_CLI)fs.appendFileSync(env.BB_CLI,"ran ");
if(!["start","stop","env"].includes(a[0])&&(url!==own||mode==="port-taken-after-the-check"))fetch(url+"/"+a.join("/").replaceAll("//","/")).then(r=>r.text()).then(t=>console.log(t),()=>process.exit(1));
else main();
function main(){
const f=path.join(process.env.HOME,".local/share/suliko-ide/UserData/stub.json"),read=()=>JSON.parse(fs.readFileSync(f,"utf8"));
const save=s=>{fs.writeFileSync(f+".tmp",JSON.stringify(s));fs.renameSync(f+".tmp",f)};
const load=s=>{if(!s.loaded){s.loaded=true;s.rows.connect??=true;if(s.stale)s.status.connect="running"}};
if(a[0]==="start"){
 // all-off is a user who turned every plugin off: BB names a row only when its load pass visits it.
 const record=path.join(process.env.BB_DATA_DIR,"bb-app-runtime.json");
 const alive=()=>{try{const {pid}=JSON.parse(fs.readFileSync(record,"utf8"));process.kill(pid,0);return true}catch{return false}};
 if(!alive())fs.writeFileSync(record,JSON.stringify({entryPath:process.argv[1],pid:mode==="other-owner"?process.ppid:process.pid,serverUrl:own,
  startedAt:new Date().toISOString(),surface:"web",version:"0.49.0"}));
 if(mode==="port-taken-after-the-check"){setTimeout(()=>{console.log("  x  Server failed to start");process.exit(1)},4000);return}
 if(mode==="redirect-at-start")fs.writeFileSync(process.env.D297_CONFIG,process.env.D297_REDIRECT);
 // Far more than a pipe holds, with a stand-in for something that must not be shown.
 const noise=()=>{if(mode==="noisy")for(let i=0;i<300;i++)fs.writeSync(1,"D297-PRIVATE "+"x".repeat(1000)+"\\n")};
 noise();
 const old=fs.existsSync(f)?read().rows:{},rows=mode==="all-off"?{"agent-annotations":false,connect:false}:
  {"agent-annotations":true,...(mode==="absent"?{}:{connect:true}),...old};
 save({pid:process.pid,rows,stale:rows.connect??true,loaded:false,lists:0,log:[],
  status:mode==="absent"||mode==="all-off"?{}:{"agent-annotations":"running"}});
 const ready=()=>{fs.writeFileSync(f+".ready",String(read().lists));console.log("\\n  \\u25CF  \\x1b[1mbb is ready\\x1b[22m\\n\\n     data   "+process.env.BB_DATA_DIR);noise()};
 if(mode==="late-ready")setTimeout(ready,4000);else if(mode!=="never-ready")ready();
 setInterval(()=>{},1000);
}else if(a[0]==="env"){
 // "bb-app env set KEY VALUE", which D298 adds to setup before the server starts.
 fs.writeFileSync(path.join(process.env.BB_DATA_DIR,"env.json"),JSON.stringify({env:{[a[2]]:a[3]}}));
 if(mode==="port-taken-after-the-check")require(process.env.D297_TAKE_PORT)();
}else if(a[0]==="stop"){
 const s=read();s.stops=(s.stops??0)+1;if(mode!=="stuck")load(s);save(s);try{process.kill(s.pid)}catch{}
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
}
}`;
// The user's own BB: it answers every command, keeps its state and lists what it was asked.
const decoyStub=`const fs=require("node:fs"),rows={connect:true};
require("node:http").createServer((q,r)=>{
 fs.appendFileSync(process.argv[2]+".log",q.url+"\\n");
 const [,,verb,id]=q.url.split("/");
 if(verb==="disable")rows[id]=false;
 if(verb==="install")rows["suliko-hello"]=true;
 r.end(JSON.stringify({plugins:Object.entries(rows).map(([id,enabled])=>({id,enabled,status:enabled?"running":"disabled"}))}));
}).listen(Number(process.argv[3]??0),"127.0.0.1",function(){fs.writeFileSync(process.argv[2]+".tmp",String(this.address().port));fs.renameSync(process.argv[2]+".tmp",process.argv[2])});`;
// The same BB, started by a stand-in program on Suliko's own port in the middle of a setup.
const takePort=`module.exports=()=>{const fs=require("node:fs"),cp=require("node:child_process"),file=process.env.D297_DECOY;
 const child=cp.spawn(process.execPath,["-e",SOURCE,"decoy",file,"PORT"],{stdio:"ignore",detached:true});child.unref();
 fs.writeFileSync(file+".pid",String(child.pid));
 for(let i=0;i<100&&!fs.existsSync(file);i++)cp.spawnSync("sleep",["0.1"]);
};`;
// Setup refuses a port that is in use. Its real ports are among those that Linux hands out to any
// program, so the copy under test gets a pair below them.
const port=20000+process.pid%5000*2;
function fixture(waitMs=5000){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d297-")),repo=path.join(tmp,"repo"),home=path.join(tmp,"home");
 const rc=path.join(repo,"marketplace","rc"),src=path.join(tmp,"suliko-hello"),sub=path.join(home,".local","share","suliko-ide");
 for(const d of [rc,src,path.join(sub,"UserData"),path.join(tmp,"temp"),path.join(tmp,"bin"),path.join(tmp,"lib","node_modules","npm","bin")])fs.mkdirSync(d,{recursive:true});
 fs.cpSync(dir,path.join(repo,"scripts"),{recursive:true});
 fs.cpSync(path.join(dir,"..","config","bb-compat"),path.join(repo,"config","bb-compat"),{recursive:true});
 // The only changes to the scripts under test: the Node pin, the ports, and a shorter wait limit.
 const patch=(name,from,to)=>{
  const f=path.join(repo,"scripts",name),text=fs.readFileSync(f,"utf8");
  assert.ok(text.includes(from),name+": "+from);fs.writeFileSync(f,text.replace(from,to));
 };
 patch("d165-user-provision.mjs",'process.versions.node!=="22.19.0"','process.versions.node!=="'+process.versions.node+'"');
 patch("d291-stock-startup-settled.mjs","timeoutMs=120000","timeoutMs="+waitMs);
 patch("d165-user-provision.mjs",'"38906"','"'+port+'"');patch("d165-user-provision.mjs",'"38907"','"'+(port+1)+'"');
 fs.writeFileSync(path.join(repo,"stub-bb.js"),bbStub.replace("PORT",port));
 fs.writeFileSync(path.join(repo,"take-port.js"),takePort.replace("SOURCE",JSON.stringify(decoyStub)).replace("PORT",port));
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
 fs.writeFileSync(path.join(tmp,"bin","ss"),"#!/bin/sh\n[ \"$D297_MODE\" != dies-late ] || kill $(sed 's/.*\"pid\":\\([0-9]*\\).*/\\1/' \"$BB_DATA_DIR/stub.json\")\nfor p in "+port+" "+(port+1)+"; do echo \"LISTEN 0 511 127.0.0.1:$p 0.0.0.0:*\"; done\n",{mode:0o755});
 fs.writeFileSync(path.join(tmp,"bin","tar"),"#!/bin/sh\necho \"$PWD\" >>'"+path.join(tmp,"tar-folders")+"'\nexec /usr/bin/env PATH=/usr/bin:/bin tar \"$@\"\n",{mode:0o755});
 // Setup refuses root, so a root test process drops to nobody.
 const root=process.getuid()===0;
 if(root)assert.equal(spawnSync("chown",["-R","65534:65534",tmp]).status,0);
 const data=path.join(sub,"UserData");
 return {tmp,sub,data,patch,setup:path.join(sub,"UserSetup"),
  stub:()=>JSON.parse(fs.readFileSync(path.join(data,"stub.json"),"utf8")),
  source:["--plugin-sha",sha,"--candidate-file",archive],
  // Everything below the user's home folder, to compare before and after.
  tree:()=>fs.readdirSync(home,{recursive:true}).sort(),
  install(mode,args=["--install",...this.source],env={},program=[node,path.join(repo,"scripts","d165-user-provision.mjs")]){
   const r=spawnSync(program[0],[...program.slice(1),...args],
    {cwd:tmp,encoding:"utf8",timeout:90000,env:{PATH:path.join(tmp,"bin")+":"+process.env.PATH,HOME:home,TMPDIR:path.join(tmp,"temp"),D297_MODE:mode,D297_CONFIG:path.join(data,"config.json"),
      D297_TAKE_PORT:path.join(repo,"take-port.js"),D297_DECOY:path.join(tmp,"taken"),...env},
     ...(root?{uid:65534,gid:65534}:{})});
   assert.equal(fs.readFileSync(path.join(data,"keep"),"utf8"),"user");
   // What setup keeps for itself while it runs is gone afterwards, and its text names no path or output of BB.
   assert.deepEqual(fs.readdirSync(path.join(tmp,"temp")),[]);
   assert.ok(!r.stderr.includes(tmp)&&!(r.stdout+r.stderr).includes("D297-PRIVATE"),"private text in the output");
   return r;
  },
  // The advice of a setup that stopped half way, followed to the letter; then the same command.
  followFolderSteps(r){
   assert.match(r.stderr,/^To try again: move this folder to the Trash: ~\/\.local\/share\/suliko-ide\/UserSetup; then run the Suliko uninstall command, and run the same install command again\b/m);
   assert.match(r.stderr,/^ხელახლა საცდელად: გადაიტანეთ ეს საქაღალდე სანაგვეში: [^\n]*დეინსტალაციის ბრძანება და ხელახლა გაუშვით დაყენების იგივე ბრძანება/m);
   fs.renameSync(this.setup,path.join(tmp,"trash"));
   assert.equal(this.install("starting",["--uninstall"]).status,0);
   const again=this.install("starting");
   assert.equal(again.status,0,again.stderr);assert.match(again.stdout,passed);
  },
  // The BB that took Suliko's port in the middle of a setup: what it was asked, and its end.
  taken:{file:path.join(tmp,"taken"),
   requests(){assert.ok(fs.existsSync(this.file),"the other BB ran");return fs.existsSync(this.file+".log")?fs.readFileSync(this.file+".log","utf8"):""},
   stop(){try{process.kill(Number(fs.readFileSync(this.file+".pid","utf8")))}catch{}}},
  remove(){this.taken.stop();fs.rmSync(tmp,{recursive:true,force:true})}};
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
  // D112: "off" is stored as the user's choice also when it was off already. The four other
  // forbidden plugins are unknown to this BB: no command and no error.
  assert.equal(s.log.length,2);assert.equal(s.log[0],"disable connect");assert.match(s.log[1],/^install /);
  // D112: what the launcher's plugin protection needs is there, and uninstall knows it.
  const keep=path.join(f.setup,"cli","suliko-protection");
  assert.deepEqual(fs.readdirSync(keep).sort(),["d112-keep-plugins-off.mjs","d163-strict-native-plugin-state.mjs","d291-stock-startup-settled.mjs","node-path","recorded-newer-bb.json"]);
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
 for(const c of ["stock-startup-not-settled","stock-plugin-state-unreadable","stock-plugin-state-unrecognized","bb-still-running"])
  assert.ok(bounded.includes('"'+c+'"'),c);
});
// Setup may be started in a terminal inside the user's own BB, which hands down that BB's address.
function decoy(f){
 const file=path.join(f.tmp,"decoy"),child=spawn(process.execPath,["-e",decoyStub,"decoy",file],{stdio:"ignore"});
 for(let i=0;i<100&&!fs.existsSync(file);i++)spawnSync("sleep",["0.1"]);
 return {url:"http://127.0.0.1:"+fs.readFileSync(file,"utf8"),stop:()=>child.kill(),
  requests:()=>fs.existsSync(file+".log")?fs.readFileSync(file+".log","utf8"):""};
}
test("setup inside the user's own BB sends that BB nothing and sets up Suliko's own",{skip},()=>{
 const f=fixture(),other=decoy(f),cli=path.join(f.tmp,"own-bb-cli");
 try{
  fs.writeFileSync(cli,"",{mode:0o666});fs.chmodSync(cli,0o666);
  const r=f.install("starting",undefined,{BB_SERVER_URL:other.url,BB_CLI:cli,BB_THREAD_ID:"thr_x"});
  assert.equal(other.requests(),"");assert.equal(fs.readFileSync(cli,"utf8"),"");
  assert.equal(r.status,0,r.stderr);assert.match(r.stdout,passed);
  assert.equal(f.stub().log[0],"disable connect");assert.match(f.stub().log[1],/^install /);
 }finally{other.stop();f.remove()}
});
test("a redirect saved in UserData is refused before anything is created; Suliko's own address is not",{skip},()=>{
 const f=fixture(),other=decoy(f);
 try{
  const files={"config.json":[{serverUrl:other.url}],"env.json":[{env:{BB_SERVER_URL:other.url}},{env:{BB_CLI:"/x/bb"}},{env:{BB_DATA_DIR:"/x"}},
   // Suliko's launcher sets the loopback address too, and BB lets env.json win over it as well.
   {env:{BB_SERVER_BIND_HOST:"0.0.0.0"}},{env:{BB_SERVER_PORT:"1234"}},{env:{BB_HOST_DAEMON_PORT:"1234"}}]};
  for(const [name,docs] of Object.entries(files))for(const doc of docs){
   const file=path.join(f.data,name),text=JSON.stringify(doc);
   fs.writeFileSync(file,text);
   const r=f.install("starting");
   assert.equal(r.status,1,text);assert.match(r.stderr,cause("bb-server-redirected"),text);
   assert.match(r.stderr,/sends BB commands to another BB/);assert.match(r.stderr,/სხვა BB-ში აგზავნის/);
   assert.ok(!r.stderr.includes(f.tmp),"no user path in the output");
   assert.equal(fs.existsSync(f.setup),false);assert.equal(fs.readFileSync(file,"utf8"),text);
   fs.unlinkSync(file);
  }
  fs.writeFileSync(path.join(f.data,"config.json"),"{");
  assert.match(f.install("starting").stderr,cause("unusable-bb-config-file"));
  assert.equal(other.requests(),"");
  fs.writeFileSync(path.join(f.data,"config.json"),JSON.stringify({serverUrl:"http://127.0.0.1:"+port}));
  fs.writeFileSync(path.join(f.data,"env.json"),JSON.stringify({env:{BB_SERVER_BIND_HOST:"127.0.0.1",BB_SERVER_PORT:String(port),BB_HOST_DAEMON_PORT:String(port+1)}}));fs.chmodSync(path.join(f.data,"env.json"),0o666);
  assert.match(f.install("starting").stdout,passed);
 }finally{other.stop();f.remove()}
});
test("a program that already answers on Suliko's port stops the setup before it creates anything",{skip},()=>{
 const f=fixture(),other=decoy(f),busy=new URL(other.url).port;
 try{
  f.patch("d165-user-provision.mjs",'"'+port+'"','"'+busy+'"');
  const r=f.install("starting");
  assert.match(r.stderr,cause("bb-port-in-use"));assert.ok(r.stderr.includes("port "+busy)&&r.stderr.includes("პორტს "+busy),r.stderr);
  assert.equal(other.requests(),"");assert.equal(fs.existsSync(f.setup),false);
 }finally{other.stop();f.remove()}
});
for(const [mode,expected] of [["other-owner","owned-server-not-proved"],["dies-late","published-cli-server-exited"]])
test("setup reports PASS only for its own live server: "+mode,{skip},()=>{
 const f=fixture();
 try{
  const r=f.install(mode),s=f.stub();
  assert.doesNotMatch(r.stdout,passed);assert.match(r.stderr,cause(expected));
  assert.equal(fs.existsSync(path.join(f.setup,".suliko-owned-v1")),false);
  if(mode==="other-owner"){assert.deepEqual(s.log,[]);assert.equal(s.stops,undefined,"BB of another process was stopped");}
 }finally{f.remove()}
});
test("a BB that takes Suliko's port during npm stops the setup, gets no command, and the named steps work",{skip},()=>{
 const f=fixture();
 try{
  const r=f.install("port-taken-by-npm-time");
  assert.match(r.stderr,cause("bb-port-in-use"));assert.match(r.stderr,/another program already uses port/);
  assert.equal(f.taken.requests(),"");assert.equal(fs.existsSync(path.join(f.data,"env.json")),false);
  f.taken.stop();f.followFolderSteps(r);
 }finally{f.remove()}
});
test("a BB that takes Suliko's port right after the last check gets no command, and the named steps work",{skip},()=>{
 const f=fixture();
 try{
  const r=f.install("port-taken-after-the-check");
  assert.equal(f.taken.requests(),"");
  assert.match(r.stderr,cause("published-cli-server-exited"));assert.doesNotMatch(r.stdout,passed);
  f.taken.stop();f.followFolderSteps(r);
 }finally{f.remove()}
});
test("no BB command runs before bb-app says that its own server is ready",{skip},()=>{
 const f=fixture();
 try{
  const r=f.install("late-ready");
  assert.equal(r.status,0,r.stderr);assert.match(r.stdout,passed);
  assert.equal(fs.readFileSync(path.join(f.data,"stub.json.ready"),"utf8"),"0","commands before the ready line");
  f.patch("d165-user-provision.mjs","readyLimitMs=150000","readyLimitMs=3000");
  fs.renameSync(f.setup,path.join(f.tmp,"first"));fs.unlinkSync(path.join(f.data,"stub.json"));
  const never=f.install("never-ready");
  assert.match(never.stderr,cause("published-cli-server-not-ready"));assert.equal(f.stub().lists,0);assert.deepEqual(f.stub().log,[]);
  f.followFolderSteps(never);
 }finally{f.remove()}
});
test("much output of bb-app neither blocks the setup nor is shown or kept",{skip},()=>{
 const f=fixture();
 try{
  const r=f.install("noisy");
  assert.equal(r.status,0,r.stderr);assert.match(r.stdout,passed);
  assert.deepEqual(fs.readdirSync(f.setup).sort(),[".suliko-inventory-v1.json",".suliko-owned-v1","candidate","cli","launch-suliko.sh"]);
  const kept=spawnSync("grep",["-rl","D297-PRIVATE",f.sub],{encoding:"utf8"}).stdout.trim().split("\n").filter(x=>!/bb(-app)?\.js$/.test(x));
  assert.deepEqual(kept,[]);
 }finally{f.remove()}
});
for(const [mode,expected] of [["redirect-at-npm-time","bb-server-redirected"],["redirect-at-start",null]])
test("a redirect saved in UserData while setup runs sends no command to the other BB: "+mode,{skip},()=>{
 const f=fixture(),other=decoy(f);
 try{
  const r=f.install(mode,undefined,{D297_REDIRECT:JSON.stringify({serverUrl:other.url})});
  assert.equal(other.requests(),"");
  if(!expected){assert.equal(r.status,0,r.stderr);assert.equal(f.stub().log[0],"disable connect");return}
  assert.match(r.stderr,cause(expected));assert.match(r.stderr,/Remove serverUrl from config\.json/);
  fs.unlinkSync(path.join(f.data,"config.json"));f.followFolderSteps(r);
 }finally{other.stop();f.remove()}
});
// A record that a crash or a power loss left behind. Its process number can belong to any program by now.
const program=(...argv)=>{
 const child=spawn(process.execPath,["-e","setInterval(()=>{},1000)",...argv],{stdio:"ignore",...(process.getuid?.()===0?{uid:65534,gid:65534}:{})});
 const runs=()=>spawnSync("ps",["-ww","-p",String(child.pid),"-o","command="],{encoding:"utf8"}).stdout.includes("setInterval");
 for(let i=0;i<50&&!runs();i++)spawnSync("sleep",["0.1"]);
 return {pid:child.pid,runs,quit:()=>new Promise(resolve=>{child.once("exit",resolve);child.kill()})};
};
const record=(f,pid,startedAt=new Date())=>{
 const file=path.join(f.data,"bb-app-runtime.json"),text=JSON.stringify({entryPath:"/x/bb-app/dist/bb-app.js",pid,serverUrl:"http://127.0.0.1:38886",
  startedAt:startedAt.toISOString(),surface:"desktop",version:"0.49.0"});
 fs.writeFileSync(file,text,{mode:0o666});return {file,text};
};
for(const [name,argv,started] of [["another program has its process number",[],0],
 ["it is older than the last start of the computer",["/x/bb-app/dist/bb-app.js"],os.uptime()*1000+3600000]])
test("a leftover runtime record does not stop the setup when "+name,{skip},async()=>{
 const f=fixture(),other=program(...argv);
 try{
  record(f,other.pid,new Date(Date.now()-started));
  const r=f.install("starting");
  assert.equal(r.status,0,r.stderr);assert.match(r.stdout,passed);
  assert.ok(other.runs(),"the other program was left alone");
 }finally{await other.quit();f.remove()}
});
test("a BB that runs with Suliko's data stops the setup before it creates anything, and quitting it is enough",{skip},async()=>{
 const f=fixture(),bb=program("/x/bb-app/dist/bb-app.js");
 try{
  const {file,text}=record(f,bb.pid),before=f.tree();
  for(const mode of ["--check-install","--install"]){
   const r=f.install("starting",mode==="--install"?undefined:[mode]);
   assert.equal(r.status,1);assert.match(r.stderr,cause("bb-still-running"));
   assert.match(r.stderr,/BB seems to be running with Suliko's BB data \(UserData\)\. Quit BB completely; if you cannot find it, restart the computer\./);
   assert.match(r.stderr,/სრულად დახურეთ BB; თუ ვერ პოულობთ, გადატვირთეთ კომპიუტერი\./);
   assert.match(r.stderr,/^To try again: run the same install command again\.$/m);
   assert.deepEqual(f.tree(),before);assert.equal(fs.readFileSync(file,"utf8"),text);
  }
  assert.ok(bb.runs());
 }finally{await bb.quit()}
 try{assert.match(f.install("starting").stdout,passed)}finally{f.remove()}
});
test("the check before an install changes nothing, needs no BB yet, and names a next step that works",{skip},()=>{
 const f=fixture(),other=decoy(f),busy=new URL(other.url).port,app=path.join(f.sub,"bb-x86_64.AppImage");
 try{
  fs.renameSync(app,app+".later");
  let before=f.tree();
  const free=f.install("starting",["--check-install"]);
  assert.equal(free.status,0,free.stderr);assert.equal(free.stderr,"");assert.deepEqual(f.tree(),before);
  f.patch("d165-user-provision.mjs",'"'+port+'"','"'+busy+'"');
  const r=f.install("starting",["--check-install"]);
  assert.equal(r.status,1);assert.match(r.stderr,cause("bb-port-in-use"));
  assert.match(r.stderr,/^To try again: run the same install command again\.$/m);assert.match(r.stderr,/^ხელახლა საცდელად: ხელახლა გაუშვით დაყენების იგივე ბრძანება\.$/m);
  assert.deepEqual(f.tree(),before);assert.equal(other.requests(),"");
  f.patch("d165-user-provision.mjs",'"'+busy+'"','"'+port+'"');
  fs.renameSync(app+".later",app);assert.match(f.install("starting").stdout,passed);
  // A finished setup, and one that did not finish.
  before=f.tree();
  const twice=f.install("starting",["--check-install"]);
  assert.match(twice.stderr,cause("existing-provision-root-refused"));
  assert.match(twice.stderr,/Suliko's plugin setup is already there[^]*To try again: run the Suliko uninstall command, and then the same install command again\./);
  assert.deepEqual(f.tree(),before);
  assert.equal(f.install("starting",["--uninstall"]).status,0);fs.unlinkSync(path.join(f.data,"stub.json"));
  assert.match(f.install("stuck").stderr,cause("stock-startup-not-settled"));
  const half=f.install("starting",["--check-install"]);
  assert.match(half.stderr,cause("existing-provision-root-refused"));assert.match(half.stderr,/an earlier Suliko setup did not finish/);
  f.followFolderSteps(half);
 }finally{other.stop();f.remove()}
});
test("Windows and macOS keep BB after a late stop, so there the uninstall comes first",()=>{
 const src=fs.readFileSync(path.join(dir,"d165-user-provision.mjs"),"utf8"),from=src.indexOf("function folderSteps("),to=src.indexOf("function startupAdvice(");
 assert.ok(from>=0&&to>from);
 const steps=(platform,mode,halfDone)=>new Function("process","installing","halfDone",src.slice(from,to)+"return retrySteps();")({platform},mode,halfDone);
 for(const platform of ["win32","darwin","linux"]){
  assert.deepEqual(steps(platform,"check-install",false),["run the same install command again","ხელახლა გაუშვით დაყენების იგივე ბრძანება"]);
  assert.equal(steps(platform,"install",false)[0],(platform==="linux"?"":"run the Suliko uninstall command, and then ")+(platform==="linux"?"run ":"")+"the same install command again");
  assert.match(steps(platform,"install",true)[0],/^(quit BB; )?move this folder to the (Trash|Recycle Bin): .*UserSetup; then run the Suliko uninstall command, and run the same install command again$/);
 }
});
// uname makes one Linux machine take the way of either system; no real download can start.
for(const system of ["Linux x86_64","Darwin arm64"])
test("the install command checks before it downloads or installs anything: "+system,{skip},()=>{
 const f=fixture(),other=decoy(f),busy=new URL(other.url).port,bin=path.join(f.tmp,"bin"),[s,m]=system.split(" ");
 try{
  fs.writeFileSync(path.join(bin,"uname"),"#!/bin/sh\n[ \"$1\" = -s ] && echo "+s+" || echo "+m+"\n",{mode:0o755});
  fs.writeFileSync(path.join(bin,"curl"),"#!/bin/sh\necho D297-DOWNLOAD >&2\nexit 1\n",{mode:0o755});
  fs.unlinkSync(path.join(f.sub,"bb-x86_64.AppImage"));
  f.patch("suliko-setup.sh",'"v22.19.0"','"'+process.version+'"');
  const setup=()=>f.install("starting",undefined,{},["bash",path.join(f.tmp,"repo","scripts","suliko-setup.sh")]);
  const before=f.tree();
  assert.match(setup().stderr,/D297-DOWNLOAD/,"without an obstacle setup goes on to the download");
  fs.rmSync(path.join(f.tmp,"home",".cache"),{recursive:true,force:true});fs.rmSync(path.join(f.tmp,"home",".local","bin"),{recursive:true,force:true});
  assert.deepEqual(f.tree(),before);
  f.patch("d165-user-provision.mjs",'"'+port+'"','"'+busy+'"');
  const r=setup();
  assert.notEqual(r.status,0);assert.match(r.stderr,cause("bb-port-in-use"));assert.doesNotMatch(r.stderr,/D297-DOWNLOAD/);
  assert.match(r.stderr,/^To try again: run the same install command again\.$/m);assert.deepEqual(f.tree(),before);
 }finally{other.stop();f.remove()}
});
test("the Windows install command makes the same check before its download and BB's installer",()=>{
 const src=fs.readFileSync(path.join(dir,"suliko-setup.ps1"),"utf8"),at=text=>{const i=src.indexOf(text);assert.ok(i>=0,text);return i};
 const check=at("'d165-user-provision.mjs') --check-install");
 assert.ok(at("'d112-bb-data-guard.mjs') $dataMode")<check);
 for(const later of ["& $PSCommandPath -DownloadVerified","New-Item -ItemType Directory -Path $installRoot","Start-Process -FilePath $dest"])assert.ok(check<at(later),later);
 assert.match(src.slice(check,check+400),/^[^\n]*\n\s*if \(\$LASTEXITCODE -ne 0\) \{[^}]*throw /);
});
test("no program runs in the folder of the downloaded candidate",{skip},()=>{
 const f=fixture();
 try{
  assert.equal(f.install("starting").status,0);
  const seen=fs.readFileSync(path.join(f.tmp,"tar-folders"),"utf8").trim().split("\n");
  assert.deepEqual(seen,["/","/",path.join(f.setup,"candidate")]);
 }finally{f.remove()}
});
test("Windows programs are started by absolute path, never by a name that a planted file could answer to",()=>{
 const src=fs.readFileSync(path.join(dir,"d165-user-provision.mjs"),"utf8");
 assert.doesNotMatch(src,/(shell|spawn|spawnSync)\(["'](tar|pwsh|powershell)["']/);
 const from=src.indexOf("function tarProgram("),to=src.indexOf("function shell(");
 assert.ok(from>=0&&to>from);
 const make=(e,files)=>new Function("win","e","path","fs","fail",src.slice(from,to)+"return {tar:tarProgram,pwsh:pwshProgram};")
  (true,e,path.win32,{lstatSync:f=>{if(!files.includes(f))throw Error("ENOENT");return {isFile:()=>true,isDirectory:()=>false}}},c=>{throw Error(c)});
 const tar="C:\\Windows\\System32\\tar.exe",store="D:\\tools\\pwsh.exe",standard="C:\\Program Files\\PowerShell\\7\\pwsh.exe";
 assert.equal(make({SystemRoot:"C:\\Windows"},[tar]).tar(),tar);
 for(const SystemRoot of [undefined,"","Windows","\\Windows","."])
  assert.throws(()=>make({SystemRoot},[tar,"System32\\tar.exe","Windows\\System32\\tar.exe","\\Windows\\System32\\tar.exe"]).tar(),/system-tar-not-found/);
 assert.throws(()=>make({SystemRoot:"C:\\Windows"},[]).tar(),/system-tar-not-found/);
 const PATH='.;;tools;\\tools;"D:\\tools"',planted=["pwsh.exe","tools\\pwsh.exe","\\tools\\pwsh.exe"];
 assert.equal(make({PATH},[...planted,store]).pwsh(),store);
 assert.equal(make({PATH,ProgramFiles:"C:\\Program Files"},[...planted,store,standard]).pwsh(),standard);
 assert.throws(()=>make({PATH},planted).pwsh(),/native-listener-query/);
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
