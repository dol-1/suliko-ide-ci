// D298: every launcher Suliko writes must start stock BB with BB_TELEMETRY=false.
// BB 0.49.0 defaults telemetry to on. No real BB binary is executed here.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const dir=path.dirname(fileURLToPath(import.meta.url));
const read=n=>fs.readFileSync(path.join(dir,n),"utf8");
const win=process.platform==="win32";
// CI sets D298_REQUIRE=1: an environment that would skip must then fail instead.
const required=process.env.D298_REQUIRE==="1";
const probe='#!/usr/bin/env bash\nprintf "%s|%s" "${BB_TELEMETRY-unset}" "$*"\nprintf "%s|%s" "${BB_SERVER_BIND_HOST-unset}" "${BB_SERVER_URL-unset}" >&2\n';
// What a terminal inside the user's own BB could hand down, and what a launcher makes of it.
const foreign={BB_TELEMETRY:"true",BB_SERVER_BIND_HOST:"0.0.0.0",BB_SERVER_URL:"http://127.0.0.1:1"},pinnedEnv="127.0.0.1|unset";

function launcherText(isWin,gui,data,age=0){
 const src=read("d165-user-provision.mjs");
 const from=src.indexOf("function launcherText("),to=src.indexOf("function mainRecord(");
 assert.ok(from>=0&&to>from,"launcherText not found");
 return new Function("win","gui","data","protection",src.slice(from,to)+"return launcherText("+age+");")(isWin,gui,data,
  path.join(path.dirname(data),"UserSetup","cli","suliko-protection"));
}

test("D298 Windows user launcher sets telemetry off before starting bb.exe",()=>{
 const text=launcherText(true,"C:\\u\\bb.exe","C:\\u\\data");
 const set=text.indexOf("$env:BB_TELEMETRY='false'\n");
 assert.ok(set>=0&&set<text.indexOf("\n& "),"BB_TELEMETRY must be set before launch");
 // Also the loopback address, and no address of another BB that a terminal inside it hands down.
 const pin=text.indexOf("\n$env:BB_SERVER_BIND_HOST='127.0.0.1'\n$env:BB_SERVER_URL=$null\n");
 assert.ok(pin>=0&&pin<text.indexOf("\n& "),"BB_SERVER_BIND_HOST and BB_SERVER_URL must be set before launch");
});

