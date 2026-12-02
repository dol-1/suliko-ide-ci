// D273 native synthetic refusal fixtures: no actual installer or network.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import crypto from "node:crypto";
const e=process.env,win=process.platform==="win32",mac=process.platform==="darwin";
assert(e.GITHUB_ACTIONS==="true"&&e.GITHUB_REPOSITORY==="dol-1/suliko-ide-ci");
assert(path.isAbsolute(e.RUNNER_TEMP)&&path.isAbsolute(e.GITHUB_WORKSPACE));
const root=fs.mkdtempSync(path.join(e.RUNNER_TEMP,"d273-"));
const put=(f,bytes)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes,{flag:"wx"});};
function snapshot(dir,base=dir){
 return fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0).flatMap(entry=>{
  const f=path.join(dir,entry.name),rel=path.relative(base,f);
  if(entry.isDirectory())return [[rel,"dir"],...snapshot(f,base)];
  assert(entry.isFile(),"unexpected nonregular fixture entry");
  const fd=fs.openSync(f,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
  try{
   assert(fs.fstatSync(fd).isFile(),"unexpected nonregular open fixture");
   return [[rel,crypto.createHash("sha256").update(fs.readFileSync(fd)).digest("hex")]];
  }finally{fs.closeSync(fd);}
 });
}
for(const scenario of (win?["marker","payload","marker-directory"]:["marker","payload","native-marker","native-payload"])){
 const home=path.join(root,scenario),local=path.join(home,"Local"),roam=path.join(home,"Roaming");
 fs.mkdirSync(local,{recursive:true});fs.mkdirSync(roam);
 const sub=win?path.join(local,"SulikoIDE"):path.join(home,".local","share","suliko-ide");
 put(path.join(sub,"UserData","sentinel"),"user-data");
 put(path.join(sub,"UserSetup","untracked-sentinel"),"foreign provision preserved");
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
 if(win)fs.mkdirSync(profile);
 const before=snapshot(home);
 const cmd=win?"pwsh":"bash",args=win?["-NoProfile","-NonInteractive","-File",path.join(e.GITHUB_WORKSPACE,"scripts/suliko-setup.ps1"),"-Uninstall"]:[path.join(e.GITHUB_WORKSPACE,"scripts/suliko-setup.sh"),"--uninstall"];
 const r=spawnSync(cmd,args,{env:{...e,HOME:home,USERPROFILE:profile,LOCALAPPDATA:local,APPDATA:roam},encoding:"utf8",timeout:60000,windowsHide:true});
 assert(!r.error&&r.signal===null&&typeof r.status==="number"&&r.status!==0);
 const output=r.stdout+"\n"+r.stderr;
 const en=output.includes("D273 uninstall refused:"),ka=output.includes("D273 დეინსტალაციაზე უარი:");
 console.log("D273_MESSAGE_DIAG "+scenario+" en="+en+" ka="+ka+" path-refusal="+output.includes("Refusing linked/non-directory Suliko installation path")+" d202-refusal="+output.includes("D202 refused changed uninstaller executable")+" marker-refusal="+output.includes("ownership marker")+" unsupported-path="+output.includes("NSIS target path has unsupported whitespace/quote"));
 assert(en&&ka,"fixed bilingual refusal missing");
 assert.deepEqual(snapshot(home),before,"refusal changed files");
 console.log("D273_NATIVE_"+scenario.toUpperCase()+"_REFUSAL_NO_FILE_CHANGE=PASS");
}
