// D273 native synthetic refusal fixtures: no actual installer or network.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import crypto from "node:crypto";
const e=process.env,win=process.platform==="win32",mac=process.platform==="darwin";
assert(e.GITHUB_ACTIONS==="true"&&e.GITHUB_REPOSITORY==="dol-1/suliko-ide-ci");
assert(path.isAbsolute(e.RUNNER_TEMP)&&path.isAbsolute(e.GITHUB_WORKSPACE));
// F-07: without this switch the official-app cases would vanish and the job stay green.
assert(e.GITHUB_JOB!=="macos-official-identity"||(mac&&e.D292_OFFICIAL==="1"),"macos-official-identity must run the official-app cases");
const root=fs.mkdtempSync(path.join(e.RUNNER_TEMP,"d273-"));
const put=(f,bytes)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes,{flag:"wx"});};
function snapshot(dir,base=dir){
 return fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0).flatMap(entry=>{
  const f=path.join(dir,entry.name),rel=path.relative(base,f);
  if(entry.isDirectory())return [[rel,"dir"],...snapshot(f,base)];
  // Only the genuine signed app bundle contains framework symlinks.
  // The Windows cache fixture puts a dangling link in place of the installer.
  if(entry.isSymbolicLink()&&(rel.includes("bb.app"+path.sep)||rel.endsWith(path.join("Cache","bb-0.49.0-x64.exe"))))return [[rel,"link "+fs.readlinkSync(f)]];
  assert(entry.isFile(),"unexpected nonregular fixture entry");
  const fd=fs.openSync(f,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
  try{
   assert(fs.fstatSync(fd).isFile(),"unexpected nonregular open fixture");
   return [[rel,crypto.createHash("sha256").update(fs.readFileSync(fd)).digest("hex")]];
  }finally{fs.closeSync(fd);}
 });
}
// D292/G-04: a complete, genuinely OWNED plugin setup, which the real cleanup
// would delete. An unowned sentinel would survive even a wrong order.
const setupNames=["cli/node_modules/owned.txt","candidate/suliko-hello/owned.txt",win?"launch-suliko.ps1":"launch-suliko.sh",".suliko-owned-v1"];
// The default launcher text is the pre-D298 one, which uninstall must keep
// accepting; current=true gives the text provisioning writes now.
function putOwnedSetup(sub,home,local,current=false){
 const data=path.join(sub,"UserData"),setup=path.join(sub,"UserSetup");
 const gui=win?path.join(local,"SulikoIDE","InstalledBB","bb.exe"):
  mac?path.join(home,"Applications","bb.app","Contents","MacOS","bb"):path.join(sub,current?"bb-x86_64.AppImage":"bb-0.49.0-x86_64.AppImage");
 const text=win?"$ErrorActionPreference='Stop'\n$env:BB_DATA_DIR='"+data+"'\n"+(current?"$env:BB_TELEMETRY='false'\n$env:BB_SERVER_BIND_HOST='127.0.0.1'\n$env:BB_SERVER_URL=$null\n":"")+"& '"+gui+"'\nexit $LASTEXITCODE\n":
  "#!/usr/bin/env bash\nset -euo pipefail\nexport BB_DATA_DIR='"+data+"'\n"+(current?"export BB_TELEMETRY=false\nexport BB_SERVER_BIND_HOST=127.0.0.1\nunset BB_SERVER_URL\n":"")+"exec '"+gui+"' \"$@\"\n";
 const bytes=["owned cli","owned candidate",text,"SULIKO-IDE-OWN-PROVISION-v1 "+"a".repeat(64)+"\n"];
 setupNames.forEach((name,i)=>put(path.join(setup,...name.split("/")),bytes[i]));
 // D299: these stand-in names are what this setup made.
 put(path.join(setup,".suliko-inventory-v1.json"),JSON.stringify(["cli/node_modules","cli/node_modules/owned.txt","candidate/suliko-hello","candidate/suliko-hello/owned.txt"]));
}
for(const scenario of (win?["marker","payload","marker-directory"]:["marker","payload","native-marker","native-payload"])){
 const home=path.join(root,scenario),local=path.join(home,"Local"),roam=path.join(home,"Roaming");
 fs.mkdirSync(local,{recursive:true});fs.mkdirSync(roam);
 const sub=win?path.join(local,"SulikoIDE"):path.join(home,".local","share","suliko-ide");
 put(path.join(sub,"UserData","sentinel"),"user-data");
 putOwnedSetup(sub,home,local);
 put(path.join(home,"foreign-bb","sentinel"),"foreign bb preserved");
 if(win){
  const target=path.join(sub,"InstalledBB"),asset="bb-0.49.0-x64.exe",sha="201b38136c30f37d17ee5fea88c7a91dde64e00ca4e583dfd5b3650e65c6aa2f";
  put(path.join(target,"bb.exe"),"synthetic not executable");
  put(path.join(target,"Uninstall bb.exe"),"synthetic not executable");
  const marker=path.join(sub,".suliko-installed-bb-0.49.0-x64.sha256");
  if(scenario==="marker-directory")fs.mkdirSync(marker);else put(marker,scenario==="marker"?"invalid marker":"SULIKO-IDE-USER-NSIS-v2 "+asset+" "+sha+" uninstaller-sha256="+"0".repeat(64));
 }else{
  const asset=mac?"bb-0.49.0-arm64.dmg":"bb-0.49.0-x86_64.AppImage";
  const sha=mac?"5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17":"8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770";
  if(scenario.startsWith("native-")){
   if(mac){
    const app=path.join(home,"Applications","bb.app","Contents","MacOS","bb");
    put(app,"synthetic unsigned payload");fs.chmodSync(app,0o700);
    put(path.join(home,"Applications",".suliko-owned-bb-0.49.0-arm64.sha256"),scenario==="native-marker"?"invalid marker":"SULIKO-IDE-MAC-USER-APP-v1 "+asset+" "+sha);
   }else{
    put(path.join(sub,asset),"synthetic changed stage bytes");
    put(path.join(sub,".suliko-owned-stage-"+asset+".sha256"),scenario==="native-marker"?"invalid marker":"SULIKO-IDE-STAGE-v1 "+asset+" "+sha);
   }
  }else{
   const cache=path.join(home,".cache","suliko-ide");
   put(path.join(cache,asset),"synthetic changed bytes");
   put(path.join(cache,".suliko-managed-"+asset+".sha256"),scenario==="marker"?"invalid marker":"SULIKO-IDE-VERIFIED-v1 "+asset+" "+sha);
  }
 }
 // PowerShell 7 creates its own StartupProfileData-NonInteractive under
 // USERPROFILE/AppData/Local even with -NoProfile. Keep that runtime-only
 // profile outside the measured fixture; LOCALAPPDATA and APPDATA remain
 // inside it, as do all Suliko, foreign BB and UserData sentinels.
 const profile=win?path.join(root,"pwsh-profile-"+scenario):home;
 // G-05: the profile is not snapshotted, so it carries its own sentinels.
 const sentinels=win?[".bb","foreign-bb"].map(x=>path.join(profile,x,"sentinel")):[];
 if(win){fs.mkdirSync(profile);for(const f of sentinels)put(f,"profile data preserved");}
 const before=snapshot(home);
 const cmd=win?"pwsh":"bash",args=win?["-NoProfile","-NonInteractive","-File",path.join(e.GITHUB_WORKSPACE,"scripts/suliko-setup.ps1"),"-Uninstall"]:[path.join(e.GITHUB_WORKSPACE,"scripts/suliko-setup.sh"),"--uninstall"];
 const r=spawnSync(cmd,args,{env:{...e,HOME:home,USERPROFILE:profile,LOCALAPPDATA:local,APPDATA:roam},encoding:"utf8",timeout:60000,windowsHide:true});
 assert(!r.error&&r.signal===null&&typeof r.status==="number"&&r.status!==0);
 const output=r.stdout+"\n"+r.stderr;
 const en=output.includes("D273 uninstall refused:"),ka=output.includes("D273 დეინსტალაციაზე უარი:");
 console.log("D273_MESSAGE_DIAG "+scenario+" en="+en+" ka="+ka+" path-refusal="+output.includes("Refusing linked/non-directory Suliko installation path")+" d202-refusal="+output.includes("D202 refused changed uninstaller executable")+" marker-refusal="+output.includes("ownership marker")+" unsupported-path="+output.includes("NSIS target path has unsupported whitespace/quote"));
 assert(en&&ka,"fixed bilingual refusal missing");
 assert.deepEqual(snapshot(home),before,"refusal changed files");
 for(const f of sentinels)assert.equal(fs.readFileSync(f,"utf8"),"profile data preserved","refusal changed the user profile");
 console.log("D273_NATIVE_"+scenario.toUpperCase()+"_REFUSAL_NO_FILE_CHANGE=PASS");
}
if(win){
 // F-02/F-03: real script, synthetic files. The "uninstaller" is a copy of the
 // Node.js binary running this test; a preload script decides what it does, and
 // can make the plugin-setup cleanup fail half way. No BB program is executed.
 // D293: the uninstall also needs BB's registration in Windows and the witness of Suliko's own copy.
 // The registration is the runner's real HKCU, so it must be absent before and is removed after each run.
 const bbKeys=["HKCU\\Software\\","HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\"].map(x=>x+"2d84d6a4-3903-54d3-a782-c944fbc4ea95");
 const reg=(...args)=>{const r=spawnSync("reg",args,{encoding:"utf8",timeout:30000,windowsHide:true});assert(!r.error,"reg.exe did not run");return r.status===0;};
 const unregister=()=>{for(const key of bbKeys)if(reg("query",key))assert(reg("delete",key,"/f"),"fixture registration left behind");};
 const register=target=>{
  assert(reg("add",bbKeys[0],"/v","InstallLocation","/d",target,"/f"));
  assert(reg("add",bbKeys[1],"/v","UninstallString","/d",'"'+path.join(target,"Uninstall bb.exe")+'" /currentuser',"/f"));
 };
 for(const key of bbKeys)assert(!reg("query",key),"runner not clean: BB already registered");
 process.on("exit",unregister);
 // Independent of the product code: Node reads the same 64-bit NTFS file ID as the inode number.
 const fileId=f=>BigInt.asUintN(64,fs.statSync(f,{bigint:true}).ino).toString(16).padStart(16,"0");
 const hook=path.join(root,"hook.cjs"),asset="bb-0.49.0-x64.exe",sha="201b38136c30f37d17ee5fea88c7a91dde64e00ca4e583dfd5b3650e65c6aa2f";
 put(hook,`const fs=require("node:fs"),path=require("node:path"),mode=process.env.D273_HOOK,dir=path.dirname(process.execPath);
if(path.basename(process.execPath)==="Uninstall bb.exe"){
 if(mode==="app-gone-fully"){
  // A running program cannot be deleted on Windows, but it can be moved away.
  fs.renameSync(process.execPath,path.join(process.env.LOCALAPPDATA,"moved-uninstaller.exe"));
  fs.rmSync(dir,{recursive:true});
  for(const key of ${JSON.stringify(bbKeys)})require("node:child_process").spawnSync("reg",["delete",key,"/f"]);
  process.exit(1);
 }
 if(mode!=="app-fails")fs.rmSync(path.join(dir,"bb.exe"));
 process.exit(mode==="app-fails"||mode==="app-gone-but-failed"?1:0);
}
if(mode==="setup-fails"&&process.argv.includes("--uninstall")){
 fs.rmSync(path.join(process.env.LOCALAPPDATA,"SulikoIDE","UserSetup","candidate"),{recursive:true});
 process.exit(1);
}
`);
 const make=(name,current=false)=>{
  const home=path.join(root,"win-"+name),local=path.join(home,"Local"),sub=path.join(local,"SulikoIDE"),target=path.join(sub,"InstalledBB"),profile=path.join(root,"pwsh-profile-win-"+name);
  fs.mkdirSync(path.join(home,"Roaming"),{recursive:true});fs.mkdirSync(profile);
  put(path.join(sub,"UserData","sentinel"),"user-data");
  put(path.join(home,"foreign-bb","sentinel"),"foreign bb preserved");
  putOwnedSetup(sub,home,local,current);
  put(path.join(target,"bb.exe"),"synthetic not executable");
  const uninstaller=path.join(target,"Uninstall bb.exe");
  fs.copyFileSync(process.execPath,uninstaller);
  const record="SULIKO-IDE-USER-NSIS-v2 "+asset+" "+sha+" uninstaller-sha256="+crypto.createHash("sha256").update(fs.readFileSync(uninstaller)).digest("hex"),copy=crypto.randomBytes(16).toString("hex");
  put(path.join(sub,".suliko-installed-bb-0.49.0-x64.sha256"),record+"\n");
  for(const f of [path.join(target,"bb.exe"),uninstaller])fs.writeFileSync(f+":suliko-installed-copy",copy);
  put(path.join(target,".suliko-installed-copy"),record+" bb="+fileId(path.join(target,"bb.exe"))+" uninstaller="+fileId(uninstaller)+" copy="+copy+"\n");
  put(path.join(sub,"Cache",".suliko-managed-"+asset+".sha256"),"SULIKO-IDE-VERIFIED-v1 "+asset+" "+sha+"\n");
  return {home,local,sub,target,profile,payload:path.join(sub,"Cache",asset),setup:path.join(sub,"UserSetup")};
 };
 const run=(h,mode="")=>{
  // BB's folder and its registration come and go together.
  if(h.nested||fs.existsSync(h.target))register(h.nested??h.target);
  const r=spawnSync("pwsh",["-NoProfile","-NonInteractive","-File",path.join(e.GITHUB_WORKSPACE,"scripts/suliko-setup.ps1"),"-Uninstall"],{env:{...e,HOME:h.home,USERPROFILE:h.profile,LOCALAPPDATA:h.local,APPDATA:path.join(h.home,"Roaming"),D273_HOOK:mode,NODE_OPTIONS:((e.NODE_OPTIONS??"")+" --require "+hook.replaceAll("\\","/")).trim()},encoding:"utf8",timeout:120000,windowsHide:true});
  unregister();
  assert(!r.error&&r.signal===null&&typeof r.status==="number");
  const output=r.stdout+"\n"+r.stderr;
  assert(!output.includes("Suliko setup stopped.")&&output.includes("D293 uninstall refused:")===!!h.nested,"another closing text was printed: "+output);
  // PowerShell may wrap an error message; compare its text without gutters.
  return {status:r.status,output,flat:output.replace(/\x1b\[[0-9;]*m|[\s|]/g,""),
   refused:output.includes("D273 uninstall refused:")&&output.includes("D273 დეინსტალაციაზე უარი:"),
   partial:output.includes("D273 uninstall incomplete:")&&output.includes("D273 დეინსტალაცია ბოლომდე ვერ შესრულდა:")};
 };
 const kept=(name,h)=>assert(fs.existsSync(path.join(h.sub,"UserData","sentinel"))&&fs.existsSync(path.join(h.home,"foreign-bb","sentinel")),name+": user data or foreign BB touched");
 const removed=(name,h,mode)=>{
  const r=run(h,mode);
  assert.equal(r.status,0,name+": "+r.output);
  assert(!r.refused&&!r.partial,name);
  assert(!fs.existsSync(path.join(h.target,"bb.exe"))&&!fs.existsSync(h.setup)&&!fs.existsSync(path.join(h.sub,"Cache")),name+": owned item left");
  assert.deepEqual(fs.readdirSync(h.sub).filter(x=>x.startsWith(".suliko-")),[],name+": marker left");
  kept(name,h);
  console.log("D273_WIN_"+name.toUpperCase()+"_REMOVED_USER_DATA_PRESERVED=PASS");
 };
 const refusedUntouched=(name,h,reason)=>{
  const before=snapshot(h.home),r=run(h);
  assert(r.status!==0&&r.refused&&!r.partial,name+": bilingual refusal missing: "+r.output);
  assert(r.flat.includes(reason.replace(/\s/g,"")),name+": wrong reason: "+r.output);
  assert.deepEqual(snapshot(h.home),before,name+": refusal changed files");
  console.log("D273_WIN_"+name.toUpperCase()+"_REFUSED_NO_FILE_CHANGE=PASS");
 };
 const incomplete=(name,h,mode,en,ka)=>{
  const r=run(h,mode);
  assert(r.status!==0&&r.partial&&!r.refused,name+": bilingual partial message missing: "+r.output);
  for(const part of [...en,...ka])assert(r.output.includes(part),name+": missing \""+part+"\": "+r.output);
  kept(name,h);
  console.log("D273_WIN_"+name.toUpperCase()+"_PARTIAL_REPORTED=PASS");
  return r;
 };
 const rerun="run the same uninstall command again";
 removed("current-launcher",make("current-launcher",true));
 // F-03: only the cached installer is missing.
 removed("cached-installer-missing",make("cached-installer-missing"));
 {
  const h=make("cached-installer-changed");put(h.payload,"changed");
  refusedUntouched("cached-installer-changed",h,"SHA-256 mismatch");
  // The step that the refusal names must work.
  fs.renameSync(h.payload,path.join(h.home,"foreign-bb","trashed"));
  removed("cached-installer-trashed",h);
  const d=make("cached-installer-directory");fs.mkdirSync(d.payload);
  refusedUntouched("cached-installer-directory",d,"Expected a regular file");
  // A link whose target is gone is redirected, not missing.
  const l=make("cached-installer-link");fs.symlinkSync(path.join(l.home,"no-such-folder"),l.payload,"junction");
  refusedUntouched("cached-installer-link",l,"Expected a regular file");
 }
 {
  // F-02: the plugin setup is checked before the first deletion, not during it.
  const h=make("foreign-setup-file");put(path.join(h.setup,"user-file.txt"),"user");
  refusedUntouched("foreign-setup-file",h,"D165 owned provision check failed");
  fs.renameSync(h.setup,path.join(h.home,"foreign-bb","trashed"));
  removed("foreign-setup-trashed",h);
 }
 {
  // F-02: BB's uninstaller fails after the plugin setup is gone; the advised rerun works.
  const h=make("app-uninstall-failed"),r=incomplete("app-uninstall-failed",h,"app-fails",
   ["Already removed: the Suliko plugin setup (UserSetup). Preserved: the BB app (InstalledBB), possibly only in part",rerun],
   ["უკვე წაშლილია: Suliko-ს პლაგინების საქაღალდე (UserSetup). შენარჩუნებულია: BB აპი (InstalledBB), შესაძლოა მხოლოდ ნაწილობრივ"]);
  assert(r.flat.includes("User-onlyNSISuninstalldidnotfinishcleanly")&&!fs.existsSync(h.setup)&&fs.existsSync(path.join(h.target,"bb.exe")));
  removed("app-uninstall-rerun",h);
 }
 {
  // No plugin setup: a failed uninstaller must not be called "nothing removed".
  const h=make("app-only-failed");fs.rmSync(h.setup,{recursive:true});
  incomplete("app-only-failed",h,"app-fails",["Already removed: nothing that could be confirmed. Preserved: the BB app (InstalledBB), possibly only in part"],["უკვე წაშლილია: დადასტურებულად არაფერი."]);
 }
 {
  // The app is gone but its marker remains: a rerun would be refused, so do not advise one.
  const h=make("app-gone-but-failed"),r=incomplete("app-gone-but-failed",h,"app-gone-but-failed",
   ["Already removed: the Suliko plugin setup (UserSetup); the BB app (InstalledBB), possibly only in part. Preserved: BB user data (UserData).","A new run would be refused"],["ხელახალ გაშვებაზე უარს მიიღებთ"]);
  assert(!r.output.includes(rerun));
 }
 {
  // D293: BB and its registration are gone although its uninstaller reported an error: the
  // advised rerun finishes. The same holds when the user removed BB in Windows Settings.
  const h=make("app-gone-fully");
  incomplete("app-gone-fully",h,"app-gone-fully",["Already removed: the Suliko plugin setup (UserSetup); the BB app (InstalledBB). Preserved: BB user data (UserData).",rerun],["უკვე წაშლილია: Suliko-ს პლაგინების საქაღალდე (UserSetup); BB აპი (InstalledBB)."]);
  assert(!fs.existsSync(h.target));
  removed("app-gone-fully-rerun",h);
  const s=make("app-removed-by-user");fs.rmSync(s.target,{recursive:true});
  removed("app-removed-by-user",s);
  // R-01: the same with the exact record of v0.1.0-rc.1, including its plugin setup and cache.
  const old=make("rc1-removed-by-user");fs.rmSync(old.target,{recursive:true});
  fs.writeFileSync(path.join(old.sub,".suliko-installed-bb-0.49.0-x64.sha256"),"SULIKO-IDE-USER-NSIS-v1 "+asset+" "+sha+"\r\n");
  removed("rc1-removed-by-user",old);
 }
 for(const record of ["v2","v1"]){
  // S-01: Suliko's BB is gone and the user's own BB is registered inside the plugin setup, which the
  // cleanup deletes recursively. Refused, and every file is still there.
  const h=make("nested-bb-"+record);fs.rmSync(h.target,{recursive:true});
  if(record==="v1")fs.writeFileSync(path.join(h.sub,".suliko-installed-bb-0.49.0-x64.sha256"),"SULIKO-IDE-USER-NSIS-v1 "+asset+" "+sha+"\r\n");
  h.nested=path.join(h.setup,"cli","bb");
  for(const f of ["bb.exe","Uninstall bb.exe"])put(path.join(h.nested,f),"synthetic user bb");
  const before=snapshot(h.home),r=run(h);
  assert.deepEqual(snapshot(h.home),before,"nested BB "+record+": files changed");
  assert(r.status!==0&&!r.refused&&!r.partial&&r.flat.includes("category=bb-inside-suliko")&&r.output.includes("D293 დეინსტალაციაზე უარი:"),"nested BB "+record+": "+r.output);
  console.log("D273_WIN_NESTED-BB-"+record.toUpperCase()+"_REFUSED_NO_FILE_CHANGE=PASS");
 }
 {
  // R-05: BB was already gone and only the cache cleanup fails (read-only record). That is not
  // an integrity refusal, and Suliko's record of BB is already deleted.
  const h=make("cache-cleanup-failed"),record=path.join(h.sub,"Cache",".suliko-managed-"+asset+".sha256");
  fs.rmSync(h.target,{recursive:true});fs.rmSync(h.setup,{recursive:true});fs.chmodSync(record,0o444);
  incomplete("cache-cleanup-failed",h,"",["Already removed: Suliko's record of a BB that was already gone. Preserved: BB user data (UserData).",rerun],["უკვე წაშლილია: Suliko-ს ჩანაწერი უკვე წაშლილ BB-ზე."]);
  // A second failure has nothing at all to remove first.
  incomplete("cache-cleanup-failed-again",h,"",["Already removed: nothing. Preserved: BB user data (UserData).",rerun],["უკვე წაშლილია: არაფერი."]);
  fs.chmodSync(record,0o666);
  removed("cache-cleanup-rerun",h);
 }
 {
  // A half-deleted plugin setup needs a step that works, not a plain rerun.
  const h=make("setup-half"),r=incomplete("setup-half",h,"setup-fails",
   ["the Suliko plugin setup (UserSetup), possibly only in part","then run the uninstall again: "+h.setup],["დეინსტალაცია ხელახლა გაუშვით: "+h.setup]);
  assert(!r.output.includes(rerun)&&fs.existsSync(path.join(h.target,"bb.exe")));
  fs.renameSync(h.setup,path.join(h.home,"foreign-bb","trashed"));
  removed("setup-half-trashed",h);
 }
 {
  // H-01: only a part of cli is gone, as when BB still holds a file open. The folder
  // still passes the ownership check, but it must not be called untouched.
  fs.appendFileSync(hook,`if(mode==="setup-part"&&process.argv.includes("--uninstall")){
 fs.rmSync(path.join(process.env.LOCALAPPDATA,"SulikoIDE","UserSetup","cli","node_modules","owned.txt"));
 process.exit(1);
}
`);
  const h=make("setup-part");
  incomplete("setup-part",h,"setup-part",["Already removed: the Suliko plugin setup (UserSetup), possibly only in part. Preserved: the BB app (InstalledBB); BB user data (UserData).",rerun],["უკვე წაშლილია: Suliko-ს პლაგინების საქაღალდე (UserSetup), შესაძლოა მხოლოდ ნაწილობრივ."]);
  assert(fs.existsSync(path.join(h.setup,".suliko-owned-v1"))&&fs.existsSync(path.join(h.target,"bb.exe")));
  removed("setup-part-rerun",h);
  // An unmarked setup folder is not Suliko's: preserved whole, never "partly removed".
  const u=make("setup-unmarked");fs.unlinkSync(path.join(u.setup,".suliko-owned-v1"));
  incomplete("setup-unmarked",u,"app-fails",["Already removed: nothing that could be confirmed. Preserved: the Suliko plugin setup (UserSetup); the BB app (InstalledBB), possibly only in part"],[]);
 }
 {
  // H-04: Windows PowerShell 5.1 needs the BOM to read the Georgian text at all. It
  // must stop with the version message, not with parse errors.
  const setup=path.join(e.GITHUB_WORKSPACE,"scripts/suliko-setup.ps1"),h=make("powershell-5"),before=snapshot(h.home);
  assert.equal(fs.readFileSync(setup).subarray(0,3).toString("hex"),"efbbbf","suliko-setup.ps1: UTF-8 BOM missing");
  const r=spawnSync("powershell",["-NoProfile","-NonInteractive","-File",setup,"-Uninstall"],{env:{...e,USERPROFILE:h.profile,LOCALAPPDATA:h.local},encoding:"utf8",timeout:120000,windowsHide:true});
  const flat=(r.stdout+r.stderr).replace(/\x1b\[[0-9;]*m|[\s|]/g,"");
  assert(!r.error&&r.status!==0&&flat.includes("SulikosetupneedsPowerShell7")&&!flat.includes("ParserError"),"Windows PowerShell 5.1: clear version message missing: "+(r.error??r.stdout+r.stderr));
  assert.deepEqual(snapshot(h.home),before,"Windows PowerShell 5.1: files changed");
  console.log("D273_WIN_POWERSHELL_5_CLEAR_STOP=PASS");
 }
}
// D298: a successful Linux uninstall, with either launcher text, must leave the
// user able to stage again. Copies differ only in the pinned digest, so a stand-in
// file takes the AppImage's place; nothing staged is executed.
if(!win&&!mac){
 const asset="bb-0.49.0-x86_64.AppImage",stagedName="bb-x86_64.AppImage",pinned="8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770";
 const bytes="synthetic stand-in AppImage",sha=crypto.createHash("sha256").update(bytes).digest("hex");
 const copy=path.join(root,"linux-restage","scripts");
 fs.cpSync(path.join(e.GITHUB_WORKSPACE,"scripts"),copy,{recursive:true});
 for(const name of ["suliko-setup.sh","suliko-stage-linux.sh"]){
  const f=path.join(copy,name),text=fs.readFileSync(f,"utf8");
  assert(text.includes(pinned),name+": pinned digest missing");
  fs.writeFileSync(f,text.replaceAll(pinned,sha));
 }
 // The path is opened once, never through a link; type check and read use that descriptor.
 function readRegular(file){
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
  try{
   assert(fs.fstatSync(fd).isFile(),"expected a regular file");
   return fs.readFileSync(fd,"utf8");
  }finally{fs.closeSync(fd);}
 }
 for(const current of [false,true]){
  const name=current?"current":"legacy",home=path.join(root,"linux-restage-"+name);
  const sub=path.join(home,".local","share","suliko-ide"),cache=path.join(home,".cache","suliko-ide");
  const link=path.join(home,".local","bin","suliko-bb-desktop");
  const fill=()=>{
   put(path.join(cache,asset),bytes);
   put(path.join(cache,".suliko-managed-"+asset+".sha256"),"SULIKO-IDE-VERIFIED-v1 "+asset+" "+sha+"\n");
  };
  const run=(script,arg)=>{
   const r=spawnSync("bash",[path.join(copy,script),arg],{env:{...e,HOME:home},encoding:"utf8",timeout:60000});
   assert.equal(r.status,0,name+" "+arg+": "+r.stdout+r.stderr);
  };
  put(path.join(sub,"UserData","sentinel"),"user-data");
  putOwnedSetup(sub,home,undefined,current);
  fill();run("suliko-stage-linux.sh","--stage");
  run("suliko-setup.sh","--uninstall");
  assert(!fs.existsSync(link)&&!fs.existsSync(path.join(sub,stagedName))&&!fs.existsSync(path.join(sub,"UserSetup")),name+": owned item left");
  assert(fs.existsSync(path.join(sub,"UserData","sentinel")),name+": user data touched");
  if(!fs.existsSync(path.join(cache,asset)))fill();
  run("suliko-stage-linux.sh","--stage");
  assert(readRegular(link).includes("\nexport BB_TELEMETRY=false\n"),name+": restage launcher");
  console.log("D298_LINUX_"+name.toUpperCase()+"_UNINSTALL_RESTAGE=PASS");
 }
 // G-03, N-03: what a Linux uninstall says about its launcher and an untracked AppImage.
 const stubs=path.join(root,"linux-stubs");
 const tool=(dir,name,text)=>{const f=path.join(stubs,dir,name);put(f,"#!/bin/bash\n"+text);fs.chmodSync(f,0o700);};
 tool("rm-fails","rm",`for a in "$@"; do [[ "$a" = */suliko-ide/${stagedName} ]] && exit 1; done\nexec /bin/rm "$@"\n`);
 tool("setup-fails","node",`[[ "$2" = --uninstall ]] && exit 1\nexec "${process.execPath}" "$@"\n`);
 const staged=name=>{
  const home=path.join(root,"linux-"+name),sub=path.join(home,".local","share","suliko-ide"),cache=path.join(home,".cache","suliko-ide");
  putOwnedSetup(sub,home,undefined,true);
  put(path.join(cache,asset),bytes);
  put(path.join(cache,".suliko-managed-"+asset+".sha256"),"SULIKO-IDE-VERIFIED-v1 "+asset+" "+sha+"\n");
  const r=spawnSync("bash",[path.join(copy,"suliko-stage-linux.sh"),"--stage"],{env:{...e,HOME:home},encoding:"utf8",timeout:60000});
  assert.equal(r.status,0,name+": "+r.stdout+r.stderr);
  return {home,sub,link:path.join(home,".local","bin","suliko-bb-desktop")};
 };
 const remove=(h,dir)=>spawnSync("bash",[path.join(copy,"suliko-setup.sh"),"--uninstall"],{env:{...e,HOME:h.home,...(dir?{PATH:path.join(stubs,dir)+path.delimiter+e.PATH}:{})},encoding:"utf8",timeout:60000});
 {
  const h=staged("untracked-appimage"),other=path.join(h.sub,"bb-9.9.9-x86_64.AppImage");put(other,"untracked");
  const r=remove(h);
  assert(r.status===0&&r.stderr.includes("Left in place (not tracked by Suliko, not deleted): "+other)&&r.stderr.includes("ადგილზე დარჩა"),"untracked AppImage: "+r.stderr);
  assert(fs.existsSync(other));
  console.log("D273_LINUX_UNTRACKED_APPIMAGE_NAMED=PASS");
 }
 {
  const h=staged("launcher-removed"),r=remove(h,"rm-fails");
  assert(r.status!==0&&/Already removed: [^\n]*the Suliko launcher \(suliko-bb-desktop\)[^\n]*\. Preserved:/.test(r.stderr),"removed launcher: "+r.stderr);
  assert(!fs.existsSync(h.link));
  console.log("D273_LINUX_LAUNCHER_REMOVED_REPORTED=PASS");
 }
 {
  const h=staged("launcher-kept"),r=remove(h,"setup-fails");
  assert(r.status!==0&&/Preserved: [^\n]*the Suliko launcher \(suliko-bb-desktop\)/.test(r.stderr),"kept launcher: "+r.stderr);
  assert(fs.existsSync(h.link));
  console.log("D273_LINUX_LAUNCHER_KEPT_REPORTED=PASS");
 }
}
// D292 macOS removal rule. Each case has a valid Suliko marker, an owned plugin
// setup and a verified-looking bundle; only signer identity and timing differ.
const macAsset="bb-0.49.0-arm64.dmg",macSha="5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17";
let script=path.join(e.GITHUB_WORKSPACE,"scripts/suliko-setup.sh");
const source=win?"":fs.readFileSync(script,"utf8");
const pinnedTeam=/^mac_team_id='([A-Z0-9]{10})'$/m.exec(source)?.[1];
const team=pinnedTeam??"STUBTEAM01";
const requirement=/^mac_requirement="(.+)"$/m.exec(source)?.[1].replaceAll('\\"','"').replace("$mac_team_id",team);
function macHome(name,current=false){
 const home=path.join(root,name),sub=path.join(home,".local","share","suliko-ide");
 put(path.join(sub,"UserData","sentinel"),"user-data");
 put(path.join(home,"foreign-bb","sentinel"),"foreign bb preserved");
 putOwnedSetup(sub,home,undefined,current);
 return {home,sub,app:path.join(home,"Applications","bb.app"),owner:path.join(home,"Applications",".suliko-owned-bb-0.49.0-arm64.sha256")};
}
const putMarker=h=>put(h.owner,"SULIKO-IDE-MAC-USER-APP-v1 "+macAsset+" "+macSha+"\n");
function uninstall(h,extra={}){
 const r=spawnSync("bash",[script,"--uninstall"],{env:{...e,HOME:h.home,...extra},encoding:"utf8",timeout:120000});
 assert(!r.error&&r.signal===null&&typeof r.status==="number");
 const output=r.stdout+"\n"+r.stderr;
 return {status:r.status,output,
  refused:output.includes("D273 uninstall refused:")&&output.includes("D273 დეინსტალაციაზე უარი:"),
  partial:output.includes("D273 uninstall incomplete:")&&output.includes("D273 დეინსტალაცია ბოლომდე ვერ შესრულდა:")};
}
function assertRefusedUntouched(name,h,extra,status=1){
 const before=snapshot(h.home),r=uninstall(h,extra);
 assert.equal(r.status,status,name);
 assert(r.refused&&!r.partial,name+": bilingual refusal missing");
 assert.deepEqual(snapshot(h.home),before,name+": refusal changed files");
 console.log("D292_"+name.toUpperCase()+"_REFUSED_NO_FILE_CHANGE=PASS");
 return r;
}
// F-06: for a signer case the refusal must come from the signer check itself, and
// the "move it to the Trash" step must never be offered for somebody else's app.
function assertSignerRefused(name,h,extra){
 const r=assertRefusedUntouched(name,h,extra);
 assert(r.output.includes("not the pinned BB publisher"),name+": refused for another reason: "+r.output);
 assert(!r.output.includes("to the Trash")&&!r.output.includes("სანაგვეში"),name+": Trash step offered for an unverified app");
}
function assertRemoved(name,h,extra){
 const r=uninstall(h,extra);
 assert.equal(r.status,0,name+": "+r.output);
 assert(!fs.existsSync(h.app)&&!fs.existsSync(h.owner)&&!fs.existsSync(path.join(h.sub,"UserSetup")),name);
 assert.deepEqual(fs.readdirSync(path.dirname(h.app)),[],name+": leftover in Applications");
 assert(fs.existsSync(path.join(h.sub,"UserData","sentinel"))&&fs.existsSync(path.join(h.home,"foreign-bb","sentinel")),name);
 console.log("D292_"+name.toUpperCase()+"_REMOVED_USER_DATA_PRESERVED=PASS");
}
if(!win){
 // R-04: every clause matters. Without the Apple anchor a self-made certificate
 // with a copied OU would pass; the two OIDs separate Developer ID from others.
 assert.equal(requirement,'identifier "dev.bb.desktop" and anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = "'+team+'"',"pinned requirement text changed");
 if(!pinnedTeam){
  // Team ID not proven yet: the real script must refuse even the right shape.
  // The remaining logic runs on a copy that differs only in a synthetic Team ID.
  console.log("D292_TEAM_ID_NOT_PINNED: product refuses every tracked macOS app");
  const copy=path.join(root,"synthetic-team","scripts");
  fs.cpSync(path.join(e.GITHUB_WORKSPACE,"scripts"),copy,{recursive:true});
  const patched=source.replace("mac_team_id=''","mac_team_id='"+team+"'");
  assert.notEqual(patched,source);
  script=path.join(copy,"suliko-setup.sh");fs.writeFileSync(script,patched);
 }
 // Stub tools give exact control over the signer and over WHEN the verdict
 // changes. The native cases below use the real codesign.
 const bin=path.join(root,"stub-bin"),realNode=process.execPath;
 const tool=(name,text)=>{put(path.join(bin,name),"#!/bin/bash\n"+text);fs.chmodSync(path.join(bin,name),0o700);};
 if(!mac)tool("uname",'case "$1" in -s) echo Darwin;; -m) echo arm64;; esac\n');
 // SIGNER = "<team> <identifier>"; an absent file is an unsigned bundle.
 tool("codesign",`req=""; app=""; strict=0
while [[ $# -gt 0 ]]; do case "$1" in --strict) strict=1; shift;; -R) req="$2"; shift 2;; -*) shift;; *) app="$1"; shift;; esac; done
echo x >>"$D292_CALLS"; n="$(wc -l <"$D292_CALLS" | tr -d ' ')"
if [[ "$n" = 2 ]]; then
 case "\${D292_SECOND:-}" in
  invalid) exit 1;;
  term) kill -TERM "$PPID"; exit 1;;
  kill) kill -KILL "$PPID"; exit 1;;
  respawn) mkdir -p "$HOME/Applications/bb.app"; echo successor >"$HOME/Applications/bb.app/new";;
 esac
fi
[[ -f "$app/SIGNER" ]] || exit 1
# EXTRA = data that only the strict check rejects, such as Finder information.
[[ "$strict" = 1 && -f "$app/EXTRA" ]] && exit 1
read -r team id <"$app/SIGNER"
[[ -z "$req" ]] && exit 0
[[ "$req" = "="* && "$req" = *"identifier \\"$id\\""* && "$req" = *"subject.OU] = \\"$team\\""* ]]
`);
 // TERM while the emptied claim folder is removed: the app is already noted as removed.
 tool("rmdir",`/bin/rmdir "$@"; s=$?\n[[ "\${D299_RMDIR:-}" = term && "$*" = *.suliko-uninstall.* ]] && kill -TERM "$PPID"\nexit $s\n`);
 // The app folder is the only target these two failures apply to.
 tool("rm",`case "\${D292_RM_FAIL:-} $*" in
 respawn*.suliko-owned-bb-*) /bin/rm "$@"; /bin/mkdir -p "$HOME/Applications/bb.app"; exit 0;;
 term*.suliko-owned-bb-*) /bin/rm "$@"; kill -TERM "$PPID"; exit 0;;
 whole*.suliko-uninstall.*) exit 1;;
 part*.suliko-uninstall.*) for a in "$@"; do last="$a"; done; /bin/rm -f -- "$last/SIGNER"; exit 1;;
esac
exec /bin/rm "$@"
`);
 tool("node",`[[ -n "\${D292_NODE_VERSION:-}" && "$1" = --version ]] && { echo "$D292_NODE_VERSION"; exit 0; }\n[[ "\${D292_NODE_FAIL:-}" = half && "$2" = --uninstall ]] && { /bin/rm -rf -- "$HOME/.local/share/suliko-ide/UserSetup/candidate"; exit 1; }\n[[ "\${D292_NODE_FAIL:-}" = term && "$2" = --uninstall ]] && { kill -TERM "$PPID"; exit 1; }\n[[ "\${D292_NODE_FAIL:-}" = 1 && "$2" = --uninstall ]] && exit 1\nexec "${realNode}" "$@"\n`);
 const good=team+" dev.bb.desktop";
 const make=(name,signer,extra={})=>{
  const h=macHome("stub-"+name,name==="current-launcher");
  put(path.join(h.app,"Contents","MacOS","bb"),"synthetic");fs.chmodSync(path.join(h.app,"Contents","MacOS","bb"),0o700);
  if(signer)put(path.join(h.app,"SIGNER"),signer+"\n");
  putMarker(h);
  return [h,{PATH:bin+path.delimiter+e.PATH,D292_CALLS:path.join(root,"calls-"+name),...extra}];
 };
 for(const [name,signer] of [["adhoc","- dev.bb.desktop"],["foreign-team","ABCDE12345 dev.bb.desktop"],["foreign-bundle-id",team+" dev.other.app"],["unsigned",null]])
  assertSignerRefused("stub-"+name,...make(name,signer));
 {
  // F-05: a genuine app that only the strict check rejects. The printed step works.
  const [h,extra]=make("extra-data",good);put(path.join(h.app,"EXTRA"),"");
  const r=assertRefusedUntouched("stub-extra-data",h,extra);
  for(const part of ["quit BB, move bb.app from ~/Applications to the Trash yourself, then run the same uninstall again","სანაგვეში"])assert(r.output.includes(part),"extra data: step missing: "+part);
  assert(!r.output.includes("not the pinned BB publisher")&&!r.output.includes("use support"),"extra data: misleading reason");
  fs.renameSync(h.app,path.join(h.home,"foreign-bb","trashed"));
  assertRemoved("stub-extra-data-trashed",h,extra);
  // The same extra data on somebody else's app: plain refusal, no such step.
  const [f,more]=make("extra-data-foreign","ABCDE12345 dev.bb.desktop");put(path.join(f.app,"EXTRA"),"");
  assertSignerRefused("stub-extra-data-foreign",f,more);
 }
 {
  // Marker missing: Suliko has no right to delete the app, even a genuine one.
  // It is preserved (exit 0, D141 contract); only marked Suliko items go.
  const [h,extra]=make("marker-missing",good);fs.unlinkSync(h.owner);
  const before=snapshot(h.app),r=uninstall(h,extra);
  assert(r.status===0&&r.output.includes("Untracked macOS app preserved"),"marker-missing: app must be reported as preserved");
  assert.deepEqual(snapshot(h.app),before,"marker-missing: app changed");
  console.log("D292_STUB_MARKER_MISSING_APP_REMOVAL_REFUSED=PASS");
 }
 {
  // Marker present but not Suliko's exact text, on an otherwise correct app.
  const [h,extra]=make("marker-invalid",good);fs.writeFileSync(h.owner,"SULIKO-IDE-MAC-USER-APP-v1 other\n");
  assertRefusedUntouched("stub-marker-invalid",h,extra);
 }
 {
  // A later-checked item must also refuse before the app is deleted.
  const [h,extra]=make("foreign-setup-file",good);put(path.join(h.sub,"UserSetup","user-file.txt"),"user");
  assertRefusedUntouched("stub-foreign-setup-file",h,extra);
 }
 {
  // Empty pin: refused by the pin guard itself, also after a real value is set.
  const saved=script,dir=path.join(root,"blank-pin","scripts");
  fs.cpSync(path.join(e.GITHUB_WORKSPACE,"scripts"),dir,{recursive:true});
  script=path.join(dir,"suliko-setup.sh");
  fs.writeFileSync(script,source.replace(/^mac_team_id='[A-Z0-9]*'$/m,"mac_team_id=''"));
  assert(/^mac_team_id=''$/m.test(fs.readFileSync(script,"utf8")));
  const r=assertRefusedUntouched("stub-unpinned-build",...make("unpinned-build",good));
  assert(r.output.includes("Team ID is not pinned")&&r.output.includes("Team ID მითითებული არ არის"),"empty pin: reason missing");
  script=saved;
 }
 {
  // F-08: the wrong Node version is named as such, not as changed integrity.
  const r=assertRefusedUntouched("stub-wrong-node",...make("wrong-node",good,{D292_NODE_VERSION:"v0.0.0"}),2);
  for(const part of ["can only be removed with Node.js 22.19.0","საჭიროა Node.js 22.19.0"])assert(r.output.includes(part),"wrong node: text missing: "+part);
  assert(!r.output.includes("integrity changed"),"wrong node: false reason");
 }
 {
  // G-14: no HOME stops the uninstall with a text; --dry-run names it as a problem that stops setup.
  const run=(arg,home)=>{const env={...e,HOME:home};if(home===undefined)delete env.HOME;return spawnSync("bash",[script,arg],{env,encoding:"utf8",timeout:60000});};
  for(const home of ["",undefined]){
   const r=run("--uninstall",home);
   assert(r.status===2&&r.stderr.includes("HOME is not set")&&r.stderr.includes("HOME ცვლადი მითითებული არ არის"),"no HOME: "+r.stderr);
  }
  const dry=run("--dry-run","");
  assert(dry.status===4&&dry.stdout.includes("[home-unusable]")&&dry.stdout.includes("საშინაო საქაღალდე"),"dry-run with empty HOME: "+dry.stdout+dry.stderr);
  console.log("D292_NO_HOME_REPORTED=PASS");
 }
 {
  // N-02: the app comes back while its marker is removed.
  const [h,extra]=make("app-reappeared",good,{D292_RM_FAIL:"respawn"});fs.rmSync(h.app,{recursive:true});
  const r=uninstall(h,extra);
  assert(r.status===0&&r.output.includes("bb.app appeared again")&&r.output.includes("bb.app კვლავ გაჩნდა"),"reappeared app: "+r.output);
  assert(fs.existsSync(h.app)&&!fs.existsSync(h.owner));
  console.log("D292_STUB_APP_REAPPEARED_REPORTED=PASS");
 }
 {
  // N-03: interrupted right after the marker is removed: it is reported as removed.
  const [h,extra]=make("marker-interrupted",good,{D292_RM_FAIL:"term"});fs.rmSync(h.app,{recursive:true});
  const r=uninstall(h,extra);
  assert(r.status===143&&r.partial&&!r.refused,"marker interrupt: "+r.output);
  assert(r.output.includes("Already removed: Suliko's record of the BB app."),"marker interrupt: "+r.output);
  console.log("D292_STUB_MARKER_INTERRUPT_REPORTED=PASS");
 }
 // G-01: the verdict changes between the check and the removal.
 assertRefusedUntouched("stub-late-invalid",...make("late-invalid",good,{D292_SECOND:"invalid"}));
 assertRefusedUntouched("stub-interrupted",...make("interrupted",good,{D292_SECOND:"term"}),143);
 assertRemoved("stub-pinned-identity",...make("pinned-identity",good));
 assertRemoved("stub-current-launcher",...make("current-launcher",good));
 {
  const [h,extra]=make("successor-appeared",good,{D292_SECOND:"respawn"}),r=uninstall(h,extra);
  assert(r.status===1&&r.partial&&!r.refused,"successor: partial message missing");
  assert(r.output.includes("Already removed: the BB app (bb.app). Preserved: bb.app in ~/Applications; the Suliko plugin setup (UserSetup)"));
  assert(fs.existsSync(path.join(h.app,"new"))&&fs.existsSync(h.owner));
  for(const name of setupNames)assert(fs.existsSync(path.join(h.sub,"UserSetup",...name.split("/"))));
  console.log("D292_STUB_SUCCESSOR_PRESERVED_PARTIAL_REPORTED=PASS");
 }
 for(const [mode,code] of [["1",1],["term",143]]){
  const [h,extra]=make("setup-cleanup-failed-"+mode,good,{D292_NODE_FAIL:mode}),r=uninstall(h,extra);
  assert(r.status===code&&r.partial&&!r.refused,"late setup failure: partial message missing");
  assert(r.output.includes("Already removed: the BB app (bb.app); the Suliko plugin setup (UserSetup), possibly only in part."));
  assert(!fs.existsSync(h.app)&&fs.existsSync(path.join(h.sub,"UserData","sentinel")));
  console.log("D292_STUB_LATE_SETUP_"+(mode==="1"?"FAILURE":"INTERRUPT")+"_PARTIAL_REPORTED=PASS");
 }
 const rerun="run the same uninstall command again",aside=h=>fs.readdirSync(path.dirname(h.app)).filter(x=>x.startsWith(".suliko-uninstall."));
 {
  // R-01 a: the user already moved bb.app to the Trash. Not a dead end.
  const [h,extra]=make("app-gone",good);fs.rmSync(h.app,{recursive:true});
  assertRemoved("stub-app-gone",h,extra);
 }
 {
  // R-01 b: SIGKILL after the rename leaves the whole app in a hidden folder.
  const [h,extra]=make("sigkill",good,{D292_SECOND:"kill"});
  assert.equal(spawnSync("bash",[script,"--uninstall"],{env:{...e,HOME:h.home,...extra},timeout:120000}).signal,"SIGKILL");
  assert.equal(aside(h).length,1);
  const left=path.join(path.dirname(h.app),aside(h)[0]);
  assert(!fs.existsSync(h.app)&&fs.existsSync(path.join(left,"bb.app","SIGNER")));
  const r=assertRefusedUntouched("stub-leftover-folder",h,extra);
  assert(r.output.split(left).length===3&&r.output.includes("to the Trash")&&r.output.includes("სანაგვეში"),"leftover: KA/EN path and step missing");
  fs.renameSync(left,path.join(h.home,"foreign-bb","trashed"));
  assertRemoved("stub-leftover-trashed",h,extra);
 }
 {
  // R-01 c: rm fails before deleting anything: the whole app goes back.
  const [h,extra]=make("rm-failed-whole",good,{D292_RM_FAIL:"whole"});
  assertRefusedUntouched("stub-rm-failed-whole",h,extra);
  // rm fails half way: the rest is kept and named, with a step that can work.
  const [p,more]=make("rm-failed-part",good,{D292_RM_FAIL:"part"}),r=uninstall(p,more);
  assert(r.status===1&&r.partial&&!r.refused,"partial rm: message missing");
  const left=path.join(path.dirname(p.app),aside(p)[0]);
  assert(fs.existsSync(path.join(left,"bb.app","Contents","MacOS","bb"))&&fs.existsSync(path.join(p.sub,"UserSetup",".suliko-owned-v1")));
  assert(r.output.includes("then run the uninstall again: "+left)&&!r.output.includes(rerun),"partial rm: advice cannot work");
  console.log("D292_STUB_PARTIAL_RM_REPORTED=PASS");
 }
 {
  const [h,extra]=make("rmdir-interrupted",good,{D299_RMDIR:"term"}),r=uninstall(h,extra);
  assert(r.status===143&&r.partial,"rmdir interrupt: "+r.output);
  assert.equal(r.output.split("the BB app (bb.app)").length,2,"app listed twice: "+r.output);
  console.log("D299_STUB_RMDIR_INTERRUPT_LISTED_ONCE=PASS");
 }
 {
  // A half-deleted plugin setup is refused on a rerun, so do not advise one.
  const [h,extra]=make("setup-half",good,{D292_NODE_FAIL:"half"}),r=uninstall(h,extra),setup=path.join(h.sub,"UserSetup");
  assert(r.status===1&&r.partial&&!r.refused,"half setup: message missing");
  assert(r.output.includes("then run the uninstall again: "+setup)&&!r.output.includes(rerun),"half setup: advice cannot work");
  fs.renameSync(setup,path.join(h.home,"foreign-bb","trashed"));
  assertRemoved("stub-setup-half-trashed",h,{...extra,D292_NODE_FAIL:""});
 }
 {
  // R-02: an interruption is reported with a missing marker too.
  const [h,extra]=make("untracked-interrupted",good,{D292_NODE_FAIL:"term"});fs.unlinkSync(h.owner);
  const before=snapshot(h.app),r=uninstall(h,extra);
  assert(r.status===143&&r.partial&&!r.refused,"untracked interrupt: silent partial uninstall");
  assert.deepEqual(snapshot(h.app),before);
  console.log("D292_STUB_UNTRACKED_INTERRUPT_REPORTED=PASS");
 }
 if(!mac){
  // R-02 on real Linux: only node is stubbed, uname stays real.
  const h=macHome("linux-interrupted"),only=path.join(root,"linux-bin");
  fs.mkdirSync(only);fs.copyFileSync(path.join(bin,"node"),path.join(only,"node"));fs.chmodSync(path.join(only,"node"),0o700);
  const r=uninstall(h,{PATH:only+path.delimiter+e.PATH,D292_NODE_FAIL:"term"});
  assert(r.status===143&&r.partial&&!r.refused,"linux interrupt: silent partial uninstall");
  console.log("D292_LINUX_INTERRUPT_REPORTED=PASS");
 }
}
if(mac){
 // Without a pin this stays the synthetic-team copy: the refusal must come from
 // the real codesign requirement check, not from the empty-pin guard.
 const run=(file,args)=>spawnSync(file,args,{encoding:"utf8",timeout:300000,stdio:["ignore","pipe","pipe"]});
 const brief=r=>(r.error?String(r.error.code):"rc="+r.status)+" "+String(r.stderr??"").trim().replace(/\s+/g," ").slice(-400);
 const ok=(file,args)=>{const r=run(file,args);assert.equal(r.status,0,path.basename(file)+" failed: "+brief(r));return r.stdout;};
 const satisfies=(app,req)=>run("codesign",["--verify","--deep","--strict","-R","="+req,app]).status===0;
 const verify=(app,...flags)=>run("codesign",["--verify",...flags,app]);
 const plainValid=app=>verify(app,"--deep","--strict").status===0;
 const pinned=app=>satisfies(app,requirement);
 // N-06: every native case reports on its own. One broken fixture must not hide
 // the others; any failure still fails the run at the end.
 const failed=[];
 const native=(name,body)=>{
  try{body();console.log("D292_CASE "+name+"=PASS");}
  catch(err){failed.push(name);console.log("D292_CASE "+name+"=FAIL "+String(err?.message??err).replace(/\s+/g," ").slice(0,900));}
 };
 if(e.D292_OFFICIAL==="1"){
  // The genuine SHA-pinned app through the product's own install command.
  const h=macHome("native-official"),spare=path.join(root,"official-copy","bb.app");
  let installed=false,copied=false;
  native("official-install-satisfies-pin",()=>{
   assert(pinnedTeam,"official Team ID is not pinned yet; read it from the identity step above");
   const r=spawnSync("bash",[script,"--install"],{env:{...e,HOME:h.home},encoding:"utf8",timeout:600000});
   assert.equal(r.status,0,"official install failed: "+brief(r));
   installed=true;
   assert(pinned(h.app),"official app must satisfy the pinned requirement");
  });
  native("official-copy",()=>{
   assert(installed,"official app not installed");
   fs.mkdirSync(path.dirname(spare));ok("ditto",[h.app,spare]);copied=true;
  });
  native("official-removed",()=>{
   assert(installed,"official app not installed");
   assertRemoved("native-official",h);
  });
  const fromSpare=name=>{
   assert(copied,"no copy of the official app");
   const c=macHome(name);fs.mkdirSync(path.dirname(c.app));ok("ditto",[spare,c.app]);putMarker(c);
   return c;
  };
  native("official-resigned-refused",()=>{
   // Official content re-signed ad hoc by somebody else.
   const c=fromSpare("native-official-resigned");
   ok("codesign",["--force","--deep","--sign","-",c.app]);
   assert(plainValid(c.app),"re-signed fixture must be validly signed");
   assertSignerRefused("native-official-resigned",c);
  });
  native("official-tampered-refused",()=>{
   const c=fromSpare("native-official-tampered"),extraFile=path.join(c.app,"Contents","Resources","d292-tamper.txt");
   put(extraFile,"tampered");
   assertSignerRefused("native-official-tampered",c);
   // Only the added file made the difference.
   fs.unlinkSync(extraFile);
   assertRemoved("native-official-untampered",c);
  });
  native("official-finder-info-refused-with-step",()=>{
   // F-05: Finder information on the main executable, as in Apple's QA1940.
   const c=fromSpare("native-official-finder-info"),exe=path.join(c.app,"Contents","MacOS","bb");
   ok("xattr",["-wx","com.apple.FinderInfo","4150504C3F3F3F3F"+"00".repeat(24),exe]);
   assert(!plainValid(c.app)&&verify(c.app,"--deep").status===0,"fixture must fail only the strict check: "+brief(verify(c.app,"--deep","--strict"))+"; "+brief(verify(c.app,"--deep")));
   const r=assertRefusedUntouched("native-official-finder-info",c);
   assert(r.output.includes("to the Trash yourself")&&r.output.includes("სანაგვეში"),"working step missing");
   fs.renameSync(c.app,path.join(c.home,"foreign-bb","trashed"));
   assertRemoved("native-official-finder-info-trashed",c);
  });
 }
 // A minimal bundle with the right bundle identifier and a real ad-hoc signature.
 const adhocHome=name=>{
  const h=macHome(name),exe=path.join(h.app,"Contents","MacOS","bb");
  put(path.join(h.app,"Contents","Info.plist"),'<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>dev.bb.desktop</string><key>CFBundleExecutable</key><string>bb</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>');
  fs.mkdirSync(path.dirname(exe));fs.copyFileSync("/usr/bin/true",exe);fs.chmodSync(exe,0o700);
  ok("codesign",["--force","--sign","-","--identifier","dev.bb.desktop",h.app]);
  putMarker(h);
  return h;
 };
 native("adhoc-refused",()=>{
  // The old check (signature validity only) accepted and deleted this bundle.
  const h=adhocHome("native-adhoc");
  assert(plainValid(h.app),"ad-hoc fixture must be validly signed");
  assertSignerRefused("native-adhoc",h);
 });
 native("foreign-publisher-refused",()=>{
  // Real Developer ID code of another publisher. Which preinstalled app still
  // passes the strict check varies by runner image, so take the first candidate
  // that qualifies and say why each other one did not. None is a failure. The
  // last one is the Node.js binary that runs this test.
  const candidates=["/Applications/Google Chrome.app","/Applications/Microsoft Edge.app","/Applications/Firefox.app","/Applications/Google Chrome for Testing.app",fs.realpathSync(process.execPath)];
  const withIdentity=(id,t)=>requirement.replace('"dev.bb.desktop"','"'+id+'"').replace('"'+team+'"','"'+t+'"');
  let foreign=null,id,foreignTeam;const log=[];
  for(const app of candidates){
   const reject=why=>log.push("D292_FOREIGN_CANDIDATE "+app+" rejected: "+why);
   if(!fs.existsSync(app)){reject("does not exist");continue;}
   const info=run("codesign",["-dv",app]).stderr??"";
   id=/^Identifier=([A-Za-z0-9.-]+)$/m.exec(info)?.[1];foreignTeam=/^TeamIdentifier=([A-Z0-9]{10})$/m.exec(info)?.[1];
   const identity="Identifier="+id+" TeamIdentifier="+foreignTeam;
   const strict=verify(app,"--deep","--strict");
   if(strict.status!==0){reject(identity+"; --deep --strict: "+brief(strict)+"; plain --verify: "+brief(verify(app)));continue;}
   if(!id||!foreignTeam){reject("no usable identity: "+identity);continue;}
   if(foreignTeam===team){reject("same team as the pin");continue;}
   const control=run("codesign",["--verify","--deep","--strict","-R","="+withIdentity(id,foreignTeam),app]);
   if(control.status!==0){reject(identity+"; its own identity does not satisfy the rule text: "+brief(control));continue;}
   log.push("D292_FOREIGN_CANDIDATE "+app+" selected: "+identity);foreign=app;break;
  }
  for(const line of log)console.log(line);
  assert(foreign,"no foreign Developer ID fixture qualifies: "+log.join(" | "));
  assert(!satisfies(foreign,withIdentity(id,team)),"wrong Team ID accepted");
  assert(!satisfies(foreign,withIdentity("dev.bb.desktop",foreignTeam)),"wrong bundle identifier accepted");
  assert(!pinned(foreign),"foreign publisher satisfied the pinned requirement");
  // The product's own check function, cut from the script under test.
  const text=fs.readFileSync(script,"utf8"),from=text.indexOf("\nmac_team_id='")+1,to=text.indexOf("\nmac_leftover=",from);
  assert(from>0&&to>from,"product identity check not found");
  const product=(wantId,wantTeam)=>{
   const part=text.slice(from,to).replace(/^mac_team_id='[A-Z0-9]{10}'$/m,"mac_team_id='"+wantTeam+"'").replace('identifier \\"dev.bb.desktop\\"','identifier \\"'+wantId+'\\"');
   const file=path.join(root,"product-identity-check-"+wantId+"-"+wantTeam+".sh");
   put(file,"set -euo pipefail\n"+part+'\nmac_app_identity_ok "$1"\n');
   return run("bash",[file,foreign]);
  };
  const same=product(id,foreignTeam);
  assert.equal(same.status,0,"product check rejects a genuine Developer ID app with matching pins: "+brief(same));
  for(const [name,wantId,wantTeam] of [["as shipped","dev.bb.desktop",team],["team differs",id,team],["identifier differs","dev.bb.desktop",foreignTeam]]){
   const r=product(wantId,wantTeam);
   assert(r.status===1&&r.stderr.includes("not the pinned BB publisher"),"product check, "+name+": not refused: "+brief(r));
  }
  console.log("D292_NATIVE_FOREIGN_TEAM_REQUIREMENT_REFUSED=PASS");
 });
 native("self-signed-copied-ou-refused",()=>{
  // R-04: a self-made certificate that copies the team OU, the bundle identifier
  // and even the Developer ID leaf OID. Only the Apple chain clauses tell it apart.
  const forged=adhocHome("native-self-signed"),work=path.join(root,"self-signed"),keychain=path.join(work,"d292.keychain-db"),pass=crypto.randomBytes(16).toString("hex");
  fs.mkdirSync(work,{mode:0o700});
  put(path.join(work,"cert.cnf"),"[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=D292 synthetic signer\nOU="+team+"\n[v3]\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\n1.2.840.113635.100.6.1.13=DER:05:00\n");
  const inWork=name=>path.join(work,name),ssl="/usr/bin/openssl";
  ok(ssl,["req","-x509","-newkey","rsa:2048","-nodes","-sha256","-days","2","-config",inWork("cert.cnf"),"-keyout",inWork("key.pem"),"-out",inWork("cert.pem")]);
  ok(ssl,["pkcs12","-export","-inkey",inWork("key.pem"),"-in",inWork("cert.pem"),"-out",inWork("id.p12"),"-passout","pass:"+pass]);
  const searchList=ok("security",["list-keychains","-d","user"]).split("\n").map(x=>x.trim().replace(/^"|"$/g,"")).filter(Boolean);
  try{
   ok("security",["create-keychain","-p",pass,keychain]);
   ok("security",["unlock-keychain","-p",pass,keychain]);
   ok("security",["import",inWork("id.p12"),"-k",keychain,"-P",pass,"-T","/usr/bin/codesign"]);
   ok("security",["set-key-partition-list","-S","apple-tool:,apple:","-s","-k",pass,keychain]);
   ok("security",["list-keychains","-d","user","-s",keychain,...searchList]);
   ok("codesign",["--force","--sign","D292 synthetic signer","--keychain",keychain,"--identifier","dev.bb.desktop",forged.app]);
  }finally{
   run("security",["list-keychains","-d","user","-s",...searchList]);
   run("security",["delete-keychain",keychain]);
  }
  // Control: apart from the Apple clauses this forgery satisfies the rule.
  assert(satisfies(forged.app,'identifier "dev.bb.desktop" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = "'+team+'"'),"self-signed fixture does not carry the copied identity");
  assertSignerRefused("native-self-signed-copied-ou",forged);
 });
 assert.deepEqual(failed,[],"native macOS cases failed");
}
