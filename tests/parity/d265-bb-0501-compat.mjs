// D265 CI-only: exact official 0.50.1 assets, separate compatibility probe.
// Never modifies 0.49.0, plugin engine declarations, upstream, or owner machines.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {_electron,expect} from "@playwright/test";
import {FORBIDDEN_IDS,inspectStrictNativePluginState} from "../../scripts/d163-strict-native-plugin-state.mjs";
import {verifyNativeLoopback} from "../../scripts/d164-native-listener-guard.mjs";
const e=process.env,linux=process.platform==="linux",mac=process.platform==="darwin",win=process.platform==="win32";
assert(e.CI==="true"&&e.GITHUB_ACTIONS==="true"&&e.GITHUB_REPOSITORY==="dol-1/suliko-ide-ci");
assert((linux&&e.RUNNER_OS==="Linux"&&process.arch==="x64")||(mac&&e.RUNNER_OS==="macOS"&&process.arch==="arm64")||(win&&e.RUNNER_OS==="Windows"&&process.arch==="x64"));
assert(process.versions.node==="22.19.0"&&(win||process.getuid()!==0));
assert(path.isAbsolute(e.RUNNER_TEMP)&&path.isAbsolute(e.GITHUB_WORKSPACE)&&/^[0-9a-f]{40}$/.test(e.GITHUB_SHA));
const root=fs.mkdtempSync(path.join(e.RUNNER_TEMP,"d265-")),workspace=e.GITHUB_WORKSPACE;
const home=path.join(root,"home"),data=path.join(root,"data"),prefix=path.join(root,"cli");
for(const d of [home,data,prefix])fs.mkdirSync(d,{mode:0o700});
const local=path.join(home,"LocalAppData"),roaming=path.join(home,"RoamingAppData");
for(const d of [local,roaming])fs.mkdirSync(d,{mode:0o700});
const port=39081,daemonPort=39082;
const env={...e,HOME:home,USERPROFILE:home,LOCALAPPDATA:local,APPDATA:roaming,
 BB_TELEMETRY:"false",BB_DATA_DIR:data,BB_SERVER_BIND_HOST:"127.0.0.1",BB_SERVER_PORT:String(port),BB_HOST_DAEMON_PORT:String(daemonPort),
 BB_DESKTOP_APP_URL:"http://127.0.0.1:"+port,BB_DESKTOP_ATTACH_WITHOUT_PROMPT:"1",
 ...(linux?{APPIMAGE_EXTRACT_AND_RUN:"1"}:{})};
const release={linux:["bb-0.50.1-x86_64.AppImage","7063d187817abaff710afaba039bed78923e464a9006a39231ff04d1764408a8"],
 mac:["bb-0.50.1-arm64.dmg","94388d439f6a1b81b00e5e1819c031f112b5188115cd23fb91f1d3c9da1e4a1f"],
 win:["bb-0.50.1-x64.exe","9165806819498f565956a8b99854adcd2a240b0a200c0b25f3072ab05ef4a075"]};
