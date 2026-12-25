// D299: uninstall removes cli and candidate whole, so it must refuse, deleting
// nothing, when either holds something Suliko did not put there. No BB code runs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const dir=path.dirname(fileURLToPath(import.meta.url));
const win=process.platform==="win32",mac=process.platform==="darwin";
const root=process.getuid?.()===0;
// What an install without an inventory (rc.1 and later) left behind: the pinned
// candidate, BB's later build output, and npm's tree from the reviewed lock.
const hello=["package.json","app.test.tsx","app.tsx","i18n.test.tsx","i18n.ts","pnpm-lock.yaml","public-sdk-only.test.ts",
 "server.test.ts","server.ts","tsconfig.json","version-compat.test.ts","version-compat.ts","vitest.config.ts",
 "dist/server.js","dist/app.js","dist/app.css","dist/app.meta.json"].map(x=>"candidate/suliko-hello/"+x);
const npmTree=["package.json","package-lock.json","node_modules/.package-lock.json","node_modules/bb-app/package.json",
 "node_modules/bb-app/server/dist/start-server.js","node_modules/@parcel/watcher/index.js","node_modules/npm/node_modules/abbrev/a.js",
 "node_modules/.bin/bb","node_modules/.bin/bb.cmd","node_modules/.bin/bb.ps1"].map(x=>"cli/"+x);
const runtime=["dist/server.js.map","dist/server.meta.json","dist/.stage-Ab12Cd/app.js","dist/package.json","dist/.stage-Ab12Cd/package.json",".DS_Store"].map(x=>"candidate/suliko-hello/"+x)
 .concat("cli/.DS_Store","cli/node_modules/Thumbs.db","candidate/desktop.ini");

function fixture(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d299-")),repo=path.join(tmp,"repo"),home=path.join(tmp,"home");
 fs.cpSync(dir,path.join(repo,"scripts"),{recursive:true});
 // The only change to the script under test: the Node pin.
 const script=path.join(repo,"scripts","d165-user-provision.mjs"),source=fs.readFileSync(script,"utf8");
 const pin='process.versions.node!=="22.19.0"';
 assert.ok(source.includes(pin));
 fs.writeFileSync(script,source.replace(pin,'process.versions.node!=="'+process.versions.node+'"'));
 const sub=win?path.join(home,"SulikoIDE"):path.join(home,".local","share","suliko-ide");
 const setup=path.join(sub,"UserSetup"),data=path.join(sub,"UserData");
 const put=(rel,text="x")=>{const f=path.join(setup,...rel.split("/"));fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text);};
 const gui=win?path.join(home,"SulikoIDE","InstalledBB","bb.exe"):
  mac?path.join(home,"Applications","bb.app","Contents","MacOS","bb"):path.join(sub,"bb-0.49.0-x86_64.AppImage");
 const q=x=>"'"+x.replaceAll("'",win?"''":"'\\''")+"'";
 put(win?"launch-suliko.ps1":"launch-suliko.sh",win?"$ErrorActionPreference='Stop'\n$env:BB_DATA_DIR="+q(data)+"\n& "+q(gui)+"\nexit $LASTEXITCODE\n":
  "#!/usr/bin/env bash\nset -euo pipefail\nexport BB_DATA_DIR="+q(data)+"\nexec "+q(gui)+" \"$@\"\n");
 put(".suliko-owned-v1","SULIKO-IDE-OWN-PROVISION-v1 "+"a".repeat(64)+"\n");
 for(const f of [...hello,...npmTree])put(f);
 // npm links its commands on macOS and Linux.
 if(!win){
  const shim=path.join(setup,"cli","node_modules",".bin","bb");
  fs.unlinkSync(shim);fs.symlinkSync("../bb-app/server/dist/start-server.js",shim);
 }
 fs.mkdirSync(data,{recursive:true});fs.writeFileSync(path.join(data,"keep"),"user");
 const own=()=>{if(root)assert.equal(spawnSync("chown",["-R","-h","65534:65534",tmp]).status,0);};
 return {tmp,repo,home,setup,put,own,
  inventory(entries){put(".suliko-inventory-v1.json",typeof entries==="string"?entries:JSON.stringify(entries));},
  snapshot:()=>fs.readdirSync(setup,{recursive:true}).sort(),
  run(mode){
   own();
   const r=spawnSync(process.execPath,[script,mode],{cwd:tmp,encoding:"utf8",timeout:60000,
    env:{...process.env,HOME:home,LOCALAPPDATA:home},...(root?{uid:65534,gid:65534}:{})});
   assert.equal(fs.readFileSync(path.join(data,"keep"),"utf8"),"user");
   return r;
  },
  remove:()=>fs.rmSync(tmp,{recursive:true,force:true})};
}
function refused(f,name){
 const before=f.snapshot();
 for(const mode of ["--check-uninstall","--uninstall"]){
  const r=f.run(mode);
  // Exit 3: the setup scripts add no refusal text of their own.
  assert.equal(r.status,3,mode+": "+r.stdout+r.stderr);
  assert.match(r.stderr,/D165_SAFE_PROVISION_CAUSE=unexpected-setup-content-preserved /);
  assert.match(r.stderr,/did not put there, so nothing in it was deleted\. Move/);
  assert.match(r.stderr,/Suliko-ს არ ჩაუდია, ამიტომ იქ არაფერი წაშლილა/);
  assert.ok(r.stderr.includes(JSON.stringify(name)),"not named: "+r.stderr);
  assert.ok(!r.stderr.includes(f.tmp),"no user path in the output");
  assert.doesNotMatch(r.stderr,/support/i);
  assert.deepEqual(f.snapshot(),before,mode+": refusal changed files");
 }
}
function removed(f){
 for(const mode of ["--check-uninstall","--uninstall"]){const r=f.run(mode);assert.equal(r.status,0,mode+": "+r.stderr);}
 assert.equal(fs.existsSync(f.setup),false);
}
const scenario=(name,body)=>test(name,()=>{const f=fixture();try{body(f)}finally{f.remove()}});