// PowerShell's own rule: each of these characters ends a quoted text unless it is doubled.
test("D298 Windows user launcher names the right folders for a profile with any quote character",()=>{
 for(const quote of ["'","\u2018","\u2019","\u201a","\u201b"]){
  const gui="C:\\Users\\O"+quote+"Brien\\bb.exe",data="C:\\Users\\O"+quote+"Brien\\data",text=launcherText(true,gui,data);
  const read=start=>{
   let out="",i=text.indexOf(start)+start.length;
   const isQuote=c=>/['\u2018-\u201b]/.test(c??"");
   assert.ok(isQuote(text[i++]));
   for(;!isQuote(text[i])||isQuote(text[i+1]);i++){if(isQuote(text[i]))i++;assert.ok(i<text.length);out+=text[i]}
   assert.equal(text[i+1],"\n","nothing follows the quoted text");
   return out;
  };
  assert.equal(read("$env:BB_DATA_DIR="),data);assert.equal(read("\n& "),gui);
 }
});
test("D298 macOS/Linux user launcher overrides an inherited opt-in",{skip:win},()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d298-"));
 try{
  const gui=path.join(tmp,"gui"),launch=path.join(tmp,"launch-suliko.sh");
  fs.writeFileSync(gui,probe,{mode:0o700});
  fs.writeFileSync(launch,launcherText(false,gui,path.join(tmp,"data")),{mode:0o700});
  // A stand-in for the plugin protection: without one the launcher prints that it is missing.
  const keep=path.join(tmp,"UserSetup","cli","suliko-protection");fs.mkdirSync(keep,{recursive:true});
  fs.writeFileSync(path.join(keep,"node-path"),"/bin/true");
  const out=spawnSync("bash",[launch,"a"],{encoding:"utf8",env:{...process.env,...foreign}});
  assert.equal(out.stdout,"false|a");assert.equal(out.stderr,pinnedEnv);
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});

// Runs the real stage script against a stand-in asset: only the pinned digest is
// substituted. The script refuses root, so a root test process drops to nobody.
test("D298 Linux suliko-bb-desktop launcher starts BB with telemetry off",
 {skip:!(process.platform==="linux"&&process.arch==="x64")},()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d298-stage-"));
 try{
  const home=path.join(tmp,"home"),cache=path.join(home,".cache","suliko-ide");
  fs.mkdirSync(cache,{recursive:true});
  const asset="bb-0.49.0-x86_64.AppImage";
  const sha=crypto.createHash("sha256").update(probe).digest("hex");
  const original=read("suliko-stage-linux.sh");
  const pinned="8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770";
  assert.ok(original.includes("sha='"+pinned+"'"));
  const script=path.join(tmp,"stage.sh");
  fs.writeFileSync(script,original.replace(pinned,sha));
  // D112: the stage script checks the BB data before it puts a BB in place.
  for(const f of ["d112-bb-data-check.sh","d112-bb-data-guard.mjs"])fs.copyFileSync(path.join(dir,f),path.join(tmp,f));
  fs.writeFileSync(path.join(cache,asset),probe);
  fs.writeFileSync(path.join(cache,".suliko-managed-"+asset+".sha256"),"SULIKO-IDE-VERIFIED-v1 "+asset+" "+sha+"\n");
  const root=process.getuid()===0;
  if(root)for(const p of [tmp,home,path.join(home,".cache"),cache,script,path.join(cache,asset),path.join(cache,".suliko-managed-"+asset+".sha256")])
   fs.chownSync(p,65534,65534);
  const run=(cmd,args,extra={})=>spawnSync(cmd,args,{encoding:"utf8",cwd:tmp,
   env:{PATH:process.env.PATH,HOME:home,...extra},...(root?{uid:65534,gid:65534}:{})});
  const stage=mode=>run("bash",[script,mode]);
  const link=path.join(home,".local","bin","suliko-bb-desktop");
  const sub=path.join(home,".local","share","suliko-ide"),app="bb-x86_64.AppImage";
  const staged=path.join(sub,app),oldStaged=path.join(sub,asset);
  // D111: the bare link belongs to the older layout, so its file name and marker go with it.
  const makeOld=()=>{
   fs.renameSync(staged,oldStaged);fs.unlinkSync(path.join(sub,".suliko-owned-stage-"+app+".sha256"));
   const marker=path.join(sub,".suliko-owned-stage-"+asset+".sha256");
   fs.writeFileSync(marker,"SULIKO-IDE-STAGE-v1 "+asset+" "+sha+"\n");if(root)fs.chownSync(marker,65534,65534);
   fs.unlinkSync(link);fs.symlinkSync(oldStaged,link);
  };
  const launch=()=>{const r=run(link,["a b"],foreign);assert.equal(r.stderr,pinnedEnv);return r.stdout;};

  assert.equal(stage("--stage").status,0);
  assert.equal(launch(),"false|a b");
  assert.equal(stage("--stage").status,0,"restage is idempotent");

  // Reads, or with text replaces the content of, an existing regular file. The path is
  // opened once, never through a link; type check and access use that same descriptor.
  function regular(file,text){
   const access=text===undefined?fs.constants.O_RDONLY:fs.constants.O_RDWR;
   const fd=fs.openSync(file,access|(fs.constants.O_NOFOLLOW??0));
   try{
    assert.ok(fs.fstatSync(fd).isFile(),"not a regular file");
    if(text===undefined)return fs.readFileSync(fd,"utf8");
    fs.ftruncateSync(fd);fs.writeFileSync(fd,text);
   }finally{fs.closeSync(fd)}
  }
  // An owned pre-D298 symlink is replaced, not left launching without the setting.
  makeOld();
  assert.equal(stage("--stage").status,0);
  const good=regular(link);
  assert.equal(launch(),"false|a b");

  // A modified or foreign launcher is neither overwritten nor deleted.
  regular(link,"foreign\n");
  assert.notEqual(stage("--stage").status,0);
  assert.notEqual(stage("--remove-stage").status,0);
  assert.equal(regular(link),"foreign\n");
  regular(link,good);
  assert.equal(stage("--remove-stage").status,0);
  assert.equal(fs.existsSync(link),false);
  assert.equal(fs.existsSync(staged),false);

  // A pre-D298 symlink install can still be removed directly.
  assert.equal(stage("--stage").status,0);
  makeOld();
  assert.equal(stage("--remove-stage").status,0);
  assert.equal(fs.existsSync(oldStaged),false);
  assert.throws(()=>fs.lstatSync(link),{code:"ENOENT"});
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});

// Real uninstall code against an owned setup folder; no BB binary is involved.
// The script pins Node 22.19.0 and refuses root, so neither can be faked here.
test("D298 uninstall accepts only the exact pre-D298 launcher of the same path",
 {skip:!required&&(process.versions.node!=="22.19.0"||process.getuid?.()===0)},()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d298-უსახლო o'x-"));
 try{
  const sub=win?path.join(tmp,"SulikoIDE"):path.join(tmp,".local","share","suliko-ide");
  const root=path.join(sub,"UserSetup"),data=path.join(sub,"UserData");
  const gui=win?path.join(tmp,"SulikoIDE","InstalledBB","bb.exe"):
   process.platform==="darwin"?path.join(tmp,"Applications","bb.app","Contents","MacOS","bb"):
   path.join(sub,"bb-x86_64.AppImage");
  // D111: Linux launchers up to then started the versioned file name.
  const oldGui=process.platform==="linux"?path.join(sub,"bb-0.49.0-x86_64.AppImage"):gui;
  const now=launcherText(win,gui,data);
  // Literal rc.1 text, independent of the function under test.
  const legacyFor=d=>win?
   "$ErrorActionPreference='Stop'\n$env:BB_DATA_DIR='"+d.replaceAll("'","''")+"'\n& '"+oldGui.replaceAll("'","''")+"'\nexit $LASTEXITCODE\n":
   "#!/usr/bin/env bash\nset -euo pipefail\nexport BB_DATA_DIR='"+d.replaceAll("'","'\\''")+"'\nexec '"+oldGui.replaceAll("'","'\\''")+"' \"$@\"\n";
  const legacy=legacyFor(data);
  // Each older text is today's without exactly the lines that came later; the oldest is spelled out above.
  const beforeD112=launcherText(win,gui,data,1),before=beforeD112.replace(win?"$env:BB_SERVER_BIND_HOST='127.0.0.1'\n$env:BB_SERVER_URL=$null\n":
   "export BB_SERVER_BIND_HOST=127.0.0.1\nunset BB_SERVER_URL\n","");
  assert.equal(before.replace(win?"$env:BB_TELEMETRY='false'\n":"export BB_TELEMETRY=false\n","").replace(path.basename(gui),path.basename(oldGui)),legacy);
  assert.ok(new Set([now,beforeD112,before,legacy]).size===4);
  const attempt=text=>{
   fs.rmSync(root,{recursive:true,force:true});
   for(const d of ["cli","candidate"])fs.mkdirSync(path.join(root,d),{recursive:true});
   fs.mkdirSync(data,{recursive:true});fs.writeFileSync(path.join(data,"keep"),"user");
   fs.writeFileSync(path.join(root,win?"launch-suliko.ps1":"launch-suliko.sh"),text);
   fs.writeFileSync(path.join(root,".suliko-owned-v1"),"SULIKO-IDE-OWN-PROVISION-v1 "+"a".repeat(64)+"\n");
   const out=spawnSync(process.execPath,[path.join(dir,"d165-user-provision.mjs"),"--uninstall"],
    {encoding:"utf8",env:{...process.env,HOME:tmp,LOCALAPPDATA:tmp}});
   assert.equal(fs.readFileSync(path.join(data,"keep"),"utf8"),"user");
   return {status:out.status,err:out.stderr,left:fs.existsSync(root)};
  };
  for(const [name,text] of [["current",now],["before the plugin protection",beforeD112],["D298, before the loopback address",before],["pre-D298",legacy]]){
   const r=attempt(text);
   assert.equal(r.status,0,name+": "+r.err);assert.equal(r.left,false,name);
  }
  for(const [name,text] of [
   ["appended line",legacy+"echo x\n"],["missing final newline",legacy.slice(0,-1)],
   ["CRLF",legacy.replaceAll("\n","\r\n")],["other data path",legacyFor(data+"2")],
   ["telemetry on",now.replace(win?"='false'":"=false",win?"='true'":"=true")],
   ["invalid UTF-8",Buffer.concat([Buffer.from(legacy),Buffer.from([0xff])])],
  ]){
   const r=attempt(text);
   assert.equal(r.status,1,name);assert.match(r.err,/modified-launcher-preserved/,name);
   assert.equal(r.left,true,name);
  }
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});

// Evaluates the real function against a stand-in for BB's command: no BB code runs.
test("D298 provisioning saves the opt-out only when the user has set nothing",()=>{
 const src=read("d165-user-provision.mjs");
 const from=src.indexOf("function userSetTelemetry("),to=src.indexOf("function mainRecord(");
 assert.ok(from>=0&&to>from,"persistTelemetryOff not found");
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d298-env-"));
 try{
  const persist=new Function("data","path","fs","fail","readRegular",src.slice(from,to)+"return persistTelemetryOff;")
   (tmp,path,fs,category=>{throw Error(category)},f=>fs.readFileSync(f));
  const file=path.join(tmp,"env.json");
  const calls=()=>{const seen=[];persist(a=>seen.push(a));return seen};
  const set=[["env","set","BB_TELEMETRY","false","--data-dir",tmp]];
  assert.deepEqual(calls(),set,"no file");
  for(const text of ['{}','{"env":{"OTHER":"1"}}']){
   fs.writeFileSync(file,text);assert.deepEqual(calls(),set,text);
  }
  for(const value of ["true","false","0",""]){
   const text=JSON.stringify({env:{BB_TELEMETRY:value}});
   fs.writeFileSync(file,text);assert.deepEqual(calls(),[],text);
   assert.equal(fs.readFileSync(file,"utf8"),text);
  }
  fs.writeFileSync(file,"not json");
  assert.throws(()=>persist(()=>assert.fail("must not write")),/unusable-bb-env-file/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});

// Real setup script in a scratch repo with its own reviewed-candidate pins. The
// synthetic candidate stops at the manifest check, before npm or any BB code.
test("D298 setup refuses an unusable env.json before creating UserSetup",
 {skip:!required&&(process.versions.node!=="22.19.0"||process.getuid?.()===0)},()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d298-pre-"));
 try{
  const repo=path.join(tmp,"repo"),rc=path.join(repo,"marketplace","rc"),src=path.join(tmp,"suliko-hello");
  fs.cpSync(dir,path.join(repo,"scripts"),{recursive:true});
  fs.cpSync(path.join(dir,"..","config","bb-compat"),path.join(repo,"config","bb-compat"),{recursive:true});
  fs.mkdirSync(rc,{recursive:true});fs.mkdirSync(src);
  fs.writeFileSync(path.join(src,"package.json"),"{}");
  for(let i=0;i<10;i++)fs.writeFileSync(path.join(src,"f"+i),"x");
  const tar=spawnSync("tar",["-czf","c.tar.gz","suliko-hello"],{cwd:tmp});
  assert.equal(tar.status,0);
  // Windows runs a tar.exe of the working folder before its own: setup must not work there.
  if(win)fs.copyFileSync(process.execPath,path.join(tmp,"tar.exe"));
  const archive=path.join(tmp,"c.tar.gz");
  const sha=crypto.createHash("sha256").update(fs.readFileSync(archive)).digest("hex");
  fs.writeFileSync(path.join(rc,"EXPECTED_SHA"),"a".repeat(40)+"\n");
  fs.writeFileSync(path.join(rc,"EXPECTED_SHA.candidate"),"sha256="+sha+"\n");
  const sub=win?path.join(tmp,"SulikoIDE"):path.join(tmp,".local","share","suliko-ide");
  const root=path.join(sub,"UserSetup"),file=path.join(sub,"UserData","env.json");
  const gui=win?path.join(tmp,"SulikoIDE","InstalledBB","bb.exe"):
   process.platform==="darwin"?path.join(tmp,"Applications","bb.app","Contents","MacOS","bb"):
   path.join(sub,"bb-x86_64.AppImage");
  for(const f of [gui,file])fs.mkdirSync(path.dirname(f),{recursive:true});
  fs.writeFileSync(gui,"stand-in, never executed");
  const install=()=>spawnSync(process.execPath,[path.join(repo,"scripts","d165-user-provision.mjs"),
   "--install","--plugin-sha",sha,"--candidate-file",archive],
   {encoding:"utf8",env:{...process.env,HOME:tmp,LOCALAPPDATA:tmp}});
  const target=path.join(tmp,"linked.json");
  fs.writeFileSync(target,"{}");
  const bad=[["empty",""],["malformed","{not json"],["not an object","[]"],["unknown key",'{"other":1}'],
   ["env not an object",'{"env":null}'],["value not a string",'{"env":{"A":1}}'],["symlink",null]];
  for(const [name,text] of bad){
   fs.rmSync(file,{force:true});
   if(text===null)fs.symlinkSync(target,file);else fs.writeFileSync(file,text);
   const r=install();
   assert.equal(r.status,1,name);
   assert.match(r.stderr,/D165_SAFE_PROVISION_CAUSE=unusable-bb-env-file /,name);
   assert.equal(fs.existsSync(root),false,name+": UserSetup created");
   if(text!==null)assert.equal(fs.readFileSync(file,"utf8"),text,name);
  }
  assert.equal(fs.readFileSync(target,"utf8"),"{}");
  // Fixed file: the retry gets past the check and on to the synthetic manifest.
  fs.rmSync(file);fs.writeFileSync(file,'{"env":{"BB_TELEMETRY":"true"}}');
  assert.match(install().stderr,/D165_SAFE_PROVISION_CAUSE=unreviewed-candidate-manifest /);
  assert.equal(fs.readFileSync(file,"utf8"),'{"env":{"BB_TELEMETRY":"true"}}');
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
