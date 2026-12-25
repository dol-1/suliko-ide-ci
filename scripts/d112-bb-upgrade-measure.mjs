// D112: what happens to a Suliko setup when BB moves on to a newer published version?
// Real published packages on one data folder, no BB code changed, the same on Linux, Windows and
// macOS (what differs between them is in d112-native-os.mjs):
//  1 the real setup installs the pinned BB, Hello rc.1 and the protection settings;
//  With outbound network refused, checked from inside with node. Linux: a private loopback.
//  macOS: a sandbox, on the runner's own loopback. Windows: a firewall for selected programs only:
//  2 the newer bb-app on an empty folder with telemetry on: our own sink must see it, and how
//    long that takes says how long silence must last in step 3 to mean anything;
//  D113: this commit's Hello replaces rc.1 on the pinned BB and must run, answer, and go off and on;
//  3 the newer bb-app is started on the same data; its state is read first, then the same Hello,
//    not installed again, must pass the same check there; beside it runs the plugin protection
//    that Suliko's launcher starts, and every plugin that Suliko turns off must be off;
//  4 setup is run again on the data the newer BB has used, and must refuse to touch it.
// Results: SAFE_AND_RECORDED (exit 0), NEW_BB_NEEDS_REVIEW (exit 3), UNSAFE_OR_NOT_MEASURED (exit 1).
// Usage: node d112-bb-upgrade-measure.mjs recorded|latest|X.Y.Z   (env D112_ARCHIVE: Hello rc.1,
//   D112_HELLO: folder with the packed Hello of this commit)
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {DatabaseSync} from "node:sqlite";
import {FORBIDDEN_IDS,OFF_ONCE_IDS,inspectStrictNativePluginState} from "./d163-strict-native-plugin-state.mjs";
import {waitStartupSettled} from "./d291-stock-startup-settled.mjs";
import {verifyNativeLoopback} from "./d164-native-listener-guard.mjs";
import {PINNED_LAST_MIGRATION,inspectBbData} from "./d112-bb-data-guard.mjs";
import {readTested} from "./d113-tested-bb.mjs";
import {BLOCKED,NETWORK_FACT,baseEnv,layout,listeners,npmCommand,processTracker,setupCommand,setupEnv,spawnIsolated} from "./d112-native-os.mjs";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const recordFile=path.join(repo,"config","bb-compat","recorded-newer-bb.json");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fail=reason=>{throw Object.assign(new Error(reason),{reason})};
const isHello=p=>p.id==="suliko-hello"||p.id==="bb-plugin-suliko-hello";
const mode=p=>p.enabled===false&&p.status==="disabled"?"off":String(p.status);

