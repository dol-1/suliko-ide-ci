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
  // Only the genuine signed app bundle contains framework symlinks.
  if(entry.isSymbolicLink()&&rel.includes("bb.app"+path.sep))return [[rel,"link "+fs.readlinkSync(f)]];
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
function putOwnedSetup(sub,home,local){
 const data=path.join(sub,"UserData"),setup=path.join(sub,"UserSetup");
 const gui=win?path.join(local,"SulikoIDE","InstalledBB","bb.exe"):
  mac?path.join(home,"Applications","bb.app","Contents","MacOS","bb"):path.join(sub,"bb-0.49.0-x86_64.AppImage");
 const text=win?"$ErrorActionPreference='Stop'\n$env:BB_DATA_DIR='"+data+"'\n& '"+gui+"'\nexit $LASTEXITCODE\n":
  "#!/usr/bin/env bash\nset -euo pipefail\nexport BB_DATA_DIR='"+data+"'\nexec '"+gui+"' \"$@\"\n";
 const bytes=["owned cli","owned candidate",text,"SULIKO-IDE-OWN-PROVISION-v1 "+"a".repeat(64)+"\n"];
 setupNames.forEach((name,i)=>put(path.join(setup,...name.split("/")),bytes[i]));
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
// D292 macOS removal rule. Each case has a valid Suliko marker, an owned plugin
// setup and a verified-looking bundle; only signer identity and timing differ.
const macAsset="bb-0.49.0-arm64.dmg",macSha="5bebb0b635c1c8b14e549fe3799152d8a6375bb2e8259be328897e1906f63e17";
let script=path.join(e.GITHUB_WORKSPACE,"scripts/suliko-setup.sh");
const source=win?"":fs.readFileSync(script,"utf8");
const pinnedTeam=/^mac_team_id='([A-Z0-9]{10})'$/m.exec(source)?.[1];
const team=pinnedTeam??"STUBTEAM01";
const requirement=/^mac_requirement="(.+)"$/m.exec(source)?.[1].replaceAll('\\"','"').replace("$mac_team_id",team);
function macHome(name){
 const home=path.join(root,name),sub=path.join(home,".local","share","suliko-ide");
 put(path.join(sub,"UserData","sentinel"),"user-data");
 put(path.join(home,"foreign-bb","sentinel"),"foreign bb preserved");
 putOwnedSetup(sub,home);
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
 assert(requirement?.includes('subject.OU] = "'+team+'"'),"pinned requirement missing");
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
 tool("codesign",`req=""; app=""
while [[ $# -gt 0 ]]; do case "$1" in -R) req="$2"; shift 2;; -*) shift;; *) app="$1"; shift;; esac; done
echo x >>"$D292_CALLS"; n="$(wc -l <"$D292_CALLS" | tr -d ' ')"
if [[ "$n" = 2 ]]; then
 case "\${D292_SECOND:-}" in
  invalid) exit 1;;
  term) kill -TERM "$PPID"; exit 1;;
  respawn) mkdir -p "$HOME/Applications/bb.app"; echo successor >"$HOME/Applications/bb.app/new";;
 esac
fi
[[ -f "$app/SIGNER" ]] || exit 1
read -r team id <"$app/SIGNER"
[[ -z "$req" ]] && exit 0
[[ "$req" = "="* && "$req" = *"identifier \\"$id\\""* && "$req" = *"subject.OU] = \\"$team\\""* ]]
`);
 tool("node",`[[ "\${D292_NODE_FAIL:-}" = term && "$2" = --uninstall ]] && { kill -TERM "$PPID"; exit 1; }\n[[ "\${D292_NODE_FAIL:-}" = 1 && "$2" = --uninstall ]] && exit 1\nexec "${realNode}" "$@"\n`);
 const good=team+" dev.bb.desktop";
 const make=(name,signer,extra={})=>{
  const h=macHome("stub-"+name);
  put(path.join(h.app,"Contents","MacOS","bb"),"synthetic");fs.chmodSync(path.join(h.app,"Contents","MacOS","bb"),0o700);
  if(signer)put(path.join(h.app,"SIGNER"),signer+"\n");
  putMarker(h);
  return [h,{PATH:bin+path.delimiter+e.PATH,D292_CALLS:path.join(root,"calls-"+name),...extra}];
 };
 for(const [name,signer] of [["adhoc","- dev.bb.desktop"],["foreign-team","ABCDE12345 dev.bb.desktop"],["foreign-bundle-id",team+" dev.other.app"],["unsigned",null]])
  assertRefusedUntouched("stub-"+name,...make(name,signer));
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
 if(!pinnedTeam){
  const copy=script;script=path.join(e.GITHUB_WORKSPACE,"scripts/suliko-setup.sh");
  assertRefusedUntouched("stub-unpinned-build",...make("unpinned-build",good));
  script=copy;
 }
 // G-01: the verdict changes between the check and the removal.
 assertRefusedUntouched("stub-late-invalid",...make("late-invalid",good,{D292_SECOND:"invalid"}));
 assertRefusedUntouched("stub-interrupted",...make("interrupted",good,{D292_SECOND:"term"}),143);
 assertRemoved("stub-pinned-identity",...make("pinned-identity",good));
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
}
if(mac){
 // Without a pin this stays the synthetic-team copy: the refusal must come from
 // the real codesign requirement check, not from the empty-pin guard.
 const run=(file,args)=>spawnSync(file,args,{encoding:"utf8",timeout:300000,stdio:["ignore","pipe","pipe"]});
 const ok=(file,args)=>{const r=run(file,args);assert.equal(r.status,0,path.basename(file)+" failed");return r.stdout;};
 const satisfies=(app,req)=>run("codesign",["--verify","--deep","--strict","-R","="+req,app]).status===0;
 const plainValid=app=>run("codesign",["--verify","--deep","--strict",app]).status===0;
 const pinned=app=>satisfies(app,requirement);
 // Real ad-hoc signature with the right bundle identifier: the old check
 // (signature validity only) accepted and deleted exactly this bundle.
 const adhoc=macHome("native-adhoc"),exe=path.join(adhoc.app,"Contents","MacOS","bb");
 put(path.join(adhoc.app,"Contents","Info.plist"),'<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>dev.bb.desktop</string><key>CFBundleExecutable</key><string>bb</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>');
 fs.mkdirSync(path.dirname(exe));fs.copyFileSync("/usr/bin/true",exe);fs.chmodSync(exe,0o700);
 ok("codesign",["--force","--sign","-","--identifier","dev.bb.desktop",adhoc.app]);
 assert(plainValid(adhoc.app),"ad-hoc fixture must be validly signed");
 putMarker(adhoc);
 assertRefusedUntouched("native-adhoc",adhoc);
 // Real Developer ID app of another publisher against the exact pinned rule.
 const foreign="/Applications/Google Chrome.app";
 assert(plainValid(foreign),"foreign Developer ID fixture must be validly signed");
 // Positive control: the same rule text with that app's own identity must pass,
 // otherwise a malformed requirement would make every refusal look correct.
 const info=run("codesign",["-dv",foreign]).stderr;
 const foreignId=/^Identifier=(.+)$/m.exec(info)?.[1],foreignTeam=/^TeamIdentifier=([A-Z0-9]{10})$/m.exec(info)?.[1];
 assert(foreignId&&foreignTeam&&foreignTeam!==team,"foreign identity unreadable");
 const own=requirement.replace('"dev.bb.desktop"','"'+foreignId+'"').replace('"'+team+'"','"'+foreignTeam+'"');
 assert(satisfies(foreign,own),"requirement shape rejects a genuine Developer ID app");
 assert(!satisfies(foreign,own.replace('"'+foreignId+'"','"dev.bb.desktop"')),"wrong bundle identifier accepted");
 assert(!satisfies(foreign,own.replace('"'+foreignTeam+'"','"'+team+'"')),"wrong Team ID accepted");
 assert(!pinned(foreign),"foreign publisher satisfied the pinned requirement");
 console.log("D292_NATIVE_FOREIGN_TEAM_REQUIREMENT_REFUSED=PASS");
 if(e.D292_OFFICIAL==="1"){
  assert(pinnedTeam,"official Team ID is not pinned yet; read it from the identity step above");
  // The genuine SHA-pinned app through the product's own install command.
  const h=macHome("native-official"),setup=args=>spawnSync("bash",[script,...args],{env:{...e,HOME:h.home},encoding:"utf8",timeout:600000});
  assert.equal(setup(["--install"]).status,0,"official install failed");
  assert(pinned(h.app),"official app must satisfy the pinned requirement");
  // Official content re-signed ad hoc by somebody else.
  const forged=macHome("native-official-resigned");
  fs.mkdirSync(path.dirname(forged.app));ok("ditto",[h.app,forged.app]);
  ok("codesign",["--force","--deep","--sign","-",forged.app]);
  assert(plainValid(forged.app),"re-signed fixture must be validly signed");
  putMarker(forged);
  assertRefusedUntouched("native-official-resigned",forged);
  const extraFile=path.join(h.app,"Contents","Resources","d292-tamper.txt");
  put(extraFile,"tampered");
  assertRefusedUntouched("native-official-tampered",h);
  fs.unlinkSync(extraFile);
  assertRemoved("native-official",h);
 }
}