const [asset,digest]=release[linux?"linux":mac?"mac":"win"],download=path.join(root,asset);
const fail=cat=>{throw Object.assign(new Error("D265"),{category:cat})};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function call(exe,args,category,timeout=120000){
 const r=spawnSync(exe,args,{env,cwd:root,timeout,encoding:"utf8",stdio:["ignore","pipe","pipe"],windowsHide:true,maxBuffer:2_000_000});
 if(r.error||r.status!==0)fail(category);
 return r.stdout;
}
let stage="asset",server=null,app=null,serverBin=null,official=null,mounted=false,completed=false;
const mount=path.join(root,"mount");
try{
 call(win?"curl.exe":"curl",["--fail","--location","--proto","=https","--tlsv1.2","--silent","--show-error","--output",download,
  "https://github.com/get-bb/bb/releases/download/desktop-v0.50.1/"+asset],"asset-download",360000);
 const stat=fs.lstatSync(download);assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0);
 const hash=crypto.createHash("sha256");for await(const chunk of fs.createReadStream(download))hash.update(chunk);
 if(hash.digest("hex")!==digest)fail("official-asset-sha256-mismatch");
 console.log("D265_OFFICIAL_ASSET_SHA256=PASS");
 if(linux){
  fs.chmodSync(download,0o700);official=download;
 }else if(mac){
  fs.mkdirSync(mount,{mode:0o700});
  call("hdiutil",["attach","-readonly","-nobrowse","-quiet","-mountpoint",mount,download],"mac-readonly-mount",120000);mounted=true;
  const source=path.join(mount,"bb.app"),dest=path.join(root,"bb.app");
  assert(fs.lstatSync(source).isDirectory()&&!fs.lstatSync(source).isSymbolicLink());
  call("ditto",[source,dest],"mac-copy",120000);
  call("codesign",["--verify","--deep","--strict",dest],"mac-signature",60000);
  call("spctl",["--assess","--type","execute",dest],"mac-gatekeeper",60000);
  call("hdiutil",["detach","-quiet",mount],"mac-detach",60000);mounted=false;
  official=path.join(dest,"Contents","MacOS","bb");
 }else{
  // CI-only #95 Claude 4356574282: pinned official 0.50.1 NotSigned is
  // an upstream caveat, not signing success. No admin or production change.
  const target=path.join(root,"InstalledBB");
  if(/[\s"]/.test(target))fail("windows-ambiguous-install-path");
  stage="windows-authenticode";
  const signatureScript=path.join(root,"signature.ps1");
  fs.writeFileSync(signatureScript,"$ErrorActionPreference='Stop'; $s=(Get-AuthenticodeSignature -LiteralPath $args[0]).Status.ToString(); Write-Output $s",{flag:"wx",mode:0o600});
  const signature=call("pwsh",["-NoProfile","-NonInteractive","-File",signatureScript,download],"windows-signature-query",60000).trim();
  const knownSignature=new Set(["Valid","UnknownError","NotSigned","HashMismatch","NotTrusted","NotSupportedFileFormat","Incompatible"]);
  console.log("D265_WINDOWS_SIGNATURE="+(knownSignature.has(signature)?signature:"other"));
  if(signature==="NotSigned")console.log("D265_WINDOWS_SIGNATURE_CAVEAT=upstream-unsigned-pinned-test-only");
  else if(signature!=="Valid")fail("windows-signature-not-valid");
  stage="windows-install";
  const ps="$ErrorActionPreference='Stop';"+
   "$p=$env:RUNNER_TEMP;"+
   "$installer=$args[0]; $target=$args[1]; $expected=$args[2];"+
   "if ((Get-FileHash -Algorithm SHA256 -LiteralPath $installer).Hash.ToLowerInvariant() -ne $expected) { throw 'D265 pinned asset mismatch' };"+
   "$sig=(Get-AuthenticodeSignature -LiteralPath $installer).Status.ToString();"+
   "if ($sig -ne 'Valid' -and $sig -ne 'NotSigned') { throw 'D265 unexpected signature' };"+
   "if ($sig -eq 'NotSigned' -and $expected -ne '9165806819498f565956a8b99854adcd2a240b0a200c0b25f3072ab05ef4a075') { throw 'D265 unsigned asset not pinned' };"+
   "if (Test-Path -LiteralPath $target) { throw 'D265 occupied target' };"+
   "$proc=Start-Process -FilePath $installer -ArgumentList @('/S',('/D='+$target)) -Wait -PassThru;"+
   "if ($proc.ExitCode -ne 0) { throw 'D265 installer failed' }";
  // Invoke fixed PowerShell source via a runner-owned file; paths passed as arguments.
  const psFile=path.join(root,"install.ps1");fs.writeFileSync(psFile,ps,{flag:"wx",mode:0o600});
  call("pwsh",["-NoProfile","-NonInteractive","-File",psFile,download,target,digest],"windows-signature-or-install",350000);
  official=path.join(target,"bb.exe");
 }
 const ost=fs.lstatSync(official);if(!ost.isFile()||ost.isSymbolicLink())fail("official-launcher-missing");
 console.log("D265_OFFICIAL_NATIVE_STAGE=PASS");
 stage="published-cli";
 const npmCli=[path.join(path.dirname(process.execPath),"node_modules/npm/bin/npm-cli.js"),
  path.resolve(path.dirname(process.execPath),"../lib/node_modules/npm/bin/npm-cli.js")].find(f=>fs.existsSync(f));
 if(!npmCli)fail("node-npm-cli-missing");
 const npm=(args,t=120000)=>call(process.execPath,[npmCli,...args],"published-npm",t);
 const meta=JSON.parse(npm(["view","bb-app@0.50.1","--json"]));
 if(meta.name!=="bb-app"||meta.version!=="0.50.1"||!/^sha512-[A-Za-z0-9+/]+=*$/.test(meta.dist?.integrity||""))fail("published-version-metadata");
 // Registry integrity is observed, not a pre-reviewed lock. This is disposable
 // compatibility evidence only, never a production install or baseline update.
 npm(["--prefix",prefix,"install","--ignore-scripts","--no-audit","--no-fund","--save-exact","bb-app@0.50.1"],420000);
 const pkg=path.join(prefix,"node_modules","bb-app");
 const m=JSON.parse(fs.readFileSync(path.join(pkg,"package.json"),"utf8"));
 const lock=JSON.parse(fs.readFileSync(path.join(prefix,"package-lock.json"),"utf8"));
 if(m.name!=="bb-app"||m.version!=="0.50.1"||lock.packages?.["node_modules/bb-app"]?.integrity!==meta.dist.integrity)fail("published-integrity-mismatch");
 const bin=n=>{const v=m.bin?.[n];if(typeof v!=="string")fail("missing-cli-bin");
  const f=path.resolve(pkg,v);if(!f.startsWith(pkg+path.sep)||!fs.lstatSync(f).isFile())fail("unsafe-cli-bin");return f;};
 stage="server-start";
 const bb=bin("bb");serverBin=bin("bb-app");
 const runBB=(args,cat="published-cli")=>call(process.execPath,[bb,...args],cat,90000);
 const plugins=()=>JSON.parse(runBB(["plugin","list","--json"])).plugins;
 server=spawn(process.execPath,[serverBin,"start","--data-dir",data,"--server-bind-host","127.0.0.1","--server-port",String(port),
  "--host-daemon-port",String(daemonPort),"--no-in-app-updates"],{env,cwd:root,stdio:"ignore",windowsHide:true});
 let rows=null;
 for(let i=0;i<60;i++){if(server.exitCode!==null)fail("server-exited");try{rows=plugins();if(Array.isArray(rows))break;}catch{}await wait(1000);}
 if(!Array.isArray(rows))fail("server-not-ready");
 // Match D259's bounded read-only stability check before the one-time
 // disable operations; do not retry mutations or accept a running forbidden plugin.
 function stockTrace(list){
  if(!Array.isArray(list))fail("plugin-list-shape");
  return JSON.stringify([...FORBIDDEN_IDS].map(id=>{
   const matches=list.filter(x=>x?.id===id);
   if(matches.length>1)fail("duplicate-stock-plugin");
   if(!matches.length)return [id,"absent"];
   const x=matches[0],status=["disabled","running","needs-configuration","error"].includes(x.status)?x.status:"other";
   return [id,x.enabled===true?"true":x.enabled===false?"false":"other",status];
  }));
 }
 let stable=false,last=stockTrace(rows);
 for(let i=0;i<21;i++){
  await wait(1500);const observed=plugins(),next=stockTrace(observed);rows=observed;
  if(next===last){stable=true;break;}last=next;
 }
 if(!stable)fail("stock-state-not-stable-before-provision");
 for(const id of FORBIDDEN_IDS){const matches=rows.filter(x=>x.id===id);if(matches.length>1)fail("duplicate-stock-plugin");
  if(matches.length===1&&(matches[0].enabled!==false||matches[0].status!=="disabled"))runBB(["plugin","disable",id]);}
 // Test the actual unchanged manifests. Engine rejection is a real incompatibility.
 stage="unchanged-plugin-engine";
 for(const dir of ["suliko-hello","suliko-remote-panel"]){
  const fixture=path.join(workspace,"plugins",dir),manifest=JSON.parse(fs.readFileSync(path.join(fixture,"package.json"),"utf8"));
  if(manifest.engines?.bb!==">=0.49.0 <0.49.1")fail("baseline-engine-changed");
  runBB(["plugin","install",fixture,"--yes"],"own-plugin-install-or-engine-rejected");
 }
 function strict(){
  const rows=plugins(),mock=rows.filter(x=>["suliko-remote-mock","bb-plugin-suliko-remote-mock"].includes(x?.id));
  if(!inspectStrictNativePluginState(rows).safe||mock.length!==1||mock[0].enabled!==true)fail("strict-plugin-state");
 }
 let safe=false,consecutive=0;
 for(let i=0;i<21;i++){
  const observed=plugins();stockTrace(observed);
  const hello=observed.filter(x=>["suliko-hello","bb-plugin-suliko-hello"].includes(x?.id));
  const mock=observed.filter(x=>["suliko-remote-mock","bb-plugin-suliko-remote-mock"].includes(x?.id));
  if(hello.length>1||mock.length>1)fail("duplicate-own-plugin");
  if(inspectStrictNativePluginState(observed).safe&&mock.length===1&&mock[0].enabled===true){if(++consecutive>=2){safe=true;break;}}
  else consecutive=0;
  await wait(1500);
 }
 if(!safe){
  const observed=plugins(),report=inspectStrictNativePluginState(observed),mock=observed.filter(x=>["suliko-remote-mock","bb-plugin-suliko-remote-mock"].includes(x?.id));
  // Only known plugin IDs and classifier-controlled categories; never log raw rows.
  console.log("D265_PLUGIN_DIAG hello-present="+report.helloPresent+" hello-active="+report.helloActive+" mock-count="+mock.length+" mock-enabled="+(mock.length===1&&mock[0].enabled===true));
  for(const offender of report.forbiddenOffenders)console.log("D265_PLUGIN_DIAG "+offender.category);
  fail("strict-plugin-state");
 }
 stage="synthetic-project";
 const project=path.join(home,"d265-synthetic");fs.mkdirSync(project,{mode:0o700});
 fs.writeFileSync(path.join(project,"README.md"),"D265 synthetic test only\n",{flag:"wx"});
 call("git",["-C",project,"init","-b","main"],"synthetic-git");
 call("git",["-C",project,"add","README.md"],"synthetic-git");
 runBB(["project","create","--name","d265-synthetic","--root",project]);
 function loopback(){
  let snapshot;
  if(linux)snapshot=call("ss",["-ltnH"],"listener-query",20000);
  else if(mac)snapshot=call("lsof",["-nP","-iTCP","-sTCP:LISTEN"],"listener-query",20000);
  else snapshot=call("pwsh",["-NoProfile","-NonInteractive","-Command",
   "$p=@(39081,39082);$r=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $p -contains [int]$_.LocalPort } | Select-Object LocalAddress,LocalPort);ConvertTo-Json -InputObject $r -Compress"],"listener-query",20000);
  verifyNativeLoopback(win?"Windows":mac?"macOS":"Linux",snapshot,[port,daemonPort]);
 }
 loopback();
 stage="native-gui-launch";
 app=await _electron.launch({executablePath:official,args:[],env,timeout:60000});
 stage="native-gui-first-window";
 // Pinned upstream plugin-frontend.ts:147-188,887-906 reports
 // compatibility/load/registration failures. Capture only fixed categories
 // for our two known IDs, never arbitrary console text or page errors.
 const seenFrontend=new Set();
 app.context().on("console",message=>{
  if(!["warning","error"].includes(message.type()))return;
  const text=message.text();
  const id=/\[plugin:(?:bb-plugin-)?(suliko-hello|suliko-remote-mock)\]/.exec(text)?.[1];
  if(!id){
   const globalCategory=text.startsWith("plugin runtime load failed:")?"runtime-load-failed":text.startsWith("plugin frontend boot failed:")?"boot-failed":text.startsWith("plugin frontend reconcile failed:")?"reconcile-failed":null;
   if(globalCategory&&!seenFrontend.has(globalCategory)){seenFrontend.add(globalCategory);console.log("D265_FRONTEND_DIAG "+globalCategory);}
   return;
  }
  const category=text.includes("incompatible major")?"sdk-major-incompatible":text.includes("frontend bundle failed to load")?"bundle-load-failed":text.includes("frontend registration failed")?"registration-failed":null;
  if(category&&!seenFrontend.has(id+":"+category)){
   seenFrontend.add(id+":"+category);console.log("D265_FRONTEND_DIAG "+id+" "+category);
  }
 });
 const page=await app.firstWindow();
 // BB 0.50.1 upstream a08e1165: onboarding-model.ts and OnboardingViews.tsx.
 // Setup steps nav contains a disabled "Projects" button until the agent step
 // advances. Complete the genuine no-credentials flow without toggling plugins,
 // connecting devices, writing settings directly or bypassing a QA assertion.
 const setupNav=page.getByRole("navigation",{name:"Setup steps",exact:true});
 const firstProjects=page.getByRole("button",{name:/^Project: /}).first();
 stage="native-gui-setup-or-projects";
 await setupNav.or(firstProjects).first().waitFor({state:"visible",timeout:60000});
 if(await setupNav.isVisible()){
  for(const [key,title,button] of [
   ["agent","Connect a coding agent","Continue"],
   ["projects","Add your projects","Continue"],
   ["plugins","Make bb yours","Continue"],
   ["devices","Use bb away from this computer","Start using bb"]
  ]){
   stage="native-gui-onboarding-"+key;
   await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible({timeout:45000});
   const next=page.getByRole("button",{name:button,exact:true});
   await expect(next).toBeEnabled({timeout:60000});await next.click();
  }
  await expect(setupNav).toBeHidden({timeout:30000});
 }
 // Pinned 0.50.1 ProjectSelector.tsx uses a labelled Project: <name> button
 // and a real command-list project option, not the retired Projects nav button.
 const projectControl=page.getByRole("button",{name:/^Project: /}).first();
 stage="native-gui-project-picker-visible";
 await expect(projectControl).toBeVisible({timeout:60000});
 await expect(projectControl).toBeEnabled({timeout:30000});
 stage="native-gui-project-picker-open";await projectControl.click();
 stage="native-gui-synthetic-project-visible";
 const target=page.getByRole("option",{name:"d265-synthetic",exact:true});
 await expect(target).toBeVisible({timeout:30000});
 stage="native-gui-synthetic-project-click";await target.click();
 stage="native-gui-synthetic-project-selected";
 await expect(page.getByRole("button",{name:"Project: d265-synthetic",exact:true})).toBeVisible({timeout:30000});
 // Upstream plugin-frontend.ts:313-322 requires a running/needs-configuration/degraded
 // plugin with a non-null app.bundle. CLI JSON may omit bundle details; classify
 // absence separately from null, and never print raw plugin metadata or URLs.
 for(const [name,ids] of [["hello",["suliko-hello","bb-plugin-suliko-hello"]],["mock",["suliko-remote-mock","bb-plugin-suliko-remote-mock"]]]){
  const rows=plugins().filter(x=>ids.includes(x?.id)),row=rows.length===1?rows[0]:null;
  const status=["running","needs-configuration","degraded","disabled","starting","error","incompatible","missing"].includes(row?.status)?row.status:"unknown";
  const bundle=row?.app?.bundle,shape=bundle===null?"null":bundle&&typeof bundle==="object"?"object":"not-reported";
  const compatible=bundle?.compatible===true?"true":bundle?.compatible===false?"false":"unknown";
  console.log("D265_CANDIDATE_DIAG "+name+" count="+rows.length+" status="+status+" bundle="+shape+" compatible="+compatible);
 }
 for(const [pattern,label] of [[/suliko hello/i,"Suliko Hello panel"],[/suliko remote/i,"Suliko Remote panel"]]){
  stage=label==="Suliko Hello panel"?"native-gui-hello-entry":"native-gui-mock-entry";
  // Upstream 0.50.1 navigation provider may place registered nav panels in
  // its real More menu (Rail.tsx / TopList.tsx / ItemMenus.tsx at a08e1165).
  // Require the actual user-facing entry, never directly navigate to a panel.
  const entry=page.getByRole("link",{name:pattern}).or(page.getByRole("button",{name:pattern})).first();
  if(await entry.waitFor({state:"visible",timeout:15000}).then(()=>true,()=>false)){
   await entry.click();
  }else{
   const more=page.getByRole("button",{name:/^More(?:,.*)?$/}).filter({visible:true});
   stage=label==="Suliko Hello panel"?"native-gui-hello-more":"native-gui-mock-more";
   await expect(more).toHaveCount(1,{timeout:15000});
   await more.click();
   const menu=page.getByTestId("sidebar-navigation-more-menu").or(page.getByTestId("nav-rail-more-menu")).filter({visible:true});
   await expect(menu).toHaveCount(1,{timeout:15000});
   const hidden=menu.getByRole("menuitem",{name:pattern});
   stage=label==="Suliko Hello panel"?"native-gui-hello-menu-entry":"native-gui-mock-menu-entry";
   // Distinguish an absent/renamed entry from an invisible or disabled one.
   // Report only counts and matches for the two known plugin names.
   console.log("D265_MENU_DIAG items="+await menu.getByRole("menuitem").count()+" hello-menu="+await menu.getByRole("menuitem",{name:/suliko hello/i}).count()+" mock-menu="+await menu.getByRole("menuitem",{name:/suliko remote/i}).count());
   await expect(hidden).toBeVisible({timeout:15000});await expect(hidden).toBeEnabled();await hidden.click();
  }
  stage=label==="Suliko Hello panel"?"native-gui-hello-panel":"native-gui-mock-panel";
  await expect(page.getByLabel(label)).toBeVisible({timeout:20000});
 }
 stage="post-gui-strict-state";strict();loopback();completed=true;
 console.log("D265_NATIVE_COMPAT_QA_SMOKE=PASS; no version bump or release.");
}catch(error){
 console.error("D265_STAGE="+stage); console.error("D265_FAIL_CLOSED="+(error?.category||"assertion-or-native-smoke"));process.exitCode=1;
}finally{
 if(app)await app.close();
 if(server&&serverBin){
  try{call(process.execPath,[serverBin,"stop","--data-dir",data],"server-stop",20000);}catch{process.exitCode=1;}
  for(let i=0;i<20&&server.exitCode===null;i++)await wait(500);
  if(server.exitCode===null){server.kill();process.exitCode=1;}
 }
 if(mounted)try{call("hdiutil",["detach","-quiet",mount],"mac-detach",60000);}catch{process.exitCode=1;}
 // No execution of new unsigned/unknown uninstaller. Runner-owned files expire with runner.
 if(!completed)process.exitCode=1;
}
