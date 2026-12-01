// D258 disposable public CI only. Real installed path plugin reload is supported
// by pinned BB 0.49.0; uninstalling that plugin would erase its settings.
// No public upgrade entry until separately reviewed candidate policy and proof.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {upgradeOwnedCandidate} from "./d258-native-candidate.mjs";
import {inspectStrictNativePluginState} from "./d163-strict-native-plugin-state.mjs";
import {verifyNativeLoopback} from "./d164-native-listener-guard.mjs";
const e=process.env,win=process.platform==="win32",mac=process.platform==="darwin",linux=process.platform==="linux";
const fail=category=>{throw Object.assign(Error("D258"),{category});};
if(e.CI!=="true"||e.GITHUB_ACTIONS!=="true"||e.GITHUB_REPOSITORY!=="dol-1/suliko-ide-ci"||
 e.GITHUB_REF!=="refs/heads/feat/d258-upgrade-lifecycle"||process.versions.node!=="22.19.0"||
 !path.isAbsolute(e.RUNNER_TEMP||"")||!path.isAbsolute(e.GITHUB_WORKSPACE||"")||
 !/^[a-f0-9]{40}$/.test(e.GITHUB_SHA||"")||!((win&&e.RUNNER_OS==="Windows"&&process.arch==="x64")||
 (linux&&e.RUNNER_OS==="Linux"&&process.arch==="x64")||(mac&&e.RUNNER_OS==="macOS"&&process.arch==="arm64"))||
 (!win&&process.getuid()===0))fail("ci-guard");
const root=fs.mkdtempSync(path.join(fs.realpathSync(e.RUNNER_TEMP),"d258-live-")),workspace=e.GITHUB_WORKSPACE;
const home=path.join(root,"home"),local=path.join(home,"LocalAppData"),roaming=path.join(home,"RoamingAppData");
for(const dir of [home,local,roaming])fs.mkdirSync(dir,{mode:0o700});
const sub=win?path.join(local,"SulikoIDE"):path.join(home,".local","share","suliko-ide");
const setupRoot=path.join(sub,"UserSetup"),data=path.join(sub,"UserData"),candidate=path.join(setupRoot,"candidate","suliko-hello");
fs.mkdirSync(data,{recursive:true,mode:0o700});
const sentinel=path.join(data,"d258-existing-data.txt"),foreign=path.join(home,".bb");
fs.mkdirSync(foreign,{mode:0o700});const foreignFile=path.join(foreign,"d258-foreign.txt");
fs.writeFileSync(sentinel,"D258 synthetic existing user data\n",{flag:"wx"});fs.writeFileSync(foreignFile,"D258 foreign synthetic data\n",{flag:"wx"});
const sha=f=>crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const before=[sha(sentinel),sha(foreignFile)],preserved=()=>sha(sentinel)===before[0]&&sha(foreignFile)===before[1];
const oldSha="8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a",newSha=e.D258_VERIFIED_SHA;
const archiveRoot=path.join(e.RUNNER_TEMP,"d258-native-candidates"),oldArchive=path.join(archiveRoot,"suliko-hello-v0.1.0-rc.1.tar.gz"),newArchive=path.join(archiveRoot,"suliko-hello-v0.1.0-rc.2-ci.tar.gz");
function regular(p){const s=fs.lstatSync(p);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1)fail("nonregular");return p;}
if(!/^[a-f0-9]{64}$/.test(newSha||"")||newSha===oldSha||sha(regular(oldArchive))!==oldSha||sha(regular(newArchive))!==newSha||
 fs.readFileSync(regular(path.join(archiveRoot,"candidate.sha256")),"utf8").trim()!==newSha)fail("artifact-sha");
