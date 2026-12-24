// D112: has a newer BB than the pinned one used this BB data folder? Strictly read-only.
// Why: BB migrates its database forward only. On data that 0.52.0 had used, 0.49.0 does not
// start ("no such column: plugins.enabled_follows_default"), so Suliko must not install it.
// Signal: BB records every applied migration in bb.db, table __drizzle_migrations; created_at
// is the migration's fixed publication time, never the user's clock. The list only grows, so an
// entry later than the last one of 0.49.0 can only come from a newer BB. A newer BB without a
// new migration leaves data that 0.49.0 can read, and that is accepted.
// Runtime: SQLite inside Node, 22.13 and later without a flag; older versions report "unchecked".
// Node up to 22.14 and 23.6 (tested) takes no file URL, so no "immutable" either: there a private
// copy is always read. With --plugin-sha setup has already required 22.19.0.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
// Last entry (0152_small_storage_cleanups) of bb-app 0.49.0's drizzle/meta/_journal.json. The
// D112 upgrade gate compares it with the published package; change it together with the BB pin.
export const PINNED_LAST_MIGRATION=1793861269499;
const sleep=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
function loadSqlite(){
 const emit=process.emitWarning;
 process.emitWarning=()=>{}; // only the "experimental feature" line
 try{return process.getBuiltinModule?.("node:sqlite")?.DatabaseSync??null}catch{return null}
 finally{process.emitWarning=emit}
}
// null = not there. Any other failure throws: a file that cannot be looked at is not "missing".
const stat=f=>{try{return fs.statSync(f,{bigint:true})}catch(e){if(e.code==="ENOENT")return null;throw e}};
const same=(a,b)=>a?.mtimeNs===b?.mtimeNs&&a?.size===b?.size&&a?.ino===b?.ino;
function read(Database,file){
 const db=new Database(file,{readOnly:true});
 try{
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r=>r.name);
  if(!tables.length)return "fresh"; // BB was stopped before it wrote anything
  if(!tables.includes("__drizzle_migrations"))return "no-migration-table";
  const {last,kind}=db.prepare("SELECT max(created_at) AS last, typeof(max(created_at)) AS kind FROM __drizzle_migrations").get();
  if(kind==="null"&&tables.length===1)return "fresh";
  if(kind!=="integer")return "no-migration-entry";
  return last>PINNED_LAST_MIGRATION?"newer":"usable";
 }finally{db.close()}
}
// fresh | usable | newer | unchecked (this Node has no SQLite) | anything else: why it is unknown.
export function inspectBbData(dir,{Database=loadSqlite(),tries=5,pause=400,copyRoot=os.tmpdir()}={}){
 try{
  let db=path.join(dir,"bb.db");
  // SQLite keeps the side files next to the real file, not next to a link to it.
  try{db=fs.realpathSync(db)}catch(e){if(e.code!=="ENOENT")throw e;if(fs.lstatSync(db,{throwIfNoEntry:false}))return "database-missing"}
  const side=["-wal","-journal"].map(x=>db+x);
  if(!stat(db))return side.some(f=>stat(f)?.size)?"database-missing":"fresh";
  if(!Database)return "unchecked";
  let reason="database-changing",noUrl=false;
  for(let i=0;i<tries;i++){
   if(i)sleep(pause);
   const before=stat(db);
   if(!before)continue;
   if(!before.isFile())return "database-not-a-file";
   const live=side.filter(f=>stat(f)?.size);
   if(!before.size&&!live.length)return "fresh";
   let result,copy=null;
   try{
    if(live.length||noUrl){
     // After a crash, or while BB runs, the newest entries are only in the side files. Reading
     // those makes SQLite write next to the database, so a private copy is read instead.
     copy=fs.mkdtempSync(path.join(copyRoot,"suliko-d112-"+process.pid+"-"));
     for(const f of [db,...live])fs.copyFileSync(f,path.join(copy,path.basename(f)));
     result=read(Database,path.join(copy,"bb.db"));
    }else{
     // immutable: SQLite creates no -wal, -shm or journal file and takes no lock.
     const url=pathToFileURL(db);url.search="?immutable=1";
     result=read(Database,url);
    }
   }catch(e){
    if(!copy&&e.code==="ERR_INVALID_ARG_TYPE"){noUrl=true;i--;continue}
    result=e.code==="ERR_SQLITE_ERROR"?"database-unreadable":e.code==="ENOSPC"?"no-space-for-a-copy":"file-unreadable";
   }
   finally{if(copy)fs.rmSync(copy,{recursive:true,force:true})}
   // Only a read during which BB did not touch the files counts.
   if(!same(before,stat(db))||side.some(f=>!!stat(f)?.size!==live.includes(f)))continue;
   if(["fresh","usable","newer"].includes(result))return result;
   reason=result;
  }
  return reason;
 }catch{return "file-unreadable"}
}
// A copy that a killed check left behind. On macOS and Linux the calling script owns the folder
// for the copy and removes it, also after a signal; Windows has no such trap, so the next check
// removes it. Only this check's own folder names, of a process that is gone, and only its files.
export function removeStaleCopies(folder=os.tmpdir()){
 for(const name of fs.readdirSync(folder)){
  const pid=Number(/^suliko-d112-(\d+)-[A-Za-z0-9]{6}$/.exec(name)?.[1]),dir=path.join(folder,name);
  if(!pid)continue;
  try{process.kill(pid,0);continue}catch(e){if(e.code!=="ESRCH")continue}
  try{
   if(!fs.lstatSync(dir).isDirectory())continue;
   for(const x of ["","-wal","-shm","-journal"])fs.rmSync(path.join(dir,"bb.db"+x),{force:true});
   fs.rmdirSync(dir);
  }catch{}
 }
}
// user-data: the data that Suliko's own launcher uses. default: the folder that BB itself
// uses when it is opened directly (BB 0.49.0 apps/desktop/src/main.ts, resolveDataDirFromEnv).
export function dataFolder(mode,env=process.env,win=process.platform==="win32",home=os.homedir()){
 if(mode==="user-data"){
  const base=win?env.LOCALAPPDATA:env.HOME;
  if(!base||!path.isAbsolute(base))throw Error("unsafe-user-root");
  return win?{dir:path.join(base,"SulikoIDE","UserData"),label:"%LOCALAPPDATA%\\SulikoIDE\\UserData"}:
   {dir:path.join(base,".local","share","suliko-ide","UserData"),label:"~/.local/share/suliko-ide/UserData"};
 }
 const set=env.BB_DATA_DIR?.trim();
 if(!set)return {dir:path.join(home,".bb"),label:win?"%USERPROFILE%\\.bb":"~/.bb"};
 return {dir:set==="~"?home:set.startsWith("~/")?path.resolve(home,set.slice(2)):path.resolve(set),label:"BB_DATA_DIR"};
}
export function refusalText(state,mode,label){
 const own=mode==="user-data";
 const en=[],ka=[];
 if(state==="newer"){
  en.push("Setup stopped before any change: a newer version of BB has already used the BB data in this folder: "+label+". The older BB 0.49.0 that Suliko installs cannot open it. Your data was not touched.");
  ka.push("დაყენება შეჩერდა, სანამ რამე შეიცვლებოდა: ამ საქაღალდეში არსებული BB მონაცემები უკვე გამოიყენა BB-ის უფრო ახალმა ვერსიამ: "+label+". უფრო ძველი BB 0.49.0, რომელსაც Suliko აყენებს, მათ ვერ გახსნის. თქვენი მონაცემები ხელუხლებელია.");
 }else{
  en.push("Setup stopped before any change: Suliko could not find out whether a newer version of BB has used the BB data in this folder: "+label+" (reason: "+state+"). Your data was not touched. First quit BB completely and run the same command again.");
  ka.push("დაყენება შეჩერდა, სანამ რამე შეიცვლებოდა: Suliko-მ ვერ დაადგინა, გამოიყენა თუ არა ამ საქაღალდეში არსებული BB მონაცემები BB-ის უფრო ახალმა ვერსიამ: "+label+" (მიზეზი: "+state+"). თქვენი მონაცემები ხელუხლებელია. ჯერ სრულად დახურეთ BB და იგივე ბრძანება ხელახლა გაუშვით.");
 }
 if(own){
  en.push((state==="newer"?"What you can do now: if the newer BB is still installed, keep using it. Or start again with empty BB data, in this order:":"If it stops here again, you can start with empty BB data, in this order:")+
   " 1. quit BB; 2. run the Suliko uninstall command, it keeps your BB data; 3. rename that folder, do not delete it; 4. run the same install command again. BB then no longer shows your earlier threads and settings. They stay in the renamed folder and come back when it has its old name again"+(state==="newer"?" and a newer BB opens it.":"."));
  ka.push((state==="newer"?"რა შეგიძლიათ ახლა: თუ უფრო ახალი BB ისევ დაყენებულია, გააგრძელეთ მისი გამოყენება. ან დაიწყეთ ცარიელი BB მონაცემებით, ამ თანმიმდევრობით:":"თუ აქ ისევ შეჩერდა, შეგიძლიათ ცარიელი BB მონაცემებით დაიწყოთ, ამ თანმიმდევრობით:")+
   " 1. დახურეთ BB; 2. გაუშვით Suliko-ს დეინსტალაციის ბრძანება, ის თქვენს BB მონაცემებს ინარჩუნებს; 3. ამ საქაღალდეს სახელი გადაარქვით, არ წაშალოთ; 4. დაყენების იგივე ბრძანება ხელახლა გაუშვით. ამის შემდეგ BB თქვენს წინა ჩატებსა და პარამეტრებს აღარ აჩვენებს. ისინი გადარქმეულ საქაღალდეში რჩება და კვლავ გამოჩნდება, როცა საქაღალდეს ძველ სახელს დაუბრუნებთ"+(state==="newer"?" და უფრო ახალი BB-ით გახსნით.":"."));
 }else{
  en.push((state==="newer"?"What you can do now: keep":"If it stops here again, keep")+" using the BB you already have and do not install this older one. If BB is no longer installed, install its current version from the official BB release page.");
  ka.push((state==="newer"?"რა შეგიძლიათ ახლა: გააგრძელეთ":"თუ აქ ისევ შეჩერდა, გააგრძელეთ")+" იმ BB-ის გამოყენება, რომელიც უკვე გაქვთ, და ეს უფრო ძველი ვერსია არ დააყენოთ. თუ BB უკვე აღარ გაქვთ, დააყენეთ მისი მიმდინარე ვერსია BB-ის ოფიციალური რელიზების გვერდიდან.");
 }
 return [en.join("\n"),ka.join("\n")];
}
// Setup with the plugin works with UserData, but suliko-bb-desktop, and BB opened directly, use
// BB's own folder. Setup does not need that folder, so it warns there and goes on.
// Only Linux has suliko-bb-desktop.
export function warningText(state,label,linux=process.platform==="linux"){
 const newer=state==="newer";
 return [
  "Warning: "+(newer?"a newer version of BB has already used the BB data in this folder: "+label:
   "Suliko could not find out whether a newer version of BB has used the BB data in this folder: "+label+" (reason: "+state+")")+
  ". Setup goes on and does not touch that folder. The older BB 0.49.0 that Suliko installs cannot open data of a newer BB. So start it only with the launcher that setup names at the end, which uses Suliko's own data folder; do not open BB directly"+(linux?" or with suliko-bb-desktop":"")+". "+
  (newer?"For the data in that folder keep using the newer BB.":"If you have used a newer BB, keep using it for the data in that folder."),
  "გაფრთხილება: "+(newer?"ამ საქაღალდეში არსებული BB მონაცემები უკვე გამოიყენა BB-ის უფრო ახალმა ვერსიამ: "+label:
   "Suliko-მ ვერ დაადგინა, გამოიყენა თუ არა ამ საქაღალდეში არსებული BB მონაცემები BB-ის უფრო ახალმა ვერსიამ: "+label+" (მიზეზი: "+state+")")+
  ". დაყენება გრძელდება და ამ საქაღალდეს არ ეხება. უფრო ძველი BB 0.49.0, რომელსაც Suliko აყენებს, უფრო ახალი BB-ის მონაცემებს ვერ ხსნის. ამიტომ ის მხოლოდ იმ გამშვებით გახსენით, რომელსაც დაყენება ბოლოს დაასახელებს: ის Suliko-ს საკუთარ მონაცემთა საქაღალდეს იყენებს. BB პირდაპირ"+(linux?" ან suliko-bb-desktop-ით":"")+" არ გახსნათ. "+
  (newer?"ამ საქაღალდის მონაცემებისთვის გააგრძელეთ უფრო ახალი BB-ის გამოყენება.":"თუ უფრო ახალი BB გამოგიყენებიათ, ამ საქაღალდის მონაცემებისთვის გააგრძელეთ მისი გამოყენება.")];
}
// CLI: node d112-bb-data-guard.mjs user-data|default|default-warn [folder for a private copy].
// default-warn: the default folder, but it only warns and never refuses. 0 = go on,
// 4 = refused and explained, 5 = this Node cannot check. Any other code, or no Node at all,
// also means "not checked".
if(process.argv[1]?.endsWith("d112-bb-data-guard.mjs")){
 const [mode,copyRoot]=process.argv.slice(2);
 if(process.argv.length<3||process.argv.length>4||!["user-data","default","default-warn"].includes(mode))process.exit(2);
 if(process.platform==="win32")try{removeStaleCopies()}catch{}
 const {dir,label}=dataFolder(mode),state=inspectBbData(dir,copyRoot?{copyRoot}:{});
 if(state==="unchecked")process.exit(5);
 if(state==="fresh"||state==="usable")process.exit(0);
 if(mode==="default-warn"){for(const text of warningText(state,label))console.error(text);process.exit(0)}
 for(const text of refusalText(state,mode,label))console.error(text);
 process.exit(4);
}
