// D298: tests of the launcher telemetry proof. No BB code runs here: the full
// sequence uses a small fake BB that follows the same observable rules.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import {fileURLToPath,pathToFileURL} from "node:url";
import {LIMITS,TELEMETRY_URL,isVendor,judge,launchEnv,openSink,ownedRecord,proveDoctorThroughLauncher,proveLauncherTelemetryOff,withoutTelemetryLine} from "./d298-launcher-telemetry-proof.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url)),win=process.platform==="win32";
const off={control:false,ready:true,channel:true,vendorRequests:0,idFile:false};

test("D298 proof: a launcher run passes only when both signals are absent and the sink was used",()=>{
 assert.equal(judge(off),null);
 for(const bad of [{vendorRequests:1},{idFile:true},{vendorRequests:1,ready:false,channel:false}])
  assert.equal(judge({...off,...bad}),"d298-telemetry-on-through-launcher");
 assert.match(judge({...off,ready:false}),/not-proven$/);
 assert.match(judge({...off,channel:false}),/not-proven$/);
});
test("D298 proof: an undetected control is a failure, not a pass",()=>{
 const on={control:true,ready:true,channel:true,vendorRequests:1,idFile:true};
 assert.equal(judge(on),null);
 for(const bad of [{vendorRequests:0},{idFile:false},{ready:false},{channel:false}])
  assert.match(judge({...on,...bad}),/not-proven$/);
});
test("D298 proof: the sink names the destination, refuses the tunnel and connects nowhere",async()=>{
 const sink=await openSink();
 try{
  const ask=text=>new Promise((ok,no)=>{
   let got="";const s=net.connect(Number(new URL(sink.url).port),"127.0.0.1",()=>s.write(text));
   s.on("data",d=>{got+=d}).on("close",()=>ok(got)).on("error",no);
  });
  assert.match(await ask("CONNECT us.i.posthog.com:443 HTTP/1.1\r\n\r\n"),/^HTTP\/1\.1 403 /);
  await ask("GET http://Example.test/x HTTP/1.1\r\n\r\n");
  await ask("garbage\r\n");
  assert.deepEqual(sink.hosts,["us.i.posthog.com","example.test","unparsed"]);
 }finally{await sink.close()}
});
test("D298 proof: BB inherits no telemetry choice, only the sink and an invalid key",()=>{
 const e=launchEnv({PATH:"p",BB_TELEMETRY:"false",bb_telemetry:"0",BB_DATA_DIR:"d",https_proxy:"http://real",NO_PROXY:"*",
  BB_DESKTOP_APP_URL:"u",NODE_OPTIONS:"-r x",BB_SERVER_PORT:"1"},"http://127.0.0.1:9");
 assert.deepEqual(e,{PATH:"p",BB_SERVER_PORT:"1",HTTPS_PROXY:"http://127.0.0.1:9",HTTP_PROXY:"http://127.0.0.1:9",
  NO_PROXY:"127.0.0.1,localhost,::1",BB_POSTHOG_API_KEY:"invalid"});
});
test("D298 proof: the control is the real launcher minus exactly its telemetry line",()=>{
 const src=fs.readFileSync(path.join(dir,"d165-user-provision.mjs"),"utf8");
 const from=src.indexOf("function launcherText("),to=src.indexOf("function userSetTelemetry(");
 assert.ok(from>=0&&to>from);
 const make=new Function("win","gui","data",src.slice(from,to)+"return launcherText;")(win,"/g","/d");
 assert.equal(withoutTelemetryLine(make()),make(true,"/g",false));
 assert.throws(()=>withoutTelemetryLine(make(true)),/telemetry-line-missing/);
});
test("D298 proof: only PostHog hosts count as the vendor",()=>{
 for(const h of ["posthog.com","us.i.posthog.com","eu.posthog.com",new URL(TELEMETRY_URL).hostname])assert.equal(isVendor(h),true,h);
 for(const h of ["getbb.app","notposthog.com","posthog.com.example.test","unparsed"])assert.equal(isVendor(h),false,h);
});
test("D298 proof: a server counts only with our process, port, start time, version and desktop surface",()=>{
 const since=Date.parse("2026-01-01T00:00:10Z"),now={since,port:5,pids:new Set([7])};
 const good={surface:"desktop",version:"0.49.0",startedAt:"2026-01-01T00:00:11Z",serverUrl:"http://127.0.0.1:5",pid:7};
 assert.equal(ownedRecord(good,now),true);
 for(const bad of [{pid:8},{startedAt:"2026-01-01T00:00:01Z"},{startedAt:"x"},{serverUrl:"http://127.0.0.1:6"},
  {serverUrl:"x"},{version:"0.50.0"},{surface:"web"}])
  assert.equal(ownedRecord({...good,...bad},now),false,JSON.stringify(bad));
 assert.equal(ownedRecord(null,now),false);
 // D111 proves an updated BB: then exactly that version counts, and the pinned one does not.
 assert.equal(ownedRecord({...good,version:"0.52.0"},{...now,version:"0.52.0"}),true);
 assert.equal(ownedRecord(good,{...now,version:"0.52.0"}),false);
});
test("D298 proof: the D165 gate runs it with the default limits before uninstall",()=>{
 assert.ok(LIMITS.settleMs>=10000&&LIMITS.readyMs>=60000&&LIMITS.stopMs>=30000);
 const src=fs.readFileSync(path.join(dir,"d165-native-one-command.mjs"),"utf8");
 const call=/^ await proveLauncherTelemetryOff\(\{([^}]*)\}\);\r?$/m.exec(src);
 assert.ok(call,"call missing");
 assert.doesNotMatch(call[1],/Ms\b/);
 assert.ok(call.index<src.indexOf('"d165-single-user-uninstall",180000'));
});

