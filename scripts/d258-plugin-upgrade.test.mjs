// D258: replacing the installed Suliko Hello with another reviewed candidate, and going back.
// Both candidates are synthetic, and "reviewed" is written only into a scratch copy of the record:
// the real rc.2 stays reserved and refused. No real BB code, download or release.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {bbInUse,holdSetupLock,recoverUpgrade,stopTarget,swapCandidate,UPGRADE_FOLDER} from "./d258-plugin-upgrade.mjs";
import {candidate} from "./rc-candidates.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url)),A="a".repeat(64),B="b".repeat(64);
const scratch=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"d258-")));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const tree=root=>Object.fromEntries(fs.readdirSync(root,{recursive:true,withFileTypes:true}).filter(x=>x.isFile())
 .map(x=>path.join(x.parentPath,x.name)).map(f=>[path.relative(root,f).replaceAll("\\","/"),fs.readFileSync(f,"utf8")]).sort());

// Part 1, every OS: the file transaction, with a stand-in for the proof.
const put=(root,files)=>{for(const [n,text] of Object.entries(files)){const f=path.join(root,n);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text)}};
const oldTree=inventory=>({".suliko-owned-v1":"SULIKO-IDE-OWN-PROVISION-v1 "+A+"\n","cli/x":"cli","candidate/suliko-hello/package.json":"old",
 "candidate/suliko-hello/only-old":"old",...(inventory?{".suliko-inventory-v1.json":inventory}:{})});
const newTree={".suliko-owned-v1":"SULIKO-IDE-OWN-PROVISION-v1 "+B+"\n","cli/x":"cli","candidate/suliko-hello/package.json":"new",
 "candidate/suliko-hello/only-new":"new",".suliko-inventory-v1.json":JSON.stringify(["cli/x","candidate/suliko-hello","candidate/suliko-hello/only-new","candidate/suliko-hello/package.json"])};
const list=(d,rel="candidate")=>fs.readdirSync(d,{withFileTypes:true}).sort((x,y)=>x.name<y.name?-1:1).flatMap(x=>[rel+"/"+x.name,...(x.isDirectory()?list(path.join(d,x.name),rel+"/"+x.name):[])]);
const foreign=(d,known)=>list(d).filter(x=>!known.includes(x));
const files=root=>({root,marker:path.join(root,".suliko-owned-v1"),inventoryFile:path.join(root,".suliko-inventory-v1.json"),foreign});
const swap=(root,prove=()=>{},launcher=null)=>swapCandidate({...files(root),from:A,to:B,launcher,oldNames:list(path.join(root,"candidate")),cliNames:["cli/x"],prove,
 stage:d=>{put(d,{"suliko-hello/package.json":"new","suliko-hello/only-new":"new"});return list(d)}});
