// D258 draft native filesystem transaction, NOT wired to public setup yet.
// Live BB adapter must independently prove offline ownership and strict live state.
// UserData is never copied, renamed or deleted by this module.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawnSync} from "node:child_process";
import {validateUpgradePlan,runOwnedUpgrade} from "./d258-upgrade-contract.mjs";
const fail=()=>{throw Error("D258_NATIVE_PRECONDITION")};
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
function stat(p,kind){
 const s=fs.lstatSync(p);
 if(s.isSymbolicLink()||!(kind==="dir"?s.isDirectory():s.isFile())||(kind==="file"&&s.nlink!==1))fail();
 return s;
}
function bytes(p,max){
 stat(p,"file");
 const fd=fs.openSync(p,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
 try{const s=fs.fstatSync(fd);if(!s.isFile()||s.nlink!==1||s.size<1||s.size>max)fail();return fs.readFileSync(fd);}
 finally{fs.closeSync(fd);}
}
function tree(p){
 stat(p,"dir");
 for(const name of fs.readdirSync(p)){
  const f=path.join(p,name),s=fs.lstatSync(f);
  if(s.isDirectory()&&!s.isSymbolicLink())tree(f);
  else stat(f,"file");
 }
}
function tar(args,cwd){
 const r=spawnSync("tar",args,{cwd,encoding:"utf8",windowsHide:true,timeout:30000,maxBuffer:1000000,stdio:["ignore","pipe","pipe"]});
 if(r.error||r.status!==0)fail();return r.stdout;
}
function record(s){return "SULIKO-IDE-OWN-PROVISION-v1 "+s+"\n";}
function manifest(dir){return JSON.parse(bytes(path.join(dir,"suliko-hello","package.json"),100000).toString("utf8"));}
function snapshot(dir){
 tree(dir);const h=crypto.createHash("sha256");
 function walk(p,rel){for(const n of fs.readdirSync(p).sort()){
  const f=path.join(p,n),r=rel+n,s=fs.lstatSync(f);
  h.update(JSON.stringify([r,s.isDirectory()?"d":"f"])+"\n");
  if(s.isDirectory())walk(f,r+"/");else h.update(sha(bytes(f,10000000)));
 }}
 walk(dir,"");return h.digest("hex");
}
function stageArchive(file,requestedSha,reviewedSha,tx){
 if(!/^[a-f0-9]{64}$/.test(requestedSha)||requestedSha!==reviewedSha)fail();
 const staged=path.join(tx,"archive.tar.gz"),next=path.join(tx,"next");
 const b=bytes(file,10000000);if(sha(b)!==requestedSha)fail();
 fs.writeFileSync(staged,b,{flag:"wx",mode:0o600});
 if(sha(bytes(staged,10000000))!==requestedSha)fail();
 const names=tar(["-tzf","archive.tar.gz"],tx).trim().split(/\r?\n/);
 if(names.length<1||names.length>100)fail();
 const seen=new Set();
 for(const n of names){
  const parts=n.replace(/\/$/,"").split("/");
  if(parts[0]!=="suliko-hello"||parts.some(x=>!x||x==="."||x===".."||!/^[A-Za-z0-9._-]+$/.test(x)||/[. ]$/.test(x)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x)))fail();
  const key=parts.join("/").toLowerCase();if(seen.has(key))fail();seen.add(key);
 }
 const types=tar(["-tvzf","archive.tar.gz"],tx).trim().split(/\r?\n/);
 if(types.length!==names.length||types.some(x=>!["-","d"].includes(x[0])))fail();
 fs.mkdirSync(next,{mode:0o700});
 tar(["-xzf","../archive.tar.gz"],next);
 tree(next);if(fs.readdirSync(next).join()!=="suliko-hello")fail();
 return next;
}
// Internal only: caller is responsible for deriving the managed root and for
// real exclusive/offline proof. Explicit callbacks are mandatory, not defaults.
export async function upgradeOwnedCandidate({setupRoot,archive,requestedSha,reviewedSha,live}){
 for(const k of ["proveOffline","install","verify","restore","verifyRestored"])
  if(typeof live?.[k]!=="function")fail();
 if(!path.isAbsolute(setupRoot)||path.basename(setupRoot)!=="UserSetup")fail();
 // Reject linked ancestors, including an existing redirected UserSetup.
 for(let p=setupRoot;;p=path.dirname(p)){stat(p,"dir");if(path.dirname(p)===p)break;}
 const root=setupRoot,old=path.join(root,"candidate"),owner=path.join(root,".suliko-owned-v1");
 const tx=path.join(root,".d258-transaction"),backup=path.join(tx,"backup"),rejected=path.join(tx,"rejected");
 const allowed=[".suliko-owned-v1","candidate","cli",process.platform==="win32"?"launch-suliko.ps1":"launch-suliko.sh"];
 if(fs.readdirSync(root).sort().join("\n")!==allowed.sort().join("\n"))fail();
 stat(path.join(root,"cli"),"dir");stat(path.join(root,allowed.find(x=>x.startsWith("launch-"))),"file");
 if(!/^[a-f0-9]{64}$/.test(requestedSha)||requestedSha!==reviewedSha||sha(bytes(archive,10000000))!==requestedSha)fail();
 const oldRecord=bytes(owner,500).toString("utf8"),oldManifest=manifest(old),oldTree=snapshot(old);
 if(await live.proveOffline()!==true)fail();
 fs.mkdirSync(tx,{mode:0o700}); // exclusive; incomplete transactions fail closed
 let next,plan,newTree,moved=false,verifiedRollback=false;
 try{
  next=stageArchive(archive,requestedSha,reviewedSha,tx);
  plan=validateUpgradePlan({ownerRecord:oldRecord,oldManifest,newManifest:manifest(next),requestedSha,stagedSha:sha(bytes(path.join(tx,"archive.tar.gz"),10000000)),reviewedSha});
  newTree=snapshot(next);
  const writeMarker=value=>{
   const f=path.join(tx,"marker-next");
   fs.writeFileSync(f,value,{flag:"wx",mode:0o600});stat(owner,"file");fs.renameSync(f,owner);
  };
  const adapter={
   preflight:async()=>await live.proveOffline()===true&&snapshot(old)===oldTree&&bytes(owner,500).toString("utf8")===oldRecord,
   backup:async()=>{fs.renameSync(old,backup);moved=true;return backup;},
   install:async()=>{fs.renameSync(next,old);return await live.install(path.join(old,"suliko-hello"),plan)===true;},
   verify:async()=>snapshot(old)===newTree&&await live.verify(plan)===true,
   commit:async()=>{if(snapshot(backup)!==oldTree||bytes(owner,500).toString("utf8")!==oldRecord)return false;writeMarker(record(plan.newSha));return bytes(owner,500).toString("utf8")===record(plan.newSha);},
   restore:async()=>{
    if(await live.proveOffline()!==true)return false;
    if(fs.existsSync(old)){tree(old);fs.renameSync(old,rejected);}
    if(snapshot(backup)!==oldTree)return false;
    fs.cpSync(backup,old,{recursive:true,force:false,errorOnExist:true});
    if(bytes(owner,500).toString("utf8")!==oldRecord)writeMarker(oldRecord);
    return await live.restore(path.join(old,"suliko-hello"),plan)===true;
   },
   verifyRestored:async()=>{
    verifiedRollback=snapshot(old)===oldTree&&bytes(owner,500).toString("utf8")===oldRecord&&await live.verifyRestored(plan)===true;
    return verifiedRollback;
   }
  };
  const result=await runOwnedUpgrade(adapter,plan);
  // Only private transaction files are removed after successful verification.
  tree(tx);fs.rmSync(tx,{recursive:true});return result;
 }catch(err){
  if(!moved||verifiedRollback){tree(tx);fs.rmSync(tx,{recursive:true});}
  // On unverifiable rollback retain backup and lock for manual inspection.
  throw err;
 }
}