const ports=win?[38895,38896]:mac?[38914,38915]:[38906,38907],os=win?"Windows":mac?"macOS":"Linux";
const env={...e,HOME:home,USERPROFILE:home,LOCALAPPDATA:local,APPDATA:roaming,BB_DATA_DIR:data,
 BB_TELEMETRY:"false",BB_SERVER_BIND_HOST:"127.0.0.1",BB_SERVER_PORT:String(ports[0]),BB_HOST_DAEMON_PORT:String(ports[1]),...(linux?{APPIMAGE_EXTRACT_AND_RUN:"1"}:{})};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function command(exe,args,category,timeout=45000,ok=[0]){
 const r=spawnSync(exe,args,{env,cwd:root,encoding:"utf8",timeout,windowsHide:true,maxBuffer:2000000,stdio:["ignore","pipe","pipe"]});
 if(r.error||!ok.includes(r.status))fail(category);return r.stdout;
}
function listeners(){
 if(linux)return command("ss",["-ltnH"],"listener-query");
 if(mac)return command("lsof",["-nP","-iTCP","-sTCP:LISTEN"],"listener-query",20000,[0,1]);
 return command("pwsh",["-NoProfile","-NonInteractive","-Command",
  "$p=@("+ports.join(",")+");$r=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $p -contains [int]$_.LocalPort } | Select-Object LocalAddress,LocalPort);ConvertTo-Json -InputObject $r -Compress"],"listener-query");
}
function free(){
 const raw=listeners();
 if(win){const rows=JSON.parse(raw);return Array.isArray(rows)&&rows.length===0;}
 return !raw.split(/\r?\n/).some(line=>{
  if(mac){const m=/\bTCP\s+\S+:(\d+)\s+\(LISTEN\)/.exec(line);return m&&ports.includes(Number(m[1]));}
  const f=line.trim().split(/\s+/);const m=/:(\d+)$/.exec(f[3]||"");return f[0]==="LISTEN"&&m&&ports.includes(Number(m[1]));
 });
}
async function waitFree(){for(let i=0;i<30;i++){if(free())return true;await sleep(500);}return false;}
const setup=path.join(workspace,"scripts",win?"suliko-setup.ps1":"suliko-setup.sh"),exe=win?"pwsh":"bash",prefix=win?["-NoProfile","-NonInteractive","-File",setup]:[setup];
let child=null,bb=null,app=null,stage="rc1-setup";
async function offline(){return (!child||child.exitCode!==null||child.signalCode!==null)&&free();}
function ownedRow(rows,version){
 const own=rows.filter(x=>["suliko-hello","bb-plugin-suliko-hello"].includes(x?.id));
 if(own.length!==1||own[0].version!==version||own[0].status!=="running"||!inspectStrictNativePluginState(rows).safe||
 typeof own[0].rootDir!=="string"||fs.realpathSync(own[0].rootDir)!==fs.realpathSync(candidate))fail("owned-live-version-source");
 return own[0];
}
const list=()=>JSON.parse(command(process.execPath,[bb,"plugin","list","--json"],"plugin-list")).plugins;
async function activate(version,reload){
 if(!await offline())fail("offline-precondition");
 child=spawn(process.execPath,[app,"start","--data-dir",data,"--server-bind-host","127.0.0.1","--server-port",String(ports[0]),"--host-daemon-port",String(ports[1]),"--no-in-app-updates"],{env,cwd:root,stdio:"ignore",windowsHide:true});
 try{
  let rows=null;for(let i=0;i<60;i++){if(child.exitCode!==null)fail("owned-server-exited");try{rows=list();if(Array.isArray(rows))break;}catch{}await sleep(1000);}
  if(!Array.isArray(rows))fail("owned-server-not-ready");
  if(reload){const own=rows.filter(x=>["suliko-hello","bb-plugin-suliko-hello"].includes(x?.id));if(own.length!==1)fail("reload-target");command(process.execPath,[bb,"plugin","reload",own[0].id],"plugin-reload",90000);}
  let verified=false;
  for(let i=0;i<21;i++){try{ownedRow(list(),version);verifyNativeLoopback(os,listeners(),ports);verified=true;break;}catch{}await sleep(1000);}
  if(!verified||!preserved())fail("live-verify");
 }finally{
  // Only the started owned child and isolated data directory are stopped.
  // Run the pinned stop command asynchronously: spawnSync blocks the parent
  // event loop from observing/reaping its own launcher exit while stop verifies it.
  // Retain exit status AND both listener/child checks; never accept a failed stop.
  const stopOk=await new Promise(resolve=>{
   const stopper=spawn(process.execPath,[app,"stop","--data-dir",data],{env,cwd:root,stdio:"ignore",windowsHide:true});
   let timedOut=false;
   const timer=setTimeout(()=>{timedOut=true;stopper.kill();},35000);
   stopper.once("error",()=>{clearTimeout(timer);resolve(false);});
   stopper.once("close",(code,signal)=>{clearTimeout(timer);resolve(!timedOut&&code===0&&signal===null);});
  });
  let stopPassed=stopOk;
  for(let i=0;i<30&&child.exitCode===null&&child.signalCode===null;i++)await sleep(500);
  const exitedBeforeSignal=child.exitCode!==null||child.signalCode!==null;
  if(!exitedBeforeSignal){child.kill();stopPassed=false;}
  const portsFree=await waitFree(),exited=child.exitCode!==null||child.signalCode!==null;
  // Emit only bounded synthetic booleans, not process output, paths or IDs.
  console.log("D258_OFFLINE stop-command="+(stopPassed?"pass":"fail")+" exited-before-signal="+exitedBeforeSignal+" child-exited="+exited+" ports-free="+portsFree);
  if(!portsFree||!exited||!stopPassed)fail("offline-not-proved");
 }
 return true;
}
try{
 if(!free())fail("occupied-ci-port");
 const initial=command(exe,[...prefix,...(win?["-Install","-AllowUnsignedVerified","-PluginSha",oldSha,"-CandidateFile",oldArchive]:["--install","--plugin-sha",oldSha,"--candidate-file",oldArchive])],"rc1-setup",750000);
 if(!initial.includes("D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS")||!await waitFree())fail("rc1-setup-proof");
 const owner=path.join(setupRoot,".suliko-owned-v1"),record=()=>fs.readFileSync(regular(owner),"utf8").trim(),oldRecord="SULIKO-IDE-OWN-PROVISION-v1 "+oldSha;
 if(record()!==oldRecord||!preserved())fail("rc1-owner");
 const pkg=path.join(setupRoot,"cli","node_modules","bb-app"),m=JSON.parse(fs.readFileSync(regular(path.join(pkg,"package.json")),"utf8"));
 if(m.name!=="bb-app"||m.version!=="0.49.0")fail("cli-identity");
 const bin=n=>{const f=path.resolve(pkg,m.bin[n]);if(!f.startsWith(pkg+path.sep))fail("cli-path");return regular(f);};
 bb=bin("bb");app=bin("bb-app");
 stage="rc1-live";await activate("0.1.0-rc.1",false);
 console.log("D258_RC1_LIVE=PASS");
 let verifiedVersion=null,injectFailure=false;
 const live={proveOffline:offline,install:async(_,plan)=>{await activate(plan.newVersion,true);verifiedVersion=plan.newVersion;return true;},
  verify:async plan=>!injectFailure&&verifiedVersion===plan.newVersion&&preserved()&&await offline(),
  restore:async(_,plan)=>{await activate(plan.oldVersion,true);verifiedVersion=plan.oldVersion;return true;},
  verifyRestored:async plan=>verifiedVersion===plan.oldVersion&&preserved()&&await offline()};
 const options={setupRoot,archive:newArchive,requestedSha:newSha,reviewedSha:newSha,live};
 stage="bad-digest";
 let rejected=false;try{await upgradeOwnedCandidate({...options,requestedSha:"not-a-digest"});}catch{rejected=true;}
 if(!rejected||record()!==oldRecord||!preserved())fail("bad-sha-mutated");
 await activate("0.1.0-rc.1",false);console.log("D258_BAD_DIGEST_OLD_LIVE=PASS");
 stage="forced-post-install-rollback";injectFailure=true;rejected=false;
 try{await upgradeOwnedCandidate(options);}catch(err){rejected=err.message==="D258_UPGRADE_FAILED_ROLLBACK_VERIFIED";}
 if(!rejected||record()!==oldRecord||!preserved()||fs.existsSync(path.join(setupRoot,".d258-transaction")))fail("rollback-not-verified");
 await activate("0.1.0-rc.1",false);console.log("D258_ACTUAL_ROLLBACK_OLD_LIVE=PASS");
 stage="upgrade";injectFailure=false;
 if(await upgradeOwnedCandidate(options)!=="D258_UPGRADE_VERIFIED"||record()!=="SULIKO-IDE-OWN-PROVISION-v1 "+newSha||!preserved())fail("upgrade-not-verified");
 await activate("0.1.0-rc.2-ci",false);console.log("D258_RC2_RESTART_LIVE=PASS");
 stage="uninstall";
 command(exe,[...prefix,win?"-Uninstall":"--uninstall"],"d202-owned-uninstall",180000);
 const official=win?path.join(local,"SulikoIDE","InstalledBB","bb.exe"):mac?path.join(home,"Applications","bb.app","Contents","MacOS","bb"):path.join(sub,"bb-0.49.0-x86_64.AppImage");
 if(fs.existsSync(setupRoot)||fs.existsSync(official)||!preserved()||!await offline())fail("uninstall-preservation");
 console.log("D258_ACTUAL_OWNED_UPGRADE_ROLLBACK_UNINSTALL_USERDATA=PASS");
}catch(err){console.error("D258_STAGE="+stage+" D258_CAUSE="+(err?.category||"transaction-or-assertion"));process.exitCode=1;}