if(process.argv[2]==="crash-child"){
 // Dies right before file change number n, as a power cut would, without any cleanup.
 const [root,n,proof]=process.argv.slice(3);
 let count=0;
 for(const name of ["mkdirSync","writeFileSync","openSync","renameSync","rmSync","rmdirSync"]){
  const real=fs[name];
  fs[name]=(...a)=>{if(String(a[0]).startsWith(root)&&++count===Number(n))process.kill(process.pid,"SIGKILL");return real(...a)};
 }
 try{await swap(root,()=>{if(proof==="fails")throw Error("not active")})}catch{}
 recoverUpgrade(files(root));
 console.log("END");
}else if(process.argv[2]==="lock-child"){
 // Holds the lock and starts a process that outlives it, as a BB can.
 await holdSetupLock(process.argv[3]);
 const later=spawn(process.execPath,["-e","setTimeout(()=>{},60000)"],{stdio:"ignore",windowsHide:true});
 console.log(later.pid);
 setInterval(()=>{},1000);
}else{
test("one setup at a time: a second process is refused, and a killed one releases the lock although its child lives on",async t=>{
 const base=scratch(t),one=path.join(base,"1"),two=path.join(base,"2");fs.mkdirSync(one);fs.mkdirSync(two);
 const child=spawn(process.execPath,[fileURLToPath(import.meta.url),"lock-child",one],{stdio:["ignore","pipe","inherit"]});
 const ended=new Promise(r=>child.once("exit",r));
 const later=Number(await new Promise(r=>child.stdout.once("data",r)));
 t.after(()=>{child.kill("SIGKILL");try{process.kill(later,"SIGKILL")}catch{}});
 for(let i=0;i<2;i++)await assert.rejects(holdSetupLock(one),{category:"setup-already-running"});
 await holdSetupLock(two);
 assert.equal(child.exitCode,null);
 child.kill("SIGKILL");await ended;
 if(process.platform!=="win32")process.kill(later,0);
 await holdSetupLock(one);
 await assert.rejects(holdSetupLock(one),{category:"setup-already-running"});
 assert.deepEqual([fs.readdirSync(base),fs.readdirSync(one)],[["1","2"],[]],"the lock leaves nothing behind");
});
test("everything is on the disk before the step that relies on it",async t=>{
 const root=path.join(scratch(t),"1"),names=new Map(),log=[],real={};
 put(root,oldTree(null));
 const at=x=>path.relative(root,String(x)).replaceAll("\\","/")||".";
 const spy=(name,use)=>{real[name]=fs[name];fs[name]=(...a)=>{const result=real[name](...a);use(a,result);return result}};
 t.after(()=>Object.assign(fs,real));
 spy("openSync",([file],fd)=>names.set(fd,at(file)));
 spy("fsyncSync",([fd])=>log.push("flush "+names.get(fd)));
 spy("renameSync",([a,b])=>log.push("move "+at(b)));
 spy("rmSync",([a])=>log.push("delete "+at(a)));
 await swap(root,()=>{log.push("prove")});
 log.push("recover");
 assert.equal(recoverUpgrade(files(root)),"finished");
 const tx=UPGRADE_FOLDER,folders=process.platform!=="win32";
 // [what is flushed, the step it must precede]. Windows cannot flush a folder.
 for(const [first,then] of [[[tx+"/next/suliko-hello/package.json",tx+"/next/suliko-hello/only-new",...(folders?[tx+"/next/suliko-hello",tx+"/next"]:[])],"move "+tx+"/previous"],
  [folders?[tx,"."]:[tx+"/state.json"],"move "+tx+"/previous"]]){
  const limit=log.indexOf(then);assert.ok(limit>=0,then);
  for(const f of first)assert.ok(log.slice(0,limit).includes("flush "+f),f+" before "+then+"\n"+log.join("\n"));
 }
 const between=(from,to,flushed)=>{
  const a=log.lastIndexOf(from),b=log.indexOf(to,a);assert.ok(a>=0&&b>a,from+" ... "+to+"\n"+log.join("\n"));
  for(const f of flushed)assert.ok(log.slice(a,b).includes("flush "+f),f+" between "+from+" and "+to+"\n"+log.join("\n"));
 };
 between("move candidate","prove",folders?[tx,"."]:[]);
 between("recover","delete "+tx+"/previous",folders?[tx,"."]:[]);
 between("move .suliko-owned-v1","delete "+tx+"/previous",[folders?".":".suliko-owned-v1"]);
});
for(const proof of ["passes","fails"])for(const inventory of [null,'["cli/x"]'])
test("a crash before any single file change leaves the old or the new plugin, whole: proof "+proof+", inventory "+!!inventory,async t=>{
 const base=scratch(t);
 let n=1,ended=false;const seen=new Set();
 for(;!ended;n++){
  assert.ok(n<80);
  const root=path.join(base,String(n));put(root,oldTree(inventory));
  const r=spawnSync(process.execPath,[fileURLToPath(import.meta.url),"crash-child",root,n,proof],{encoding:"utf8"});
  ended=r.stdout.includes("END");
  assert.equal(ended,r.status===0,r.stderr);
  seen.add(recoverUpgrade(files(root)));
  const committed=fs.readFileSync(files(root).marker,"utf8").includes(B);
  if(proof==="fails")assert.equal(committed,false);
  assert.deepEqual(tree(root),committed?newTree:oldTree(inventory),"before change "+n);
  assert.deepEqual(fs.readdirSync(root).filter(x=>x===UPGRADE_FOLDER),[]);
  // And the next upgrade works.
  if(!committed){await swap(root);assert.equal(recoverUpgrade(files(root)),"finished");assert.deepEqual(tree(root),newTree)}
 }
 for(const x of ["none","unstarted","restored",...(proof==="passes"?["finished"]:[])])assert.ok(seen.has(x),x+" was never reached");
});
test("a user's file in the temporary folder or in the new plugin is never deleted",async t=>{
 const base=scratch(t);
 const stopped=(root,outcome)=>assert.throws(()=>recoverUpgrade(files(root)),e=>e.category==="foreign-files-in-upgrade-folder"&&e.outcome===outcome);
 const one=path.join(base,"1");put(one,oldTree(null));
 await swap(one);put(one,{[UPGRADE_FOLDER+"/previous/suliko-hello/mine"]:"user"});
 stopped(one,"finished");stopped(one,"finished");
 fs.renameSync(path.join(one,UPGRADE_FOLDER,"previous","suliko-hello","mine"),path.join(base,"mine"));
 assert.equal(recoverUpgrade(files(one)),"finished");assert.deepEqual(tree(one),newTree);
 const two=path.join(base,"2");put(two,oldTree(null));
 await assert.rejects(swap(two,()=>{put(two,{"candidate/suliko-hello/mine":"user"});throw Error("not active")}),/not active/);
 stopped(two,"restored");
 assert.equal(tree(two)["candidate/suliko-hello/package.json"],"old");
 assert.equal(tree(two)[UPGRADE_FOLDER+"/rejected/suliko-hello/mine"],"user");
 fs.rmSync(path.join(two,UPGRADE_FOLDER,"rejected","suliko-hello","mine"));
 recoverUpgrade(files(two));assert.deepEqual(tree(two),oldTree(null));
 put(two,{[UPGRADE_FOLDER+"/mine"]:"user"});stopped(two,undefined);
});
test("a record that does not fit the files is refused and nothing is moved",async t=>{
 const base=scratch(t);
 const damage=[r=>put(r,{[UPGRADE_FOLDER+"/state.json"]:"{"}),r=>fs.rmSync(path.join(r,UPGRADE_FOLDER,"state.json")),
  r=>put(r,{".suliko-owned-v1":"SULIKO-IDE-OWN-PROVISION-v1 "+"c".repeat(64)+"\n"}),r=>fs.renameSync(path.join(r,UPGRADE_FOLDER,"previous"),path.join(base,"p"+path.basename(r)))];
 for(const [i,change] of damage.entries()){
  const root=path.join(base,String(i));put(root,oldTree(null));
  await assert.rejects(swap(root,()=>{throw Error("x")}));
  if(i===3)fs.rmSync(path.join(root,"candidate"),{recursive:true});
  change(root);const before=tree(root);
  assert.throws(()=>recoverUpgrade(files(root)),e=>e.category==="unreadable-upgrade",String(i));
  assert.deepEqual(tree(root),before);
 }
});
test("a BB on the data folder is recognized by its own records and by the ports",async t=>{
 const data=scratch(t),record=pid=>fs.writeFileSync(path.join(data,"bb-app-runtime.json"),JSON.stringify({pid,entryPath:"e"}));
 const free=net.createServer().listen(0,"127.0.0.1");await new Promise(r=>free.once("listening",r));
 const port=free.address().port,ask=(ports=[])=>bbInUse({data,ports});
 assert.equal((await ask([port])).reason,"port-in-use");
 await new Promise(r=>free.close(r));
 assert.equal(await ask([port]),null);
 record(process.pid);assert.deepEqual([await ask(),stopTarget(data)],[{reason:"launcher-running"},{pid:process.pid,entryPath:"e"}]);
 const gone=spawnSync(process.execPath,["-e",""]).pid;
 record(gone);assert.equal(await ask(),null,"the record of a BB that crashed");
 fs.mkdirSync(path.join(data,"daemon.lock.lock"));assert.equal((await ask()).reason,"daemon-lock-held");
 const past=new Date(Date.now()-60000);fs.utimesSync(path.join(data,"daemon.lock.lock"),past,past);assert.equal(await ask(),null);
 fs.writeFileSync(path.join(data,"bb-app-runtime.json"),"{");assert.equal((await ask()).reason,"runtime-record-unreadable");
});

// Part 2, Linux: the real setup script against a stand-in for BB that loads the plugin from its folder.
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
// Settings are in rows.json; what one server run loaded is in live.json. A plugin whose manifest
// says "broken" ends as "error", and "live" and "root" stand for a BB that runs another one.
// "bb plugin list" reports the loaded version, as BB does, and waits while the file "hold" exists.
// "bb-app stop" ends the process of the update shim or, without one, of the runtime record, waits
// for its end and reports a failure if it does not see it (BB 0.49.0, runStopCommand).
const bbStub=`const fs=require("node:fs"),path=require("node:path"),a=process.argv.slice(2),d=process.env.BB_DATA_DIR;
const at=n=>path.join(d,n),read=(n,x)=>{try{return JSON.parse(fs.readFileSync(at(n),"utf8"))}catch{return x}};
const save=(n,x)=>{fs.writeFileSync(at(n+".tmp"),JSON.stringify(x));fs.renameSync(at(n+".tmp"),at(n))};
const load=p=>{const m=JSON.parse(fs.readFileSync(path.join(p,"package.json"),"utf8"));return {version:m.live??m.version,status:m.broken?"error":"running",rootDir:m.root??p}};
const run="bb-app-runtime.json",runs=p=>{try{process.kill(p,0);return true}catch{return false}},wait=()=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,50);
if(a[0]==="start"){
 const rows=read("rows.json",{"agent-annotations":{enabled:true},connect:{enabled:true}}),live={};
 for(const [id,r] of Object.entries(rows))live[id]=!r.enabled?{status:"disabled"}:r.path?load(r.path):{status:"running"};
 save("rows.json",rows);save("live.json",live);save(run,{pid:process.pid,entryPath:process.argv[1],serverUrl:process.env.BB_SERVER_URL});
 save("seen.json",Object.keys(process.env).filter(k=>k.startsWith("BB_")).sort());
 fs.mkdirSync(at("daemon.lock.lock"),{recursive:true});
 process.on("SIGTERM",()=>{if(read(run)?.pid===process.pid)fs.rmSync(at(run),{force:true});fs.rmSync(at("daemon.lock.lock"),{recursive:true,force:true});process.exit(0)});
 setInterval(()=>{},1000);
}else if(a[0]==="env"){save("env.json",{env:{[a[2]]:a[3]}});
}else if(a[0]==="stop"){
 const r=[read("bb-app-update-shim.json"),read(run)].find(x=>x&&runs(x.pid));if(!r)process.exit(0);
 process.kill(r.pid,"SIGTERM");
 for(let i=0;i<40&&runs(r.pid);i++)wait();
 process.exit(runs(r.pid)?1:0);
}else{
 const r=read(run);try{process.kill(r.pid,0)}catch{process.exit(1)}
 const rows=read("rows.json"),live=read("live.json");
 if(a[1]==="list"){while(fs.existsSync(at("hold")))wait();console.log(JSON.stringify({plugins:Object.keys(rows).map(id=>({id,enabled:rows[id].enabled,...live[id]}))}));process.exit(0)}
 if(a[1]==="disable"){rows[a[2]].enabled=false;live[a[2]]={status:"disabled"}}
 if(a[1]==="install"){rows["suliko-hello"]={enabled:true,path:a[2]};live["suliko-hello"]=load(a[2])}
 save("rows.json",rows);save("live.json",live);
}`;
function fixture(t){
 const tmp=scratch(t),repo=path.join(tmp,"repo"),home=path.join(tmp,"home"),rc=path.join(repo,"marketplace","rc");
 const sub=path.join(home,".local","share","suliko-ide"),data=path.join(sub,"UserData"),setup=path.join(sub,"UserSetup");
 for(const d of [rc,data,path.join(tmp,"bin"),path.join(tmp,"lib","node_modules","npm","bin")])fs.mkdirSync(d,{recursive:true});
 fs.cpSync(dir,path.join(repo,"scripts"),{recursive:true});
 const patch=(name,from,to)=>{const f=path.join(repo,"scripts",name),text=fs.readFileSync(f,"utf8");assert.ok(text.includes(from),from);fs.writeFileSync(f,text.replace(from,to))};
 patch("d165-user-provision.mjs",'process.versions.node!=="22.19.0"',"process.versions.node!=="+JSON.stringify(process.versions.node));
 patch("d163-strict-native-plugin-state.mjs","tries=40","tries=3");
 patch("d165-user-provision.mjs","i>=seconds","i>=3");
 // Other ports, so that a real BB on this machine does not matter.
 const ports=[0,1].map(i=>String(20000+process.pid%5000*2+i));
 for(const i of [0,1])patch("d165-user-provision.mjs",'"3890'+(6+i)+'"',JSON.stringify(ports[i]));
 fs.writeFileSync(path.join(repo,"stub-bb.js"),bbStub);
 const pack=(name,version,bb,extra={})=>{
  const at=path.join(tmp,name),src=path.join(at,"suliko-hello");fs.mkdirSync(src,{recursive:true});
  fs.writeFileSync(path.join(src,"package.json"),JSON.stringify({name:"bb-plugin-suliko-hello",version,devDependencies:{"@get-bb/plugin-sdk":"0.6.132"},engines:{bb},...extra}));
  for(let i=0;i<10;i++)fs.writeFileSync(path.join(src,name+i),name);
  assert.equal(spawnSync("tar",["-czf","c.tar.gz","suliko-hello"],{cwd:at}).status,0);
  const file=path.join(at,"c.tar.gz");
  return {file,sha:crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex")};
 };
 const range=candidate("0.1.0-rc.2").bbRange,one=pack("one","0.1.0-rc.1",candidate("0.1.0-rc.1").bbRange);
 const two=pack("two","0.1.0-rc.2",range),broken=pack("broken","0.1.0-rc.2",range,{broken:true});
 fs.writeFileSync(path.join(rc,"EXPECTED_SHA"),"a".repeat(40)+"\n");
 fs.writeFileSync(path.join(rc,"EXPECTED_SHA.candidate"),"sha256="+one.sha+"\n");
 const record=path.join(repo,"scripts","rc-candidates.mjs"),pristine=fs.readFileSync(record,"utf8"),line=/ \{version:"0\.1\.0-rc\.2"[\s\S]*?\},\n/;
 assert.match(pristine,line);
 const review=c=>fs.writeFileSync(record,pristine.replace(line," "+JSON.stringify({...candidate("0.1.0-rc.2"),status:"reviewed",sourceCommit:"a".repeat(40),digest:c.sha})+",\n"));
 fs.writeFileSync(path.join(sub,"bb-x86_64.AppImage"),"stand-in, never executed");
 fs.writeFileSync(path.join(data,"keep"),"user");
 const node=path.join(tmp,"bin","node");
 fs.copyFileSync(process.execPath,node,fs.constants.COPYFILE_FICLONE);fs.chmodSync(node,0o755);
 fs.writeFileSync(path.join(tmp,"lib","node_modules","npm","bin","npm-cli.js"),npmStub.replace("REPO",JSON.stringify(repo)));
 fs.writeFileSync(path.join(tmp,"bin","ss"),"#!/bin/sh\nat=127.0.0.1; [ ! -e \"$HOME/exposed\" ] || at=0.0.0.0\nfor p in "+ports.join(" ")+"; do echo \"LISTEN 0 511 $at:$p 0.0.0.0:*\"; done\n",{mode:0o755});
 const root=process.getuid()===0;
 const own=()=>{if(root)assert.equal(spawnSync("chown",["-R","-h","65534:65534",tmp]).status,0)};
 const options={cwd:tmp,encoding:"utf8",timeout:90000,env:{PATH:path.join(tmp,"bin")+":"+process.env.PATH,HOME:home,TMPDIR:tmp},...(root?{uid:65534,gid:65534}:{})};
 const argv=(mode,c,sha=c?.sha)=>[path.join(repo,"scripts","d165-user-provision.mjs"),mode,...(c?["--plugin-sha",sha,"--candidate-file",c.file]:[])];
 const json=n=>JSON.parse(fs.readFileSync(path.join(data,n),"utf8"));
 const f={tmp,home,sub,data,setup,one,two,broken,range,pack,review,own,options,node,argv,json,
  run(...a){own();const r=spawnSync(node,argv(...a),options);assert.equal(fs.readFileSync(path.join(data,"keep"),"utf8"),"user");return r},
  tree:()=>tree(setup),version:()=>JSON.parse(fs.readFileSync(path.join(setup,"candidate","suliko-hello","package.json"),"utf8")).version,
  owner:()=>fs.readFileSync(path.join(setup,".suliko-owned-v1"),"utf8").trim().slice(-64)};
 const r=f.run("--install",one);assert.equal(r.status,0,r.stdout+r.stderr);
 assert.doesNotMatch(r.stdout,/D165_STOP_STATUS_NOT_VERIFIED/);assert.equal(fs.existsSync(path.join(data,"bb-app-runtime.json")),false,"setup stopped its BB");
 return f;
}
const cause=(r,c)=>{assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp("^D165_SAFE_PROVISION_CAUSE="+c+" ","m"))};
const passed=/^D258_UPGRADED_REVIEWED_CANDIDATE_ACTIVE=PASS$/m;
// Ended, or only waiting for its parent or this machine's init process to collect it.
const ended=pid=>{try{return /\) (\w)/.exec(fs.readFileSync("/proc/"+pid+"/stat","utf8"))[1]==="Z"}catch{return true}};
// Someone else's process, which Suliko's own user could stop.
const stranger=(t,f)=>{const {uid,gid}=f.options,p=spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{uid,gid,stdio:"ignore"});t.after(()=>p.kill());return p};
// An upgrade that waits inside its proof, with BB running, until release().
async function heldUpgrade(t,f){
 const hold=path.join(f.data,"hold"),run=path.join(f.data,"bb-app-runtime.json");
 fs.writeFileSync(hold,"");f.own();
 const child=spawn(f.node,f.argv("--upgrade",f.two),{...f.options,stdio:["ignore","pipe","pipe"]}),a={child,run,text:"",release:()=>fs.rmSync(hold)};
 for(const s of [child.stdout,child.stderr])s.setEncoding("utf8").on("data",x=>{a.text+=x});
 a.end=new Promise(r=>child.once("close",r));
 // A failed test leaves neither the upgrade nor its BB behind.
 t.after(()=>{child.kill("SIGKILL");try{if(fs.readFileSync("/proc/"+a.bb+"/cmdline","utf8").includes(f.tmp))process.kill(a.bb,"SIGKILL")}catch{}});
 for(let i=0;i<400&&!fs.existsSync(run);i++)await new Promise(r=>setTimeout(r,50));
 a.bb=JSON.parse(fs.readFileSync(run,"utf8")).pid;
 return a;
}
const same=(f,before,r,c)=>{cause(r,c);assert.deepEqual(f.tree(),before);assert.ok(!(r.stdout+r.stderr).includes(f.tmp),"no user path in the output")};
test("upgrade to a reviewed candidate, back to rc.1, and uninstall",{skip},t=>{
 const f=fixture(t);
 // A setup by the published rc.1 left no inventory.
 fs.rmSync(path.join(f.setup,".suliko-inventory-v1.json"));
 f.review(f.two);
 // Synthetic names differ from the published rc.1's, so without an inventory they are foreign.
 cause(f.run("--upgrade",f.two),"unexpected-setup-content-preserved");
 for(let i=0;i<10;i++)fs.rmSync(path.join(f.setup,"candidate","suliko-hello","one"+i));
 // Run in a terminal inside the user's own BB, which hands down its address and more.
 Object.assign(f.options.env,{BB_SERVER_URL:"http://127.0.0.1:1",BB_CLI:"/x/bb",BB_THREAD_ID:"thr_x"});
 let r=f.run("--upgrade",f.two);
 assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,passed);
 assert.deepEqual(f.json("seen.json"),["BB_DATA_DIR","BB_HOST_DAEMON_PORT","BB_SERVER_BIND_HOST","BB_SERVER_PORT","BB_SERVER_URL","BB_TELEMETRY"]);
 assert.deepEqual([f.version(),f.owner()],["0.1.0-rc.2",f.two.sha]);
 assert.ok(!Object.keys(f.tree()).some(x=>x.includes("one")||x.startsWith(UPGRADE_FOLDER)));
 assert.deepEqual([f.json("rows.json").connect.enabled,f.json("live.json")["suliko-hello"].version],[false,"0.1.0-rc.2"]);
 let before=f.tree();
 r=f.run("--upgrade",f.two);assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/^D258_ALREADY_INSTALLED$/m);assert.deepEqual(f.tree(),before);
 r=f.run("--upgrade",f.one);assert.equal(r.status,0,r.stderr);
 assert.deepEqual([f.version(),f.owner()],["0.1.0-rc.1",f.one.sha]);
 r=f.run("--uninstall");assert.equal(r.status,0,r.stderr);assert.equal(fs.existsSync(f.setup),false);
 cause(f.run("--upgrade",f.two),"no-owned-setup-to-upgrade");
});
test("refused before any change: not reviewed, wrong digest, foreign or changed files, BB running, newer BB data",{skip},async t=>{
 const f=fixture(t),before=f.tree(),live=fs.statSync(path.join(f.data,"live.json")).mtimeMs;
 same(f,before,f.run("--upgrade",f.two),"candidate-source-not-reviewed"); // rc.2 as committed: reserved
 f.review(f.broken);same(f,before,f.run("--upgrade",f.two),"candidate-source-not-reviewed");
 f.review(f.two);same(f,before,f.run("--upgrade",f.two,f.broken.sha),"candidate-digest-mismatch");
 const mine=path.join(f.setup,"candidate","suliko-hello","mine");fs.writeFileSync(mine,"user");
 let r=f.run("--upgrade",f.two);
 same(f,{...f.tree()},r,"unexpected-setup-content-preserved");assert.equal(fs.readFileSync(mine,"utf8"),"user");
 assert.match(r.stderr,/^Suliko upgrade stopped: .*same upgrade command/m);assert.doesNotMatch(r.stderr,/uninstall/);
 fs.rmSync(mine);
 // An owner marker whose digest is no reviewed candidate.
 const marker=path.join(f.setup,".suliko-owned-v1"),owner=fs.readFileSync(marker,"utf8");
 fs.writeFileSync(marker,owner.replace(f.one.sha,B));cause(f.run("--upgrade",f.two),"candidate-source-not-reviewed");fs.writeFileSync(marker,owner);
 // Someone else's BB on this data: never stopped by Suliko.
 const other=stranger(t,f),run=path.join(f.data,"bb-app-runtime.json");
 fs.writeFileSync(run,JSON.stringify({pid:other.pid,entryPath:"/opt/bb/bb-app.js"}));
 r=f.run("--upgrade",f.two);same(f,before,r,"bb-in-use");assert.match(r.stderr,/^D258_BB_IN_USE reason=launcher-running$/m);
 assert.equal(ended(other.pid),false);fs.rmSync(run);
 // A saved redirect would send the check of the new plugin to another BB.
 const config=path.join(f.data,"config.json");
 fs.writeFileSync(config,'{"serverUrl":"http://127.0.0.1:1"}');
 r=f.run("--upgrade",f.two);same(f,before,r,"bb-server-redirected");assert.match(r.stderr,/^Suliko upgrade stopped: a setting/m);assert.doesNotMatch(r.stderr,/^Setup stopped/m);
 fs.rmSync(config);
 const {DatabaseSync}=process.getBuiltinModule("node:sqlite"),db=new DatabaseSync(path.join(f.data,"bb.db"));
 db.exec("CREATE TABLE __drizzle_migrations(created_at INTEGER);INSERT INTO __drizzle_migrations VALUES(9999999999999)");db.close();
 r=f.run("--upgrade",f.two);same(f,before,r,"bb-data-refused");assert.match(r.stderr,/a newer version of BB has already used/);
 assert.equal(fs.statSync(path.join(f.data,"live.json")).mtimeMs,live,"BB was never started");
});
for(const [what,extra] of [["loads with an error",{broken:true}],["runs in another version",{live:"0.1.0-rc.3"}],["runs from another folder",{root:os.tmpdir()}]])
test("a new plugin that BB "+what+" is taken back, and BB runs the old one again",{skip},t=>{
 const f=fixture(t),before=f.tree(),bad=f.pack("bad","0.1.0-rc.2",f.range,extra);
 f.review(bad);
 const r=f.run("--upgrade",bad);
 same(f,before,r,"new-plugin-not-active");assert.match(r.stdout,/D258_STAGE=swapped/);assert.doesNotMatch(r.stdout,passed);
 assert.match(r.stderr,/earlier version is back in place, and BB runs it/);
 assert.equal(f.json("live.json")["suliko-hello"].version,"0.1.0-rc.1");
 assert.equal(fs.existsSync(path.join(f.data,"bb-app-runtime.json")),false,"no BB left running");
});
test("a forbidden plugin that the user turned on ends the upgrade; the choice is not changed",{skip},t=>{
 const f=fixture(t),before=f.tree(),rows=f.json("rows.json");
 rows.connect.enabled=true;fs.writeFileSync(path.join(f.data,"rows.json"),JSON.stringify(rows));
 f.review(f.two);
 const r=f.run("--upgrade",f.two);
 same(f,before,r,"live-sec02-hello-not-converged");assert.match(r.stderr,/Suliko did not change your choice/);
 assert.equal(f.json("rows.json").connect.enabled,true);
});
test("killed while BB runs the new plugin: uninstall refuses, the next run stops that BB and finishes",{skip},async t=>{
 const f=fixture(t);
 f.review(f.two);
 const {child,run,bb:left,end,release}=await heldUpgrade(t,f);
 child.kill("SIGKILL");await end;release();
 assert.equal(ended(left),false);
 assert.deepEqual([f.version(),f.owner()],["0.1.0-rc.2",f.one.sha],"swapped, not committed");
 const before=f.tree();
 for(const mode of ["--check-uninstall","--uninstall"]){
  const r=f.run(mode);assert.equal(r.status,3,r.stderr);same(f,before,r,"unfinished-upgrade");
 }
 // Another BB on this data, also one in a folder with a similar name, is not Suliko's to stop.
 const record=fs.readFileSync(run,"utf8"),other=stranger(t,f);
 for(const entryPath of ["/opt/bb/bb-app.js",path.join(f.setup,"cli-2","bb-app.js")]){
  fs.writeFileSync(run,JSON.stringify({pid:other.pid,entryPath}));
  const r=f.run("--upgrade",f.two);same(f,before,r,"bb-in-use");assert.match(r.stderr,/has not finished/);
  assert.deepEqual([ended(other.pid),ended(left)],[false,false],entryPath);
 }
 fs.writeFileSync(run,record);
 const r=f.run("--upgrade",f.two);
 assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,passed);assert.match(r.stderr,/An earlier upgrade had stopped half way/);
 assert.equal(ended(left),true);
 assert.deepEqual([f.version(),f.owner(),fs.existsSync(path.join(f.setup,UPGRADE_FOLDER))],["0.1.0-rc.2",f.two.sha,false]);
});
test("while one upgrade runs, every other setup command is refused and touches nothing",{skip},async t=>{
 const f=fixture(t);f.review(f.two);
 const a=await heldUpgrade(t,f),before=f.tree();
 for(const args of [["--upgrade",f.two],["--upgrade",f.one],["--install",f.one],["--check-uninstall"],["--uninstall"]]){
  const r=f.run(...args);
  same(f,before,r,"setup-already-running");assert.match(r.stderr,/^Another Suliko setup, upgrade or uninstall is running/m);
  assert.equal(r.status,args[0]==="--upgrade"?1:3);
  assert.deepEqual([JSON.parse(fs.readFileSync(a.run,"utf8")).pid,ended(a.bb)],[a.bb,false],args[0]);
 }
 a.release();assert.equal(await a.end,0,a.text);assert.match(a.text,passed);
 assert.deepEqual([f.version(),f.owner(),fs.existsSync(path.join(f.setup,UPGRADE_FOLDER))],["0.1.0-rc.2",f.two.sha,false]);
});
// BB's stop command ends whatever process these records name.
for(const name of ["bb-app-runtime.json","bb-app-update-shim.json"])
test("a BB that the user starts during the proof is never stopped: "+name,{skip},async t=>{
 const f=fixture(t);f.review(f.two);
 const a=await heldUpgrade(t,f),other=stranger(t,f),record=path.join(f.data,name);
 fs.writeFileSync(record,JSON.stringify({pid:other.pid,entryPath:"/opt/bb/bb-app.js"}));
 a.release();
 assert.equal(await a.end,1,a.text);assert.match(a.text,/^D165_SAFE_PROVISION_CAUSE=owned-bb-not-stopped /m);assert.match(a.text,/has not finished/);
 assert.deepEqual([ended(other.pid),ended(a.bb)],[false,true]);
 assert.deepEqual([f.version(),f.owner()],["0.1.0-rc.2",f.one.sha],"no file is moved back while a BB runs");
 other.kill();await new Promise(r=>other.once("exit",r));
 const r=f.run("--upgrade",f.two);assert.equal(r.status,0,r.stdout+r.stderr);assert.equal(f.owner(),f.two.sha);
});
test("a BB that other computers could reach ends the upgrade",{skip},t=>{
 const f=fixture(t),before=f.tree();f.review(f.two);
 fs.writeFileSync(path.join(f.home,"exposed"),"");
 const r=f.run("--upgrade",f.two);
 same(f,before,r,"listener-exposed-nonloopback");assert.match(r.stdout,/D258_STAGE=swapped/);
 assert.match(r.stderr,/could not confirm that BB runs it/);
});
test("an upgrade from rc.1 turns BB's telemetry off, replaces each older launcher, and keeps the user's own value",{skip},t=>{
 const f=fixture(t),launch=path.join(f.setup,"launch-suliko.sh"),env=path.join(f.data,"env.json");f.review(f.two);
 // The literal rc.1 launcher; it starts the BB file name of that time.
 const rc1="#!/usr/bin/env bash\nset -euo pipefail\nexport BB_DATA_DIR='"+f.data+"'\nexec '"+path.join(f.sub,"bb-0.49.0-x86_64.AppImage")+"' \"$@\"\n";
 const upgraded=c=>{
  const r=f.run("--upgrade",c),text=fs.readFileSync(launch,"utf8");assert.equal(r.status,0,r.stdout+r.stderr);
  assert.match(text,/^export BB_TELEMETRY=false\nexport BB_SERVER_BIND_HOST=127\.0\.0\.1\nunset BB_SERVER_URL$/m);assert.equal(text.split("\n").at(-2),rc1.split("\n").at(-2),"the same BB");
  assert.equal(fs.statSync(launch).mode&0o777,0o700);
  return r;
 };
 fs.writeFileSync(launch,rc1);fs.rmSync(env);
 assert.match(upgraded(f.two).stderr,/telemetry/);assert.deepEqual(f.json("env.json"),{env:{BB_TELEMETRY:"false"}});
 const own='{"env":{"BB_TELEMETRY":"true"}}';
 // The text between rc.1 and the pinned loopback address.
 fs.writeFileSync(launch,rc1.replace("\nexec","\nexport BB_TELEMETRY=false\nexec"));fs.writeFileSync(env,own);
 assert.doesNotMatch(upgraded(f.one).stderr,/telemetry/);assert.equal(fs.readFileSync(env,"utf8"),own);
 fs.writeFileSync(env,"{");
 const r=f.run("--upgrade",f.two);same(f,f.tree(),r,"unusable-bb-env-file");assert.match(r.stderr,/was not replaced/);assert.equal(f.owner(),f.one.sha);
 fs.writeFileSync(env,own);
 assert.equal(f.run("--uninstall").status,0);
});
test("the new version is active: a cleanup or disk error after that is no failed upgrade",{skip},t=>{
 const f=fixture(t),dist=path.join(f.setup,"candidate","suliko-hello","dist"),temp=path.join(f.setup,UPGRADE_FOLDER);f.review(f.two);
 const active=(r,c,version)=>{
  assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,passed);assert.match(r.stderr,/is installed, and BB runs it/);
  assert.doesNotMatch(r.stderr,/has not finished|was not replaced|PROVISION_CAUSE/);assert.deepEqual([f.version(),f.owner()],[version,c.sha]);
 };
 fs.mkdirSync(dist);fs.writeFileSync(path.join(dist,"app.js"),"old build");fs.chmodSync(dist,0o500);
 let r=f.run("--upgrade",f.two);
 active(r,f.two,"0.1.0-rc.2");assert.match(r.stderr,/temporary files of this upgrade could not be deleted/);
 fs.chmodSync(path.join(temp,"previous","suliko-hello","dist"),0o700);
 r=f.run("--upgrade",f.two);assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/^D258_ALREADY_INSTALLED$/m);assert.equal(fs.existsSync(temp),false);
 // The first flush after the owner marker names the new version fails.
 const hook=path.join(f.tmp,"hook.mjs");
 fs.writeFileSync(hook,`import fs from "node:fs";const move=fs.renameSync,flush=fs.fsyncSync;let next=false;
fs.renameSync=(a,b)=>{move(a,b);if(String(b).endsWith(".suliko-owned-v1"))next=true};
fs.fsyncSync=fd=>{if(next){next=false;throw Object.assign(Error("disk"),{code:"EIO"})}flush(fd)};`);
 f.options.env.NODE_OPTIONS="--import="+hook;
 active(f.run("--upgrade",f.one),f.one,"0.1.0-rc.1");assert.equal(fs.existsSync(temp),false);
});
test("setup command: --upgrade needs both the digest and the file",{skip},()=>{
 for(const a of [[],["--plugin-sha",A],["--candidate-file","/x"]])
  assert.equal(spawnSync("bash",[path.join(dir,"suliko-setup.sh"),"--upgrade",...a],{encoding:"utf8"}).status,2);
});
}
