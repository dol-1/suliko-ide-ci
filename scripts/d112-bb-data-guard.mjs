// D112: has a newer BB than the pinned one used this BB data folder? Strictly read-only.
// Why: BB migrates its database forward only. On data that 0.52.0 had used, 0.49.0 does not
// start ("no such column: plugins.enabled_follows_default"), so Suliko must not install it.
// Signal: BB records every applied migration in bb.db, table __drizzle_migrations; created_at
// is the migration's fixed publication time, never the user's clock. The list only grows, so an
// entry later than the last one of 0.49.0 can only come from a newer BB. A newer BB without a
// new migration leaves data that 0.49.0 can read, and that is accepted.
// Runtime: SQLite inside Node (22.13+). With --plugin-sha setup has already required 22.19.0.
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
export function inspectBbData(dir,{Database=loadSqlite(),tries=5,pause=400}={}){
 const db=path.join(dir,"bb.db"),side=["-wal","-journal"].map(x=>db+x);
 try{
  if(!stat(db))return side.some(f=>stat(f)?.size)?"database-missing":"fresh";
  if(!Database)return "unchecked";
  let reason="database-changing";
  for(let i=0;i<tries;i++){
   if(i)sleep(pause);
   const before=stat(db);
   if(!before)continue;
   if(!before.isFile())return "database-not-a-file";
   const live=side.filter(f=>stat(f)?.size);
   if(!before.size&&!live.length)return "fresh";
   let result,copy=null;
   try{
    if(live.length){
     // After a crash, or while BB runs, the newest entries are only in the side files. Reading
     // those makes SQLite write next to the database, so a private copy is read instead.
     copy=fs.mkdtempSync(path.join(os.tmpdir(),"suliko-d112-"));
     for(const f of [db,...live])fs.copyFileSync(f,path.join(copy,path.basename(f)));
     result=read(Database,path.join(copy,"bb.db"));
    }else{
     // immutable: SQLite creates no -wal, -shm or journal file and takes no lock.
     const url=pathToFileURL(db);url.search="?immutable=1";
     result=read(Database,url);
    }
   }catch(e){result=e.code==="ERR_SQLITE_ERROR"?"database-unreadable":e.code==="ENOSPC"?"no-space-for-a-copy":"file-unreadable"}
   finally{if(copy)fs.rmSync(copy,{recursive:true,force:true})}
   // Only a read during which BB did not touch the files counts.
   if(!same(before,stat(db))||side.some(f=>!!stat(f)?.size!==live.includes(f)))continue;
   if(["fresh","usable","newer"].includes(result))return result;
   reason=result;
  }
  return reason;
 }catch{return "file-unreadable"}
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
  en.push((state==="newer"?"What you can do now: if the newer BB is still installed, keep using it. Or start again with empty BB data:":"If it stops here again, you can start with empty BB data:")+
   " quit BB, rename that folder (do not delete it) and run the same command again. Your earlier projects and chats then stay in the renamed folder"+(state==="newer"?"; only a newer BB can open them.":"."));
  ka.push((state==="newer"?"რა შეგიძლიათ ახლა: თუ უფრო ახალი BB ისევ დაყენებულია, გააგრძელეთ მისი გამოყენება. ან დაიწყეთ ცარიელი BB მონაცემებით:":"თუ აქ ისევ შეჩერდა, შეგიძლიათ ცარიელი BB მონაცემებით დაიწყოთ:")+
   " დახურეთ BB, ამ საქაღალდეს სახელი გადაარქვით (არ წაშალოთ) და იგივე ბრძანება ხელახლა გაუშვით. თქვენი წინა პროექტები და ჩატები გადარქმეულ საქაღალდეში დარჩება"+(state==="newer"?"; მათ მხოლოდ უფრო ახალი BB გახსნის.":"."));
 }else{
  en.push((state==="newer"?"What you can do now: keep":"If it stops here again, keep")+" using the BB you already have and do not install this older one. If BB is no longer installed, install its current version from the official BB release page.");
  ka.push((state==="newer"?"რა შეგიძლიათ ახლა: გააგრძელეთ":"თუ აქ ისევ შეჩერდა, გააგრძელეთ")+" იმ BB-ის გამოყენება, რომელიც უკვე გაქვთ, და ეს უფრო ძველი ვერსია არ დააყენოთ. თუ BB უკვე აღარ გაქვთ, დააყენეთ მისი მიმდინარე ვერსია BB-ის ოფიციალური რელიზების გვერდიდან.");
 }
 return [en.join("\n"),ka.join("\n")];
}
// True: setup may go on. False: the reason has been printed. Setup prints nothing else for it.
export function bbDataUsable(mode){
 const {dir,label}=dataFolder(mode),state=inspectBbData(dir);
 if(state==="fresh"||state==="usable")return true;
 for(const text of refusalText(state,mode,label))console.error(text);
 return false;
}
// CLI: node d112-bb-data-guard.mjs user-data|default. 0 = go on, 4 = refused and explained,
// 5 = this Node cannot check. Any other code, or no Node at all, also means "not checked".
if(process.argv[1]?.endsWith("d112-bb-data-guard.mjs")){
 const mode=process.argv[2];
 if(process.argv.length!==3||!["user-data","default"].includes(mode))process.exit(2);
 if(inspectBbData(dataFolder(mode).dir)==="unchecked")process.exit(5);
 process.exit(bbDataUsable(mode)?0:4);
}
