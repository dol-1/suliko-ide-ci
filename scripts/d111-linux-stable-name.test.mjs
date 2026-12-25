// D111: BB's updater keeps an AppImage's file name only if the name holds no version.
// Suliko therefore stages it as bb-x86_64.AppImage. These tests run the real setup,
// stage and provision scripts; only the pinned digest and the Node pin are replaced,
// so a small stand-in takes BB's place. The real BB is covered by
// d111-linux-selfupdate-proof.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const dir=path.dirname(fileURLToPath(import.meta.url));
const root=process.getuid?.()===0;
const linux=process.platform==="linux"&&process.arch==="x64";
// CI sets D111_REQUIRE=1: an environment that would skip must then fail instead.
if(process.env.D111_REQUIRE==="1")assert.ok(linux,"D111 needs Linux x64");
const it=(name,fn)=>test("D111 "+name,{skip:!linux},fn);
const pinned="8349ab773715624fec5082739c817d2a15809504699d34b47d3d9dfbe60fc770";
const asset="bb-0.49.0-x86_64.AppImage",stable="bb-x86_64.AppImage",updated="bb-0.52.0-x86_64.AppImage";
const bb=v=>'#!/usr/bin/env bash\nprintf "'+v+'|%s|%s|%s" "${BB_TELEMETRY-unset}" "${BB_DATA_DIR-unset}" "$*"\n';
const sha=crypto.createHash("sha256").update(bb("0.49.0")).digest("hex");
const exists=f=>{try{fs.lstatSync(f);return true}catch{return false}};

