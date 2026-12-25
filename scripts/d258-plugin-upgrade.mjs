// D258: file side of replacing the installed Suliko Hello with another reviewed candidate. No BB
// code, no network and no digest decision here: d165-user-provision.mjs judges the candidate and
// proves that BB runs it. Nothing under UserData is written.
//
// BB knows the plugin by its folder, UserSetup/candidate/suliko-hello, and keeps its settings with
// that path. So the folder is swapped by renames and never uninstalled in BB. Everything
// temporary is in one folder inside UserSetup, so every rename stays on one file system:
//   next: the new candidate   previous: the old one, whole   rejected: a new one that failed
// The owner marker is the one commit point. While it names the old digest, recovery puts the old
// plugin back; once it names the new digest, recovery only removes what is left over. Recovery is
// for the holder of the setup lock only: without it a running upgrade looks like an interrupted one.
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
export const UPGRADE_FOLDER=".suliko-upgrade-v1";
const fail=category=>{throw Object.assign(new Error(category),{category})};
const digest=/^[a-f0-9]{64}$/,names=x=>Array.isArray(x)&&x.every(n=>typeof n==="string");
const entry=p=>fs.lstatSync(p,{throwIfNoEntry:false});
const folder=p=>{const s=entry(p);if(!s)return false;if(!s.isDirectory()||s.isSymbolicLink())fail("unreadable-upgrade");return true};
const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
const win=process.platform==="win32";
// One Suliko setup, upgrade or uninstall at a time in this folder. The operating system holds the
// lock for this process and releases it however the process ends; a BB started by it never gets it.
// The name comes from the folder, so other users and other programs do not collide with it, and no
// file is left behind. Linux: abstract socket. Windows: named pipe. macOS has neither, but can lock
// the folder itself while opening it (O_EXLOCK, which Node does not name).
export async function holdSetupLock(dir){
 const real=fs.realpathSync.native(dir);
 try{
  if(process.platform==="darwin")return void fs.openSync(real,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|0x20);
  const name="suliko-ide-setup-"+crypto.createHash("sha256").update(real).digest("hex");
  const server=net.createServer(socket=>socket.destroy());
  await new Promise((resolve,reject)=>server.once("error",reject).listen((win?"\\\\.\\pipe\\":"\0")+name,resolve));
  server.unref();
 }catch(err){if(["EADDRINUSE","EAGAIN"].includes(err.code))fail("setup-already-running");throw err}
}
// Windows refuses a change while a virus scanner or indexer still has a file of the folder open.
function patient(change){
 for(let i=0;;i++){
  try{return change()}
  catch(err){if(!win||i>=20||!["EPERM","EACCES","EBUSY","ENOTEMPTY"].includes(err.code))throw err}
  pause(250);
 }
}
const move=(from,to)=>patient(()=>fs.renameSync(from,to));
// To the disk itself, so that a power cut cannot undo or tear what the next step relies on.
function flush(file){
 const fd=patient(()=>fs.openSync(file,win?"r+":"r"));
 try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
// The names in a folder. Windows cannot flush a folder, and some file systems refuse it.
function flushNames(...dirs){
 if(!win)for(const dir of dirs)try{flush(dir)}catch(err){if(!["EINVAL","ENOTSUP"].includes(err.code))throw err}
}
function flushTree(dir){
 for(const ent of fs.readdirSync(dir,{withFileTypes:true}))(ent.isDirectory()?flushTree:flush)(path.join(dir,ent.name));
 flushNames(dir);
}
// Written and flushed next to its target first, so the target is always the old or the new text.
function replaceFile(tx,file,text,mode=0o600){
 const tmp=path.join(tx,"write"),fd=fs.openSync(tmp,"w",mode);
 try{fs.writeFileSync(fd,text);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 move(tmp,file);
 if(win)flush(file);else flushNames(path.dirname(file));
}
// Replaces files of UserSetup in this order, [file, text, mode]. After a stop anywhere each one is the
// old or the new one, whole, and recoverUpgrade removes the rest.
export function replaceFiles(root,list){
 const {tx}=layout(root);
 fs.mkdirSync(tx,{mode:0o700});
 for(const [file,text,mode] of list){
  const dir=path.dirname(file);
  if(!entry(dir)){fs.mkdirSync(dir,{mode:0o700});flushNames(path.dirname(dir))}
  replaceFile(tx,file,text,mode);
 }
 patient(()=>fs.rmdirSync(tx));
}
function layout(root){
 const tx=path.join(root,UPGRADE_FOLDER),at=n=>path.join(tx,n);
 return {tx,next:at("next"),previous:at("previous"),rejected:at("rejected"),state:at("state.json"),candidate:path.join(root,"candidate")};
}
export const upgradeUnfinished=root=>!!entry(path.join(root,UPGRADE_FOLDER));
function readState(file){
 let s;
 try{s=JSON.parse(fs.readFileSync(file,"utf8"))}catch{}
 if(!digest.test(s?.from)||!digest.test(s?.to)||s.from===s.to||!names(s.oldNames)||!names(s.newNames)||
  !(s.inventory===null||typeof s.inventory==="string"))fail("unreadable-upgrade");
 return s;
}
// What is deleted here was checked before it was moved, but a file may have been added since.
// foreign(dir,names) lists what is neither in names nor BB's own build output.
function clean(p,state,foreign,outcome){
 const trees=[[p.next,state?.newNames],[p.rejected,state?.newNames],[p.previous,state?.oldNames]].filter(([dir])=>folder(dir));
 if(state&&trees.some(([dir,known])=>foreign(dir,known).length))
  throw Object.assign(new Error("D258"),{category:"foreign-files-in-upgrade-folder",outcome});
 // What is kept has to be on the disk before the other version is deleted.
 flushNames(p.tx,path.dirname(p.tx));
 for(const [dir] of trees)fs.rmSync(dir,{recursive:true,maxRetries:10,retryDelay:100});
 // The record goes last: until then an interrupted cleanup can still be read and finished.
 for(const n of ["write",".DS_Store","Thumbs.db","desktop.ini","state.json"])fs.rmSync(path.join(p.tx,n),{force:true,maxRetries:10,retryDelay:100});
 patient(()=>fs.rmdirSync(p.tx));
}
// Ends an earlier upgrade that stopped anywhere. BB must be proven stopped before this is called.
// none | unstarted | restored: the old plugin is in place | finished: the new one is.
export function recoverUpgrade({root,marker,inventoryFile,foreign}){
 const p=layout(root);
 if(!folder(p.tx))return "none";
 const allowed=["next","previous","rejected","state.json","write",".DS_Store","Thumbs.db","desktop.ini"];
 if(fs.readdirSync(p.tx).some(n=>!allowed.includes(n)))fail("foreign-files-in-upgrade-folder");
 if(!entry(p.state)){
  // Nothing is moved before the record exists.
  if(entry(p.previous)||entry(p.rejected)||!folder(p.candidate))fail("unreadable-upgrade");
  clean(p,null,foreign,"unstarted");
  return "unstarted";
 }
 const state=readState(p.state),owner=/^SULIKO-IDE-OWN-PROVISION-v1 ([a-f0-9]{64})\n$/.exec(fs.readFileSync(marker,"utf8"))?.[1];
 if(owner===state.to){
  if(!folder(p.candidate))fail("unreadable-upgrade");
  clean(p,state,foreign,"finished");
  return "finished";
 }
 if(owner!==state.from)fail("unreadable-upgrade");
 if(folder(p.previous)){
  if(folder(p.candidate)){if(entry(p.rejected))fail("unreadable-upgrade");move(p.candidate,p.rejected)}
  move(p.previous,p.candidate);
 }else if(!folder(p.candidate))fail("unreadable-upgrade");
 if(state.inventory===null)fs.rmSync(inventoryFile,{force:true});
 else replaceFile(p.tx,inventoryFile,state.inventory);
 clean(p,state,foreign,"restored");
 return "restored";
}
// stage(dir) fills dir with the verified new candidate and returns its names. prove() resolves only
// after BB ran the new plugin and stopped again. On any failure the caller recovers.
export async function swapCandidate({root,marker,inventoryFile,from,to,oldNames,cliNames,stage,prove}){
 const p=layout(root);
 fs.mkdirSync(p.tx,{mode:0o700});
 fs.mkdirSync(p.next,{mode:0o700});
 const newNames=stage(p.next);
 flushTree(p.next);
 const inventory=entry(inventoryFile)?fs.readFileSync(inventoryFile,"utf8"):null;
 replaceFile(p.tx,p.state,JSON.stringify({from,to,oldNames,newNames,inventory}));
 flushNames(root);
 move(p.candidate,p.previous);
 move(p.next,p.candidate);
 flushNames(p.tx,root);
 await prove();
 replaceFile(p.tx,inventoryFile,JSON.stringify([...cliNames,...newNames]));
 replaceFile(p.tx,marker,"SULIKO-IDE-OWN-PROVISION-v1 "+to+"\n");
}
// The process that "bb-app stop" would end: it follows these two records in the data folder, the one
// of BB's update shim first, and whoever wrote them (BB 0.49.0, runStopCommand). null = none runs.
export function stopTarget(data){
 for(const name of ["bb-app-update-shim.json","bb-app-runtime.json"]){
  let record;
  try{record=JSON.parse(fs.readFileSync(path.join(data,name),"utf8"))}catch{}
  if(!Number.isSafeInteger(record?.pid)||record.pid<1)continue;
  try{process.kill(record.pid,0)}catch(err){if(err.code==="ESRCH")continue}
  return record;
 }
 return null;
}
// Does a BB use this data folder? BB's own records: the launcher's bb-app-runtime.json (its pid) and
// the host daemon's lock folder, whose time it renews every 5 s and BB calls stale after 10 s. Both
// are the same in BB 0.49.0 and 0.52.0, and the desktop app starts the same launcher. The ports are
// the ones Suliko's own proof uses. null = no; otherwise why it cannot be ruled out.
export async function bbInUse({data,ports,now=Date.now}){
 let record=null;
 try{record=JSON.parse(fs.readFileSync(path.join(data,"bb-app-runtime.json"),"utf8"))}
 catch(err){if(err.code!=="ENOENT")return {reason:"runtime-record-unreadable"}}
 if(record&&(!Number.isSafeInteger(record.pid)||record.pid<1))return {reason:"runtime-record-unreadable"};
 if(stopTarget(data))return {reason:"launcher-running"};
 const lock=entry(path.join(data,"daemon.lock.lock"));
 if(lock&&now()-lock.mtimeMs<15000)return {reason:"daemon-lock-held"};
 for(const port of ports){
  const answers=await new Promise(resolve=>{
   const socket=net.connect({host:"127.0.0.1",port});
   const end=x=>{socket.destroy();resolve(x)};
   socket.setTimeout(2000,()=>end(true));
   socket.once("connect",()=>end(true)).once("error",err=>end(err.code!=="ECONNREFUSED"));
  });
  if(answers)return {reason:"port-in-use"};
 }
 return null;
}
