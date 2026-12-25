// D298: start the real installed BB THROUGH Suliko's launcher and observe whether
// the running server has telemetry on. BB 0.49.0 publishes no "effective telemetry"
// value, so two effects of its own code are read (apps/server .../telemetry.ts):
//  1. only an enabled service creates <data dir>/telemetry-id;
//  2. an enabled service sends app_started to PostHog as soon as the server listens.
// BB 0.52.0 changed both: the file is telemetry-id-v2, and events go to BB_TELEMETRY_URL
// about once a minute. Its default host also serves the plugin catalog, so a proof of an
// updated BB passes TELEMETRY_URL, a name that exists nowhere, and waits longer.
// BB's documented HTTPS_PROXY points at a loopback sink that refuses every tunnel,
// so a send is seen as "CONNECT us.i.posthog.com:443" and no byte of it leaves.
// Three starts of the same installation:
//  installed      launcher + env.json, as setup leaves them           -> must be off
//  launcher-only  the same launcher, env.json moved aside             -> must be off
//  control        a copy of the launcher without its telemetry line   -> must be ON
// The control runs last: only after BB was seen using the sink, and with a key that
// belongs to nobody. If it is not detected, the first two results prove nothing.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync,execFile} from "node:child_process";
const win=process.platform==="win32",mac=process.platform==="darwin";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fail=category=>{throw Object.assign(new Error(category),{category})};
const OFF_LINE=win?"$env:BB_TELEMETRY='false'\n":"export BB_TELEMETRY=false\n";
export const TELEMETRY_URL="https://d298-telemetry.invalid/v1/batch";
export const isVendor=host=>host==="posthog.com"||host.endsWith(".posthog.com")||host===new URL(TELEMETRY_URL).hostname;
const hasTelemetryId=data=>["telemetry-id","telemetry-id-v2"].some(name=>fs.existsSync(path.join(data,name)));
export const LIMITS={readyMs:150000,settleMs:10000,stopMs:45000};
// BB's server refreshes its plugin catalog right after the app_started point, so
// this request shows both that the sink is in use and that the point has passed.
const CHANNEL_HOST="getbb.app";

// The system may hand out one of BB's own ports here, and a sink on it would look
// like a BB that never stopped. Such a sink is replaced while it still holds the port.
export async function openSink(avoid=[],listenOn=0){
 const hosts=[];
 const server=net.createServer(socket=>{
  let head="";
  socket.on("error",()=>{});
  socket.setTimeout(10000,()=>socket.destroy());
  socket.on("data",chunk=>{
   head+=chunk.toString("latin1");
   if(!head.includes("\r\n")&&head.length<4096)return;
   const m=/^(?:CONNECT |[A-Z]+ http:\/\/)([^\s:/]+)/.exec(head);
   hosts.push(m?m[1].toLowerCase():"unparsed");
   socket.removeAllListeners("data");socket.resume();
   socket.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
  });
 });
 await new Promise((ok,no)=>{server.once("error",no);server.listen(listenOn,"127.0.0.1",ok)});
 if(avoid.includes(server.address().port)){
  try{return await openSink(avoid)}finally{await new Promise(ok=>server.close(ok))}
 }
 return {url:"http://127.0.0.1:"+server.address().port,hosts,close:()=>new Promise(ok=>server.close(ok))};
}

// Returns null when the run shows what it must, otherwise a failure category.
export function judge({control,ready,channel,vendorRequests,idFile}){
 if(!control&&(vendorRequests>0||idFile))return "d298-telemetry-on-through-launcher";
 if(!ready)return "d298-launcher-server-not-proven";
 if(!channel)return "d298-sink-not-in-use-not-proven";
 if(control&&!(vendorRequests>0&&idFile))return "d298-control-not-detected-not-proven";
 return null;
}

export function withoutTelemetryLine(text){
 if(text.split(OFF_LINE).length!==2)fail("d298-launcher-telemetry-line-missing");
 return text.replace(OFF_LINE,"");
}