function fixture(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d111-")),repo=path.join(tmp,"repo","scripts"),home=path.join(tmp,"home o'x");
 fs.cpSync(dir,repo,{recursive:true});
 const patch=(name,from,to)=>{
  const f=path.join(repo,name),text=fs.readFileSync(f,"utf8");
  assert.ok(text.includes(from),name+": "+from);fs.writeFileSync(f,text.replaceAll(from,to));
 };
 for(const name of ["suliko-setup.sh","suliko-stage-linux.sh","suliko-linux-preview.sh"])patch(name,pinned,sha);
 patch("d165-user-provision.mjs",'process.versions.node!=="22.19.0"','process.versions.node!=="'+process.versions.node+'"');
 patch("suliko-setup.sh",'"v22.19.0"','"'+process.version+'"');
 const sub=path.join(home,".local","share","suliko-ide"),cache=path.join(home,".cache","suliko-ide");
 const f={tmp,home,sub,cache,stage:path.join(sub,stable),owner:path.join(sub,".suliko-owned-stage-"+stable+".sha256"),
  oldStage:path.join(sub,asset),oldOwner:path.join(sub,".suliko-owned-stage-"+asset+".sha256"),
  link:path.join(home,".local","bin","suliko-bb-desktop"),setup:path.join(sub,"UserSetup"),data:path.join(sub,"UserData"),
  put(file,text,mode=0o600){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text,{mode});},
  fillCache(){
   f.put(path.join(cache,asset),bb("0.49.0"));
   f.put(path.join(cache,".suliko-managed-"+asset+".sha256"),"SULIKO-IDE-VERIFIED-v1 "+asset+" "+sha+"\n");
  },
  run(cmd,args,env={}){
   if(root)assert.equal(spawnSync("chown",["-R","-h","65534:65534",tmp]).status,0);
   const r=spawnSync(cmd,args,{cwd:tmp,encoding:"utf8",timeout:60000,
    env:{PATH:path.dirname(process.execPath)+":/usr/bin:/bin",HOME:home,...env},...(root?{uid:65534,gid:65534}:{})});
   assert.ok(!r.error,String(r.error));
   return {...r,all:r.stdout+r.stderr};
  },
  script:(name,...args)=>f.run("bash",[path.join(repo,name),...args]),
  install:()=>f.script("suliko-setup.sh","--install"),
  uninstall:()=>f.script("suliko-setup.sh","--uninstall"),
  launch:(file=f.link,env={BB_TELEMETRY:"true"})=>f.run("bash",[file,"a b"],env),
  // The naming rule of electron-updater 6.8.11, AppImageUpdater.doInstall.
  selfUpdate(file){
   fs.unlinkSync(file);
   const target=/\d+\.\d+\.\d+/.test(path.basename(file))?path.join(path.dirname(file),updated):file;
   f.put(target,bb("0.52.0"),0o755);
   return target;
  },
  // What rc.1 (a bare link) and the scripts up to D111 (a wrapper) left behind.
  old(kind){
   f.put(f.oldStage,bb("0.49.0"),0o700);f.put(f.oldOwner,"SULIKO-IDE-STAGE-v1 "+asset+" "+sha+"\n");
   fs.mkdirSync(path.dirname(f.link),{recursive:true});
   if(kind==="rc.1")fs.symlinkSync(f.oldStage,f.link);
   else f.put(f.link,'#!/usr/bin/env bash\nexport BB_TELEMETRY=false\nexec "$HOME/.local/share/suliko-ide/'+asset+'" "$@"\n',0o700);
   f.fillCache();
  },
  // An owned plugin setup with the launcher that the given script version wrote.
  putSetup(kind){
   const q=x=>"'"+x.replaceAll("'","'\\''")+"'",telemetry=kind==="rc.1"?"":"export BB_TELEMETRY=false\n";
   const gui=kind==="new"?f.stage:f.oldStage;
   f.put(path.join(f.setup,"launch-suliko.sh"),"#!/usr/bin/env bash\nset -euo pipefail\nexport BB_DATA_DIR="+q(f.data)+"\n"+telemetry+"exec "+q(gui)+' "$@"\n',0o700);
   f.put(path.join(f.setup,".suliko-owned-v1"),"SULIKO-IDE-OWN-PROVISION-v1 "+"a".repeat(64)+"\n");
   f.put(path.join(f.setup,"cli","package.json"),"{}");f.put(path.join(f.setup,"candidate","suliko-hello","package.json"),"{}");
   f.put(path.join(f.data,"keep"),"user");
  },
  tree:()=>fs.readdirSync(home,{recursive:true,withFileTypes:true}).map(entry=>{
   const p=path.join(entry.parentPath,entry.name);
   return p+" "+(entry.isSymbolicLink()?"-> "+fs.readlinkSync(p):entry.isFile()?fs.readFileSync(p,"utf8"):"dir");
  }).sort()};
 fs.mkdirSync(home,{mode:0o700});
 return f;
}
const scenario=(name,fn)=>it(name,()=>{const f=fixture();try{fn(f)}finally{fs.rmSync(f.tmp,{recursive:true,force:true})}});
const ok=(r,what="")=>{assert.equal(r.status,0,what+" "+r.all);return r;};
const refused=(f,r,...texts)=>{
 assert.notEqual(r.status,0,r.all);
 for(const t of texts)assert.ok(r.all.includes(t),t+" missing in: "+r.all);
};
const moveStep=f=>["Move it to another folder, then run the same command again: "+f.stage,"გადაიტანეთ ის სხვა საქაღალდეში"];
// 0.49.0 does not start with data that a newer BB migrated (suliko-ide#112).
const olderData=["may not start with data that a newer BB has already used","უფრო ახალი BB-ის მიერ უკვე გამოყენებული მონაცემებით"];
// No text may offer a reinstall of 0.49.0 as a cure, or tell the user to throw the newer BB away.
const noFalsePromise=r=>assert.doesNotMatch(r.all,/Trash|სანაგვე|install again|Before you install/);