scenario("D299 without an inventory: rc.1 tree with BB's and the OS's runtime files uninstalls",f=>{
 for(const x of runtime)f.put(x);
 removed(f);
});
scenario("D299 without an inventory: a half-removed tree still uninstalls",f=>{
 fs.rmSync(path.join(f.setup,"cli","node_modules"),{recursive:true});
 fs.rmSync(path.join(f.setup,"candidate","suliko-hello","app.tsx"));
 removed(f);
});
for(const [file,named] of [["cli/bb/bb.exe","cli/bb"],["cli/notes.txt","cli/notes.txt"],["candidate/my-bb/bb","candidate/my-bb"],
 ["cli/node_modules/my-bb/bb","cli/node_modules/my-bb"],["cli/node_modules/.bin/mine","cli/node_modules/.bin/mine"],
 ["cli/node_modules/@parcel/mine/a","cli/node_modules/@parcel/mine"],["candidate/suliko-hello/notes.txt","candidate/suliko-hello/notes.txt"],
 ["candidate/suliko-hello/dist/bb.exe","candidate/suliko-hello/dist/bb.exe"],["candidate/suliko-hello/dist/.stage-Ab12Cd/bb","candidate/suliko-hello/dist/.stage-Ab12Cd/bb"],
 ["cli/.DS_Store/bb","cli/.DS_Store"]])