export function launchEnv(base,proxy){
 const drop=/^(BB_TELEMETRY|BB_DATA_DIR|BB_SERVER_URL|BB_DESKTOP_.*|BB_APP_.*|(HTTPS?|ALL|NO)_PROXY|NODE_USE_ENV_PROXY|NODE_OPTIONS|ELECTRON_RUN_AS_NODE)$/i;
 return {...Object.fromEntries(Object.entries(base).filter(([k])=>!drop.test(k))),
  HTTPS_PROXY:proxy,HTTP_PROXY:proxy,NO_PROXY:"127.0.0.1,localhost,::1",
  BB_POSTHOG_API_KEY:"invalid"};
}

// BB's documented runtime file names the process that started this server. It must
// be the desktop app of this version, on our port, started now and by our launcher.
export function ownedRecord(r,{since,port,pids,version="0.49.0"}){
 try{
  return r.surface==="desktop"&&r.version===version&&Date.parse(r.startedAt)>=since-1000&&
   new URL(r.serverUrl).port===String(port)&&pids.has(r.pid);
 }catch{return false}
}

const portOpen=port=>new Promise(ok=>{
 const s=net.connect({host:"127.0.0.1",port});
 s.setTimeout(2000,()=>{s.destroy();ok(true)});
 s.once("connect",()=>{s.destroy();ok(true)});
 s.once("error",()=>ok(false));
});

// Only processes this proof started: descendants of the launcher, or on Windows,
// where the launcher returns at once, processes of the installed bb.exe itself.
function processTracker(official){
 if(win){
  const query="$p=$env:D298_OFFICIAL;ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Filter \"Name='bb.exe'\" -ErrorAction Stop | Where-Object { $_.ExecutablePath -eq $p } | ForEach-Object { [int]$_.ProcessId })";
  return {root(){},list(){
   const o=spawnSync("pwsh",["-NoProfile","-NonInteractive","-Command",query],
    {encoding:"utf8",windowsHide:true,timeout:30000,env:{...process.env,D298_OFFICIAL:official}});
   let pids=null;try{pids=JSON.parse(o.stdout)}catch{}
   if(o.error||o.status!==0||!Array.isArray(pids))fail("d298-process-query");
   return new Set(pids);
  },kill(pids){for(const p of pids)spawnSync("taskkill",["/PID",String(p),"/T","/F"],{stdio:"ignore",windowsHide:true,timeout:20000})}};
 }
 let known=new Set();
 return {root(pid){known.add(pid)},list(){
  const o=spawnSync("ps",["-axo","pid=,ppid=,stat="],{encoding:"utf8",timeout:20000,maxBuffer:5000000});
  if(o.error||o.status!==0)fail("d298-process-query");
  const rows=o.stdout.split("\n").map(l=>l.trim().split(/\s+/)).filter(r=>r.length>=3&&!r[2].startsWith("Z")).map(r=>[+r[0],+r[1]]);
  const live=new Set(rows.map(r=>r[0]).filter(p=>known.has(p)));
  for(let grew=true;grew;){grew=false;for(const [p,pp] of rows)if(live.has(pp)&&!live.has(p)){live.add(p);grew=true}}
  known=live;return new Set(live);
 },kill(pids,force){for(const p of pids)try{process.kill(p,force?"SIGKILL":"SIGTERM")}catch{}}};
}

// Stops what a launcher start left running; says which processes and ports are still there.
async function stopStarted(tracker,ports,stopMs){
 let left=tracker.list();
 tracker.kill(left,false);
 const until=Date.now()+stopMs,force=Date.now()+stopMs/3;
 let open=[];
 // It never gives up before a forced stop was tried and its effect was read.
 for(let forced=false;;){
  left=tracker.list();
  open=(await Promise.all(ports.map(portOpen))).map((o,i)=>o?["server","daemon"][i]:null).filter(Boolean);
  if(!left.size&&!open.length)break;
  if(forced&&Date.now()>=until)break;
  if(win||Date.now()>=force){tracker.kill(left,true);forced=true}
  await sleep(500);
 }
 return {left,open};
}