scenario("launchers survive a BB self-update, with telemetry still off",f=>{
 f.fillCache();ok(f.install());
 assert.equal(fs.existsSync(f.oldStage),false);
 assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");
 assert.equal(f.selfUpdate(f.stage),f.stage);
 assert.equal(f.launch().stdout,"0.52.0|false|unset|a b");
 // Installing again keeps the updated BB and does not call it verified.
 const r=ok(f.install());
 assert.equal(f.launch().stdout,"0.52.0|false|unset|a b");
 assert.doesNotMatch(r.all,/SHA-256 verified|verified official/);
 assert.match(r.all,/could not verify/);assert.match(r.all,/ვერ დაადასტურა/);
 for(const t of olderData)assert.ok(r.all.includes(t),r.all);
 noFalsePromise(r);
});
scenario("uninstall after a self-update leaves and names the changed file; the named step makes reinstall work",f=>{
 f.fillCache();ok(f.install());f.putSetup("new");f.selfUpdate(f.stage);
 const r=ok(f.uninstall());
 for(const t of ["Left in place, not deleted: "+f.stage,"ადგილზე დარჩა, არ წაშლილა: "+f.stage,...olderData])assert.ok(r.stderr.includes(t),r.all);
 noFalsePromise(r);
 assert.equal(fs.readFileSync(f.stage,"utf8"),bb("0.52.0"));
 for(const p of [f.owner,f.link,f.setup,path.join(f.cache,asset)])assert.equal(exists(p),false,p);
 assert.equal(fs.readFileSync(path.join(f.data,"keep"),"utf8"),"user");
 // The leftover does not block a second uninstall. An install stops, without a download.
 ok(f.uninstall(),"second uninstall");
 const before=f.tree(),again=f.install();
 refused(f,again,...moveStep(f),...olderData);noFalsePromise(again);
 assert.deepEqual(f.tree(),before);
 f.fillCache();fs.renameSync(f.stage,path.join(f.home,"moved"));
 ok(f.install());
 assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");
 assert.equal(fs.readFileSync(path.join(f.home,"moved"),"utf8"),bb("0.52.0"));
});
scenario("an unchanged install is removed completely",f=>{
 f.fillCache();ok(f.install());
 const r=ok(f.uninstall());
 assert.doesNotMatch(r.all,/Left in place/);
 assert.equal(exists(f.sub),false);assert.equal(exists(f.link),false);
});
scenario("an interrupted update that left no file is repaired by installing again",f=>{
 f.fillCache();ok(f.install());fs.unlinkSync(f.stage);
 assert.notEqual(f.launch().status,0);
 ok(f.install());
 assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");
});
for(const kind of ["rc.1","D298"]){
 scenario(kind+" install moves to the stable name",f=>{
  f.old(kind);ok(f.install());
  for(const p of [f.oldStage,f.oldOwner])assert.equal(exists(p),false,p);
  assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");
  ok(f.uninstall());assert.equal(exists(f.sub),false);
 });
 scenario(kind+" install after a self-update: install changes nothing and names the newer BB, uninstall works",f=>{
  f.old(kind);const other=f.selfUpdate(f.oldStage);
  assert.equal(path.basename(other),updated);
  assert.notEqual(f.launch().status,0,"this is the defect");
  const stops=what=>{
   const before=f.tree(),r=f.install();
   refused(f,r,"Nothing was changed.","არაფერი შეცვლილა.",": "+other,...olderData);noFalsePromise(r);
   assert.deepEqual(f.tree(),before,what);
  };
  stops("old install");
  const u=ok(f.uninstall());
  assert.ok(u.stderr.includes(other),u.all);
  assert.deepEqual(fs.readdirSync(f.sub),[updated]);assert.equal(exists(f.link),false);
  assert.equal(fs.readFileSync(other,"utf8"),bb("0.52.0"));
  stops("after uninstall, with no downloaded file left");
 });
 for(const after of [false,true])scenario(kind+" plugin setup"+(after?" after a self-update":"")+": install changes nothing and names uninstall, which works",f=>{
  f.old(kind);f.putSetup(kind);
  if(after)f.selfUpdate(f.oldStage);
  const before=f.tree(),r=f.install();
  if(after)refused(f,r,": "+path.join(f.sub,updated),"The uninstall command works","დეინსტალაციის ბრძანება მუშაობს",...olderData);
  else refused(f,r,"Run the uninstall command first, then the same install command again","ჯერ დეინსტალაციის ბრძანება გაუშვით");
  assert.deepEqual(f.tree(),before);
  const u=ok(f.uninstall());
  for(const p of [f.setup,f.oldStage,f.oldOwner,f.link])assert.equal(exists(p),false,p);
  assert.equal(u.stderr.includes(path.join(f.sub,updated)),after);
  assert.equal(exists(path.join(f.sub,updated)),after);
  assert.equal(fs.readFileSync(path.join(f.data,"keep"),"utf8"),"user");
  f.fillCache();
  if(after)return refused(f,f.install(),...olderData);
  ok(f.install());
  assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");
 });
}
scenario("only a newer versioned BB stops an install, and never one that is already in place",f=>{
 const other=v=>path.join(f.sub,v);
 f.fillCache();
 for(const v of ["bb-0.48.9-x86_64.AppImage","bb-0.5.0-x86_64.AppImage","bb-notes-x86_64.AppImage","my.AppImage"])f.put(other(v),"x");
 ok(f.install());ok(f.uninstall());
 for(const v of ["bb-0.49.1-x86_64.AppImage","bb-0.100.0-x86_64.AppImage","bb-1.0.0-x86_64.AppImage"]){
  f.fillCache();f.put(other(v),"x");
  refused(f,f.install(),": "+other(v),...olderData);
  fs.unlinkSync(other(v));
 }
 ok(f.install());f.put(other(updated),"x");
 ok(f.install(),"already in place");
 assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");
});
scenario("an interrupted move to the stable name can be finished or uninstalled",f=>{
 const v2="SULIKO-IDE-STAGE-v2 "+stable+" "+asset+" "+sha+"\n";
 for(const step of ["marker","file"])for(const next of ["install","uninstall"]){
  f.old("D298");f.put(f.owner,v2);
  if(step==="file")f.put(f.stage,bb("0.49.0"),0o700);
  ok(f[next](),step+" "+next);
  for(const p of [f.oldStage,f.oldOwner])assert.equal(exists(p),false,step+" "+next+" "+p);
  if(next==="install"){assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");ok(f.uninstall());}
  assert.equal(exists(f.sub),false);
 }
});
scenario("foreign files, markers and launchers are neither adopted nor deleted",f=>{
 const cases=[
  ["same bytes under the stable name",()=>f.put(f.stage,bb("0.49.0"),0o700),["install"]],
  ["same bytes under the old name",()=>f.put(f.oldStage,bb("0.49.0"),0o700),["install","uninstall"]],
  ["changed file under the old name",()=>{f.old("D298");f.put(f.oldStage,"changed");},["install","uninstall"]],
  ["forged new marker",()=>{f.put(f.stage,bb("0.49.0"),0o700);f.put(f.owner,"FORGED\n");},["install","uninstall"]],
  ["old record in the new marker",()=>{f.put(f.stage,bb("0.49.0"),0o700);f.put(f.owner,"SULIKO-IDE-STAGE-v1 "+asset+" "+sha+"\n");},["install","uninstall"]],
  ["forged old marker",()=>{f.old("D298");f.put(f.oldOwner,"FORGED\n");},["install","uninstall"]],
  ["launcher without a marker",()=>{f.fillCache();f.put(f.link,'#!/usr/bin/env bash\nexport BB_TELEMETRY=false\nexec "$HOME/.local/share/suliko-ide/'+stable+'" "$@"\n',0o700);},["install","uninstall"]],
  ["foreign launcher",()=>{f.fillCache();ok(f.install());f.put(f.link,"foreign\n",0o700);},["install","uninstall"]],
  ["old launcher with only the new marker",()=>{f.old("D298");const text=fs.readFileSync(f.link,"utf8");ok(f.install());f.put(f.link,text,0o700);},["install","uninstall"]],
  ["link in place of the staged file",()=>{f.fillCache();ok(f.install());fs.unlinkSync(f.stage);f.put(path.join(f.home,"mine"),"mine");fs.symlinkSync(path.join(f.home,"mine"),f.stage);},["install","uninstall"]]];
 for(const [name,make,modes] of cases){
  fs.rmSync(f.home,{recursive:true});fs.mkdirSync(f.home,{mode:0o700});
  f.fillCache();make();
  for(const mode of modes){
   const before=f.tree(),r=f[mode]();
   assert.notEqual(r.status,0,name+" "+mode+": "+r.all);
   assert.deepEqual(f.tree(),before,name+" "+mode);
  }
 }
});
scenario("the first install still demands the pinned bytes",f=>{
 f.fillCache();fs.appendFileSync(path.join(f.cache,asset),"x");
 refused(f,f.install(),"checksum mismatch");
 for(const p of [f.sub,f.link])assert.equal(exists(p),false,p);
 // The right bytes in a cache that Suliko did not mark are somebody else's.
 f.fillCache();fs.unlinkSync(path.join(f.cache,".suliko-managed-"+asset+".sha256"));
 refused(f,f.install(),"Refusing cache without genuine Suliko ownership record");
 assert.equal(exists(f.sub),false);
 // Damaged while it is copied into place.
 f.fillCache();
 const bin=path.join(f.tmp,"bin");
 f.put(path.join(bin,"cp"),'#!/bin/bash\n/bin/cp "$@" && echo x >>"${!#}"\n',0o755);
 refused(f,f.run("bash",[path.join(f.tmp,"repo","scripts","suliko-stage-linux.sh"),"--stage"],{PATH:bin+":/usr/bin:/bin"}),"copy checksum mismatch");
 assert.deepEqual(fs.readdirSync(f.sub),[]);assert.equal(exists(f.link),false);
});
scenario("uninstall leaves even the pinned bytes when Suliko's marker is not there",f=>{
 f.put(f.stage,bb("0.49.0"),0o700);
 assert.ok(ok(f.uninstall()).stderr.includes("Left in place, not deleted: "+f.stage));
 assert.equal(fs.readFileSync(f.stage,"utf8"),bb("0.49.0"));
});
scenario("a file that BB replaces while uninstall checks it is not deleted",f=>{
 f.fillCache();ok(f.install());
 // The hash tool stands in for the moment between the check and the removal.
 const bin=path.join(f.tmp,"bin");
 f.put(path.join(bin,"sha256sum"),'#!/bin/bash\n/usr/bin/sha256sum "$@"\nprintf new >"'+f.sub+'/n"; mv -f "'+f.sub+'/n" "'+f.stage+'"\n',0o755);
 const r=f.run("bash",[path.join(f.tmp,"repo","scripts","suliko-stage-linux.sh"),"--remove-stage"],{PATH:bin+":/usr/bin:/bin"});
 assert.equal(fs.readFileSync(f.stage,"utf8"),"new",r.all);
 assert.ok(r.stderr.includes(f.stage),r.all);
});
scenario("a staged file that cannot be deleted is an error, not a changed file, and keeps its marker",f=>{
 f.fillCache();ok(f.install());
 const bin=path.join(f.tmp,"bin");
 f.put(path.join(bin,"rm"),'#!/bin/bash\n[[ "${!#}" != "'+f.stage+'" ]] || exit 1\nexec /bin/rm "$@"\n',0o755);
 const r=f.run("bash",[path.join(f.tmp,"repo","scripts","suliko-setup.sh"),"--uninstall"],{PATH:bin+":/usr/bin:/bin"});
 refused(f,r,"D273 uninstall incomplete:","Preserved: the BB AppImage");
 assert.doesNotMatch(r.all,/Left in place/);assert.ok(exists(f.owner)&&exists(f.stage));
 ok(f.uninstall());assert.equal(exists(f.sub),false);
});
scenario("a file that appears while staging is not adopted, and the new marker does not stay",f=>{
 f.fillCache();
 const bin=path.join(f.tmp,"bin");
 f.put(path.join(bin,"ln"),'#!/bin/bash\nprintf mine >"'+f.stage+'"\nexec /bin/ln "$@"\n',0o755);
 const r=f.run("bash",[path.join(f.tmp,"repo","scripts","suliko-stage-linux.sh"),"--stage"],{PATH:bin+":/usr/bin:/bin"});
 refused(f,r,"Stage target appeared");
 assert.deepEqual(fs.readdirSync(f.sub),[stable]);assert.equal(fs.readFileSync(f.stage,"utf8"),"mine");
});
scenario("the plugin setup launcher uses the stable name, and only exact old texts are recognized",f=>{
 const src=fs.readFileSync(path.join(dir,"d165-user-provision.mjs"),"utf8");
 assert.ok(src.includes('"suliko-ide","'+stable+'")'));
 f.fillCache();ok(f.install());f.putSetup("new");
 const file=path.join(f.setup,"launch-suliko.sh"),good=fs.readFileSync(file,"utf8");
 assert.equal(f.launch(file).stdout,"0.49.0|false|"+f.data+"|a b");
 f.selfUpdate(f.stage);
 assert.equal(f.launch(file).stdout,"0.52.0|false|"+f.data+"|a b");
 // rc.1's text never named the stable file, so that mixture was not written by Suliko.
 f.put(file,good.replace("export BB_TELEMETRY=false\n",""),0o700);
 const before=f.tree();
 refused(f,f.uninstall(),"D273 uninstall refused:");
 assert.deepEqual(f.tree(),before);
});
scenario("after a full setup suliko-bb-desktop is the setup's own launcher, and never opens BB's own data",f=>{
 f.fillCache();ok(f.install());f.putSetup("new");
 assert.equal(f.launch().stdout,"0.49.0|false|"+f.data+"|a b");
 // A setup that stopped half way has no launcher yet: BB is not opened without the protection.
 fs.unlinkSync(path.join(f.setup,"launch-suliko.sh"));fs.unlinkSync(path.join(f.setup,".suliko-owned-v1"));
 const r=f.launch();
 assert.notEqual(r.status,0);assert.equal(r.stdout,"");
 const folder="~/.local/share/suliko-ide/UserSetup; ",lines=r.stderr.trimEnd().split("\n");
 assert.equal(lines.length,2,r.stderr);
 assert.match(lines[0],/^BB was not started: Suliko's setup is not finished\./);assert.ok(lines[0].includes("move this folder to the Trash: "+folder+"then run the Suliko uninstall command, and run the same install command again."));
 assert.match(lines[1],/^BB არ გაშვებულა: /);assert.ok(lines[1].includes("გადაიტანეთ ეს საქაღალდე სანაგვეში: "+folder+"შემდეგ გაუშვით Suliko-ს დეინსტალაციის ბრძანება"));
 // The named steps, one by one.
 fs.renameSync(f.setup,path.join(f.home,"trash"));ok(f.uninstall());f.fillCache();ok(f.install());
 assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");
});
scenario("the D298 launcher of the stable name is replaced by an install and removed by an uninstall",f=>{
 const before='#!/usr/bin/env bash\nexport BB_TELEMETRY=false\nexec "$HOME/.local/share/suliko-ide/'+stable+'" "$@"\n';
 f.fillCache();ok(f.install());
 const now=fs.readFileSync(f.link,"utf8");
 // Written for a short time: the same way to the setup's launcher, without a text of its own.
 const silent='#!/usr/bin/env bash\nexport BB_TELEMETRY=false\nexport BB_SERVER_BIND_HOST=127.0.0.1\nunset BB_SERVER_URL\nsetup="$HOME/.local/share/suliko-ide/UserSetup"\n'+
  '[[ ! -e "$setup" && ! -L "$setup" ]] || exec bash "$setup/launch-suliko.sh" "$@"\nexec "$HOME/.local/share/suliko-ide/'+stable+'" "$@"\n';
 for(const text of [before,silent]){
  f.fillCache();ok(f.install());
  assert.notEqual(now,text);
  f.put(f.link,text,0o700);ok(f.install());
  assert.equal(fs.readFileSync(f.link,"utf8"),now);
  f.put(f.link,text,0o700);ok(f.uninstall());
  assert.equal(exists(f.link),false);assert.equal(exists(f.sub),false);
 }
});
// The CI gates keep their own literal copy of suliko-bb-desktop, so that a change of the text is
// seen. This compares every copy with what staging writes now, before a long run does.
const repoRoot=path.dirname(dir);
function launcherCopies(){
 const copies=[],flows=path.join(".github","workflows");
 for(const file of [...fs.readdirSync(path.join(repoRoot,flows)).map(n=>path.join(flows,n)),path.join("scripts","d151-ci-e1-one-entry-linux.sh")]){
  const text=fs.readFileSync(path.join(repoRoot,file),"utf8"),found=copies.length;
  for(const m of text.matchAll(/^( *)cmp - "\$\w+" <<'EXPECTED_LAUNCHER'\n([\s\S]*?)^\1EXPECTED_LAUNCHER$/gm))
   copies.push({file,text:m[2].split("\n").slice(0,-1).map(line=>{assert.ok(line.startsWith(m[1]),file+": "+line);return line.slice(m[1].length)+"\n"}).join("")});
  // A copy written in any other form would escape this comparison.
  assert.equal(text.split("unset BB_SERVER_URL").length-1,copies.length-found,file+": a launcher copy this test cannot read");
 }
 const file=path.join("scripts","d159-installed-gui-published-native.mjs");
 const block=/const expectedLauncher=\[\n([\s\S]*?)\n  \]\.join\("\\n"\)\+"\\n";/.exec(fs.readFileSync(path.join(repoRoot,file),"utf8"));
 assert.ok(block,file+": no expected launcher");
 copies.push({file,text:block[1].split("\n").map(line=>{
  const m=/^ *(".*"),$/.exec(line);assert.ok(m,file+": "+line);return JSON.parse(m[1])+"\n";
 }).join("")});
 return copies;
}
scenario("every literal copy of suliko-bb-desktop in the CI gates is what staging writes, byte for byte",f=>{
 f.fillCache();ok(f.script("suliko-stage-linux.sh","--stage"));
 const written=fs.readFileSync(f.link),copies=launcherCopies();
 assert.deepEqual(copies.map(c=>path.basename(c.file)).sort(),["d058-linux-stage.yml","d084-e1-linux-user-install.yml",
  "d091-linux-installed-profile-hello.yml","d099-linux-staging-preview.yml","d151-ci-e1-one-entry-linux.sh",
  "d159-installed-gui-published-native.mjs","e1-linux-one-command.yml","e1-linux-published-npm-gui.yml"]);
 for(const c of copies)assert.equal(c.text,written.toString("utf8"),c.file);
});
const {DatabaseSync}=await import("node:sqlite"),{PINNED_LAST_MIGRATION}=await import("./d112-bb-data-guard.mjs");
// D112: BB's own data folder after a newer (1) or the same (0) BB used it.
const bbData=(f,later)=>{
 fs.mkdirSync(path.join(f.home,".bb"),{recursive:true});
 const db=new DatabaseSync(path.join(f.home,".bb","bb.db"));
 db.exec("CREATE TABLE __drizzle_migrations(id SERIAL PRIMARY KEY,hash text NOT NULL,created_at numeric)");
 db.prepare("INSERT INTO __drizzle_migrations(hash,created_at) VALUES('x',?)").run(PINNED_LAST_MIGRATION+later);db.close();
};
const ways=f=>({setup:f.install,preview:()=>f.script("suliko-linux-preview.sh","--install-preview"),stage:()=>f.script("suliko-stage-linux.sh","--stage")});
const newerData="a newer version of BB has already used the BB data";
for(const way of ["setup","preview","stage"]){
 scenario("D112 newer data does not stop the launcher repair of an updated BB, which stays: "+way,f=>{
  f.fillCache();ok(f.install());f.selfUpdate(f.stage);bbData(f,1);
  fs.unlinkSync(f.link);
  const r=ok(ways(f)[way]());
  assert.equal(f.launch().stdout,"0.52.0|false|unset|a b");assert.ok(!r.all.includes(newerData));
 });
 scenario("D112 with newer data no way puts 0.49.0 in place, whatever is left of an install: "+way,f=>{
  const left={
   nothing(){},
   "marker without its file"(){ok(f.install());fs.unlinkSync(f.stage)},
   "file without its marker"(){ok(f.install());f.selfUpdate(f.stage);fs.unlinkSync(f.owner)},
   "older names"(){f.old("d298")},
   "older names, updated away"(){f.old("d298");f.selfUpdate(f.oldStage)}};
  for(const [name,make] of Object.entries(left)){
   for(const p of [f.sub,f.cache,f.link,path.join(f.home,".bb")])fs.rmSync(p,{recursive:true,force:true});
   f.fillCache();make();bbData(f,1);
   const before=f.tree(),r=ways(f)[way]();
   assert.notEqual(r.status,0,name+r.all);assert.deepEqual(f.tree(),before,name+r.all);
   // Without the marker the older ownership refusal comes first and names no version.
   if(name!=="file without its marker")assert.match(r.all,/newer/,name);
  }
 });
 scenario("D112 same-version data does not stop the first install: "+way,f=>{
  f.fillCache();bbData(f,0);ok(ways(f)[way]());
  assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");
 });
}
scenario("D112 a BB file that disappears after setup looked is still not replaced on newer data",f=>{
 f.fillCache();ok(f.install());bbData(f,1);
 const stage=path.join(f.tmp,"repo","scripts","suliko-stage-linux.sh");
 f.put(stage,fs.readFileSync(stage,"utf8").replace("safe_dirs\ncheck_layout\n",'rm -f -- "$stage"\nsafe_dirs\ncheck_layout\n'));
 refused(f,f.install(),newerData);
 assert.equal(exists(f.stage),false);
});
scenario("D112 a run with the plugin candidate checks its own data also when an updated BB is there",f=>{
 f.fillCache();ok(f.install());f.selfUpdate(f.stage);bbData(f,1);
 f.put(path.join(f.tmp,"c.tar.gz"),"x");
 const run=()=>f.script("suliko-setup.sh","--install","--plugin-sha","a".repeat(64),"--candidate-file",path.join(f.tmp,"c.tar.gz"));
 // Data that BB opens by itself is not used in this mode; the stand-in candidate is refused later.
 // The updated BB that is there stays and can open that data, so there is no warning either.
 assert.ok(!run().all.includes(newerData));
 fs.mkdirSync(f.data,{recursive:true});fs.copyFileSync(path.join(f.home,".bb","bb.db"),path.join(f.data,"bb.db"));
 const before=f.tree();
 refused(f,run(),newerData);assert.deepEqual(f.tree(),before);
 assert.equal(fs.readFileSync(f.stage,"utf8"),bb("0.52.0"));
});
scenario("D112 after a full setup, a self-update and the uninstall, only the setup that opens UserData is refused",f=>{
 f.fillCache();ok(f.install());f.putSetup("new");f.selfUpdate(f.stage);
 // Both launchers of a full setup open UserData, so BB's own folder holds nothing of the newer BB.
 assert.equal(f.launch().stdout,"0.52.0|false|"+f.data+"|a b");
 bbData(f,1);fs.renameSync(path.join(f.home,".bb","bb.db"),path.join(f.data,"bb.db"));fs.rmdirSync(path.join(f.home,".bb"));
 ok(f.uninstall());refused(f,f.install(),...moveStep(f));
 fs.renameSync(f.stage,path.join(f.home,"moved.AppImage"));
 f.fillCache();f.put(path.join(f.tmp,"c.tar.gz"),"x");
 const before=f.tree();
 refused(f,f.script("suliko-setup.sh","--install","--plugin-sha","a".repeat(64),"--candidate-file",path.join(f.tmp,"c.tar.gz")),
  newerData+" in this folder: ~/.local/share/suliko-ide/UserData.");
 assert.deepEqual(f.tree(),before);
 // BB alone opens its own folder and never UserData, which stays as it is.
 const db=fs.readFileSync(path.join(f.data,"bb.db"));ok(f.install());
 assert.equal(f.launch().stdout,"0.49.0|false|unset|a b");
 assert.deepEqual(fs.readFileSync(path.join(f.data,"bb.db")),db);
});