scenario("D299 without an inventory: refuses a user's "+file,f=>{f.put(file,"user");refused(f,named);});
test("D299 refuses a user's link, without following it",{skip:win},()=>{
 const f=fixture();
 try{
  const own=path.join(f.tmp,"own");fs.mkdirSync(own);
  fs.symlinkSync(own,path.join(f.setup,"cli","mine"));
  refused(f,"cli/mine");
 }finally{f.remove()}
});
const all=[...hello,...npmTree].flatMap(x=>x.split("/").map((_,i,a)=>a.slice(0,i+1).join("/")));
scenario("D299 with an inventory: exactly its content and BB's build output uninstall",f=>{
 f.inventory([...new Set(all)]);for(const x of runtime)f.put(x);
 removed(f);
});
scenario("D299 with an inventory: refuses a file inside an npm package",f=>{
 f.inventory([...new Set(all)]);f.put("cli/node_modules/bb-app/my-bb","user");
 refused(f,"cli/node_modules/bb-app/my-bb");
});
// The plugin protection (D112) writes these beside its own files while BB runs, so no inventory lists them.
const guard=["d112-keep-plugins-off.mjs","node-path"].map(x=>"cli/suliko-protection/"+x),written=["state.json","state.json.tmp","message.txt"].map(x=>"cli/suliko-protection/"+x);
scenario("D299 with an inventory: what the plugin protection wrote later uninstalls",f=>{
 for(const x of [...guard,...written])f.put(x);
 f.inventory([...new Set(all),"cli/suliko-protection",...guard]);
 removed(f);
});
for(const mine of ["cli/suliko-protection/notes.txt","cli/message.txt","cli/suliko-protection/state.json.tmp.txt"])
scenario("D299 with an inventory: refuses a user's file near the plugin protection: "+mine,f=>{
 for(const x of [...guard,...written])f.put(x);
 f.inventory([...new Set(all),"cli/suliko-protection",...guard]);f.put(mine,"user");
 refused(f,mine);
});
scenario("D299 with an inventory of a setup without the plugin protection: its names are a user's files",f=>{
 f.inventory([...new Set(all),"cli/suliko-protection"]);f.put(written[0],"user");
 refused(f,written[0]);
});
for(const [name,text] of [["no JSON","{not json"],["an object",'{"cli":1}'],["a string",'"cli"'],["a number in it",'["cli",1]']])
scenario("D299 a damaged inventory ("+name+") deletes nothing and says so",f=>{
 f.inventory(text);
 const before=f.snapshot();
 for(const mode of ["--check-uninstall","--uninstall"]){
  const r=f.run(mode);
  assert.equal(r.status,3,r.stdout+r.stderr);
  assert.match(r.stderr,/D165_SAFE_PROVISION_CAUSE=invalid-setup-inventory /);
  assert.match(r.stderr,/list of its own plugin setup files is damaged, so nothing in the plugin setup folder was deleted\./);
  assert.match(r.stderr,/სია დაზიანებულია, ამიტომ პლაგინების საქაღალდეში არაფერი წაშლილა/);
  assert.deepEqual(f.snapshot(),before);
 }
});
scenario("D299 OS metadata that the user's file browser left in the folder itself does not block",f=>{
 for(const n of [".DS_Store","Thumbs.db","desktop.ini"])f.put(n);
 removed(f);
});
scenario("D299 a folder named like OS metadata in the folder itself is still refused",f=>{
 f.put(".DS_Store/mine","user");
 const before=f.snapshot(),r=f.run("--uninstall");
 assert.equal(r.status,1,r.stdout);assert.deepEqual(f.snapshot(),before);
});
scenario("D299 a rerun finishes after cli was already removed",f=>{
 fs.rmSync(path.join(f.setup,"cli"),{recursive:true});
 removed(f);
});
scenario("D299 a missing candidate folder is still refused",f=>{
 fs.rmSync(path.join(f.setup,"candidate"),{recursive:true});
 const before=f.snapshot(),r=f.run("--uninstall");
 assert.equal(r.status,1,r.stdout);assert.deepEqual(f.snapshot(),before);
});
// The real setup script around the helper. Its only change: the Node version it asks for.
function script(f,env={}){
 const name=win?"suliko-setup.ps1":"suliko-setup.sh",file=path.join(f.repo,"scripts",name),source=fs.readFileSync(file,"utf8");
 assert.ok(source.includes("'v22.19.0'")||source.includes('"v22.19.0"'));
 fs.writeFileSync(file,source.replaceAll("v22.19.0",process.version));
 const profile=path.join(f.tmp,"profile");fs.mkdirSync(profile,{recursive:true});
 f.own();
 return spawnSync(win?"pwsh":"bash",win?["-NoProfile","-NonInteractive","-File",file,"-Uninstall"]:[file,"--uninstall"],
  {cwd:f.tmp,encoding:"utf8",timeout:60000,env:{...process.env,HOME:f.home,LOCALAPPDATA:f.home,USERPROFILE:profile,...env},...(root?{uid:65534,gid:65534}:{})});
}
const onlyD299=r=>{
 assert.equal(r.status,3,r.stdout+r.stderr);
 assert.match(r.stderr,/Suliko uninstall stopped:/);
 assert.doesNotMatch(r.stdout+r.stderr,/D273|BB self-update|Recycle Bin/);
};
scenario("D299 the setup script adds no refusal text of its own",f=>{
 f.put("cli/mine","user");
 const before=f.snapshot();
 onlyD299(script(f));
 assert.deepEqual(f.snapshot(),before);
});
test("D299 the same when the item appears after the script's first check",{skip:win},()=>{
 const f=fixture();
 try{
  const bin=path.join(f.tmp,"bin");fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin,"node"),'#!/bin/bash\n[[ "$2" = --uninstall ]] && : >"'+path.join(f.setup,"cli","late")+'"\nexec "'+process.execPath+'" "$@"\n',{mode:0o755});
  onlyD299(script(f,{PATH:bin+path.delimiter+process.env.PATH}));
  assert.ok(fs.existsSync(path.join(f.setup,"cli","late"))&&fs.existsSync(path.join(f.setup,"cli","package.json")));
 }finally{f.remove()}
});