async function observe({launcher,official,data,ports,env,version,readyMs,settleMs,stopMs,log}){
 for(const p of ports)if(await portOpen(p))fail("d298-port-in-use");
 const runtimePath=path.join(data,"bb-app-runtime.json");
 if(hasTelemetryId(data))fail("d298-telemetry-id-exists-before-start");
 const tracker=processTracker(official);
 if(win&&tracker.list().size)fail("d298-installed-bb-already-running");
 const sink=await openSink(ports);
 // The desktop's own Chromium traffic goes to a second sink, so that the first one
 // speaks for BB's Node processes only. It also keeps the pinned app from updating
 // itself. The Windows launcher takes no arguments: there the app is not isolated,
 // it is ended without a normal quit, and its hash is compared afterwards.
 const guiSink=await openSink(ports);
 const since=Date.now(),cat=()=>sink.hosts.includes(CHANNEL_HOST);
 let child=null;
 // Ended from outside (a cancelled job, a timeout): do not leave the started BB behind.
 const signals=["SIGINT","SIGTERM","SIGHUP"];
 const abandoned=()=>{try{tracker.kill(tracker.list(),true)}finally{process.exit(1)}};
 for(const s of signals)process.once(s,abandoned);
 try{
  const gui=["--proxy-server="+guiSink.url];
  const [cmd,args]=win?["pwsh",["-NoProfile","-File",launcher]]:mac?["bash",[launcher,...gui]]:
   ["xvfb-run",["-a","bash",launcher,"--no-sandbox",...gui]];
  let spawnFailed=false;
  child=spawn(cmd,args,{env:launchEnv(env,sink.url),stdio:"ignore",windowsHide:true});
  child.once("error",()=>{spawnFailed=true});
  if(child.pid)tracker.root(child.pid);
  const ours=()=>{
   let record;
   try{record=JSON.parse(fs.readFileSync(runtimePath,"utf8"))}catch{return false}
   return ownedRecord(record,{since,port:ports[0],pids:tracker.list(),version});
  };
  const healthy=async()=>{
   try{return (await (await fetch("http://127.0.0.1:"+ports[0]+"/health",{signal:AbortSignal.timeout(2000)})).json()).ok===true}
   catch{return false}
  };
  let ready=false;
  while(!spawnFailed&&Date.now()-since<readyMs){
   if(!win)tracker.list();
   if(await healthy()&&ours()&&cat()){ready=true;break}
   await sleep(500);
  }
  if(!ready)ready=await healthy()&&ours();
  // The same waiting time for every run, so the control also calibrates it.
  if(ready){await sleep(settleMs);ready=await healthy()&&ours()}
  return {ready,channel:cat(),idFile:hasTelemetryId(data),
   vendorRequests:[...sink.hosts,...guiSink.hosts].filter(isVendor).length};
 }finally{
  const {left,open}=await stopStarted(tracker,ports,stopMs);
  for(const s of signals)process.removeListener(s,abandoned);
  await sink.close();await guiSink.close();
  if(left.size||open.length){
   log("D298_STOP_FAILED processes="+left.size+" open-ports="+(open.join(",")||"none"));
   fail("d298-started-bb-not-stopped");
  }
  // BB removes this record on a normal exit. After a forced one (always on Windows)
  // a reused process id would make the next start look like a second BB.
  fs.rmSync(runtimePath,{force:true});
 }
}

export async function proveLauncherTelemetryOff({launcher,official,data,ports,env,scratch,version="0.49.0",
 readyMs=LIMITS.readyMs,settleMs=LIMITS.settleMs,stopMs=LIMITS.stopMs,log=console.log}){
 // A missing app is its own finding: stock BB replaces its AppImage when it updates.
 if(!fs.existsSync(official))fail("d298-installed-bb-missing");
 const digest=()=>crypto.createHash("sha256").update(fs.readFileSync(official)).digest("hex");
 const before=digest(),text=fs.readFileSync(launcher,"utf8");
 const envFile=path.join(data,"env.json"),aside=path.join(scratch,"d298-env.json.aside");
 const controlLauncher=path.join(scratch,win?"d298-control.ps1":"d298-control.sh");
 fs.writeFileSync(controlLauncher,withoutTelemetryLine(text),{flag:"wx",mode:0o700});
 const run=async(name,file)=>{
  const control=name==="control";
  const seen=await observe({launcher:file,official,data,ports,env,version,readyMs,settleMs,stopMs,log});
  const problem=judge({control,...seen});
  log("D298_LAUNCHER_START run="+name+" server-from-launcher="+seen.ready+" sink-in-use="+seen.channel+
   " telemetry-id="+(seen.idFile?"created":"absent")+" vendor-requests="+seen.vendorRequests+
   " result="+(problem??(control?"on-as-expected":"off")));
  if(problem)fail(problem);
 };
 let moved=false;
 try{
  await run("installed",launcher);
  // copy+unlink: scratch may be on another volume.
  fs.copyFileSync(envFile,aside,fs.constants.COPYFILE_EXCL);
  fs.unlinkSync(envFile);moved=true;
  await run("launcher-only",launcher);
  await run("control",controlLauncher);
 }finally{
  if(moved)fs.copyFileSync(aside,envFile);
  for(const f of [aside,controlLauncher])fs.rmSync(f,{force:true});
 }
 if(!fs.existsSync(official)||digest()!==before||fs.readFileSync(launcher,"utf8")!==text)fail("d298-installed-files-changed");
 log("D298_REAL_BB_THROUGH_SULIKO_LAUNCHER_TELEMETRY_OFF=PASS");
}

