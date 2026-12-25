// D256 exact-head fan-in: native E1, teardown and SDK evidence share one source head.
// D159/D161: native Windows/macOS/Linux *public CI only* official installed GUI + real
// published bb-app CLI in the SAME synthetic BB_DATA_DIR. Not user setup/release.
import fs from "node:fs";
import path from "node:path";
import {spawn,spawnSync} from "node:child_process";
import {FORBIDDEN_IDS, inspectStrictNativePluginState} from "./d163-strict-native-plugin-state.mjs";
import {verifyNativeLoopback} from "./d164-native-listener-guard.mjs";
import {waitStartupSettled} from "./d291-stock-startup-settled.mjs";
const e=process.env, root=e.RUNNER_TEMP, workspace=e.GITHUB_WORKSPACE;
const platform=process.platform, isWin=platform==="win32", isMac=platform==="darwin", isLinux=platform==="linux";
const fail=(category)=>{throw Object.assign(new Error("D159"),{category})};
if(e.CI!=="true"||e.GITHUB_ACTIONS!=="true"||
   e.GITHUB_REPOSITORY!=="dol-1/suliko-ide-ci"||
   !((isWin&&e.RUNNER_OS==="Windows")||(isMac&&e.RUNNER_OS==="macOS")||(isLinux&&e.RUNNER_OS==="Linux"&&process.arch==="x64"))||
   !root||!path.isAbsolute(root)||!workspace||!path.isAbsolute(workspace)||
   process.versions.node!=="22.19.0"||
   ((isMac||isLinux) && typeof process.getuid==="function"&&process.getuid()===0))
  fail("not-approved-disposable-native-runner");
const began=Date.now(),port=isWin?38895:isMac?38914:38906,daemonPort=isWin?38896:isMac?38915:38907;
const home=path.join(root,"d159-native-owned-home");
const prefix=path.join(root,"d159-published-cli");
const data=path.join(home,"bb-disposable");
const local=path.join(home,"LocalAppData"), roaming=path.join(home,"RoamingAppData");
const fixture=path.join(workspace,"plugins","suliko-hello");
const env={...e,HOME:home,USERPROFILE:home,LOCALAPPDATA:local,APPDATA:roaming,
  BB_DATA_DIR:data,BB_TELEMETRY:"false",BB_SERVER_BIND_HOST:"127.0.0.1",
  BB_SERVER_PORT:String(port),BB_HOST_DAEMON_PORT:String(daemonPort),
  ...(isLinux?{APPIMAGE_EXTRACT_AND_RUN:"1"}:{})};
