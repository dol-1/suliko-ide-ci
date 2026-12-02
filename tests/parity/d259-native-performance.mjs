// D259: D250 5x2 matched, fresh synthetic profiles, native official BB 0.49.0.
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { spawn,spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { createServer } from "node:net";
import { _electron, expect } from "@playwright/test";
import { FORBIDDEN_IDS, inspectStrictNativePluginState } from "../../scripts/d163-strict-native-plugin-state.mjs";
import { verifyNativeLoopback } from "../../scripts/d164-native-listener-guard.mjs";
const e=process.env,linux=process.platform==="linux",mac=process.platform==="darwin",win=process.platform==="win32";
assert(e.CI==="true"&&e.GITHUB_ACTIONS==="true"&&e.GITHUB_REPOSITORY==="dol-1/suliko-ide-ci");
assert((linux&&e.RUNNER_OS==="Linux"&&process.arch==="x64")||(mac&&e.RUNNER_OS==="macOS"&&process.arch==="arm64")||(win&&e.RUNNER_OS==="Windows"&&process.arch==="x64"));
assert(process.versions.node==="22.19.0"&&(win||process.getuid()!==0));
assert(path.isAbsolute(e.RUNNER_TEMP)&&path.isAbsolute(e.GITHUB_WORKSPACE)&&/^[0-9a-f]{40}$/.test(e.GITHUB_SHA));
const root=fs.mkdtempSync(path.join(e.RUNNER_TEMP,"d259-")),workspace=e.GITHUB_WORKSPACE;
const home=path.join(root,"home"),prefix=path.join(root,"cli");
fs.mkdirSync(home,{mode:0o700});fs.mkdirSync(prefix,{mode:0o700});
const local=path.join(home,"LocalAppData"),roaming=path.join(home,"RoamingAppData");
fs.mkdirSync(local);fs.mkdirSync(roaming);
const baseEnv={...e,HOME:home,USERPROFILE:home,LOCALAPPDATA:local,APPDATA:roaming,BB_TELEMETRY:"false",BB_SERVER_BIND_HOST:"127.0.0.1",
 ...(linux?{APPIMAGE_EXTRACT_AND_RUN:"1"}:{})};
const fail=cat=>{throw Object.assign(new Error("D259"),{category:cat})};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function call(exe,args,env=baseEnv,cwd=root,timeout=120000){
 const r=spawnSync(exe,args,{env,cwd,timeout,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:2_000_000});
 if(r.error||r.status!==0){
  if(args.includes("-Uninstall")){
   const raw=String(r.stdout||"")+"\n"+String(r.stderr||"");
   const categories=[["owned-provision-cleanup",/D165 owned provision cleanup failed|D165_SAFE_PROVISION_CAUSE/],["uninstaller-sha-refused",/D202 refused changed uninstaller/],["nsis-exit-or-app-remains",/User-only NSIS uninstall did not finish cleanly/],["ownership-marker",/Invalid installed-app|Unrecognized ownership marker|Refusing invalid installed-app/],["locked-or-permission",/access.*denied|being used by another process|EPERM|EBUSY|EACCES/i]];
   console.error("D259_SAFE_UNINSTALL_REASON="+(categories.find(([,p])=>p.test(raw))?.[0]||"unclassified"));
  }
  fail("command-failed");
 }
 return r.stdout;
}
const lock=path.join(workspace,"scripts/d197-bb-cli-lock");
for(const n of ["package.json","package-lock.json"])fs.copyFileSync(path.join(lock,n),path.join(prefix,n),fs.constants.COPYFILE_EXCL);
const npath=[path.join(path.dirname(process.execPath),"node_modules/npm/bin/npm-cli.js"),
 path.resolve(path.dirname(process.execPath),"../lib/node_modules/npm/bin/npm-cli.js")].find(f=>fs.existsSync(f));
assert(npath);
call(process.execPath,[npath,"--prefix",prefix,"ci","--ignore-scripts","--no-audit","--no-fund"],baseEnv,root,420000);
assert(fs.readFileSync(path.join(prefix,"package-lock.json")).equals(fs.readFileSync(path.join(lock,"package-lock.json"))));
const pkg=path.join(prefix,"node_modules/bb-app"),manifest=JSON.parse(fs.readFileSync(path.join(pkg,"package.json"),"utf8"));
assert.equal(manifest.version,"0.49.0");
function bin(n){const f=path.resolve(pkg,manifest.bin[n]);assert(f.startsWith(pkg+path.sep)&&fs.lstatSync(f).isFile());return f;}
const bb=bin("bb"),serverBin=bin("bb-app");
const official=win?path.join(local,"SulikoIDE","InstalledBB","bb.exe"):linux?path.join(home,".local/share/suliko-ide/bb-0.49.0-x86_64.AppImage"):path.join(home,"Applications/bb.app/Contents/MacOS/bb");
const setup=path.join(workspace,"scripts",win?"suliko-setup.ps1":"suliko-setup.sh");
const setupExe=win?"pwsh":"bash",setupArgs=win?["-NoProfile","-NonInteractive","-File",setup]:[setup];
const ownHello=path.join(workspace,"plugins/suliko-hello"),ownMock=path.join(workspace,"plugins/suliko-remote-panel");
const port=win?38895:linux?38906:38914,daemonPort=port+1;
const idHello=x=>["suliko-hello","bb-plugin-suliko-hello"].includes(x?.id);
const idMock=x=>["suliko-remote-mock","bb-plugin-suliko-remote-mock"].includes(x?.id);
function state(rows,condition){
 if(!Array.isArray(rows))fail("plugin-list-shape");
 if(condition==="stock"){
  if(rows.some(x=>idHello(x)||idMock(x)))fail("stock-profile-has-own-plugins");
 }else{
  if(!inspectStrictNativePluginState(rows).safe)fail("strict-own-profile-state");
  const mock=rows.filter(idMock);
  if(mock.length!==1||mock[0].enabled!==true)fail("mock-not-active");
 }
}
function winListeners(env){
 return call("pwsh",["-NoProfile","-NonInteractive","-Command",
  "$p=@(38895,38896);$r=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $p -contains [int]$_.LocalPort } | Select-Object LocalAddress,LocalPort);ConvertTo-Json -InputObject $r -Compress"],env);
}
function snapshot(env){
 const s=win?winListeners(env):linux?call("ss",["-ltnH"],env):call("lsof",["-nP","-iTCP","-sTCP:LISTEN"],env);
 verifyNativeLoopback(win?"Windows":linux?"Linux":"macOS",s,[port,daemonPort]);
}
const digestFile=f=>crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
function copyVerifiedTree(src,dst){
 const st=fs.lstatSync(src);
 if(!st.isDirectory()||st.isSymbolicLink())fail("sample-tree-not-directory");
 fs.mkdirSync(dst,{mode:0o700});
 for(const name of fs.readdirSync(src)){
  const a=path.join(src,name),b=path.join(dst,name),q=fs.lstatSync(a);
  if(q.isSymbolicLink())fail("sample-tree-link");
  if(q.isDirectory())copyVerifiedTree(a,b);
  else if(q.isFile()){fs.copyFileSync(a,b,fs.constants.COPYFILE_EXCL);if(digestFile(a)!==digestFile(b))fail("sample-tree-digest-drift");}
  else fail("sample-tree-special-file");
 }
}
function numeric(x){assert(Number.isFinite(x)&&x>0&&x<100000);return Math.round(x*1000)/1000;}
const samples={stock:[],suliko:[]};
let installed=false;
try{
 call(setupExe,[...setupArgs,...(win?["-Install","-AllowUnsignedVerified"]:["--install"])],baseEnv,root,350000);installed=true;
 const st=fs.lstatSync(official);assert(st.isFile()&&!st.isSymbolicLink());
 // Keep the installed verified AppImage intact; each native sample launches a
 // byte-identical private copy. A desktop self-update must not alter the next sample.
 const officialDigest=linux?crypto.createHash("sha256").update(fs.readFileSync(official)).digest("hex"):null;
 for(let i=0;i<5;i++)for(const condition of (i%2===0?["stock","suliko"]:["suliko","stock"])){
  const data=path.join(root,condition+"-"+i);fs.mkdirSync(data,{mode:0o700});
  // Isolate desktop preferences, updater caches and plugin state per sample.
  const sampleHome=path.join(data,"home"),sampleLocal=path.join(sampleHome,"LocalAppData"),sampleRoaming=path.join(sampleHome,"RoamingAppData");
  for(const d of [sampleHome,sampleLocal,sampleRoaming])fs.mkdirSync(d,{mode:0o700});
  const env={...baseEnv,HOME:sampleHome,USERPROFILE:sampleHome,LOCALAPPDATA:sampleLocal,APPDATA:sampleRoaming,BB_DATA_DIR:data,BB_SERVER_PORT:String(port),BB_HOST_DAEMON_PORT:String(daemonPort),
   BB_DESKTOP_APP_URL:"http://127.0.0.1:"+port,BB_DESKTOP_ATTACH_WITHOUT_PROMPT:"1"};
  const runBB=args=>call(process.execPath,[bb,...args],env,root,90000);
  const getPlugins=()=>JSON.parse(runBB(["plugin","list","--json"])).plugins;
  let server=null,app=null,proxy=null;
  try{
   server=spawn(process.execPath,[serverBin,"start","--data-dir",data,"--server-bind-host","127.0.0.1",
    "--server-port",String(port),"--host-daemon-port",String(daemonPort),"--no-in-app-updates"],{env,cwd:root,stdio:"ignore"});
   let rows;
   for(let k=0;k<60;k++){if(server.exitCode!==null)fail("server-exited");try{rows=getPlugins();if(Array.isArray(rows))break;}catch{}await wait(1000);}
   if(!Array.isArray(rows))fail("server-not-ready");
   // Read-only settle: require two identical allowlisted stock observations
   // before performing the existing one-time disable/install operations.
   function trace(list){
    return JSON.stringify([...FORBIDDEN_IDS].map(id=>{
     const matches=list.filter(x=>x?.id===id);
     if(matches.length>1)fail("duplicate-stock");
     if(!matches.length)return [id,"absent"];
     const x=matches[0],status=["disabled","running","needs-configuration","error"].includes(x.status)?x.status:"other";
     return [id,x.enabled===true?"true":x.enabled===false?"false":"other",status];
    }));
   }
   if(condition==="suliko"){
    let last=trace(rows),stable=false;
    for(let k=0;k<21;k++){await wait(1500);const next=getPlugins(),t=trace(next);rows=next;if(t===last){stable=true;break;}last=t;}
    if(!stable)fail("stock-state-not-stable-before-provision");
    for(const id of FORBIDDEN_IDS){const matching=rows.filter(x=>x.id===id);if(matching.length>1)fail("duplicate-stock");
     if(matching.length===1&&(matching[0].enabled!==false||matching[0].status!=="disabled"))runBB(["plugin","disable",id]);}
    runBB(["plugin","install",ownHello,"--yes"]);runBB(["plugin","install",ownMock,"--yes"]);
    let ok=false,successive=0;
    for(let k=0;k<21;k++){
     const observed=getPlugins();
     // Duplicate identities are terminal, not retried.
     trace(observed);if(observed.filter(idHello).length>1||observed.filter(idMock).length>1)fail("duplicate-own");
     try{state(observed,condition);successive++;if(successive>=2){ok=true;break;}}catch{successive=0;}
     await wait(1500);
    }
    if(!ok){
     const last=getPlugins(),strict=inspectStrictNativePluginState(last),mock=last.filter(idMock);
     // trace() emits fixed IDs and enumerated booleans/status only.
     console.log("D259_STATE_DIAG "+trace(last)+" hello-present="+strict.helloPresent+" hello-active="+strict.helloActive+" mock-count="+mock.length+" mock-enabled="+(mock.length===1&&mock[0].enabled===true));
     fail("own-state-not-converged");
    }
   }
   state(getPlugins(),condition);snapshot(env);
   let executable=official;
   if(linux){
    executable=path.join(data,path.basename(official));
    fs.copyFileSync(official,executable,fs.constants.COPYFILE_EXCL);
    fs.chmodSync(executable,0o700);
    if(crypto.createHash("sha256").update(fs.readFileSync(executable)).digest("hex")!==officialDigest)fail("sample-appimage-digest-drift");
   }
   if(win){
    const privateTree=path.join(data,"desktop-copy");copyVerifiedTree(path.dirname(official),privateTree);
    executable=path.join(privateTree,"bb.exe");
   }
   // Windows stock-0 failed before the first window on the sample-specific
   // HOME/APPDATA change (job 143058742571); prior shared synthetic home
   // reached the first native sample. Keep the server profile isolated, use
   // the installed synthetic Windows shell environment for Electron, and
   // explicitly require a fresh actual Electron userData directory.
   const desktopProfile=path.join(data,"electron-profile");
   if(win)fs.mkdirSync(desktopProfile,{mode:0o700});
   const desktopEnv=win?{...env,HOME:home,USERPROFILE:home,LOCALAPPDATA:local,APPDATA:roaming}:env;
   // Same CI-only non-forwarding loopback proxy as D165; both conditions use it.
   // It isolates updater traffic, never modifies the installed ownership marker.
   let desktopArgs=[];
   if(win){
    proxy=createServer(socket=>socket.destroy());
    await new Promise((ok,no)=>{proxy.once("error",no);proxy.listen(0,"127.0.0.1",ok);});
    desktopArgs=["--user-data-dir="+desktopProfile,"--proxy-server=http://127.0.0.1:"+proxy.address().port];
   }
   const start=performance.now();
   app=await _electron.launch({executablePath:executable,args:desktopArgs,env:desktopEnv,timeout:60000});
   const page=await app.firstWindow();
   if(win){
    const actual=await app.evaluate(({app})=>app.getPath("userData"));
    if(typeof actual!=="string"||fs.realpathSync(actual)!==fs.realpathSync(desktopProfile))fail("windows-electron-profile-not-isolated");
   }
   const projects=page.getByRole("button",{name:/projects?/i}).first();
   await projects.waitFor({state:"visible",timeout:60000});
   const skip=page.getByRole("button",{name:/skip setup/i}).first();
   if(await skip.isVisible().catch(()=>false))await skip.click();
   await expect(projects).toBeEnabled({timeout:30000});
   const seconds=numeric((performance.now()-start)/1000);
   await page.waitForTimeout(15000);
   if(page.isClosed()||app.process().exitCode!==null)fail("gui-exited-before-rss");
   const pid=await app.evaluate(()=>process.pid);
   assert(Number.isSafeInteger(pid)&&pid>1);
   const rss=numeric(win?Number(call("pwsh",["-NoProfile","-NonInteractive","-Command","(Get-Process -Id "+String(pid)+" -ErrorAction Stop).WorkingSet64"],env).trim())/1048576:Number(call("ps",["-o","rss=","-p",String(pid)],env).trim())/1024);
   state(getPlugins(),condition);snapshot(env);
   samples[condition].push({startup_seconds:seconds,rss_mib:rss});
   console.log("D259_SAMPLE_COMPLETE "+condition+" "+(i+1));
  }finally{
   try{if(app)await app.close();}finally{
    if(proxy?.listening)await new Promise((ok,no)=>proxy.close(err=>err?no(err):ok()));
   }
   if(server){
     const alive=()=>server.exitCode===null&&server.signalCode===null;
     if(alive()){
      const stopped=await new Promise(resolve=>{const stopper=spawn(process.execPath,[serverBin,"stop","--data-dir",data],{env,cwd:root,stdio:"ignore",windowsHide:true});let timedOut=false;const timer=setTimeout(()=>{timedOut=true;stopper.kill();},35000);stopper.once("error",()=>{clearTimeout(timer);resolve(false);});stopper.once("close",(code,signal)=>{clearTimeout(timer);resolve(!timedOut&&code===0&&signal===null);});});
      if(!stopped)console.log("D259_STOP_COMMAND_NONZERO");
     }
     if(alive())server.kill();
     for(let k=0;k<20&&alive();k++)await wait(500);
     if(alive())fail("server-cleanup-unverified");
     if(win){
      const rows=JSON.parse(winListeners(env));if(!Array.isArray(rows)||rows.length!==0)fail("listener-cleanup-unverified");
     }else{
      const listeners=linux?call("ss",["-ltnH"],env):spawnSync("lsof",["-nP","-iTCP","-sTCP:LISTEN"],{env,encoding:"utf8"}).stdout;
      if(typeof listeners!=="string"||new RegExp(":(?:"+port+"|"+daemonPort+")(?:\\s|$)").test(listeners))fail("listener-cleanup-unverified");
     }
    }
  }
 }
 const report={schema:"D259-v1",sha:e.GITHUB_SHA,runner:win?"windows-2025":linux?"ubuntu-24.04":"macos-15",
   method:"official native Electron launch to visible/enabled Projects UI, fresh pre-provisioned loopback server each sample; Electron main PID RSS after 15s, ps KiB / 1024 or Windows WorkingSet64 bytes / 1048576; nearest-rank p50/p90",conditions:{}};
 const percentile=(a,p)=>[...a].sort((x,y)=>x-y)[Math.ceil(p*a.length)-1];
 for(const [condition,raw] of Object.entries(samples)){
  assert.equal(raw.length,5);
  report.conditions[condition]={raw};
  for(const k of ["startup_seconds","rss_mib"]){const values=raw.map(x=>x[k]);report.conditions[condition][k]={p50:percentile(values,.5),p90:percentile(values,.9)};}
 }
 report.difference={};for(const k of ["startup_seconds","rss_mib"])for(const q of ["p50","p90"])report.difference[k+"_"+q]=Math.round((report.conditions.suliko[k][q]-report.conditions.stock[k][q])*1000)/1000;
 fs.writeFileSync(path.join(e.RUNNER_TEMP,"d259-perf.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
 console.log("D259_RAW_5x2_REPORT_WRITTEN; no threshold or beta inference.");
}finally{
 if(installed){try{call(setupExe,[...setupArgs,win?"-Uninstall":"--uninstall"],baseEnv,root,180000);}catch(err){console.error("D259_OWNED_SETUP_UNINSTALL_FAILED");process.exitCode=1;}}
}