// The live doctor against a BB started by the launcher as a user starts it: no BB_* variable.
// The launcher sets no port, so BB takes its own default ports and the doctor has to find
// them from BB's runtime record in Suliko's data folder.
export async function proveDoctorThroughLauncher({launcher,official,data,doctor,env,ports=[38886,38887],
 readyMs=LIMITS.readyMs,stopMs=LIMITS.stopMs,retryMs=3000,log=console.log}){
 for(const p of ports)if(await portOpen(p))fail("d298-port-in-use");
 const runtimePath=path.join(data,"bb-app-runtime.json");
 const clean=Object.fromEntries(Object.entries(env).filter(([k])=>!/^BB_/i.test(k)));
 const tracker=processTracker(official);
 if(win&&tracker.list().size)fail("d298-installed-bb-already-running");
 const sink=await openSink(ports),since=Date.now();
 let child=null,passed=false,last="bb-not-started";
 const signals=["SIGINT","SIGTERM","SIGHUP"];
 const abandoned=()=>{try{tracker.kill(tracker.list(),true)}finally{process.exit(1)}};
 for(const s of signals)process.once(s,abandoned);
 const check=()=>new Promise(ok=>execFile(process.execPath,[doctor,"--live"],{env:clean,encoding:"utf8",timeout:60000,windowsHide:true},
  (error,stdout,stderr)=>ok({code:error?error.code??1:0,stdout,stderr})));
 try{
  const gui=["--proxy-server="+sink.url];
  const [cmd,args]=win?["pwsh",["-NoProfile","-File",launcher]]:mac?["bash",[launcher,...gui]]:
   ["xvfb-run",["-a","bash",launcher,"--no-sandbox",...gui]];
  child=spawn(cmd,args,{env:launchEnv(clean,sink.url),stdio:"ignore",windowsHide:true});
  child.once("error",()=>{});
  if(child.pid)tracker.root(child.pid);
  while(!passed&&Date.now()-since<readyMs){
   await sleep(retryMs);
   let record;
   try{record=JSON.parse(fs.readFileSync(runtimePath,"utf8"))}catch{record=null}
   if(!record||!ownedRecord(record,{since,port:ports[0],pids:tracker.list(),version:"0.49.0"}))continue;
   const out=await check();
   let report=null;
   try{report=JSON.parse(out.stdout)}catch{}
   // The doctor prints fixed words only, so its stage and plugin states are safe to log.
   last=report?JSON.stringify(report.plugins):/D198_SAFE_STAGE=([a-z-]+)/.exec(out.stderr)?.[1]??"no-report";
   passed=out.code===0&&report?.status==="live-owned-bb-pass"&&out.stderr.includes("everything is fine");
  }
 }finally{
  const {left,open}=await stopStarted(tracker,ports,stopMs);
  for(const s of signals)process.removeListener(s,abandoned);
  await sink.close();
  if(left.size||open.length){
   log("D298_STOP_FAILED processes="+left.size+" open-ports="+(open.join(",")||"none"));
   fail("d298-started-bb-not-stopped");
  }
  fs.rmSync(runtimePath,{force:true});
 }
 if(!passed){log("D301_DOCTOR_LAST="+last);fail("d301-doctor-through-launcher-not-passed")}
 log("D301_DOCTOR_PASS_ON_BB_STARTED_BY_SULIKO_LAUNCHER_WITHOUT_VARIABLES=PASS");
}