let app="",bb="",official="",server=null,installed=false;
function execute(executable,args,category,timeout=180000,cwd=workspace){
 const out=spawnSync(executable,args,{env,cwd,encoding:"utf8",timeout,
   windowsHide:true,maxBuffer:2_000_000,stdio:["ignore","pipe","pipe"]});
 if(out.error||out.status!==0){
  if(category==="owned-win-uninstall"){
   const text=String(out.stdout||"")+"\n"+String(out.stderr||"");
   const categories=[["owned-provision-cleanup",/D165 owned provision cleanup failed|D165_SAFE_PROVISION_CAUSE/],["uninstaller-sha-refused",/D202 refused changed uninstaller/],["nsis-exit-or-app-remains",/User-only NSIS uninstall did not finish cleanly/],["ownership-marker",/Invalid installed-app|Unrecognized ownership marker|Refusing invalid installed-app/],["locked-or-permission",/access.*denied|being used by another process|EPERM|EBUSY|EACCES/i]];
   console.error("D159_SAFE_UNINSTALL_REASON="+(categories.find(([,p])=>p.test(text))?.[0]||"unclassified"));
  }
  fail(category);
 }
 return out.stdout;
}
function npm(args,timeout=150000){
 const nodeDir=path.dirname(process.execPath);
 const options=[
  path.join(nodeDir,"node_modules","npm","bin","npm-cli.js"),
  path.resolve(nodeDir,"..","lib","node_modules","npm","bin","npm-cli.js"),
 ];
 const npmCli=options.find(candidate=>{
  try{return fs.lstatSync(candidate).isFile()}catch{return false}
 });
 if(!npmCli)fail("pinned-node-npm-cli");
 return execute(process.execPath,[npmCli,...args],"published-npm",timeout,root);
}
function invokeBB(args,timeout=45000){
 return execute(process.execPath,[bb,...args],"published-bb-cli",timeout);
}
function getPlugins(){
 const json=JSON.parse(invokeBB(["plugin","list","--json"]));
 if(!Array.isArray(json.plugins))fail("invalid-live-plugins");
 return json.plugins;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function pathOccupiedNoFollow(target){
 try{fs.lstatSync(target);return true}
 catch(error){if(error?.code==="ENOENT")return false;throw error}
}
// D256: prove actual child exit and both owned loopback ports released
// before invoking the existing SHA-bound user uninstall. No broad process kills.
async function stopOwnedRuntime(){
 const alive=()=>server&&server.exitCode===null&&server.signalCode===null;
 if(alive()&&app){
  try{execute(process.execPath,[app,"stop","--data-dir",data],"owned-bb-stop",20000)}catch{}
 }
 if(alive())server.kill();
 for(let i=0;i<30&&alive();i++)await wait(500);
 if(alive())fail("owned-server-not-exited");
 const ports=[port,daemonPort];
 function clear(){
  if(isWin){
   const code="$p=@("+ports.join(",")+");$r=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $p -contains [int]$_.LocalPort } | Select-Object LocalAddress,LocalPort);ConvertTo-Json -InputObject $r -Compress";
   const raw=execute("pwsh",["-NoProfile","-NonInteractive","-Command",code],"owned-listener-query",20000);
   const rows=JSON.parse(raw);return Array.isArray(rows)&&rows.length===0;
  }
  const proc=spawnSync(isMac?"lsof":"ss",isMac?["-nP","-iTCP","-sTCP:LISTEN"]:["-ltnH"],{env,encoding:"utf8",timeout:20000,stdio:["ignore","pipe","pipe"]});
  if(proc.error||!(proc.status===0||(isMac&&proc.status===1&&!proc.stderr?.trim()))||typeof proc.stdout!=="string")fail("owned-listener-query");
  return !proc.stdout.split(/\r?\n/).some(line=>{
   const m=isMac?/\bTCP\s+\S+:(\d+)\s+\(LISTEN\)/.exec(line):line.trim().startsWith("LISTEN ")?/:(\d+)$/.exec(line.trim().split(/\s+/)[3]||""):null;
   return m&&ports.includes(Number(m[1]));
  });
 }
 for(let i=0;i<30;i++){if(clear())return;await wait(500);}
 fail("owned-listeners-remain");
}
async function cleanup(){
 await stopOwnedRuntime();
 if(installed){
  try{
   if(isWin)execute("pwsh",["-NoProfile","-NonInteractive","-File",
     path.join(workspace,"scripts","suliko-setup.ps1"),"-Uninstall"],"owned-win-uninstall",90000);
   else execute("bash",[path.join(workspace,"scripts","suliko-setup.sh"),
     "--uninstall"],"owned-nonwindows-uninstall",90000);
   if(fs.existsSync(official))fail("owned-app-remains-after-uninstall");
   if(isLinux){
    const launcher=path.join(home,".local","bin","suliko-bb-desktop");
    if(pathOccupiedNoFollow(launcher)||pathOccupiedNoFollow(path.join(home,".cache","suliko-ide","bb-0.49.0-x86_64.AppImage")))
     fail("owned-linux-stage-remains-after-uninstall");
   }
  }catch(error){throw error;}
 }
 // Both directories were created exclusively under RUNNER_TEMP by this script.
 for(const dir of [prefix,home]){
  if(path.dirname(dir)!==root)fail("unexpected-owned-test-directory");
  fs.rmSync(dir,{recursive:true,force:true});
 }
}
let passed=false,category="unexpected";
try{
 // Refuse adopted fixtures. mkdir() creates only fresh roots, never overwrites.
 fs.mkdirSync(home,{mode:0o700});
 fs.mkdirSync(prefix,{mode:0o700});
 fs.mkdirSync(local,{mode:0o700});
 fs.mkdirSync(roaming,{mode:0o700});
 fs.mkdirSync(data,{mode:0o700});
 const f=JSON.parse(fs.readFileSync(path.join(fixture,"package.json"),"utf8"));
 const {testedRange}=await import("./d113-tested-bb.mjs");
 if(f.name!=="bb-plugin-suliko-hello"||
    f.engines?.bb!==testedRange()||
    f.devDependencies?.["@get-bb/plugin-sdk"]!=="0.6.132")
   fail("unreviewed-own-plugin");
 // Real user-facing GUI setup executes once under synthetic host; not a source-built GUI.
 if(isWin){
  execute("pwsh",["-NoProfile","-NonInteractive","-File",
    path.join(workspace,"scripts","suliko-setup.ps1"),
    "-Install","-AllowUnsignedVerified"],"official-windows-user-setup",350000);
  official=path.join(local,"SulikoIDE","InstalledBB","bb.exe");
 }else if(isMac){
  execute("bash",[path.join(workspace,"scripts","suliko-setup.sh"),
    "--install"],"official-macos-user-setup",350000);
  official=path.join(home,"Applications","bb.app","Contents","MacOS","bb");
 }else{
  if(!fs.existsSync("/usr/bin/xvfb-run"))fail("linux-native-xvfb-missing");
  execute("bash",[path.join(workspace,"scripts","suliko-setup.sh"),
    "--install"],"official-linux-user-setup",350000);
  official=path.join(home,".local","share","suliko-ide","bb-x86_64.AppImage");
 }
 installed=true;
 // Assert the expected official launcher after setup, do not follow symlink.
 const appStat=fs.lstatSync(official);
 if(!appStat.isFile()||appStat.isSymbolicLink())fail("invalid-official-launcher");
 if(isLinux){
  const launcher=path.join(home,".local","bin","suliko-bb-desktop");
  // Opened once, never through a link: type check and read use the same descriptor.
  let launcherText=null;
  try{
   const fd=fs.openSync(launcher,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
   try{if(fs.fstatSync(fd).isFile())launcherText=fs.readFileSync(fd,"utf8")}finally{fs.closeSync(fd)}
  }catch{}
  const expectedLauncher=[
    "#!/usr/bin/env bash",
    "export BB_TELEMETRY=false",
    "export BB_SERVER_BIND_HOST=127.0.0.1",
    "unset BB_SERVER_URL",
    "setup=\"$HOME/.local/share/suliko-ide/UserSetup\"",
    "if [[ -e \"$setup\" || -L \"$setup\" ]]; then",
    "  [[ ! -f \"$setup/launch-suliko.sh\" ]] || exec bash \"$setup/launch-suliko.sh\" \"$@\"",
    "  printf '%s\\n' \"BB was not started: Suliko's setup is not finished. If it is still running, wait until it ends. Otherwise move this folder to the Trash: ~/.local/share/suliko-ide/UserSetup; then run the Suliko uninstall command, and run the same install command again. Your BB data (UserData) is kept.\" \\",
    "    'BB არ გაშვებულა: Suliko-ს დაყენება ბოლომდე არ დასრულებულა. თუ ის ჯერ კიდევ მიმდინარეობს, დაიცადეთ დასრულებამდე. თუ არა, გადაიტანეთ ეს საქაღალდე სანაგვეში: ~/.local/share/suliko-ide/UserSetup; შემდეგ გაუშვით Suliko-ს დეინსტალაციის ბრძანება და ხელახლა გაუშვით დაყენების იგივე ბრძანება. თქვენი BB მონაცემები (UserData) შენარჩუნდება.' >&2",
    "  exit 1",
    "fi",
    "exec \"$HOME/.local/share/suliko-ide/bb-x86_64.AppImage\" \"$@\"",
  ].join("\n")+"\n";
  if(launcherText!==expectedLauncher)
   fail("invalid-owned-linux-launcher");
  const digest=execute("sha256sum",[official],"official-linux-checksum",30000).trim().split(/\s+/)[0];
  if(digest!=="8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770")
   fail("official-linux-sha256-mismatch");
 }
 // Stock *published npm*, version-pinned: registry metadata is NOT publisher identity.
 const metadata=JSON.parse(npm(["view","bb-app@0.49.0","--json"],90000));
 if(metadata.name!=="bb-app"||metadata.version!=="0.49.0"||
    !/^sha512-[A-Za-z0-9+/]+=*$/.test(metadata.dist?.integrity||""))
   fail("unreviewed-registry-metadata");
 npm(["--prefix",prefix,"install","--no-audit","--no-fund",
      "--save-exact","bb-app@0.49.0"],7*60000);
 const pkg=path.join(prefix,"node_modules","bb-app");
 const manifest=JSON.parse(fs.readFileSync(path.join(pkg,"package.json"),"utf8"));
 if(manifest.name!=="bb-app"||manifest.version!=="0.49.0")fail("unreviewed-package");
 function packageBin(relative){
  if(typeof relative!=="string")fail("published-bin-missing");
  const resolved=path.resolve(pkg,relative);
  if(!resolved.startsWith(pkg+path.sep))fail("published-bin-escaped-package");
  return resolved;
 }
 bb=packageBin(manifest.bin?.bb);
 app=packageBin(manifest.bin?.["bb-app"]);
 server=spawn(process.execPath,[app,"start","--data-dir",data,
  "--server-bind-host","127.0.0.1","--server-port",String(port),
  "--host-daemon-port",String(daemonPort),"--no-in-app-updates"],
  {env,cwd:root,stdio:"ignore",windowsHide:true});
 let plugins=null;
 for(let i=0;i<60;i++){
  if(server.exitCode!==null)fail("published-server-exited");
  try{plugins=getPlugins();break}catch{}
  await wait(1500);
 }
 if(!plugins)fail("published-server-readiness");
 // D297: BB overwrites a disable issued during its startup load pass; wait it out first.
 ({plugins}=await waitStartupSettled({read:getPlugins,
  alive:()=>server.exitCode===null&&server.signalCode===null}));
 const forbidden=FORBIDDEN_IDS;
 for(const id of forbidden){
  const rows=plugins.filter(x=>x.id===id);
  if(rows.length>1)fail("duplicate-stock-plugin");
  if(rows.length===1&&(rows[0].enabled!==false||rows[0].status!=="disabled"))
   invokeBB(["plugin","disable",id]);
 }
 invokeBB(["plugin","install",fixture,"--yes"],90000);
 // D160: scoped race recovery against actual published BB state. A disabled
 // flag alone does NOT satisfy SEC02: require both fields and own Hello active.
 // Reissue a reviewed fixed-ID disable if lifecycle startup rewrites status.
 // Print only a fixed public ID/category, never raw plugin JSON or paths.
 let strict=false,lastCategory="not-yet-observed";
 for(let i=0;i<16;i++){
  plugins=getPlugins();
  // D163: the same pure fail-closed parser is tested with explicit negative
  // fixtures before any official native installation. This NEVER accepts an
  // enabled=false stock plugin unless its real live status is also disabled.
  const state=inspectStrictNativePluginState(plugins);
  if(state.lastCategory!=="not-yet-observed")lastCategory=state.lastCategory;
  for(const offender of state.forbiddenOffenders){
   // Fixed reviewed ID only; never pass discovered names or raw JSON into CLI.
   if(i>=2&&i%3===2)invokeBB(["plugin","disable",offender.id]);
  }
  if(!state.helloActive && state.helloPresent && i>=2&&i%3===2)
   invokeBB(["plugin","enable","suliko-hello"]);
  if(state.safe){strict=true;break}
  await wait(1000);
 }
 if(!strict){
  console.error("D160_STRICT_LIVE_STATE_REJECTED category="+lastCategory);
  fail("strict-live-sec02-hello-not-confirmed");
 }
 // D164: inspect only LOCAL native socket metadata of the exact disposable
 // published BB host; do not trust requested bind flags as listener proof.
 // No remote interface probing, no raw listener/IP/process logs, no BB edits.
 function listenerSnapshot(){
  if(isLinux)return execute("ss",["-ltnH"],"native-listener-query",20000);
  if(isMac)return execute("lsof",["-nP","-iTCP","-sTCP:LISTEN"],
    "native-listener-query",20000);
  const probe="$ports=@("+port+","+daemonPort+");"+
    "$rows=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | "+
    "Where-Object { $ports -contains [int]$_.LocalPort } | "+
    "Select-Object LocalAddress,LocalPort);"+
    "ConvertTo-Json -InputObject $rows -Compress";
  return execute("pwsh",["-NoProfile","-NonInteractive","-Command",probe],
    "native-listener-query",20000);
 }
 let actualLoopback=false,lastListenerCategory="listener-not-observed";
 for(let attempt=0;attempt<12;attempt++){
  const snapshot=listenerSnapshot();
  try{
   verifyNativeLoopback(isWin?"Windows":isMac?"macOS":"Linux",
     snapshot,[port,daemonPort]);
   actualLoopback=true;break;
  }catch(error){
   lastListenerCategory=error?.category||"listener-contract";
   if(lastListenerCategory==="listener-exposed-nonloopback")fail(lastListenerCategory);
  }
  await wait(1000);
 }
 if(!actualLoopback)fail(lastListenerCategory);
 // Real synthetic project enrolled via published CLI, both native GUI tests rely on it.
 const name=isWin?"d129-win-synthetic":isMac?"d135-macos-synthetic":"d134-linux-synthetic";
 const project=path.join(home,name);
 fs.mkdirSync(project,{mode:0o700});
 fs.writeFileSync(path.join(project,"README.md"),"D159 synthetic disposable project only\n",{flag:"wx",mode:0o600});
 execute("git",["-C",project,"init","-b","main"],"git-init");
 execute("git",["-C",project,"add","README.md"],"git-add");
 invokeBB(["project","create","--name",name,"--root",project]);
 if(isWin){
  env.D129_OFFICIAL_EXE=official;
  env.D129_BB_WEB_URL="http://127.0.0.1:38895/";
 }else if(isMac){
  env.D135_OFFICIAL_EXE=official;
  env.D135_BB_WEB_URL="http://127.0.0.1:38914/";
 }else{
  env.D134_OFFICIAL_APPIMAGE=official;
  env.D134_BB_WEB_URL="http://127.0.0.1:38906/";
 }
 const guiTest=isWin?"d129-windows-installed-desktop.mjs":isMac?
  "d135-macos-official-installed-hello.mjs":"d134-linux-installed-appimage.mjs";
 const result=isLinux?
  execute("xvfb-run",["-a",process.execPath,path.join(workspace,"tests","parity",guiTest)],
    "genuine-installed-electron-hello",180000):
  execute(process.execPath,[path.join(workspace,"tests","parity",guiTest)],
    "genuine-installed-electron-hello",180000);
 if(!result.includes("PASS"))fail("actual-gui-not-verified");
 const elapsed=Math.ceil((Date.now()-began)/1000);
 if(elapsed>=900)fail("exceeded-15-minutes");
 console.log("D159_INSTALLED_NATIVE_GUI_PUBLISHED_CLI_SEC02_HELLO=PASS");
 console.log("D159_NATIVE_OS="+(isWin?"windows-2025":isMac?"macos-15":"ubuntu-24.04"));
 if(isLinux)console.log("D161_LINUX_OFFICIAL_INSTALLED_GUI_PUBLISHED_CLI_STRICT=PASS");
 console.log("D159_ACTIVE_SAME_SYNTHETIC_BB_DATA_DIR=PASS");
 console.log("D159_SETUP_ELAPSED_SECONDS="+elapsed);
 if(e.GITHUB_STEP_SUMMARY)
  fs.appendFileSync(e.GITHUB_STEP_SUMMARY,
   "D159 real official user-installed native GUI + independently published stock CLI live same synthetic data: SUCCESS in "+elapsed+"s. CI-only, still two provisioning commands, no approved RC or beta.\n");
 passed=true;
}catch(err){
 category=err?.category||"runtime";
 console.error("D159_FAIL_CLOSED category="+category);
 process.exitCode=1;
}finally{
 try{await cleanup()}catch(error){
  const allowed=new Set(["owned-server-not-exited","owned-listener-query","owned-listeners-remain","owned-win-uninstall","owned-nonwindows-uninstall","owned-app-remains-after-uninstall","owned-linux-stage-remains-after-uninstall","unexpected-owned-test-directory"]);
  const code=new Set(["EBUSY","EPERM","EACCES","ENOTEMPTY"]).has(error?.code)?error.code:"other";
  console.error("D159_CLEANUP_FAILED category="+(allowed.has(error?.category)?error.category:"other")+" errno="+code);
  process.exitCode=1;
 }
}
if(!passed)process.exitCode=1;