// The fake BB: env.json wins over the environment, default on; telemetry on creates
// telemetry-id and asks the proxy for PostHog; the catalog request always follows.
const FAKE=String.raw`#!/usr/bin/env node
const fs=require("fs"),net=require("net"),http=require("http"),path=require("path");
const mode="MODE",data=process.env.BB_DATA_DIR,file=n=>path.join(data,n),port=Number(process.env.BB_SERVER_PORT||process.env.FAKE_PORT);
let saved;try{saved=JSON.parse(fs.readFileSync(file("env.json"),"utf8")).env.BB_TELEMETRY}catch{}
fs.appendFileSync("LOG",JSON.stringify({env:process.env.BB_TELEMETRY??null,saved:saved??null})+"\n");
let on=(saved??process.env.BB_TELEMETRY)!=="false";
if(mode==="mute")on=false;
if(mode==="ignores"||mode==="late")on=on||saved===undefined;
const ask=host=>{const u=new URL(process.env.HTTPS_PROXY),s=net.connect(u.port,u.hostname,()=>s.write("CONNECT "+host+":443 HTTP/1.1\r\n\r\n"));s.on("error",()=>{});s.resume()};
// BB 0.52.0: another id file, and batches to BB_TELEMETRY_URL.
const v2=mode.startsWith("v2");
if(mode==="v2-ignores")on=true;
const send=()=>{if(!on)return;fs.writeFileSync(file(v2?"telemetry-id-v2":"telemetry-id"),"x");
 if(mode!=="v2-idonly")ask(v2?new URL(process.env.BB_TELEMETRY_URL).hostname:"us.i.posthog.com")};
if(mode==="swaps")fs.appendFileSync(process.argv[2],"# changed\n");
if(mode==="stubborn")process.on("SIGTERM",()=>{});
http.createServer((q,r)=>r.end('{"ok":true}')).listen(port,"127.0.0.1",()=>{
 fs.writeFileSync(file("bb-app-runtime.json"),JSON.stringify({entryPath:"x",surface:"desktop",version:"0.49.0",
  serverUrl:"http://127.0.0.1:"+port,pid:mode==="foreign"?1:process.pid,
  startedAt:new Date(Date.now()-(mode==="stale"?60000:0)).toISOString()}));
 if(mode==="late")setTimeout(send,1200);else send();
 if(mode!=="nochannel")ask("getbb.app");
});
`;
// Not port 0: the system could give the same port to a sink or another test meanwhile.
// 20000-32000 is below the automatic range of Linux and macOS.
async function freePorts(){
 const found=new Set();
 while(found.size<2){
  const p=20000+Math.floor(Math.random()*12000);
  if(await new Promise(ok=>{const s=net.createServer().once("error",()=>ok(false)).listen(p,"127.0.0.1",()=>s.close(()=>ok(true)))}))found.add(p);
 }
 return [...found];
}
async function sequence(mode,{settleMs=300,readyMs=30000,stopMs=15000,before=()=>{},during,partial=false,run=proveLauncherTelemetryOff}={}){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d298-fake-"));
 try{
  const data=path.join(tmp,"data"),scratch=path.join(tmp,"scratch"),log=path.join(tmp,"log");
  const fake=path.join(tmp,"fake.cjs"),official=path.join(tmp,"bb"),launcher=path.join(tmp,"launch-suliko.sh");
  fs.mkdirSync(data);fs.mkdirSync(scratch);fs.writeFileSync(log,"");
  fs.writeFileSync(fake,FAKE.replace("MODE",mode).replace("LOG",log));
  fs.writeFileSync(official,'#!/usr/bin/env bash\nexec "'+process.execPath+'" "'+fake+'" "$0"\n',{mode:0o700});
  fs.writeFileSync(launcher,"#!/usr/bin/env bash\nexport BB_DATA_DIR='"+data+"'\nexport BB_TELEMETRY=false\nexec '"+official+"' \"$@\"\n",{mode:0o700});
  const saved='{"env":{"BB_TELEMETRY":"false"}}\n',envFile=path.join(data,"env.json");
  fs.writeFileSync(envFile,saved);
  const ports=await freePorts(),lines=[];
  await before({data,official,ports});
  const done=during?.({data,ports});
  let category=null;
  try{await run({launcher,official,data,ports,scratch,settleMs,readyMs,stopMs,log:l=>lines.push(l),
   env:{...process.env,HOME:tmp,BB_TELEMETRY_URL:TELEMETRY_URL,BB_SERVER_PORT:String(ports[0]),BB_HOST_DAEMON_PORT:String(ports[1])}})}
  catch(err){category=err.category??String(err.stack)}
  await done?.();
  assert.equal(fs.readFileSync(envFile,"utf8"),saved,"env.json restored");
  if(!partial)assert.deepEqual(fs.readdirSync(scratch),[],"scratch cleaned");
  const starts=fs.readFileSync(log,"utf8").split("\n").filter(Boolean).map(l=>JSON.parse(l));
  return {category,starts,lines};
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
// Windows is covered by the real app only: its launcher needs a bb.exe.
const skip=win;
const installed={env:"false",saved:"false"},only={env:"false",saved:null},control={env:null,saved:null};

test("D298 sequence: installed, launcher-only and control all run, in this order",{skip},async()=>{
 const r=await sequence("ok");
 assert.equal(r.category,null);
 assert.deepEqual(r.starts,[installed,only,control]);
 assert.deepEqual(r.lines.map(l=>/ run=(\S+) .*result=(\S+)$/.exec(l)?.slice(1)??l),
  [["installed","off"],["launcher-only","off"],["control","on-as-expected"],"D298_REAL_BB_THROUGH_SULIKO_LAUNCHER_TELEMETRY_OFF=PASS"]);
});
test("D298 sequence: the telemetry of BB 0.52.0 is seen as well",{skip},async()=>{
 const r=await sequence("v2");
 assert.equal(r.category,null);assert.deepEqual(r.starts,[installed,only,control]);
});
for(const [mode,category,starts,options] of [
 ["v2-ignores","d298-telemetry-on-through-launcher",1],
 ["v2-idonly","d298-control-not-detected-not-proven",3],
 ["mute","d298-control-not-detected-not-proven",3],
 ["ignores","d298-telemetry-on-through-launcher",2],
 ["late","d298-telemetry-on-through-launcher",2,{settleMs:2500}],
 ["nochannel","d298-sink-not-in-use-not-proven",1,{readyMs:4000}],
 ["foreign","d298-launcher-server-not-proven",1,{readyMs:4000}],
 ["stale","d298-launcher-server-not-proven",1,{readyMs:4000}],
 ["swaps","d298-installed-files-changed",3]])
test("D298 sequence: "+mode+" is refused",{skip},async()=>{
 const r=await sequence(mode,options);
 assert.equal(r.category,category);assert.equal(r.starts.length,starts);
 assert.ok(!r.lines.some(l=>l.endsWith("=PASS")));
});
test("D298 sequence: an app that ignores a normal stop is ended by force",{skip},async()=>{
 assert.equal((await sequence("stubborn",{stopMs:6000})).category,null);
});
test("D298 sequence: even with no time left, a forced stop is tried and checked",{skip},async()=>{
 assert.equal((await sequence("stubborn",{stopMs:0})).category,null);
});
test("D298 sequence: a port that is already in use stops it before any start",{skip},async()=>{
 for(const i of [0,1]){
  const holder=net.createServer(s=>s.destroy());
  try{
   const r=await sequence("ok",{before:({ports})=>new Promise(ok=>holder.listen(ports[i],"127.0.0.1",ok))});
   assert.deepEqual([r.category,r.starts],["d298-port-in-use",[]]);
  }finally{await new Promise(ok=>holder.close(ok))}
 }
});
test("D298 proof: a sink never keeps one of BB's ports",async()=>{
 const [a,b]=await freePorts(),sink=await openSink([a,b],b);
 try{assert.ok(![a,b].includes(Number(new URL(sink.url).port)))}finally{await sink.close()}
 const free=net.createServer();
 await new Promise((ok,no)=>free.once("error",no).listen(b,"127.0.0.1",ok));
 await new Promise(ok=>free.close(ok));
 const src=fs.readFileSync(path.join(dir,"d298-launcher-telemetry-proof.mjs"),"utf8");
 assert.equal(src.split("=await openSink(ports);").length,3);
});
test("D298 sequence: a proof that is ended from outside takes its BB with it",{skip},async()=>{
 const r=await sequence("stubborn",{settleMs:0,run:async options=>{
  const code="import(process.argv[1]).then(m=>m.proveLauncherTelemetryOff(JSON.parse(process.argv[2])))";
  const {log,...plain}=options;
  const proof=spawn(process.execPath,["-e",code,pathToFileURL(path.join(dir,"d298-launcher-telemetry-proof.mjs")).href,
   JSON.stringify({...plain,settleMs:60000})],{stdio:"ignore"});
  const exited=new Promise(ok=>proof.once("exit",ok)),record=path.join(options.data,"bb-app-runtime.json");
  try{
   let pid=0;
   for(let i=0;i<300&&!pid;i++){try{pid=JSON.parse(fs.readFileSync(record,"utf8")).pid}catch{}await new Promise(ok=>setTimeout(ok,100))}
   assert.ok(pid>1,"fake BB started");
   proof.kill("SIGTERM");await exited;
   for(let i=0;i<50;i++){try{process.kill(pid,0)}catch{return}await new Promise(ok=>setTimeout(ok,100))}
   process.kill(pid,"SIGKILL");assert.fail("the started BB survived");
  }finally{proof.kill("SIGKILL")}
 },partial:true});
 assert.equal(r.category,null);assert.deepEqual(r.starts,[installed]);
});
test("D298 sequence: an old telemetry-id or a missing app stops it before any start",{skip},async()=>{
 const old=await sequence("ok",{before:({data})=>fs.writeFileSync(path.join(data,"telemetry-id"),"x")});
 assert.deepEqual([old.category,old.starts],["d298-telemetry-id-exists-before-start",[]]);
 const v2=await sequence("ok",{before:({data})=>fs.writeFileSync(path.join(data,"telemetry-id-v2"),"x")});
 assert.deepEqual([v2.category,v2.starts],["d298-telemetry-id-exists-before-start",[]]);
 const gone=await sequence("ok",{before:({official})=>fs.unlinkSync(official)});
 assert.deepEqual([gone.category,gone.starts],["d298-installed-bb-missing",[]]);
});
test("D298 sequence: a port that stays open after the stop is a failure",{skip},async()=>{
 const r=await sequence("ok",{stopMs:2500,during:({data,ports})=>{
  const holder=net.createServer(s=>s.destroy());
  const wait=setInterval(()=>{if(fs.existsSync(path.join(data,"bb-app-runtime.json"))){clearInterval(wait);holder.listen(ports[1],"127.0.0.1")}},20);
  return ()=>new Promise(ok=>{clearInterval(wait);holder.close(()=>ok())});
 }});
 assert.equal(r.category,"d298-started-bb-not-stopped");assert.equal(r.starts.length,1);
 assert.deepEqual(r.lines,["D298_STOP_FAILED processes=0 open-ports=daemon"]);
});
// The fake doctor refuses any BB_* variable, so only a launcher start without them can pass.
for(const [name,verdict,category] of [["passes","live-owned-bb-pass",null],["does not pass","review-required","d301-doctor-through-launcher-not-passed"]])
test("D301 doctor through the launcher: a doctor that "+name,{skip},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d301-fake-"));
 try{
  const data=path.join(tmp,"data"),fake=path.join(tmp,"fake.cjs"),official=path.join(tmp,"bb"),launcher=path.join(tmp,"launch-suliko.sh"),doctor=path.join(tmp,"doctor.cjs");
  fs.mkdirSync(data);
  fs.writeFileSync(fake,FAKE.replace("MODE","ok").replace("LOG",path.join(tmp,"log")));
  fs.writeFileSync(official,'#!/usr/bin/env bash\nexec "'+process.execPath+'" "'+fake+'" "$0"\n',{mode:0o700});
  fs.writeFileSync(launcher,"#!/usr/bin/env bash\nexport BB_DATA_DIR='"+data+"'\nexport BB_TELEMETRY=false\nexec '"+official+"' \"$@\"\n",{mode:0o700});
  fs.writeFileSync(doctor,"if(Object.keys(process.env).some(k=>/^BB_/i.test(k)))process.exit(9);console.log(JSON.stringify({status:'"+verdict+"',plugins:{}}));console.error('everything is fine')");
  const ports=await freePorts(),lines=[];
  let got=null;
  try{await proveDoctorThroughLauncher({launcher,official,data,doctor,ports,readyMs:6000,stopMs:6000,retryMs:200,log:l=>lines.push(l),
   env:{...process.env,HOME:tmp,FAKE_PORT:String(ports[0]),BB_SERVER_PORT:"1",BB_HOST_DAEMON_PORT:"2"}})}
  catch(err){got=err.category??String(err.stack)}
  assert.equal(got,category,lines.join());
  assert.equal(lines.some(l=>l.endsWith("=PASS")),category===null);
  assert.ok(!fs.existsSync(path.join(data,"bb-app-runtime.json")));
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
test("D301: the D165 gate runs the doctor check on Linux before uninstall",()=>{
 const src=fs.readFileSync(path.join(dir,"d165-native-one-command.mjs"),"utf8");
 const call=/^ if\(linux\)await proveDoctorThroughLauncher\(\{launcher:[^\n]*official,data,doctor,env\}\);\r?$/m.exec(src);
 assert.ok(call,"call missing");
 assert.ok(call.index<src.indexOf('"d165-single-user-uninstall",180000'));
});