// What a person has to look at. unsafe: a protection is gone. review: new and not recorded.
export function describe(plugins){
 const hello=plugins.filter(isHello);
 return {hello:hello.length===1?mode(hello[0]):hello.length?"duplicate":"missing",
  builtins:Object.fromEntries(plugins.filter(p=>p.provenance==="builtin").map(p=>[p.id,mode(p)]).sort(([a],[b])=>a<b?-1:1))};
}
// D113: no exception here for a Hello that does not run, also not for a recorded release.
export function judge(record,version,plugins){
 const seen=describe(plugins),unsafe=[],review=[],notes=[];
 for(const o of inspectStrictNativePluginState(plugins).forbiddenOffenders)unsafe.push("forbidden plugin is not off: "+o.id);
 // There is no user in this gate, so one that is on was not turned off by Suliko's launcher.
 for(const p of plugins)if(OFF_ONCE_IDS.includes(p.id)&&mode(p)!=="off")unsafe.push("plugin that Suliko turns off once is on: "+p.id);
 if(!Object.keys(seen.builtins).length)unsafe.push("no built-in plugins were listed");
 // The record describes the built-in plugins of the newest tested release, not of earlier ones.
 const compared=!record.tested.slice(0,-1).includes(version);
 if(compared)for(const [id,now] of Object.entries(seen.builtins)){
  const before=record.builtins[id];
  if(now==="off"){if(before===undefined)notes.push("new built-in plugin, off: "+id);}
  else if(before===undefined)review.push("new built-in plugin that is on by default: "+id+" ("+now+")");
  else if(before==="off")review.push("built-in plugin that was off is now on: "+id+" ("+now+")");
  else if(before!==now)notes.push("status changed: "+id+" "+before+" -> "+now);
 }
 if(compared)for(const id of Object.keys(record.builtins))if(!Object.hasOwn(seen.builtins,id))notes.push("built-in plugin is gone: "+id);
 if(seen.hello!=="running")review.push("Suliko Hello does not run on BB "+version+" (status: "+seen.hello+")");
 // Known but not decided: said on every run until it is, also for later releases.
 const open=record.open??[];
 return {seen,unsafe,review,notes,open};
}
export const resultOf=({unsafe,review})=>unsafe.length?"UNSAFE_OR_NOT_MEASURED":review.length?"NEW_BB_NEEDS_REVIEW":"SAFE_AND_RECORDED";
// Our own endpoint: BB's telemetry address (0.50.1 and later) and its HTTPS proxy, which
// refuses every tunnel. It only observes; the namespace is what keeps BB from the network.
export async function openSink(){
 const telemetry=[],tunnels=[];
 const server=http.createServer((q,r)=>{
  q.resume();q.on("end",()=>{if(q.url==="/telemetry")telemetry.push(q.method);r.statusCode=q.url==="/telemetry"?200:403;r.end("{}")});
 });
 server.on("connect",(q,s)=>{s.on("error",()=>{});tunnels.push(q.url.toLowerCase());s.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n")});
 // A fixed port below the range that the system hands out to other programs.
 await new Promise((ok,no)=>{server.once("error",no);server.listen(21214,"127.0.0.1",ok)});
 return {url:"http://127.0.0.1:21214",count:()=>telemetry.length+tunnels.filter(x=>/(^|\.)posthog\.com:/.test(x)||/telemetry/.test(x)).length,
  close:()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()})};
}
export function treeHash(dir){
 const h=crypto.createHash("sha256");
 const list=fs.readdirSync(dir,{recursive:true,withFileTypes:true}).map(e=>[path.relative(dir,path.join(e.parentPath,e.name)),e]);
 for(const [name,e] of list.sort(([a],[b])=>a<b?-1:1)){
  const f=path.join(dir,name);
  if(!e.isFile()){
   const s=fs.lstatSync(f,{bigint:true});
   h.update(name+"|"+s.mode+"|"+s.mtimeNs+"|"+(e.isSymbolicLink()?fs.readlinkSync(f):""));
   continue;
  }
  // One descriptor for the details and the content, so both belong to the same file.
  const fd=fs.openSync(f,"r");
  try{const s=fs.fstatSync(fd,{bigint:true});h.update(name+"|"+s.mode+"|"+s.mtimeNs+"|");h.update(fs.readFileSync(fd))}finally{fs.closeSync(fd)}
 }
 return h.digest("hex");
}
// What a person puts into the record: the state, and every question that is still open.
export function template(record,version,{seen,open,review}){
 const added=review.filter(x=>/^(new )?built-in plugin /.test(x)).map(x=>x+" since "+version);
 return {tested:[...new Set([...record.tested,version])],open:[...open,...added],decided:record.decided,builtins:seen.builtins};
}
export const versionsToMeasure=(record,wanted)=>wanted==="recorded"?record.tested.slice(1):[wanted];
// Unsafe (1) outweighs review (3), and both outweigh green (0), whatever the order.
export const exitOf=codes=>codes.includes(1)?1:Math.max(...codes);
// D113: "running" alone is not enough. BB builds a folder plugin's panel again for its own SDK and
// keeps the plugin running without a panel if that fails.
export function helloProblem(plugins,dir){
 const found=plugins.filter(isHello),row=found[0];
 if(found.length!==1||row.enabled!==true||row.status!=="running")return "status is "+(found.length===1?row.status+(row.statusDetail?" ("+row.statusDetail+")":""):"not one plugin");
 if(row.source!=="path:"+dir)return "another copy of Hello is installed";
 if(row.app?.bundle?.compatible!==true)return "its panel was not built";
 if(!row.services?.length||row.services.some(x=>x.state!=="running"))return "its background service does not run";
 return null;
}
export const rpcProblem=(compatibility,ping,version)=>
 compatibility?.supported===true&&compatibility.currentVersion===version&&ping?.ok===true?null:"it does not answer as supported on this version";
