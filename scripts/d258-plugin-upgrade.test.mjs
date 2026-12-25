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
import {bbInUse,recoverUpgrade,swapCandidate,UPGRADE_FOLDER} from "./d258-plugin-upgrade.mjs";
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
const swap=(root,prove=()=>{})=>swapCandidate({...files(root),from:A,to:B,oldNames:list(path.join(root,"candidate")),cliNames:["cli/x"],prove,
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
}else{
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
 record(process.pid);assert.deepEqual(await ask(),{reason:"launcher-running",entryPath:"e"});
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
// says "broken" ends as "error". "bb plugin list" reports the loaded version, as BB does.
const bbStub=`const fs=require("node:fs"),path=require("node:path"),a=process.argv.slice(2),d=process.env.BB_DATA_DIR;
const at=n=>path.join(d,n),read=(n,x)=>{try{return JSON.parse(fs.readFileSync(at(n),"utf8"))}catch{return x}};
const save=(n,x)=>{fs.writeFileSync(at(n+".tmp"),JSON.stringify(x));fs.renameSync(at(n+".tmp"),at(n))};
const load=p=>{const m=JSON.parse(fs.readFileSync(path.join(p,"package.json"),"utf8"));return {version:m.version,status:m.broken?"error":"running",rootDir:p}};
const run="bb-app-runtime.json";
if(a[0]==="start"){
 const rows=read("rows.json",{"agent-annotations":{enabled:true},connect:{enabled:true}}),live={};
 for(const [id,r] of Object.entries(rows))live[id]=!r.enabled?{status:"disabled"}:r.path?load(r.path):{status:"running"};
 save("rows.json",rows);save("live.json",live);save(run,{pid:process.pid,entryPath:process.argv[1]});
 fs.mkdirSync(at("daemon.lock.lock"),{recursive:true});
 process.on("SIGTERM",()=>{fs.rmSync(at(run),{force:true});fs.rmSync(at("daemon.lock.lock"),{recursive:true,force:true});process.exit(0)});
 setInterval(()=>{},1000);
}else if(a[0]==="env"){save("env.json",{env:{[a[2]]:a[3]}});
}else if(a[0]==="stop"){const r=read(run);if(r)try{process.kill(r.pid,"SIGTERM")}catch{}
}else{
 const r=read(run);try{process.kill(r.pid,0)}catch{process.exit(1)}
 const rows=read("rows.json"),live=read("live.json");
 if(a[1]==="list"){console.log(JSON.stringify({plugins:Object.keys(rows).map(id=>({id,enabled:rows[id].enabled,...live[id]}))}));process.exit(0)}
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
 const review=c=>fs.writeFileSync(record,pristine.replace(line," "+JSON.stringify({...candidate("0.1.0-rc.2"),status:"reviewed",sourceCommit:"a".repeat(40),digest:c.sha,review:"https://gitlab.com/dol-1-group/suliko-ide/-/issues/1#note_1"})+",\n"));
 fs.writeFileSync(path.join(sub,"bb-x86_64.AppImage"),"stand-in, never executed");
 fs.writeFileSync(path.join(data,"keep"),"user");
 const node=path.join(tmp,"bin","node");
 fs.copyFileSync(process.execPath,node,fs.constants.COPYFILE_FICLONE);fs.chmodSync(node,0o755);
 fs.writeFileSync(path.join(tmp,"lib","node_modules","npm","bin","npm-cli.js"),npmStub.replace("REPO",JSON.stringify(repo)));
 fs.writeFileSync(path.join(tmp,"bin","ss"),"#!/bin/sh\nfor p in 38906 38907; do echo \"LISTEN 0 511 127.0.0.1:$p 0.0.0.0:*\"; done\n",{mode:0o755});
 const root=process.getuid()===0;
 const own=()=>{if(root)assert.equal(spawnSync("chown",["-R","-h","65534:65534",tmp]).status,0)};
 const options={cwd:tmp,encoding:"utf8",timeout:90000,env:{PATH:path.join(tmp,"bin")+":"+process.env.PATH,HOME:home,TMPDIR:tmp},...(root?{uid:65534,gid:65534}:{})};
 const argv=(mode,c,sha=c?.sha)=>[path.join(repo,"scripts","d165-user-provision.mjs"),mode,...(c?["--plugin-sha",sha,"--candidate-file",c.file]:[])];
 const json=n=>JSON.parse(fs.readFileSync(path.join(data,n),"utf8"));
 const f={tmp,data,setup,one,two,broken,review,own,options,node,argv,json,
  run(...a){own();const r=spawnSync(node,argv(...a),options);assert.equal(fs.readFileSync(path.join(data,"keep"),"utf8"),"user");return r},
  tree:()=>tree(setup),version:()=>JSON.parse(fs.readFileSync(path.join(setup,"candidate","suliko-hello","package.json"),"utf8")).version,
  owner:()=>fs.readFileSync(path.join(setup,".suliko-owned-v1"),"utf8").trim().slice(-64)};
 const r=f.run("--install",one);assert.equal(r.status,0,r.stdout+r.stderr);
 return f;
}
const cause=(r,c)=>{assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp("^D165_SAFE_PROVISION_CAUSE="+c+" ","m"))};
const passed=/^D258_UPGRADED_REVIEWED_CANDIDATE_ACTIVE=PASS$/m;
const same=(f,before,r,c)=>{cause(r,c);assert.deepEqual(f.tree(),before);assert.ok(!(r.stdout+r.stderr).includes(f.tmp),"no user path in the output")};
test("upgrade to a reviewed candidate, back to rc.1, and uninstall",{skip},t=>{
 const f=fixture(t);
 // A setup by the published rc.1 left no inventory.
 fs.rmSync(path.join(f.setup,".suliko-inventory-v1.json"));
 f.review(f.two);
 // Synthetic names differ from the published rc.1's, so without an inventory they are foreign.
 cause(f.run("--upgrade",f.two),"unexpected-setup-content-preserved");
 for(let i=0;i<10;i++)fs.rmSync(path.join(f.setup,"candidate","suliko-hello","one"+i));
 let r=f.run("--upgrade",f.two);
 assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,passed);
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
 same(f,before,f.run("--upgrade",f.two),"unclassified"); // rc.2 as committed: reserved
 f.review(f.broken);same(f,before,f.run("--upgrade",f.two),"unclassified");
 f.review(f.two);same(f,before,f.run("--upgrade",f.two,f.broken.sha),"candidate-digest-mismatch");
 const mine=path.join(f.setup,"candidate","suliko-hello","mine");fs.writeFileSync(mine,"user");
 let r=f.run("--upgrade",f.two);
 same(f,{...f.tree()},r,"unexpected-setup-content-preserved");assert.equal(fs.readFileSync(mine,"utf8"),"user");
 assert.match(r.stderr,/^Suliko upgrade stopped: .*same upgrade command/m);assert.doesNotMatch(r.stderr,/uninstall/);
 fs.rmSync(mine);
 // An owner marker whose digest is no reviewed candidate.
 const marker=path.join(f.setup,".suliko-owned-v1"),owner=fs.readFileSync(marker,"utf8");
 fs.writeFileSync(marker,owner.replace(f.one.sha,B));cause(f.run("--upgrade",f.two),"unclassified");fs.writeFileSync(marker,owner);
 // Someone else's BB on this data: never stopped by Suliko.
 const other=spawn(process.execPath,["-e","setInterval(()=>{},1000)"]);
 t.after(()=>other.kill());
 const run=path.join(f.data,"bb-app-runtime.json");
 fs.writeFileSync(run,JSON.stringify({pid:other.pid,entryPath:"/opt/bb/bb-app.js"}));
 r=f.run("--upgrade",f.two);same(f,before,r,"bb-in-use");assert.match(r.stderr,/^D258_BB_IN_USE reason=launcher-running$/m);
 assert.equal(other.exitCode,null);process.kill(other.pid,0);fs.rmSync(run);
 const {DatabaseSync}=process.getBuiltinModule("node:sqlite"),db=new DatabaseSync(path.join(f.data,"bb.db"));
 db.exec("CREATE TABLE __drizzle_migrations(created_at INTEGER);INSERT INTO __drizzle_migrations VALUES(9999999999999)");db.close();
 r=f.run("--upgrade",f.two);same(f,before,r,"bb-data-refused");assert.match(r.stderr,/a newer version of BB has already used/);
 assert.equal(fs.statSync(path.join(f.data,"live.json")).mtimeMs,live,"BB was never started");
});
test("a new plugin that BB does not run is taken back, and BB runs the old one again",{skip},t=>{
 const f=fixture(t),before=f.tree();
 f.review(f.broken);
 const r=f.run("--upgrade",f.broken);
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
 f.review(f.two);f.own();
 const child=spawn(f.node,f.argv("--upgrade",f.two),{...f.options,stdio:"ignore"}),run=path.join(f.data,"bb-app-runtime.json");
 for(let i=0;i<300&&!fs.existsSync(run);i++)await new Promise(r=>setTimeout(r,50));
 child.kill("SIGKILL");await new Promise(r=>child.once("exit",r));
 const left=JSON.parse(fs.readFileSync(run,"utf8")).pid;process.kill(left,0);
 assert.deepEqual([f.version(),f.owner()],["0.1.0-rc.2",f.one.sha],"swapped, not committed");
 const before=f.tree();
 for(const mode of ["--check-uninstall","--uninstall"]){
  const r=f.run(mode);assert.equal(r.status,3,r.stderr);same(f,before,r,"unfinished-upgrade");
 }
 const r=f.run("--upgrade",f.two);
 assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,passed);assert.match(r.stderr,/An earlier upgrade had stopped half way/);
 // Gone, or ended and only waiting for this machine's init process to collect it.
 let state="gone";try{state=/\) (\w)/.exec(fs.readFileSync("/proc/"+left+"/stat","utf8"))[1]}catch{}
 assert.ok(["gone","Z"].includes(state),state);
 assert.deepEqual([f.version(),f.owner(),fs.existsSync(path.join(f.setup,UPGRADE_FOLDER))],["0.1.0-rc.2",f.two.sha,false]);
});
test("setup command: --upgrade needs both the digest and the file",{skip},()=>{
 for(const a of [[],["--plugin-sha",A],["--candidate-file","/x"]])
  assert.equal(spawnSync("bash",[path.join(dir,"suliko-setup.sh"),"--upgrade",...a],{encoding:"utf8"}).status,2);
});
}
