// D112: setup refuses BB data that a newer BB has used, before any change, and never blocks
// new or same-version data. Real SQLite files and the real setup scripts of this system; no
// BB binary, download or network. CI sets D112_REQUIRE=1: nothing may be skipped there.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {DatabaseSync} from "node:sqlite";
import {PINNED_LAST_MIGRATION as LAST,dataFolder,inspectBbData,refusalText,removeStaleCopies} from "./d112-bb-data-guard.mjs";
import {pluginState} from "./d198-doctor-live.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url));
const win=process.platform==="win32",mac=process.platform==="darwin",root=process.getuid?.()===0;
const required=process.env.D112_REQUIRE==="1";
const opts={tries:2,pause:10};
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),"d112-მონაცემი o'x-"));
// A test process that is root starts setup as nobody, which must be able to enter the folder.
const use=fn=>()=>{const tmp=temp();if(root)fs.chmodSync(tmp,0o711);try{fn(tmp)}finally{fs.rmSync(tmp,{recursive:true,force:true})}};
// The table as BB 0.49.0 and 0.52.0 create it, next to some of BB's own content.
const MIGRATIONS="CREATE TABLE __drizzle_migrations(id SERIAL PRIMARY KEY,hash text NOT NULL,created_at numeric)";
function fill(db,whens){
 db.exec("CREATE TABLE threads(id text,note text)");db.exec(MIGRATIONS);
 const add=db.prepare("INSERT INTO __drizzle_migrations(hash,created_at) VALUES(?,?)");
 for(const w of whens)add.run(crypto.createHash("sha256").update(String(w)).digest("hex"),w);
}
const old=[LAST-2e9,LAST-1e9,LAST],newer=[...old,LAST+1];
function make(folder,whens,{crashed=false}={}){
 fs.mkdirSync(folder,{recursive:true});
 const work=crashed?fs.mkdtempSync(path.join(os.tmpdir(),"d112-w-")):folder,file=path.join(work,"bb.db");
 const db=new DatabaseSync(file);
 db.exec("PRAGMA journal_mode=WAL");db.exec("PRAGMA wal_autocheckpoint=0");
 fill(db,whens);
 if(crashed)for(const x of ["","-wal","-shm"])fs.copyFileSync(file+x,path.join(folder,"bb.db"+x));
 db.close();
 if(crashed)fs.rmSync(work,{recursive:true,force:true});
}
// Every entry with its content and time: nothing created, changed or removed.
function tree(folder){
 return fs.readdirSync(folder,{recursive:true,withFileTypes:true}).map(e=>{
  const f=path.join(e.parentPath,e.name),name=path.relative(folder,f);
  if(!e.isFile())return [name,String(fs.lstatSync(f,{bigint:true}).mtimeNs),"-"].join("|");
  const fd=fs.openSync(f,"r");
  try{return [name,String(fs.fstatSync(fd,{bigint:true}).mtimeNs),crypto.createHash("sha256").update(fs.readFileSync(fd)).digest("hex")].join("|")}
  finally{fs.closeSync(fd)}
 }).sort();
}
const copies=()=>fs.readdirSync(os.tmpdir()).filter(x=>x.startsWith("suliko-d112-")).length;
function state(folder,options=opts){
 const before=fs.existsSync(folder)?tree(folder):null,left=copies();
 const got=inspectBbData(folder,options);
 assert.deepEqual(fs.existsSync(folder)?tree(folder):null,before,"the data folder is unchanged");
 assert.equal(copies(),left,"no private copy is left behind");
 return got;
}
test("D112 new and same-version data is never blocked",use(tmp=>{
 assert.equal(state(path.join(tmp,"missing")),"fresh");
 const empty=path.join(tmp,"empty");fs.mkdirSync(empty);
 fs.writeFileSync(path.join(empty,"env.json"),"{}");
 assert.equal(state(empty),"fresh","a folder without a database");
 assert.equal(state(empty,{...opts,Database:null}),"fresh","needs no SQLite");
 fs.writeFileSync(path.join(empty,"bb.db"),"");
 assert.equal(state(empty),"fresh","BB stopped right after it created the file");
 const bare=path.join(tmp,"bare");fs.mkdirSync(bare);
 const db=new DatabaseSync(path.join(bare,"bb.db"));db.exec("PRAGMA user_version=1");
 db.exec(MIGRATIONS);db.close();
 assert.equal(state(bare),"fresh","BB stopped before its first migration");
 for(const crashed of [false,true]){
  const d=path.join(tmp,"same"+crashed);make(d,old,{crashed});
  assert.equal(state(d),"usable","same version, crashed="+crashed);
 }
}));
test("D112 a newer BB is found, also when its newest entries are only in the WAL",use(tmp=>{
 for(const crashed of [false,true]){
  const d=path.join(tmp,"new"+crashed);make(d,newer,{crashed});
  assert.equal(state(d),"newer","crashed="+crashed);
 }
 // Old entries in the main file, the new one only in the WAL.
 const d=path.join(tmp,"split"),work=path.join(tmp,"work");make(work,old);fs.mkdirSync(d);
 const db=new DatabaseSync(path.join(work,"bb.db"));
 db.prepare("INSERT INTO __drizzle_migrations(hash,created_at) VALUES('x',?)").run(LAST+5);
 for(const x of ["","-wal"])fs.copyFileSync(path.join(work,"bb.db"+x),path.join(d,"bb.db"+x));
 db.close();
 assert.equal(state(d),"newer");
}));
test("D112 a state that cannot be judged is never called usable",use(tmp=>{
 const put=(name,fn)=>{const d=path.join(tmp,name);fs.mkdirSync(d);fn(d,path.join(d,"bb.db"));return state(d)};
 assert.equal(put("text",(d,f)=>fs.writeFileSync(f,"not a database, ".repeat(500))),"database-unreadable");
 assert.equal(put("cut",(d,f)=>{make(d,old);fs.truncateSync(f,4096)}),"database-unreadable");
 assert.equal(put("other",(d,f)=>{const db=new DatabaseSync(f);db.exec("CREATE TABLE threads(id text)");db.close()}),"no-migration-table");
 assert.equal(put("none",(d,f)=>{const db=new DatabaseSync(f);fill(db,[]);db.close()}),"no-migration-entry");
 assert.equal(put("words",(d,f)=>{const db=new DatabaseSync(f);fill(db,["soon"]);db.close()}),"no-migration-entry");
 assert.equal(put("folder",(d,f)=>fs.mkdirSync(f)),"database-not-a-file");
 assert.equal(put("orphan",d=>{make(d,newer,{crashed:true});fs.unlinkSync(path.join(d,"bb.db"))}),"database-missing");
 const known=path.join(tmp,"known");make(known,old);
 assert.equal(state(known,{...opts,Database:null}),"unchecked");
 if(!win&&!root){
  fs.chmodSync(path.join(known,"bb.db"),0);
  assert.notEqual(inspectBbData(known,opts),"usable");
 }
}));
test("D112 a Node whose SQLite takes no file URL reads a copy and gives the same answers",use(tmp=>{
 // Node 22.13, 22.14 and 23.6; CI also runs this whole file on two of them.
 class NoUrl extends DatabaseSync{constructor(file,o){
  if(typeof file!=="string")throw Object.assign(new TypeError("path"),{code:"ERR_INVALID_ARG_TYPE"});
  super(file,o);
 }}
 for(const [whens,want] of [[old,"usable"],[newer,"newer"]])for(const crashed of [false,true]){
  const d=path.join(tmp,want+crashed);make(d,whens,{crashed});
  assert.equal(state(d,{...opts,Database:NoUrl}),want);
 }
}));
test("D112 a linked bb.db is judged with the WAL of the real file",{skip:win},use(tmp=>{
 const real=path.join(tmp,"real"),d=path.join(tmp,"data");make(real,newer,{crashed:true});fs.mkdirSync(d);
 fs.symlinkSync(path.join(real,"bb.db"),path.join(d,"bb.db"));
 assert.equal(state(d),"newer");
 fs.unlinkSync(path.join(d,"bb.db"));fs.symlinkSync(path.join(tmp,"gone"),path.join(d,"bb.db"));
 assert.equal(state(d),"database-missing");
}));
test("D112 only the copies of checks that are gone are removed",use(tmp=>{
 const gone=spawnSync(process.execPath,["-e",""]).pid,put=(name,file="bb.db")=>{
  fs.mkdirSync(path.join(tmp,name));fs.writeFileSync(path.join(tmp,name,file),"x");return name;
 };
 put("suliko-d112-"+gone+"-abcDEF");
 const kept=[put("suliko-d112-"+process.pid+"-abcDEF"),put("suliko-d112-"+gone+"-abcDE1","mine.txt"),put("suliko-d112-note"),put("other-"+gone+"-abcDEF")];
 removeStaleCopies(tmp);
 assert.deepEqual(fs.readdirSync(tmp).sort(),[...kept].sort());
 assert.equal(fs.readFileSync(path.join(tmp,kept[1],"mine.txt"),"utf8"),"x");
}));
for(const signal of ["SIGINT","SIGTERM","SIGHUP"])
test("D112 "+signal+" during the check leaves no copy of the database behind",{skip:win},async()=>{
 const tmp=temp(),t=path.join(tmp,"t"),bin=path.join(tmp,"bin"),data=path.join(tmp,"data");
 try{
  fs.mkdirSync(t);fs.mkdirSync(bin);make(data,old,{crashed:true});
  // Stands in for a check that is killed right after it copied the database.
  fs.writeFileSync(path.join(bin,"node"),"#!/bin/sh\ncp \"$BB_DATA_DIR/bb.db\" \"$3/bb.db\"\ntouch \"$3/../ready\"\nexec sleep 30\n",{mode:0o755});
  const p=spawn("bash",[path.join(dir,"d112-bb-data-check.sh"),"default"],{detached:true,stdio:"ignore",
   env:{...process.env,HOME:tmp,TMPDIR:t,BB_DATA_DIR:data,PATH:bin+":"+process.env.PATH}});
  for(let i=0;i<200&&!fs.existsSync(path.join(t,"ready"));i++)await new Promise(r=>setTimeout(r,50));
  assert.equal(fs.readdirSync(t).filter(x=>x.startsWith("suliko-d112.")).length,1);
  const ended=new Promise(ok=>p.once("close",ok));
  process.kill(-p.pid,signal);await ended;
  assert.deepEqual(fs.readdirSync(t),["ready"]);
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
test("D112 an open or locked database is judged without writing to it",use(tmp=>{
 for(const [whens,want] of [[old,"usable"],[newer,"newer"]]){
  const d=path.join(tmp,want);make(d,whens);
  const db=new DatabaseSync(path.join(d,"bb.db"));
  try{
   db.exec("PRAGMA wal_autocheckpoint=0");db.exec("INSERT INTO threads VALUES('a','b')");
   db.exec("BEGIN IMMEDIATE");db.exec("INSERT INTO threads VALUES('c','d')");
   assert.equal(inspectBbData(d,opts),want);
   db.exec("COMMIT");
  }finally{db.close()}
 }
}));
test("D112 a database that changes during every read is not judged",use(tmp=>{
 make(tmp,old);let reads=0;
 class Busy extends DatabaseSync{constructor(...a){super(...a);reads++;fs.utimesSync(path.join(tmp,"bb.db"),1,reads)}}
 assert.equal(inspectBbData(tmp,{...opts,Database:Busy}),"database-changing");
 assert.equal(reads,2);
}));
test("D112 the folder is the one BB would use",()=>{
 const home=path.resolve("/h"),f=(v,mode="default")=>dataFolder(mode,v,false,home).dir;
 assert.equal(f({}),path.join(home,".bb"));assert.equal(f({BB_DATA_DIR:" "}),path.join(home,".bb"));
 assert.equal(f({BB_DATA_DIR:"~"}),home);assert.equal(f({BB_DATA_DIR:"~/x"}),path.join(home,"x"));
 assert.equal(f({HOME:home,BB_DATA_DIR:"/other"},"user-data"),path.join(home,".local","share","suliko-ide","UserData"));
 assert.throws(()=>f({},"user-data"));
});
test("D112 every refusal says in both languages that nothing changed and what to do",()=>{
 for(const state of ["newer","database-unreadable"])for(const mode of ["user-data","default"]){
  const [en,ka]=refusalText(state,mode,"~/x");
  assert.match(en,/stopped before any change/);assert.match(en,/not touched/);
  assert.match(ka,/სანამ რამე შეიცვლებოდა/);assert.match(ka,/ხელუხლებელია/);
  for(const t of [en,ka])assert.ok(t.includes("~/x"));
  assert.match(en,mode==="default"?/keep using the BB you already have/:/1\. quit BB; 2\. run the Suliko uninstall command.*3\. rename that folder, do not delete it; 4\. run the same install.*no longer shows your earlier threads and settings.*its old name again/);
  assert.match(ka,mode==="default"?/გააგრძელეთ იმ BB-ის გამოყენება/:/1\. დახურეთ BB; 2\. .*დეინსტალაციის.*3\. .*გადაარქვით, არ წაშალოთ; 4\. .*ჩატებსა და პარამეტრებს აღარ აჩვენებს.*ძველ სახელს დაუბრუნებთ/);
  assert.doesNotMatch(en+ka,/undefined|support/);
 }
});
// The real setup script of this system. An unowned cache marker stops it right after the D112
// check and before any download, so reaching that marker proves that the check let it pass.
// On Windows the check that follows directly refuses the space in this folder name.
const passed=win?/unsupported whitespace/:mac?/Refusing unowned official DMG cache/:/Cache target already exists/;
const supported=win||mac&&process.arch==="arm64"||process.platform==="linux"&&process.arch==="x64";
function setup(tmp,{candidate,node="real"}){
 const home=path.join(tmp,"home"),bin=path.join(tmp,"bin"),local=path.join(home,"LocalAppData");
 const sub=win?path.join(local,"SulikoIDE"):path.join(home,".local","share","suliko-ide");
 const cache=win?path.join(sub,"Cache"):path.join(home,".cache","suliko-ide");
 const asset=win?"bb-0.49.0-x64.exe":mac?"bb-0.49.0-arm64.dmg":"bb-0.49.0-x86_64.AppImage";
 for(const d of [cache,bin])fs.mkdirSync(d,{recursive:true});
 fs.writeFileSync(path.join(cache,".suliko-managed-"+asset+".sha256"),"not a Suliko record\n");
 const archive=path.join(tmp,"c.tar.gz");fs.writeFileSync(archive,"stand-in");
 const sha=crypto.createHash("sha256").update("stand-in").digest("hex");
 // Setup asks for Node 22.19.0 by its version text; everything else runs the real Node.
 if(!win)fs.writeFileSync(path.join(bin,"node"),node==="none"?"#!/bin/sh\nexit 127\n":
  "#!/bin/sh\n[ \"$1\" = --version ] && { echo v22.19.0; exit 0; }\nexec '"+process.execPath+"' \"$@\"\n",{mode:0o755});
 else if(node==="none")fs.writeFileSync(path.join(bin,"node.cmd"),"@exit /b 127\r\n");
 const args=win?["-NoProfile","-NonInteractive","-File",path.join(dir,"suliko-setup.ps1"),"-Install","-AllowUnsignedVerified",
   ...(candidate?["-PluginSha",sha,"-CandidateFile",archive]:[])]:
  [path.join(dir,"suliko-setup.sh"),"--install",...(candidate?["--plugin-sha",sha,"--candidate-file",archive]:[])];
 const {BB_DATA_DIR:_unused,...env}=process.env;
 const pathKey=Object.keys(env).find(k=>k.toUpperCase()==="PATH");
 return {home,data:candidate?path.join(sub,"UserData"):path.join(home,".bb"),
  run(){
   // Setup refuses root, so a root test process drops to nobody.
   if(root)assert.equal(spawnSync("chown",["-R","65534:65534",tmp]).status,0);
   // PowerShell keeps start-up files of its own in the profile.
   const files=()=>tree(home).filter(x=>!win||!/^(LocalAppData[\\/]Microsoft|AppData)\b/.test(x)),before=files();
   const r=spawnSync(win?"pwsh":"bash",args,{cwd:tmp,encoding:"utf8",timeout:90000,windowsHide:true,
    env:{...env,HOME:home,USERPROFILE:home,LOCALAPPDATA:local,[pathKey]:bin+path.delimiter+env[pathKey]},
    ...(root?{uid:65534,gid:65534}:{})});
   assert.notEqual(r.status,0);
   assert.deepEqual(files(),before,"setup changed nothing\n"+r.stderr);
   return r;
  }};
}
for(const candidate of [true,false]){
 const mode=candidate?"with the plugin candidate":"BB only";
 test("D112 the real setup refuses newer data before any change: "+mode,{skip:!required&&!supported},use(tmp=>{
  const s=setup(tmp,{candidate});make(s.data,newer);
  const {stdout,stderr}=s.run(),out=stdout+stderr;
  assert.match(out,/a newer version of BB has already used the BB data/);
  assert.match(out,/BB-ის უფრო ახალმა ვერსიამ/);
  assert.doesNotMatch(out,passed);assert.ok(!stderr.includes(s.data),"no user path");
 }));
 test("D112 the real setup refuses a database that it cannot read: "+mode,{skip:!required&&!supported},use(tmp=>{
  const s=setup(tmp,{candidate});fs.mkdirSync(s.data,{recursive:true});fs.writeFileSync(path.join(s.data,"bb.db"),"broken ".repeat(900));
  const {stderr}=s.run();
  assert.match(stderr,/could not find out whether a newer version of BB[^\n]*database-unreadable/);
  assert.doesNotMatch(stderr,passed);
 }));
 test("D112 the real setup goes on with new and same-version data: "+mode,{skip:!required&&!supported},use(tmp=>{
  for(const [name,whens] of [["new",null],["same",old]]){
   const s=setup(path.join(tmp,name),{candidate});
   if(whens)make(s.data,whens,{crashed:true});
   const {stderr}=s.run();
   assert.match(stderr,passed,name);assert.doesNotMatch(stderr,/before any change|could not check/,name);
  }
 }));
}
import {warningText} from "./d112-bb-data-guard.mjs";
test("D112 the warning names suliko-bb-desktop only on Linux, where it exists",()=>{
 for(const state of ["newer","database-unreadable"]){
  for(const t of warningText(state,"~/x",true))assert.ok(t.includes("suliko-bb-desktop"));
  for(const t of warningText(state,"~/x",false)){assert.ok(!t.includes("suliko-bb-desktop"));assert.match(t,/do not open BB directly\.|BB პირდაპირ არ გახსნათ\./)}
 }
});
// suliko-bb-desktop, and BB opened directly, use BB's own folder also after a setup with the plugin.
test("D112 setup with the plugin candidate warns about newer data in BB's own folder and goes on",{skip:win||!required&&!supported},use(tmp=>{
 const run=(name,make)=>{const s=setup(path.join(tmp,name),{candidate:true});make(path.join(s.home,".bb"));return s.run().stderr};
 let err=run("newer",d=>make(d,newer));
 assert.match(err,/Warning: a newer version of BB has already used the BB data in this folder: ~\/\.bb\. Setup goes on/);
 assert.match(err,/გაფრთხილება: ამ საქაღალდეში არსებული BB მონაცემები უკვე გამოიყენა BB-ის უფრო ახალმა ვერსიამ: ~\/\.bb\. დაყენება გრძელდება/);
 assert.match(err,passed);assert.doesNotMatch(err,/before any change/);
 err=run("unreadable",d=>{fs.mkdirSync(d);fs.writeFileSync(path.join(d,"bb.db"),"broken ".repeat(900))});
 assert.match(err,/Warning: Suliko could not find out[^\n]*~\/\.bb \(reason: database-unreadable\)\. Setup goes on/);
 assert.match(err,/გაფრთხილება: Suliko-მ ვერ დაადგინა/);assert.match(err,passed);
 for(const [name,make_] of [["none",()=>{}],["same",d=>make(d,old)]]){
  err=run(name,make_);assert.match(err,passed);assert.doesNotMatch(err,/Warning|გაფრთხილება/,name);
 }
}));
test("D112 BB-only setup without a usable Node warns about existing data and stays silent without",{skip:!required&&!supported},use(tmp=>{
 const s=setup(path.join(tmp,"a"),{candidate:false,node:"none"});make(s.data,newer);
 let r=s.run();
 assert.match(r.stdout+r.stderr,/could not check whether a newer version of BB/);assert.match(r.stdout+r.stderr,/გაფრთხილება|Suliko-მ ვერ შეამოწმა/);
 assert.match(r.stderr,passed);
 r=setup(path.join(tmp,"b"),{candidate:false,node:"none"}).run();
 assert.match(r.stderr,passed);assert.doesNotMatch(r.stdout+r.stderr,/could not check/);
}));
// The Linux preview command goes through the stage script: d111-linux-stable-name.test.mjs runs it.
test("D112 the macOS preview command checks too",()=>{
 assert.match(fs.readFileSync(path.join(dir,"suliko-macos-preview.sh"),"utf8"),/  --install-preview\)\r?\n    bash "\$root\/d112-bb-data-check\.sh" default\r?\n/);
});
test("D112 the doctor calls Hello enabled only when it runs, and a stock plugin also when it does not",()=>{
 assert.equal(pluginState("suliko-hello",{enabled:true,status:"running"}),"enabled");
 for(const status of ["incompatible","starting","error",undefined])assert.equal(pluginState("suliko-hello",{enabled:true,status}),"unknown");
 assert.equal(pluginState("connect",{enabled:true,status:"error"}),"enabled");
 assert.equal(pluginState("connect",{enabled:false,status:"disabled"}),"disabled");
 assert.equal(pluginState("connect",{enabled:false,status:"running"}),"unknown");
});
// Item 3 of #112: no check may accept a Hello that is enabled but not running.
test("D112 every check of Suliko Hello asks for the running status",()=>{
 const flows=path.join(dir,"..",".github","workflows"),found=[];
 for(const [folder,names] of [[dir,fs.readdirSync(dir)],[flows,fs.readdirSync(flows)]])
  for(const name of names){
   // spike04-marketplace.yml needs the tag v0.1.0, which does not exist: it stops before its check.
   if(name==="spike04-marketplace.yml"||!/\.(yml|mjs|sh|ps1)$/.test(name)||/\.test\./.test(name))continue;
   fs.readFileSync(path.join(folder,name),"utf8").split("\n").forEach((line,i,all)=>{
    if(!/(\b(hello|own|installed)\[0\]\.enabled|suliko-hello["']\)\s*&&\s*x\.enabled)/i.test(line))return;
    found.push(name);
    assert.match(line+all.slice(i+1,i+3).join("\n"),/status["']?\]?[^\n]*running/,name+":"+(i+1));
   });
  }
 assert.ok(found.length>=13,"found "+found.length);
});