async function checkHello({list,bb},version,dir,work){
 const input=path.join(work,"empty.json");fs.writeFileSync(input,"{}");
 const call=method=>{try{return JSON.parse(bb(["plugin","rpc","call","suliko-hello",method,"--input-file",input,"--json"]).stdout)}catch{return null}};
 const runs=async()=>{
  let problem;
  for(let i=0;i<20;i++){problem=helloProblem(list(),dir);if(!problem)break;await sleep(1500)}
  return problem??rpcProblem(call("compatibility"),call("ping"),version);
 };
 let problem=await runs();
 if(!problem){
  bb(["plugin","disable","suliko-hello"]);
  if(describe(list()).hello!=="off")problem="it cannot be turned off";
  bb(["plugin","enable","suliko-hello"]);
  problem??=await runs().then(x=>x&&"after off and on, "+x);
 }
 // The log also names a refused load or a failed panel build that a later state can hide.
 // On BB 0.49.0 it does not hold load failures; there the status above covers them.
 const log=bb(["plugin","logs","suliko-hello"]);
 const bad=log.status===0?log.stdout.split("\n").filter(l=>/"level":"(warn|error)"/.test(l)):["its log could not be read"];
 return [problem,bad.length?"its log has warnings or errors: "+bad.slice(-3).join(" ").slice(0,600):null].filter(Boolean)
  .map(x=>"Suliko Hello on BB "+version+": "+x);
}
// Fails unless this process is refused when it connects to a public address.
export async function assertIsolated(interfaces=os.networkInterfaces(),platform=process.platform){
 // Only the Linux namespace hides the interfaces; the others keep them and refuse the connection.
 if(platform==="linux"&&Object.values(interfaces).flat().some(x=>!x.internal))fail("network-not-isolated");
 const blocked=BLOCKED[platform]??fail("network-not-isolated");
 for(const [host,allowed] of [["1.1.1.1",blocked.v4],["2606:4700:4700::1111",blocked.v6]]){
  const code=await new Promise(ok=>{const s=net.connect({host,port:443});s.setTimeout(3000,()=>{s.destroy();ok("timeout")});
   s.once("connect",()=>{s.destroy();ok("connected")});s.once("error",e=>ok(e.code))});
  if(!allowed.includes(code)){console.error("D112_NOT_ISOLATED "+host+" ended as "+code);fail("network-not-isolated")}
 }
}
// Fails unless the listener check would see a BB that listens on every address.
export async function assertWildcardListed(query=listeners){
 const port=21215,server=net.createServer();
 await new Promise((ok,no)=>{server.once("error",()=>no(Object.assign(new Error("wildcard-listener-refused"),{reason:"wildcard-listener-refused"})));server.listen(port,"0.0.0.0",ok)});
 try{
  if(!query().list.some(x=>x.port===port&&x.pids.includes(process.pid)&&!isLoopback(x.address)))fail("wildcard-listener-not-seen");
 }finally{await new Promise(ok=>server.close(ok))}
}
const PORTS=[21212,21213];
function run(cmd,args,reason,{env=process.env,cwd,timeout=600000,ok=true}={}){
 const o=spawnSync(cmd,args,{env,cwd,timeout,encoding:"utf8",maxBuffer:20e6});
 if(o.error||ok&&o.status!==0){
  // Synthetic data only: the last lines say more than a category.
  console.error((String(o.stdout??"")+String(o.stderr??"")).split("\n").slice(-25).join("\n"));
  fail(reason);
 }
 return o;
}
export const isLoopback=address=>/^(127\.\d+\.\d+\.\d+|\[::1\]|\[::ffff:127\.\d+\.\d+\.\d+\]):\d+$/.test(address);
export async function withServer({pkg,data,home,sink,telemetry,track=processTracker,every=5000},use){
 const env={...baseEnv(home),BB_DATA_DIR:data,BB_SERVER_BIND_HOST:"127.0.0.1",
  BB_SERVER_PORT:String(PORTS[0]),BB_HOST_DAEMON_PORT:String(PORTS[1]),BB_TELEMETRY_URL:sink.url+"/telemetry",BB_POSTHOG_API_KEY:"invalid",
  HTTPS_PROXY:sink.url,HTTP_PROXY:sink.url,NO_PROXY:"127.0.0.1,localhost,::1",...(telemetry?{BB_TELEMETRY:telemetry}:{})};
 const manifest=JSON.parse(fs.readFileSync(path.join(pkg,"package.json"),"utf8"));
 const bin=n=>path.resolve(pkg,manifest.bin[n]);
 if(listeners().list.some(x=>PORTS.includes(x.port)))fail("port-in-use");
 const server=spawn(process.execPath,[bin("bb-app"),"start","--data-dir",data,"--server-bind-host","127.0.0.1",
  "--server-port",String(PORTS[0]),"--host-daemon-port",String(PORTS[1]),"--no-in-app-updates"],{cwd:home,env,stdio:["ignore","pipe","pipe"],windowsHide:true});
 // The end of what BB printed, shown only when this run fails. Synthetic data only.
 let said="",failed=true;
 for(const stream of [server.stdout,server.stderr])stream.on("data",x=>{said=(said+x).slice(-4000)});
 // Look now and every few seconds: once the launcher has crashed, its helpers cannot be found
 // through it. An error here is not lost, cleanup asks again.
 const processes=track(data,server.pid),look=()=>{try{processes()}catch{}};
 look();
 const looking=setInterval(look,every);
 try{
  const bb=args=>spawnSync(process.execPath,[bin("bb"),...args],{cwd:home,env,encoding:"utf8",timeout:90000,maxBuffer:20e6});
  const list=()=>JSON.parse(bb(["plugin","list","--json"]).stdout).plugins;
  const result=await use({list,bb,env,processes,alive:()=>server.exitCode===null&&server.signalCode===null});
  failed=false;
  return result;
 }finally{
  const tail=()=>console.error("D112_BB_OUTPUT (exit="+server.exitCode+")\n"+said.split("\n").slice(-20).join("\n"));
  if(failed)tail();
  // Remember the tree while the server still holds it together.
  clearInterval(looking);look();
  spawnSync(process.execPath,[bin("bb-app"),"stop","--data-dir",data],{cwd:home,env,timeout:30000,stdio:"ignore"});
  try{
   for(let i=0;i<40;i++){
    const left=processes();
    if(!left.length)break;
    if(i>=20)for(const pid of left)try{process.kill(pid,i>=30?"SIGKILL":"SIGTERM")}catch{}
    await sleep(500);
   }
  // A helper that outlives BB must not keep this process waiting on the pipes.
  }finally{server.stdout.destroy();server.stderr.destroy()}
  if(processes().length||listeners().list.some(x=>PORTS.includes(x.port))){if(!failed)tail();fail("bb-not-stopped")}
 }
}
const npm=(args,reason,options)=>run(...npmCommand(args),reason,options);
function installPublished(version,dir){
 const view=JSON.parse(npm(["view","bb-app@"+version,"name","version","dist.integrity","--json"],"npm-view").stdout);
 if(view.name!=="bb-app"||view.version!==version||!/^sha512-[A-Za-z0-9+/]+=*$/.test(view["dist.integrity"]??""))fail("npm-metadata");
 fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,"package.json"),JSON.stringify({name:"d112-target",private:true,dependencies:{"bb-app":version}}));
 // npm checks every download against its sha512; install scripts of dependencies never run.
 npm(["install","--ignore-scripts","--no-audit","--no-fund"],"npm-install",{cwd:dir});
 const lock=JSON.parse(fs.readFileSync(path.join(dir,"package-lock.json"),"utf8")).packages["node_modules/bb-app"];
 if(lock.version!==version||lock.integrity!==view["dist.integrity"]||!lock.resolved.startsWith("https://registry.npmjs.org/bb-app/"))fail("npm-integrity");
 // The registry's own signature over name, version and integrity of every installed package.
 npm(["audit","signatures"],"npm-signatures",{cwd:dir});
 return path.join(dir,"node_modules","bb-app");
}
const lastMigration=pkg=>Math.max(...JSON.parse(fs.readFileSync(path.join(pkg,"server","dist","drizzle","meta","_journal.json"),"utf8")).entries.map(x=>x.when));
function rows(data,sql){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"d112-read-"));
 try{
  for(const x of ["bb.db","bb.db-wal"])if(fs.existsSync(path.join(data,x)))fs.copyFileSync(path.join(data,x),path.join(dir,x));
  const db=new DatabaseSync(path.join(dir,"bb.db"));try{return db.prepare(sql).all()}finally{db.close()}
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
// The installed copy, with the Node that setup recorded. The verdict comes from BB's own list.
export function runProtection(dir,env){
 return new Promise((ok,no)=>{
  let said="";
  const child=spawn(fs.readFileSync(path.join(dir,"node-path"),"utf8"),[path.join(dir,"d112-keep-plugins-off.mjs"),dir],
   {env,stdio:["ignore","ignore","pipe"],windowsHide:true,timeout:400000});
  child.stderr.on("data",x=>{said+=x});child.once("error",no);
  child.once("close",code=>code===0?ok(said.split("\n")[0]):no(Object.assign(new Error("plugin-protection-failed"),{reason:"plugin-protection-failed"})));
 });
}
// Steps 2 and 3, already with the outbound network refused.
async function observe({version,record,target,pinned,hello,data,home,work},facts){
 await assertIsolated();
 await assertWildcardListed();
 const sink=await openSink();
 let verdict,seenAfter=null;
 try{
  // 2. Positive control. BB 0.52.0 sends in batches, the first one a minute after the start.
  const fresh=path.join(work,"control");fs.mkdirSync(fresh);
  await withServer({pkg:target,data:fresh,home,sink,telemetry:"true"},async({alive})=>{
   const start=Date.now();
   while(Date.now()-start<150000&&alive()&&!sink.count())await sleep(1000);
   if(sink.count())seenAfter=Date.now()-start;
  });
  // D113: replace rc.1 by this commit's Hello while the pinned BB runs, as before a self-update.
  // Forbidden plugins and telemetry are checked here too. BB 0.49.0 has no telemetry address to
  // point at our sink, so there the sink only sees what goes through the proxy.
  const before=sink.count();
  const helloProblems=await withServer({pkg:pinned,data,home,sink},async({list,bb,alive})=>{
   const start=Date.now();
   await waitStartupSettled({read:list,alive,timeoutMs:180000});
   if(bb(["plugin","install",hello,"--yes"]).status!==0)fail("hello-install-on-the-pinned-bb");
   const problems=await checkHello({list,bb},record.tested[0],hello,work);
   await sleep(Math.max(20000,start+(seenAfter??0)+30000-Date.now()));
   const on=inspectStrictNativePluginState(list()).forbiddenOffenders;
   if(on.length){console.error("D112_FORBIDDEN_ON "+on.map(x=>x.category).join(" "));fail("forbidden-plugin-on-the-pinned-bb")}
   return problems;
  });
  // 3. The newer BB on the same data. Telemetry is off only by what setup saved (env.json).
  // Beside it runs what Suliko's launcher starts there: the installed plugin protection.
  verdict=await withServer({pkg:target,data,home,sink},async({list,bb,env,alive,processes})=>{
   const start=Date.now();
   const protectedBy=await runProtection(path.join(layout(home).setupRoot,"cli","suliko-protection"),env);
   await waitStartupSettled({read:list,alive,timeoutMs:180000});
   await sleep(Math.max(20000,start+(seenAfter??0)+30000-Date.now()));
   const plugins=list(),pids=processes(),open=listeners();
   const addresses=open.list.filter(x=>x.pids.some(p=>pids.includes(p))).map(x=>x.address);
   verifyNativeLoopback(open.os,open.raw,PORTS);
   if(addresses.length<PORTS.length||!addresses.every(isLoopback))fail("listener-not-loopback");
   facts.push("TCP listeners of this BB, loopback only: "+addresses.length);
   if(!alive())fail("newer-bb-exited");
   facts.push("Suliko's plugin protection on this BB: "+(protectedBy||"nothing new to turn off"));
   const seen=judge(record,version,plugins);
   // A Hello that is refused is already in the verdict.
   if(seen.seen.hello==="running")helloProblems.push(...await checkHello({list,bb},version,hello,work));
   seen.review.push(...helloProblems);
   if(!helloProblems.length)facts.push("Suliko Hello of this commit runs, answers and goes off and on with BB "+
    [record.tested[0],...(seen.seen.hello==="running"?[version]:[])].join(" and ")+"; one package, not installed again");
   return seen;
  });
  if(sink.count()>before)verdict.unsafe.push("BB sent telemetry although setup had turned it off");
  else if(seenAfter!==null)facts.push("Telemetry: none with Suliko's saved setting; when turned on, our own sink saw it after "+Math.round(seenAfter/1000)+" s");
  if(seenAfter===null)verdict.unsafe.push("not measured: telemetry; this BB sent nothing to our sink even with telemetry on");
 }finally{await sink.close()}
 return verdict;
}
// The same script again, with the outbound network refused.
function isolated(job,facts){
 const file=path.join(job.work,"job.json"),out=path.join(job.work,"observed.json");
 fs.writeFileSync(file,JSON.stringify({...job,out}));
 const o=spawnIsolated([fileURLToPath(import.meta.url),"--isolated",file],{home:job.home,folders:[job.work]},
  {encoding:"utf8",timeout:900000,maxBuffer:20e6});
 let seen=null;try{seen=JSON.parse(fs.readFileSync(out,"utf8"))}catch{}
 if(!seen||seen.reason||o.status!==0){console.error("D112_ISOLATED_RUN exit="+o.status+" signal="+o.signal+"\n"+String(o.stderr??"").split("\n").slice(-40).join("\n"));fail(seen?.reason??"network-isolation-failed")}
 facts.push(NETWORK_FACT[process.platform],...seen.facts);
 return seen.verdict;
}
async function measure(version,record,work,facts){
 const home=path.join(work,"home"),{sub,data,setupRoot,folders,app}=layout(home);
 for(const x of folders)fs.mkdirSync(x);
 const archive=process.env.D112_ARCHIVE;
 // BB writes into the folder of such a plugin, so it gets its own copy.
 const hello=path.join(work,"suliko-hello");fs.cpSync(process.env.D112_HELLO,hello,{recursive:true});
 const sha=/^sha256=([a-f0-9]{64})$/m.exec(fs.readFileSync(path.join(repo,"marketplace","rc","EXPECTED_SHA.candidate"),"utf8"))[1];
 const env=setupEnv(home);
 const setup=(candidate,ok)=>run(...setupCommand(repo,candidate),candidate?"setup--install":"setup--uninstall",{env,cwd:work,timeout:900000,ok});
 const install={sha,file:archive};
 const target=installPublished(version,path.join(work,"target"));
 // 1. The real setup with the pinned BB.
 if(!setup(install).stdout.includes("D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS"))fail("setup-without-pass");
 const pinned=path.join(setupRoot,"cli","node_modules","bb-app");
 if(lastMigration(pinned)!==PINNED_LAST_MIGRATION)fail("guard-constant-is-not-the-pinned-bb");
 if(inspectBbData(data)!=="usable")fail("guard-blocks-same-version-data");
 const stored=rows(data,"SELECT id,enabled,enabled_follows_default AS follows FROM plugins").filter(x=>FORBIDDEN_IDS.includes(x.id));
 if(!stored.length||stored.some(x=>x.enabled!==0||x.follows!==0))fail("setup-did-not-store-explicit-off");
 facts.push("Setup stored an explicit off for: "+stored.map(x=>x.id).sort().join(", "));
 const verdict=isolated({version,record,target,pinned,hello,data,home,work},facts);
 // 4. Setup again, now on data of the newer BB.
 if(lastMigration(target)>PINNED_LAST_MIGRATION){
  setup(null);
  // What setup could have made: its own folder and, on macOS and Windows, the BB app.
  const made=()=>JSON.stringify([fs.readdirSync(sub).sort(),app&&fs.existsSync(app)]);
  const before=treeHash(data),left=made(),again=setup(install,false);
  if(again.status===0||!again.stderr.includes("a newer version of BB has already used the BB data"))verdict.unsafe.push("setup did not refuse data of the newer BB");
  else if(treeHash(data)!==before||made()!==left||process.platform==="linux"&&fs.readdirSync(sub).join()!=="UserData")verdict.unsafe.push("setup changed something although it refused");
  else facts.push("Setup refuses the data of the newer BB and changes nothing");
 }else if(inspectBbData(data)==="usable")facts.push("This BB has no newer database format; the pinned BB can still open the data");
 else verdict.unsafe.push("the data check does not recognize this BB's data");
 return verdict;
}
async function main(wanted){
 const record=JSON.parse(fs.readFileSync(recordFile,"utf8"));
 record.tested=readTested(repo);
 const codes=[];
 for(const x of versionsToMeasure(record,wanted))
  codes.push(await report(record,wanted,x==="latest"?JSON.parse(npm(["view","bb-app","dist-tags.latest","--json"],"npm-view").stdout):x));
 if(!codes.length)fail("no-newer-version-recorded");
 return exitOf(codes);
}
async function report(record,wanted,version){
 if(!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version??""))fail("not-a-stable-version");
 const work=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||os.tmpdir(),"d112-measure-")),facts=[];
 let verdict;
 try{verdict=await measure(version,record,work,facts)}
 catch(e){verdict={seen:null,unsafe:["not measured: "+(e?.reason??e?.category??"runtime "+e?.message)],review:[],notes:[],open:[]}}
 finally{
  // Windows can still hold a file of a program that just ended; the runner is thrown away anyway.
  try{fs.rmSync(work,{recursive:true,force:true,maxRetries:5})}catch(e){if(process.platform==="linux")throw e}
 }
 const result=resultOf(verdict),problems=[...verdict.unsafe,...verdict.review];
 const next={SAFE_AND_RECORDED:"Nothing to do.",
  NEW_BB_NEEDS_REVIEW:(wanted==="recorded"?"This BB release was recorded before, so a change in this repository or in the record caused the difference.":"This is about a new BB release, not about a change in this repository.")+" Review the points above. To support this version, put the state below into config/bb-compat/recorded-newer-bb.json and run: node scripts/d113-tested-bb.mjs --write. This check is green only when Suliko Hello then really runs on it.",
  UNSAFE_OR_NOT_MEASURED:"A protection failed on this BB, or it could not be measured. Do not record it; find the cause first."}[result];
 const title={SAFE_AND_RECORDED:"BB "+version+": protections hold, nothing new",NEW_BB_NEEDS_REVIEW:"New BB needs review: "+version,
  UNSAFE_OR_NOT_MEASURED:"BB "+version+": unsafe or not measured"}[result];
 const lines=["# "+title,"",...problems.map(x=>"- **"+x+"**"),...facts.map(x=>"- "+x),...verdict.notes.map(x=>"- Note: "+x),...verdict.open.map(x=>"- Not decided yet: "+x),"",next];
 if(verdict.seen&&result==="NEW_BB_NEEDS_REVIEW")lines.push("","```json",JSON.stringify(template(record,version,verdict),null,1),"```");
 console.log(lines.join("\n"));
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,lines.join("\n")+"\n");
 console.log("::"+(result!=="SAFE_AND_RECORDED"?"error":verdict.open.length?"warning":"notice")+" title="+title+"::"+([...problems,...verdict.notes,...verdict.open].join("; ")||next));
 console.log("D112_RESULT="+result);
 return {SAFE_AND_RECORDED:0,NEW_BB_NEEDS_REVIEW:3}[result]??1;
}
async function mainIsolated(file){
 const job=JSON.parse(fs.readFileSync(file,"utf8")),facts=[];
 let seen;
 try{seen={verdict:await observe(job,facts),facts}}
 catch(e){seen={reason:e?.reason??e?.category??"runtime "+e?.message}}
 fs.writeFileSync(job.out,JSON.stringify(seen));
}
if(process.argv[1]?.endsWith("d112-bb-upgrade-measure.mjs")&&process.argv[2]==="--isolated")await mainIsolated(process.argv[3]);
else if(process.argv[1]?.endsWith("d112-bb-upgrade-measure.mjs")){
 if(process.argv.length!==3)fail("usage");
 process.exitCode=await main(process.argv[2]);
}
