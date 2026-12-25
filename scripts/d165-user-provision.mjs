// D165 nonprivileged user-owned setup provisioning. Only stock pinned BB CLI,
// author-owned candidate bytes & synthetic/no-secret fixtures. No remote/BB core edits.
import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import {fileURLToPath} from "node:url";
import {spawn,spawnSync} from "node:child_process";
import {parseSetupArgs} from "./d165-setup-args.mjs";
import {validateRcPins} from "./d215-rc-pin.mjs";
import {candidate,laterReviewedCandidate,RC1_VERSION} from "./rc-candidates.mjs";
import {FORBIDDEN_IDS,inspectStrictNativePluginState,waitForStrictState} from "./d163-strict-native-plugin-state.mjs";
import {verifyNativeLoopback} from "./d164-native-listener-guard.mjs";
import {waitStartupSettled} from "./d291-stock-startup-settled.mjs";
import {bbInUse,holdSetupLock,recoverUpgrade,replaceFiles,stopTarget,swapCandidate,upgradeUnfinished} from "./d258-plugin-upgrade.mjs";
import {LATER as protectionLater} from "./d112-keep-plugins-off.mjs";
// Fail closed with fixed vocabulary only; no user paths, npm logs or stack traces.
const safeProvisionCauses=new Set([
 "unsafe-user-parent","redirected-managed-root","redirected-user-data",
 "candidate-digest-mismatch","candidate-source-not-reviewed","unsafe-regular-file",
 "invalid-candidate-archive","invalid-candidate-member-count","invalid-candidate-archive-traversal",
 "candidate-archive-traversal","invalid-candidate-member-types","candidate-archive-link-refused",
 "published-npm-install","pinned-npm-not-found","unreviewed-bb-app-metadata",
 "unreviewed-npm-lock-source","npm-lock-content-drift",
 "unreviewed-candidate-manifest","candidate-nonregular-member","published-cli-server-not-ready",
 "stock-startup-not-settled","stock-plugin-state-unreadable","stock-plugin-state-unrecognized","duplicate-forbidden-stock-plugin","existing-provision-root-refused",
 "published-cli-server-exited","published-cli-live-state","real-local-listeners-not-proved-loopback",
 "live-sec02-hello-not-converged","require-reviewed-node-22-19-0","unsafe-user-root",
 "native-listener-query","extract-candidate-failed","expected-regular-owned-file",
 "staged-candidate-digest-mismatch","staged-candidate-nonregular",
 "modified-launcher-preserved","unexpected-setup-content-preserved","invalid-setup-inventory","persist-telemetry-off-failed","unusable-bb-env-file",
 "no-owned-setup-to-upgrade","bb-in-use","bb-data-refused","unfinished-upgrade","unreadable-upgrade",
 "foreign-files-in-upgrade-folder","new-plugin-not-active","owned-bb-not-stopped","setup-already-running",
 "listener-exposed-nonloopback","desktop-launcher-not-refreshed",
 "unusable-bb-config-file","bb-server-redirected","bb-port-in-use","bb-still-running","owned-server-not-proved","system-tar-not-found"
]);
const safeErrnos=new Set(["ENOENT","EACCES","EPERM","EINVAL","ENOTDIR","EEXIST","EBUSY","ETIMEDOUT"]);
// "install", "check-install" or "upgrade" while that may still stop with a next step for the user; halfDone:
// UserSetup exists but is not complete, so a new run would be refused until the folder is moved.
let installing="",halfDone=false;
function fatalProvision(err){
 const category=String(err?.category||"");
 const code=String(err?.code||"");
 console.error("D165_SAFE_PROVISION_CAUSE="+(safeProvisionCauses.has(category)?category:"unclassified")+
  " D165_SAFE_PROVISION_ERRNO="+(safeErrnos.has(code)?code:"other"));
 // D258: an upgrade prints its own outcome; the advice below is for a first setup.
 if(installing==="upgrade")process.exit(1);
 if(category==="stock-startup-not-settled")startupAdvice("unfinished");
 if(category==="stock-plugin-state-unreadable")startupAdvice("unreadable");
 if(category==="stock-plugin-state-unrecognized")startupAdvice("unrecognized");
 if(installing&&!err?.explained&&!category.startsWith("stock-")){
  const [en,ka]=retrySteps(),damaged=f=>[": BB cannot read "+f+" in Suliko's BB data (UserData). Correct that file, or move it to another folder",
   ": BB ვერ კითხულობს ფაილს "+f+" Suliko-ს BB მონაცემებში (UserData). გაასწორეთ ეს ფაილი ან გადაიტანეთ სხვა საქაღალდეში"];
  const [why,whyKa]={"unusable-bb-env-file":damaged("env.json"),"unusable-bb-config-file":damaged("config.json"),
   "published-npm-install":[": Suliko could not download BB's command line program. Check the internet connection",
    ": Suliko-მ BB-ის ბრძანებების პროგრამა ვერ ჩამოტვირთა. შეამოწმეთ ინტერნეტთან კავშირი"]}[category]??["",""];
  console.error("Setup stopped"+why+". Your BB data (UserData) was not deleted.\nTo try again: "+en+". If it stops here again, more retries are unlikely to help.");
  console.error("დაყენება შეჩერდა"+whyKa+". თქვენი BB მონაცემები (UserData) არ წაშლილა.\nხელახლა საცდელად: "+ka+". თუ აქ ისევ შეჩერდა, კიდევ ცდა სავარაუდოდ ვერ დაგეხმარებათ.");
 }
 // D299: 3 says that the printed text is complete; the setup scripts add none of their own.
 process.exit(["unexpected-setup-content-preserved","invalid-setup-inventory","unfinished-upgrade","setup-already-running"].includes(category)?3:1);
}
// D297: fixed text without the user's own paths. The uninstall step is needed because
// Windows and macOS refuse to install over the BB app that this run already installed.
function folderSteps(){
 const win=process.platform==="win32";
 const folder=win?"%LOCALAPPDATA%\\SulikoIDE\\UserSetup":"~/.local/share/suliko-ide/UserSetup";
 const en=(win?"quit BB; ":"")+"move this folder to the "+(win?"Recycle Bin":"Trash")+": "+folder+"; then run the Suliko uninstall command";
 const ka=(win?"დახურეთ BB; ":"")+"გადაიტანეთ ეს საქაღალდე სანაგვეში: "+folder+"; შემდეგ გაუშვით Suliko-ს დეინსტალაციის ბრძანება";
 return [en,ka];
}
const reinstall=["run the Suliko uninstall command, and then the same install command again","გაუშვით Suliko-ს დეინსტალაციის ბრძანება, შემდეგ კი დაყენების იგივე ბრძანება"];
// What works from where setup stopped.
function retrySteps(){
 if(installing==="upgrade")return ["run the same upgrade command again","ხელახლა გაუშვით განახლების იგივე ბრძანება"];
 const again=["run the same install command again","ხელახლა გაუშვით დაყენების იგივე ბრძანება"];
 if(halfDone){const [en,ka]=folderSteps();return [en+", and "+again[0],ka+" და "+again[1]]}
 if(installing==="check-install"||process.platform==="linux")return again;
 return reinstall;
}
function startupAdvice(kind){
 const [en,ka]=folderSteps();
 const kept="Your BB data (UserData) was not deleted.",keptKa="თქვენი BB მონაცემები (UserData) არ წაშლილა.";
 if(kind!=="unrecognized"){
  // A failed last read says nothing about BB's loading, so its reason text claims less.
  const unread=kind==="unreadable";
  console.error("Setup stopped: "+(unread?"Suliko could not read BB's plugin state in time":"BB did not finish loading its plugins in time")+
   ", so "+(unread?"it":"Suliko")+" could not confirm its protection settings. "+kept+"\n"+
   "To try again: "+en+", and run the same install command again. If it stops here again, more retries are unlikely to help.");
  console.error("დაყენება შეჩერდა: "+(unread?"Suliko-მ BB-ის პლაგინების მდგომარეობა დროულად ვერ წაიკითხა, ამიტომ":"BB-მ პლაგინების ჩატვირთვა დროულად არ დაასრულა, ამიტომ Suliko-მ")+
   " დაცვის პარამეტრები ვერ დაადასტურა. "+keptKa+"\n"+
   "ხელახლა საცდელად: "+ka+" და ხელახლა გაუშვით დაყენების იგივე ბრძანება. თუ აქ ისევ შეჩერდა, კიდევ ცდა სავარაუდოდ ვერ დაგეხმარებათ.");
 }else{
  console.error("Setup stopped: Suliko did not recognize the state of BB's built-in plugins, so it could not confirm its protection settings. "+kept+"\n"+
   "Running setup again does not help. Do not change BB's files or plugin settings by hand. To undo this setup: "+en+".");
  console.error("დაყენება შეჩერდა: Suliko-მ BB-ის ჩაშენებული პლაგინების მდგომარეობა ვერ ამოიცნო, ამიტომ დაცვის პარამეტრები ვერ დაადასტურა. "+keptKa+"\n"+
   "დაყენების ხელახლა გაშვება არ დაგეხმარებათ. BB-ის ფაილები და პლაგინების პარამეტრები ხელით არ შეცვალოთ. ამ დაყენების გასაუქმებლად: "+ka+".");
 }
}
process.on("uncaughtException",fatalProvision);
process.on("unhandledRejection",fatalProvision);
const args=parseSetupArgs(process.argv.slice(2)),e=process.env,win=process.platform==="win32";
const mac=process.platform==="darwin",linux=process.platform==="linux";
const fail=category=>{throw Object.assign(new Error(category),{category})};
// A stop with its own reason text (EN, KA), followed by the steps that work from here.
function stopInstall(category,en,ka,[again,againKa]=retrySteps()){
 console.error((installing==="upgrade"?"Suliko upgrade":"Setup")+" stopped: "+en+"\nTo try again: "+again+".");
 console.error((installing==="upgrade"?"Suliko-ს განახლება":"დაყენება")+" შეჩერდა: "+ka+"\nხელახლა საცდელად: "+againKa+".");
 throw Object.assign(new Error(category),{category,explained:true});
}
if(!win&&!mac&&!linux)fail("unsupported-native-os");
// check-install only looks; the setup scripts have asked for this version before they call it.
if(args.mode!=="check-install"&&process.versions.node!=="22.19.0")fail("require-reviewed-node-22-19-0");
if(!win&&typeof process.getuid==="function"&&process.getuid()===0)fail("root-not-allowed");
const base=win?e.LOCALAPPDATA:e.HOME;
if(!base||!path.isAbsolute(base)||path.parse(base).root===base)fail("unsafe-user-root");
const sub=win?path.join(base,"SulikoIDE"):path.join(base,".local","share","suliko-ide");
const root=path.join(sub,"UserSetup"),data=path.join(sub,"UserData");
const marker=path.join(root,".suliko-owned-v1");
// A terminal inside the user's own BB hands down BB_SERVER_URL, BB_CLI and more, which would
// send Suliko's BB commands to that BB. No inherited BB_* variable reaches a BB process.
const inherited=Object.fromEntries(Object.entries(e).filter(([k])=>!/^BB_/i.test(k)));
const serverPort=win?"38895":mac?"38914":"38906",daemonPort=win?"38896":mac?"38915":"38907";
const serverUrl="http://127.0.0.1:"+serverPort;
const candidateRoot=path.join(root,"candidate"),prefix=path.join(root,"cli");
// D112: inside cli, so that the file list below covers it and uninstall removes it with cli.
const protection=path.join(prefix,"suliko-protection");
const inventoryFile=path.join(root,".suliko-inventory-v1.json");
const sha=crypto.createHash, repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const approvedFile=path.join(repoRoot,"marketplace","rc","EXPECTED_SHA");
const candidateFile=path.join(repoRoot,"marketplace","rc","EXPECTED_SHA.candidate");
function readRegular(f,maxBytes=10000000){
 // Security: fd-based fstat and read eliminate lstat/open pathname races.
 // D294/G-13: Windows has no O_NOFOLLOW, so a link there is refused by name.
 if(!fs.constants.O_NOFOLLOW&&fs.lstatSync(f).isSymbolicLink())fail("unsafe-regular-file");
 const flags=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0);
 const fd=fs.openSync(f,flags);
 try{
  const st=fs.fstatSync(fd);
  if(!st.isFile()||st.size<1||st.size>maxBytes)fail("unsafe-regular-file");
  return fs.readFileSync(fd);
 }finally{fs.closeSync(fd)}
}
const expected=f=>readRegular(f,500).toString("utf8").trim();
const candidateDigest=()=>{
 const txt=expected(candidateFile).split(/\r?\n/).find(s=>s.startsWith("sha256="))||"";
 return txt.slice(7);
};
const isManaged=(p)=>{try{let x=fs.lstatSync(p);return x.isDirectory()&&!x.isSymbolicLink()}catch(e){if(e.code==="ENOENT")return false;throw e}};
function checkParents(){
 for(const p of [base,win?sub:path.join(base,".local"),...(win?[]:[path.join(base,".local","share")]),sub]){
  try{let st=fs.lstatSync(p);if(!st.isDirectory()||st.isSymbolicLink())fail("unsafe-user-parent")}
  catch(err){if(err.code!=="ENOENT")throw err;}
 }
 if(fs.existsSync(root)&&!isManaged(root))fail("redirected-managed-root");
 if(fs.existsSync(data)&&!isManaged(data))fail("redirected-user-data");
}
// config.json and env.json in UserData win over the environment of a BB command (BB 0.49.0,
// resolveServerUrl and applyManagedConfigEnv), so a redirect there is refused, not outvoted.
function assertNoServerRedirect(){
 const read=(name,category)=>{
  try{return JSON.parse(readRegular(path.join(data,name),10000000).toString("utf8"))??{}}
  catch(err){if(err.code==="ENOENT")return {};fail(category)}
 };
 const config=read("config.json","unusable-bb-config-file"),own=read("env.json","unusable-bb-env-file").env??{};
 const redirected=(config.serverUrl!==undefined&&config.serverUrl!==serverUrl)||
  (own.BB_SERVER_URL!==undefined&&own.BB_SERVER_URL!==serverUrl)||Boolean(own.BB_CLI)||
  (own.BB_DATA_DIR!==undefined&&own.BB_DATA_DIR!==data)||
  // These also win over the options of setup's own server and over Suliko's launcher.
  Object.entries({BB_SERVER_BIND_HOST:"127.0.0.1",BB_SERVER_PORT:serverPort,BB_HOST_DAEMON_PORT:daemonPort}).some(([k,v])=>own[k]!==undefined&&own[k]!==v);
 if(redirected)stopInstall("bb-server-redirected","a saved setting in Suliko's BB data (UserData) sends BB commands to another BB or changes BB's own address. "+
  "Remove serverUrl from config.json there, and BB_SERVER_URL, BB_SERVER_BIND_HOST, BB_SERVER_PORT, BB_HOST_DAEMON_PORT, BB_CLI and BB_DATA_DIR from env.json.",
  "Suliko-ს BB მონაცემებში (UserData) შენახული პარამეტრი BB-ის ბრძანებებს სხვა BB-ში აგზავნის ან BB-ის საკუთარ მისამართს ცვლის. "+
  "იქ config.json-იდან წაშალეთ serverUrl, env.json-იდან კი BB_SERVER_URL, BB_SERVER_BIND_HOST, BB_SERVER_PORT, BB_HOST_DAEMON_PORT, BB_CLI და BB_DATA_DIR.");
}
// Whatever already answers on these ports would be taken for the server that setup starts.
async function assertPortsFree(){
 for(const port of [serverPort,daemonPort]){
  const free=await new Promise(resolve=>{
   const socket=net.connect({host:"127.0.0.1",port:Number(port)});
   const end=x=>{socket.destroy();resolve(x)};
   socket.setTimeout(2000,()=>end(false));
   socket.once("connect",()=>end(false)).once("error",err=>end(err.code==="ECONNREFUSED"));
  });
  if(!free)stopInstall("bb-port-in-use","another program already uses port "+port+" on this computer. Quit it, or restart the computer.",
   "ამ კომპიუტერზე პორტს "+port+" უკვე სხვა პროგრამა იყენებს. დახურეთ ის ან გადატვირთეთ კომპიუტერი.");
 }
}
// BB's runtime record names the process that owns UserData and the address it serves. Read as BB
// reads it: one that BB would not accept counts as none.
const recordFile=path.join(data,"bb-app-runtime.json");
function runtimeRecord(){
 try{
  const record=JSON.parse(fs.readFileSync(recordFile,"utf8"));
  return Number.isSafeInteger(record.pid)&&record.pid>0&&
   ["entryPath","surface","serverUrl","startedAt","version"].every(k=>typeof record[k]==="string"&&record[k])?record:null;
 }catch{return null}
}
const ownsRuntimeRecord=server=>{const record=runtimeRecord();return server!==null&&record?.pid===server.pid&&record.serverUrl===serverUrl};
// The command line of a process; null when the system does not tell.
function processCommand(pid){
 try{
  return (win?shell(pwshProgram(),["-NoProfile","-NonInteractive","-Command",
    "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);(Get-CimInstance Win32_Process -Filter 'ProcessId = "+pid+"').CommandLine"],"process-query",30000,base):
   shell("ps",["-ww","-p",String(pid),"-o","command="],"process-query",5000,base)).trim()||null;
 }catch{return null}
}
// BB leaves its record behind after a crash or a power loss, and a new BB does not replace it while any
// process has that number. So BB counts as running unless the record is older than the last start of the
// computer, or the process is clearly not BB: BB itself compares the same two names (bbAppRuntimeVerifyTokens).
function assertBbNotRunning(){
 const record=runtimeRecord();
 if(!record)return;
 try{process.kill(record.pid,0)}catch{return}
 if(Date.parse(record.startedAt)+60000<Date.now()-os.uptime()*1000)return;
 const command=processCommand(record.pid);
 if(command!==null&&![record.entryPath,path.basename(record.entryPath)].some(x=>command.includes(x)))return;
 stopInstall("bb-still-running","BB seems to be running with Suliko's BB data (UserData). Quit BB completely; if you cannot find it, restart the computer.",
  "როგორც ჩანს, BB Suliko-ს BB მონაცემებით (UserData) გაშვებულია. სრულად დახურეთ BB; თუ ვერ პოულობთ, გადატვირთეთ კომპიუტერი.");
}
// Read-only. The setup scripts ask for it before they download or install BB, because Windows and
// macOS refuse a second install over the BB that a stopped run has left.
async function assertCanInstall(){
 userSetTelemetry();
 assertNoServerRedirect();
 if(fs.existsSync(root)){
  if(fs.existsSync(marker))stopInstall("existing-provision-root-refused","Suliko's plugin setup is already there. The uninstall keeps your BB data (UserData).",
   "Suliko-ს პლაგინები უკვე დაყენებულია. დეინსტალაცია თქვენს BB მონაცემებს (UserData) ინარჩუნებს.",reinstall);
  halfDone=true;
  stopInstall("existing-provision-root-refused","an earlier Suliko setup did not finish. Your BB data (UserData) was not deleted.",
   "Suliko-ს წინა დაყენება ბოლომდე არ დასრულდა. თქვენი BB მონაცემები (UserData) არ წაშლილა.");
 }
 assertBbNotRunning();
 await assertPortsFree();
}
async function assertOwnServer(server){
 // Node notices an exit during the synchronous BB commands only when its event loop runs.
 await sleep(100);
 if(server.exitCode!==null||server.signalCode!==null)fail("published-cli-server-exited");
 if(!ownsRuntimeRecord(server))fail("owned-server-not-proved");
}
function regular(p){
 const s=fs.lstatSync(p);
 if(!s.isFile()||s.isSymbolicLink()||!s.size)fail("expected-regular-owned-file");
 return s;
}
// Windows looks for a bare program name in the child's folder before PATH, so a planted
// tar.exe or pwsh.exe there would run. Both are therefore started by their absolute path.
function tarProgram(){
 if(!win)return "tar";
 const file=path.join(e.SystemRoot||"","System32","tar.exe");
 let st;
 try{st=fs.lstatSync(file)}catch{}
 if(!/^[A-Za-z]:\\/.test(file)||!st?.isFile())fail("system-tar-not-found");
 return file;
}
function pwshProgram(){
 const folders=[e.ProgramFiles?path.join(e.ProgramFiles,"PowerShell","7"):"",...(e.PATH||"").split(";").map(x=>x.replaceAll('"',""))];
 for(const folder of folders){
  if(!/^[A-Za-z]:[\\/]/.test(folder))continue;
  const file=path.join(folder,"pwsh.exe");
  // The Microsoft Store entry is a link that only lstat can read.
  try{if(!fs.lstatSync(file).isDirectory())return file}catch{}
 }
 fail("native-listener-query");
}
function shell(executable,args,category,timeout=180000,cwd=root,env=process.env,stdin="ignore"){
 const out=spawnSync(executable,args,{cwd,env,encoding:"utf8",timeout,stdio:[stdin,"pipe","pipe"],windowsHide:true,maxBuffer:1000000});
 if(out.error||out.status!==0)fail(category);
 return out.stdout;
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function assertCandidate(){
 const got=sha("sha256").update(readRegular(args.candidateFile,10000000)).digest("hex");
 if(got!==args.sha)fail("candidate-digest-mismatch");
 return reviewedByDigest(got);
}
// The one rule for both the archive to install and the digest that an owner marker names.
function reviewedByDigest(got){
 const known=candidateDigest();
 const approved=expected(approvedFile);
 // Reviewed RC commit is a 40hex source pin, NOT an alternate archive hash.
 // A candidate must independently match EXPECTED_SHA.candidate's 64hex digest.
 // Only a later candidate with its own reviewed record may differ from that pin.
 let later,rc1;
 try{later=laterReviewedCandidate(got);rc1=candidate(RC1_VERSION);validateRcPins(approved,known,later?known:got)}
 catch{fail("candidate-source-not-reviewed")}
 return later??rc1;
}
function verifyTar(){
 // tar reads the archive from its standard input: no path is passed to it, and the folder
 // of the candidate, often Downloads, is never the working folder of a program.
 const tar=tarProgram(),neutral=win?path.dirname(tar):"/";
 const list=(flags,category)=>{
  const fd=fs.openSync(args.candidateFile,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try{return shell(tar,[flags,"-"],category,20000,neutral,e,fd)}finally{fs.closeSync(fd)}
 };
 const output=list("-tzf","invalid-candidate-archive");
 const names=output.trim().split(/\r?\n/).filter(Boolean);
 if(names.length<10||names.length>100)fail("invalid-candidate-member-count");
 for(const n of names){
  let parts=n.replace(/\/$/,"").split("/");
  if(parts[0]!=="suliko-hello"||parts.some(x=>x===""||x===".."||x===".")||
    n.includes("\\")||n.startsWith("/"))fail("candidate-archive-traversal");
 }
 // We accept only regular files and directories, not symlink or hardlink
 // members; archived bytes have already matched the reviewed exact digest.
 const lines=list("-tvzf","invalid-candidate-member-types");
 for(const line of lines.split(/\r?\n/).filter(Boolean))
  if(!["-","d"].includes(line[0]))fail("candidate-archive-link-refused");
}
function verifyAllExtracted(dir){
 for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
  const f=path.join(dir,ent.name),st=fs.lstatSync(f);
  if(st.isSymbolicLink()||(!st.isFile()&&!st.isDirectory()))fail("candidate-nonregular-member");
  if(st.isDirectory())verifyAllExtracted(f);
 }
}
function extractCandidate(into){
 // Stage the SHA-pinned candidate into a newly owned directory, so native
 // Windows tar never sees a drive-letter path (including -C). Verify the
 // bytes AGAIN after staging: no pathname race may change extracted content.
 const staged=path.join(into,".d165-verified-archive.tar.gz");
 fs.writeFileSync(staged,readRegular(args.candidateFile,10000000),{flag:"wx",mode:0o600});
 try{
  const stagedDigest=sha("sha256").update(readRegular(staged,10000000)).digest("hex");
  if(stagedDigest!==args.sha)fail("staged-candidate-digest-mismatch");
  shell(tarProgram(),["-xzf",path.basename(staged)],"extract-candidate-failed",30000,into);
 }finally{
  const st=fs.lstatSync(staged);
  if(!st.isFile()||st.isSymbolicLink())fail("staged-candidate-nonregular");
  fs.unlinkSync(staged);
 }
}
function assertManifest(plugin,reviewed){
 const mp=JSON.parse(fs.readFileSync(path.join(plugin,"package.json"),"utf8"));
 if(mp.name!=="bb-plugin-suliko-hello"||mp.version!==reviewed.version||
    mp.devDependencies?.["@get-bb/plugin-sdk"]!=="0.6.132"||
    mp.engines?.bb!==reviewed.bbRange)fail("unreviewed-candidate-manifest");
}
const gui=win?path.join(base,"SulikoIDE","InstalledBB","bb.exe"):
 mac?path.join(base,"Applications","bb.app","Contents","MacOS","bb"):
 path.join(base,".local","share","suliko-ide","bb-x86_64.AppImage");
// D111: the versioned name that Linux setups used before; BB's updater dropped it.
const oldGui=linux?path.join(base,".local","share","suliko-ide","bb-0.49.0-x86_64.AppImage"):gui;
// Written now: age 0. Uninstall and upgrade also recognize the exact older texts, never written again:
// age 1 has no plugin protection (D112), age 2 also no loopback address and no BB_SERVER_URL reset,
// age 3 (up to and including rc.1) also no telemetry line (D298).
function launcherText(age=0,app=gui){
 // D112: the protection runs beside BB. BB starts also if it cannot; then the launcher says so.
 const en="Suliko could not check BB for new plugins, because its Node.js was not found. BB starts anyway.";
 const ka="Suliko-მ BB-ის ახალი პლაგინები ვერ შეამოწმა, რადგან მისი Node.js ვერ მოიძებნა. BB მაინც გაიხსნება.";
 if(win){
  // PowerShell also ends a quoted text at U+2018 to U+201B, as in a profile named O’Brien. The older
  // texts doubled only the plain quote; they stay as they were written, to be recognized.
  const quote=x=>"'"+x.replace(age>1?/'/g:/['\u2018-\u201b]/g,"$&$&")+"'";
  // Windows PowerShell 5.1 reads a script without a byte order mark as ANSI. Parts of Georgian letters
  // are quotes there, so the script would not run, and a Georgian user name would be a wrong path.
  // The protection gets no window: in the launcher's own one it would keep that open. What it has to
  // say is shown at the next start.
  return (age>0?"":"\ufeff")+"$ErrorActionPreference='Stop'\n$env:BB_DATA_DIR="+quote(data)+"\n"+(age>2?"":"$env:BB_TELEMETRY='false'\n")+
   (age>1?"":"$env:BB_SERVER_BIND_HOST='127.0.0.1'\n$env:BB_SERVER_URL=$null\n")+
   (age>0?"":"$keep="+quote(protection)+"\n$said=\"$keep\\message.txt\"\n"+
    "try{if(Test-Path -LiteralPath $said){Get-Content -Encoding utf8 -LiteralPath $said|Write-Host;Remove-Item -LiteralPath $said}}catch{}\n"+
    "try{$run=New-Object Diagnostics.ProcessStartInfo;$run.UseShellExecute=$false;$run.CreateNoWindow=$true\n"+
    "$run.FileName=Get-Content -Raw -Encoding utf8 -LiteralPath \"$keep\\node-path\";$run.Arguments='\"'+$keep+'\\d112-keep-plugins-off.mjs\" \"'+$keep+'\" --later'\n"+
    "[void][Diagnostics.Process]::Start($run)}\n"+
    "catch{Write-Warning "+quote(en)+";Write-Warning "+quote(ka)+"}\n")+
   "& "+quote(app)+"\nexit $LASTEXITCODE\n";
 }
 const quote=x=>"'"+x.replaceAll("'","'\\''")+"'";
 return "#!/usr/bin/env bash\nset -euo pipefail\nexport BB_DATA_DIR="+quote(data)+"\n"+(age>2?"":"export BB_TELEMETRY=false\n")+
  (age>1?"":"export BB_SERVER_BIND_HOST=127.0.0.1\nunset BB_SERVER_URL\n")+
  (age>0?"":"keep="+quote(protection)+"\nif node=\"$(cat \"$keep/node-path\" 2>/dev/null)\" && [[ -x \"$node\" ]]; then\n"+
   "  (\"$node\" \"$keep/d112-keep-plugins-off.mjs\" \"$keep\" </dev/null >/dev/null &)\nelse\n  printf '%s\\n' "+quote(en)+" "+quote(ka)+" >&2\nfi\n")+
  "exec "+quote(app)+" \"$@\"\n";
}
// D112: what the launcher's plugin protection consists of, besides what it writes there itself.
const protectionFiles=()=>[...[path.join(repoRoot,"scripts","d112-keep-plugins-off.mjs"),path.join(repoRoot,"scripts","d163-strict-native-plugin-state.mjs"),
 path.join(repoRoot,"scripts","d291-stock-startup-settled.mjs"),path.join(repoRoot,"config","bb-compat","recorded-newer-bb.json")]
 .map(f=>[path.join(protection,path.basename(f)),readRegular(f)]),[path.join(protection,"node-path"),Buffer.from(process.execPath)]];
// D298: env.json in BB's data dir wins over the process environment. It is read
// before anything is created, so a file BB would reject leaves setup retryable.
function userSetTelemetry(){
 const file=path.join(data,"env.json");
 const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
 try{
  const doc=JSON.parse(readRegular(file,200000).toString("utf8"));
  // Windows has no O_NOFOLLOW, so a link is refused here as well.
  if(fs.lstatSync(file).isSymbolicLink()||!plain(doc)||Object.keys(doc).some(k=>k!=="env")||
    (doc.env!==undefined&&(!plain(doc.env)||Object.values(doc.env).some(v=>typeof v!=="string"))))
   fail("unusable-bb-env-file");
  return Object.hasOwn(doc.env??{},"BB_TELEMETRY");
 }catch(err){
  if(err.code==="ENOENT")return false;
  fail("unusable-bb-env-file");
 }
}
// Save the opt-out with BB's own command, only in Suliko's UserData. A value that
// is already there is the user's and stays. Uninstall keeps the file with UserData.
function persistTelemetryOff(run){
 if(userSetTelemetry())return;
 run(["env","set","BB_TELEMETRY","false","--data-dir",data]);
}
function mainRecord(digest){return "SULIKO-IDE-OWN-PROVISION-v1 "+digest}
const env={...inherited,BB_DATA_DIR:data,BB_TELEMETRY:"false",BB_SERVER_BIND_HOST:"127.0.0.1",
 BB_SERVER_URL:serverUrl,BB_SERVER_PORT:serverPort,BB_HOST_DAEMON_PORT:daemonPort,
 ...(linux?{APPIMAGE_EXTRACT_AND_RUN:"1"}:{})};
const ports=[Number(serverPort),Number(daemonPort)];
// The published CLI inside UserSetup, only at the pinned version.
function ownBin(n){
 const pkg=path.join(prefix,"node_modules","bb-app");
 const m=JSON.parse(fs.readFileSync(path.join(pkg,"package.json"),"utf8"));
 if(m.name!=="bb-app"||m.version!=="0.49.0")fail("installed-published-bb-version");
 if(typeof m.bin?.[n]!=="string")fail("bb-cli-bin-missing");
 const f=path.resolve(pkg,m.bin[n]);
 if(!f.startsWith(pkg+path.sep))fail("bb-bin-escapes-package");
 regular(f);return f;
}
// Starts BB 0.49.0 from UserSetup on the user's data and returns what runs a BB command on exactly this
// BB. own.server and own.scratch are set at once, so that stopOwnBb can end it whatever happens here.
async function startOwnBb(own){
 const app=ownBin("bb-app"),bb=ownBin("bb");
 // Private and deleted at the end. BB's commands read the server's address from the data folder that they
 // are given before they look at the environment, so they get an empty one: UserData can change meanwhile.
 own.scratch=fs.mkdtempSync(path.join(os.tmpdir(),"suliko-setup-"));
 const emptyData=path.join(own.scratch,"data"),output=path.join(own.scratch,"bb-app.txt");
 fs.mkdirSync(emptyData,{mode:0o700});
 const cliEnv={...env,BB_DATA_DIR:emptyData,BB_CLI:""};
 // A file, not a pipe: BB never waits for setup to read it. Its text holds the user's paths and is never shown.
 const out=fs.openSync(output,"ax",0o600);
 try{
  own.server=spawn(process.execPath,[app,"start","--data-dir",data,
   "--server-bind-host","127.0.0.1","--server-port",env.BB_SERVER_PORT,
   "--host-daemon-port",env.BB_HOST_DAEMON_PORT,"--no-in-app-updates"],{
   cwd:base,env,windowsHide:true,stdio:["ignore",out,"ignore"]});
 }finally{fs.closeSync(out)}
 // bb-app says this only after its own server answered on the port with the launch id that bb-app gave it.
 // Until then another BB may be answering there, so no command is sent. BB itself gives up after two minutes.
 const readyLimitMs=150000,saysReady=()=>fs.readFileSync(output,"utf8").replace(/\x1b\[[0-9;]*m/g,"").split(/\r?\n/).some(x=>/^\W*bb is ready$/.test(x));
 for(const end=Date.now()+readyLimitMs;!saysReady();await sleep(500)){
  if(own.server.exitCode!==null||own.server.signalCode!==null)fail("published-cli-server-exited");
  if(Date.now()>end)fail("published-cli-server-not-ready");
 }
 await assertOwnServer(own.server);
 return (a,t=45000)=>shell(process.execPath,[bb,...a],"published-cli-live-state",t,base,cliEnv);
}
async function proveLoopback(){
 const snapshot=()=>{
  if(linux)return shell("ss",["-ltnH"],"native-listener-query",20000,base,env);
  if(mac)return shell("lsof",["-nP","-iTCP","-sTCP:LISTEN"],"native-listener-query",20000,base,env);
  const code="$ports=@("+ports.join(",")+");"+
   "$rows=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $ports -contains [int]$_.LocalPort } | Select-Object LocalAddress,LocalPort);"+
   "ConvertTo-Json -InputObject $rows -Compress";
  return shell(pwshProgram(),["-NoProfile","-NonInteractive","-Command",code],"native-listener-query",20000,base,env);
 };
 let loopback=false;
 for(let i=0;i<12;i++){
  try{verifyNativeLoopback(win?"Windows":mac?"macOS":"Linux",snapshot(),ports);loopback=true;break}
  catch(err){if(err.category==="listener-exposed-nonloopback")throw err}
  await sleep(1000);
 }
 if(!loopback)fail("real-local-listeners-not-proved-loopback");
}
// D299: uninstall removes cli and candidate whole, so everything in them must be Suliko's.
// Names only, never content: BB rewrites build output in place (dist/app.meta.json).
const osMetadata=new Set([".DS_Store","Thumbs.db","desktop.ini"]);
// BB builds into the path plugin's dist folder whenever it loads it.
const bbBuild=/^candidate\/suliko-hello\/dist(\/\.stage-[A-Za-z0-9]{6})?(\/(package\.json|app\.(js|css|meta\.json)|server\.(js|js\.map|meta\.json)))?$/;
// Lists tree entries; one that keep() answers false for is listed but not entered.
function listTree(folder,rel,keep=()=>true,found=[]){
 for(const ent of fs.readdirSync(folder,{withFileTypes:true})){
  if(ent.isFile()&&osMetadata.has(ent.name))continue;
  const name=rel+"/"+ent.name;
  found.push(name);
  if(keep(name)&&ent.isDirectory())listTree(path.join(folder,ent.name),name,keep,found);
 }
 return found;
}
// Installs without an inventory (rc.1 and later): the candidate pinned since rc.1 and the
// packages of the reviewed npm lock. What is inside a package folder cannot be checked.
function legacyContent(){
 const known=new Set(),packages=new Set();
 const add=name=>name.split("/").forEach((_,i,parts)=>i&&known.add(parts.slice(0,i+1).join("/")));
 for(const f of ["package.json","app.test.tsx","app.tsx","i18n.test.tsx","i18n.ts","pnpm-lock.yaml","public-sdk-only.test.ts",
   "server.test.ts","server.ts","tsconfig.json","version-compat.test.ts","version-compat.ts","vitest.config.ts",
   "dist/server.js","dist/app.js","dist/app.css","dist/app.meta.json"])add("candidate/suliko-hello/"+f);
 for(const f of ["package.json","package-lock.json","node_modules/.package-lock.json"])add("cli/"+f);
 const lock=JSON.parse(readRegular(path.join(repoRoot,"scripts","d197-bb-cli-lock","package-lock.json"),200000).toString("utf8"));
 for(const [key,item] of Object.entries(lock.packages)){
  if(!/^node_modules\/(@[^/]+\/)?[^/]+$/.test(key))continue;
  add("cli/"+key);packages.add("cli/"+key);
  for(const bin of Object.keys(item.bin??{}))
   for(const shim of ["",".cmd",".ps1"])add("cli/node_modules/.bin/"+bin+shim);
 }
 return {known,packages};
}
const setupFolder=win?"%LOCALAPPDATA%\\SulikoIDE\\UserSetup":"~/.local/share/suliko-ide/UserSetup";
// The same refusals stop an uninstall and a plugin upgrade; only the name of the command differs.
const commandWords=()=>installing==="upgrade"?["Suliko upgrade","upgrade","Suliko-ს განახლება","განახლების"]:["Suliko uninstall","uninstall","Suliko-ს დეინსტალაცია","დეინსტალაციის"];
function readInventory(){
 const [en,cmd,ka,cmdKa]=commandWords();
 let list;
 try{list=JSON.parse(readRegular(inventoryFile).toString("utf8"))}catch{}
 if(Array.isArray(list)&&list.every(x=>typeof x==="string"))return new Set(list);
 console.error(en+" stopped: Suliko's list of its own plugin setup files is damaged, so nothing in the plugin setup folder was deleted. "+
  "If you keep no files of your own in it, move this folder to the "+(win?"Recycle Bin":"Trash")+" and run the same "+cmd+" command again: "+setupFolder);
 console.error(ka+" შეჩერდა: Suliko-ს მიერ შედგენილი, პლაგინების საქაღალდის ფაილების სია დაზიანებულია, ამიტომ პლაგინების საქაღალდეში არაფერი წაშლილა. "+
  "თუ ამ საქაღალდეში თქვენი ფაილები არ გაქვთ, გადაიტანეთ ის სანაგვეში"+(win?" (Recycle Bin)":"")+" და იგივე "+cmdKa+" ბრძანება ხელახლა გაუშვით: "+setupFolder);
 fail("invalid-setup-inventory");
}
function assertOnlySetupContent(){
 const [en,cmd,ka,cmdKa]=commandWords();
 let known,packages=new Set();
 if(fs.existsSync(inventoryFile))known=readInventory();
 else({known,packages}=legacyContent());
 // D112: the plugin protection writes these beside its own files while BB runs.
 const later=known.has("cli/suliko-protection/node-path")?protectionLater.map(x=>"cli/suliko-protection/"+x):[];
 const expected=name=>known.has(name)||bbBuild.test(name)||later.includes(name);
 const enter=name=>expected(name)&&!packages.has(name);
 const foreign=[[prefix,"cli"],[candidateRoot,"candidate"]].flatMap(([folder,rel])=>fs.existsSync(folder)?listTree(folder,rel,enter):[])
  .filter(name=>!expected(name));
 if(!foreign.length)return;
 const list=foreign.sort().slice(0,10).map(x=>JSON.stringify(x)).join(", ")+(foreign.length>10?" (+"+(foreign.length-10)+")":"");
 console.error(en+" stopped: the plugin setup folder holds items that Suliko did not put there, so nothing in it was deleted. "+
  "Move them out of that folder and run the same "+cmd+" command again. Folder: "+setupFolder+" Items: "+list);
 console.error(ka+" შეჩერდა: პლაგინების საქაღალდეში არის ისეთი რამ, რაც იქ Suliko-ს არ ჩაუდია, ამიტომ იქ არაფერი წაშლილა. "+
  "გადაიტანეთ ისინი ამ საქაღალდიდან სხვაგან და იგივე "+cmdKa+" ბრძანება ხელახლა გაუშვით. საქაღალდე: "+setupFolder+" ობიექტები: "+list);
 fail("unexpected-setup-content-preserved");
}
// Read-only: every item of UserSetup is Suliko's own. Returns the digest that its marker names.
function assertOwnedSetup(){
 const m=readRegular(marker,500).toString("utf8").trim();
 if(!/^SULIKO-IDE-OWN-PROVISION-v1 [a-f0-9]{64}$/.test(m))fail("unrecognized-setup-owner-marker");
 const allowed=new Set(["cli","candidate",win?"launch-suliko.ps1":"launch-suliko.sh",".suliko-owned-v1",path.basename(inventoryFile)]);
 // A file browser can leave its metadata here while the user follows a refusal.
 const metadata=[];
 for(const ent of fs.readdirSync(root,{withFileTypes:true})){
  if(allowed.has(ent.name))continue;
  if(!ent.isFile()||!osMetadata.has(ent.name))fail("foreign-setup-root-file-preserved");
  metadata.push(path.join(root,ent.name));
 }
 const launch=path.join(root,win?"launch-suliko.ps1":"launch-suliko.sh");
 // Byte comparison: decoding would map different invalid bytes to one text.
 const launchBytes=readRegular(launch,10000),is=text=>launchBytes.equals(Buffer.from(text,"utf8"));
 const written=[[0,gui],[0,oldGui],[1,gui],[1,oldGui],[2,gui],[2,oldGui],[3,oldGui]].find(x=>is(launcherText(...x)));
 if(!written)fail("modified-launcher-preserved");
 // An upgrade replaces an older text by today's, which starts the same BB.
 const today=launcherText(0,written[1]);
 for(const f of [prefix,candidateRoot]){
  // cli is removed first, so a removal that stopped half way can have left none.
  if(!isManaged(f)&&(f!==prefix||fs.lstatSync(f,{throwIfNoEntry:false})))fail("foreign-subtree-preserved");
 }
 assertOnlySetupContent();
 return {digest:m.slice(-64),launch,today,metadata};
}
// Brings the launcher, its plugin protection and on Linux suliko-bb-desktop, which hands over to it, up
// to date, also in a setup made before them; false if they are. Suliko's list of its own files goes
// first, so a stop half way leaves nothing foreign. They serve every version of Hello: nothing undoes this.
function refreshLauncher({launch,today}){
 const keep=protectionFiles(),files=[...keep,[launch,Buffer.from(today,"utf8"),0o700]];
 const old=files.some(([file,bytes])=>{try{return !readRegular(file).equals(bytes)}catch{return true}});
 if(old){
  if(fs.lstatSync(protection,{throwIfNoEntry:false})&&!isManaged(protection))fail("foreign-subtree-preserved");
  const known=fs.existsSync(inventoryFile)?[...readInventory()]:[...listTree(prefix,"cli"),...listTree(candidateRoot,"candidate")];
  const added=["cli/suliko-protection",...keep.map(([file])=>"cli/suliko-protection/"+path.basename(file))];
  replaceFiles(root,[[inventoryFile,JSON.stringify([...new Set([...known,...added])])],...files]);
 }
 // The stage script changes only a text that Suliko itself wrote there.
 const command=linux&&shell("bash",[path.join(repoRoot,"scripts","suliko-stage-linux.sh"),"--refresh-launcher"],"desktop-launcher-not-refreshed",20000,base);
 return old||!!command;
}
// Held until this process ends, so nobody else changes UserSetup in the meantime.
async function lockSetup(){
 try{await holdSetupLock(sub)}
 catch(err){if(err.category==="setup-already-running"){upgradeText(err.category);err.explained=true}throw err}
}
// D258: what the user reads when a plugin upgrade ends or cannot start.
function upgradeText(kind,detail=""){
 const temp=setupFolder+(win?"\\":"/")+".suliko-upgrade-v1";
 const [en,ka]={
  "setup-already-running":["Another Suliko setup, upgrade or uninstall is running, so this one did not touch the plugin files. Wait until the other one ends and run the same command again. If you see no other one, restart the computer first.",
   "Suliko-ს სხვა დაყენება, განახლება ან დეინსტალაცია ახლა მიმდინარეობს, ამიტომ ეს ბრძანება პლაგინის ფაილებს არ შეხებია. დაიცადეთ, სანამ ის დასრულდება, და იგივე ბრძანება ხელახლა გაუშვით. თუ სხვა პროცესს ვერ ხედავთ, ჯერ კომპიუტერი გადატვირთეთ."],
  "bb-in-use":["Suliko Hello was not replaced: BB seems to be running with Suliko's data. Quit BB completely, wait 20 seconds and run the same command again. If BB is not open, restart the computer first.",
   "Suliko Hello არ შეცვლილა: როგორც ჩანს, BB Suliko-ს მონაცემებით გაშვებულია. სრულად დახურეთ BB, დაიცადეთ 20 წამი და იგივე ბრძანება ხელახლა გაუშვით. თუ BB გახსნილი არ არის, ჯერ კომპიუტერი გადატვირთეთ."],
  "bb-data-refused":["Suliko Hello was not replaced. Suliko can only replace it while BB 0.49.0 can open your BB data, because it checks the new plugin with that BB.",
   "Suliko Hello არ შეცვლილა. Suliko მას მხოლოდ მაშინ ცვლის, როცა თქვენი BB მონაცემების გახსნა BB 0.49.0-ს შეუძლია, რადგან ახალ პლაგინს სწორედ ამ BB-ით ამოწმებს."],
  current:["This Suliko Hello version is already installed."+(detail?"":" Nothing was changed."),"Suliko Hello-ს ეს ვერსია უკვე დაყენებულია."+(detail?"":" არაფერი შეცვლილა.")],
  launcher:["Suliko's launcher was updated. When it first starts a BB that has the new plugins MCP connections and Skills, it turns them off once. If you turn one on again, it stays on.",
   "Suliko-ს გამშვები განახლდა. როცა ის პირველად გახსნის BB-ს, რომელსაც ახალი პლაგინები MCP connections და Skills აქვს, მათ ერთხელ გამორთავს. თუ რომელიმეს ისევ ჩართავთ, ჩართული დარჩება."],
  untouched:["Suliko Hello was not replaced; the installed version is unchanged.","Suliko Hello არ შეცვლილა; დაყენებული ვერსია იგივეა."],
  restored:["Suliko Hello was not replaced. The earlier version is back in place, and BB runs it.",
   "Suliko Hello არ შეცვლილა. წინა ვერსია ადგილზე დაბრუნდა და BB მას უშვებს."],
  unconfirmed:["Suliko Hello was not replaced. The files of the earlier version are back in place, but Suliko could not confirm that BB runs it. Open BB and check the plugin list.",
   "Suliko Hello არ შეცვლილა. წინა ვერსიის ფაილები ადგილზე დაბრუნდა, მაგრამ Suliko-მ ვერ დაადასტურა, რომ BB მას უშვებს. გახსენით BB და პლაგინების სია შეამოწმეთ."],
  unsafe:["Reason: a BB plugin that Suliko keeps off is on ("+FORBIDDEN_IDS.join(", ")+"). Suliko did not change your choice. Turn it off in BB, quit BB and run the same command again.",
   "მიზეზი: ჩართულია BB-ის პლაგინი, რომელსაც Suliko გამორთულს ტოვებს ("+FORBIDDEN_IDS.join(", ")+"). Suliko-ს თქვენი არჩევანი არ შეუცვლია. გამორთეთ ის BB-ში, დახურეთ BB და იგივე ბრძანება ხელახლა გაუშვით."],
  recovered:["An earlier upgrade had stopped half way. The version that was installed before it is back in place.",
   "წინა განახლება შუა გზაზე გაწყდა. მანამდე დაყენებული ვერსია ადგილზე დაბრუნდა."],
  completed:["Suliko Hello "+detail+" is installed, and BB runs it. BB's settings and data were kept.",
   "Suliko Hello "+detail+" დაყენებულია და BB მას უშვებს. BB-ის პარამეტრები და მონაცემები შენარჩუნებულია."],
  telemetry:["BB's telemetry had no setting in Suliko's BB data, so Suliko turned it off, as a new setup does.",
   "Suliko-ს BB მონაცემებში ტელემეტრიის პარამეტრი მითითებული არ იყო, ამიტომ Suliko-მ ის გამორთო, როგორც ახალი დაყენებისას."],
  leftover:["Some temporary files of this upgrade could not be deleted; the new version works without them. Restart the computer and run the same upgrade command again: it only cleans up. Suliko can be uninstalled only after that. Folder (hidden): "+temp,
   "ამ განახლების დროებითი ფაილების ნაწილი ვერ წაიშალა; ახალ ვერსიას ისინი არ სჭირდება. გადატვირთეთ კომპიუტერი და განახლების იგივე ბრძანება ხელახლა გაუშვით: ის მხოლოდ დასუფთავებას შეასრულებს. Suliko-ს დეინსტალაცია მხოლოდ ამის შემდეგ იქნება შესაძლებელი. საქაღალდე (დამალულია): "+temp],
  unfinished:["A replacement of Suliko Hello has not finished. Nothing more was changed. Quit BB completely, wait 20 seconds and run the same upgrade command again: it first puts the plugin files in order. If it stops here again, restart the computer first.",
   "Suliko Hello-ს შეცვლა დასრულებული არ არის. სხვა არაფერი შეცვლილა. სრულად დახურეთ BB, დაიცადეთ 20 წამი და განახლების იგივე ბრძანება ხელახლა გაუშვით: ის ჯერ პლაგინის ფაილებს მოაწესრიგებს. თუ აქ ისევ შეჩერდა, ჯერ კომპიუტერი გადატვირთეთ."],
  "foreign-files-in-upgrade-folder":["Suliko's temporary upgrade folder holds files that Suliko did not put there, so it was not deleted. Move them somewhere else and run the same upgrade command again. Folder (hidden): "+temp,
   "Suliko-ს განახლების დროებით საქაღალდეში არის ფაილები, რომლებიც იქ Suliko-ს არ ჩაუდია, ამიტომ ის არ წაშლილა. გადაიტანეთ ისინი სხვაგან და განახლების იგივე ბრძანება ხელახლა გაუშვით. საქაღალდე (დამალულია): "+temp],
  "unreadable-upgrade":["Suliko cannot tell how far an earlier upgrade got, so it changed nothing. Quit BB, move this folder to the "+(win?"Recycle Bin":"Trash")+", run the Suliko uninstall command and then install again. Your BB data (UserData) is not in it. Folder: "+setupFolder,
   "Suliko ვერ ადგენს, სად გაწყდა წინა განახლება, ამიტომ არაფერი შეუცვლია. დახურეთ BB, გადაიტანეთ ეს საქაღალდე სანაგვეში, გაუშვით Suliko-ს დეინსტალაციის ბრძანება და შემდეგ ხელახლა დააყენეთ. თქვენი BB მონაცემები (UserData) მასში არ არის. საქაღალდე: "+setupFolder],
 }[kind];
 console.error(en);console.error(ka);
}
// Waits until nothing shows a BB on Suliko's data folder any more; a killed BB's lock ages out.
async function waitForNoBb(seconds){
 for(let i=0;;i++){
  const use=await bbInUse({data,ports});
  if(!use||i>=seconds)return use;
  await sleep(1000);
 }
}
// BB's own stop command ends whatever BB the records in UserData name, and the user can have started
// one meanwhile. So it runs only while they name a BB that own() knows as started by Suliko.
// It runs asynchronously: a blocked parent never sees its own child exit, so BB's stop would wait
// for that child in vain and report a failure (D258, Linux and macOS). Callers check the result.
async function stopRecordedBb(own){
 let app;
 try{app=ownBin("bb-app")}catch{return}
 const target=stopTarget(data);
 if(target&&own(target))await new Promise(resolve=>{
  const stop=spawn(process.execPath,[app,"stop","--data-dir",data],{cwd:base,env,windowsHide:true,stdio:"ignore",timeout:35000});
  stop.once("error",resolve).once("close",resolve);
 });
}
// Ends the BB that this process started.
async function stopOwnBb({server,scratch}){
 try{
  if(!server)return;
  await stopRecordedBb(record=>record.pid===server.pid);
  const running=()=>server.exitCode===null&&server.signalCode===null;
  for(const signal of [null,"SIGTERM","SIGKILL"]){
   if(signal&&running())server.kill(signal);
   for(let i=0;i<10&&running();i++)await sleep(500);
  }
  if(running()||await waitForNoBb(20))fail("owned-bb-not-stopped");
 }finally{if(scratch)try{fs.rmSync(scratch,{recursive:true,force:true,maxRetries:5})}catch{}}
}
// BB 0.49.0 starts with the user's data, loads the plugin from its folder and runs exactly this
// version of it, with the five forbidden plugins off. This only looks: a choice the user made in
// BB is never changed, so an unsafe or switched-off state ends the upgrade.
async function proveActive(version){
 const home=fs.realpathSync(path.join(candidateRoot,"suliko-hello")),own={};
 const alive=()=>own.server.exitCode===null&&own.server.signalCode===null;
 try{
  const runBB=await startOwnBb(own);
  const read=()=>{
   if(!alive())fail("published-cli-server-exited");
   return JSON.parse(runBB(["plugin","list","--json"])).plugins;
  };
  const readLoaded=()=>{
   const plugins=read();
   if(plugins.some(x=>x.id==="suliko-hello"&&["error","incompatible","missing","degraded"].includes(x.status)))fail("new-plugin-not-active");
   return plugins;
  };
  try{await waitStartupSettled({read,alive});}catch{fail("stock-startup-not-settled")}
  await assertOwnServer(own.server);
  let plugins;
  const state=await waitForStrictState({read:()=>plugins=readLoaded(),sleep});
  if(!state.safe)fail(state.helloActive?"live-sec02-hello-not-converged":"new-plugin-not-active");
  const hello=plugins.find(x=>x.id==="suliko-hello");
  if(hello?.version!==version||fs.realpathSync(hello.rootDir)!==home)fail("new-plugin-not-active");
  await proveLoopback();
  await assertOwnServer(own.server);
 }finally{await stopOwnBb(own)}
}
const foreignIn=(dir,names)=>{
 const known=new Set(names),expected=name=>known.has(name)||bbBuild.test(name);
 return listTree(dir,"candidate",expected).filter(name=>!expected(name));
};
async function upgrade(){
 installing="upgrade";
 checkParents();
 if(!isManaged(root))fail("no-owned-setup-to-upgrade");
 await lockSetup();
 if(!fs.existsSync(marker))fail("no-owned-setup-to-upgrade");
 // 1. BB is stopped. Only a BB that an earlier setup or upgrade had started and left behind is stopped
 // here: it runs from UserSetup, as the user's own BB never does, and the lock says that its starter is gone.
 const started=upgradeUnfinished(root);
 const leftover=record=>typeof record?.entryPath==="string"&&record.entryPath.startsWith(prefix+path.sep)&&!!processCommand(record.pid)?.includes(record.entryPath);
 let use=await bbInUse({data,ports});
 if(use&&(started||leftover(stopTarget(data)))){
  await stopRecordedBb(leftover);
  use=await waitForNoBb(20);
 }
 if(use){console.error("D258_BB_IN_USE reason="+use.reason);upgradeText(started?"unfinished":"bb-in-use");fail("bb-in-use");}
 // 2. An interrupted upgrade is ended first, whatever candidate is given now.
 const files={root,marker,inventoryFile,foreign:foreignIn};
 const recover=()=>{
  try{return recoverUpgrade(files)}
  catch(err){
   if(err.outcome==="restored")upgradeText("untouched");
   upgradeText(["foreign-files-in-upgrade-folder","unreadable-upgrade"].includes(err.category)?err.category:"unfinished");throw err;
  }
 };
 if(recover()==="restored")upgradeText("recovered");
 // 3. Both sides are reviewed candidates, and the installed folder holds nothing else.
 let from,to,owned,telemetrySet;
 try{
  to=assertCandidate();verifyTar();
  owned=assertOwnedSetup();from=reviewedByDigest(owned.digest);
  assertManifest(path.join(candidateRoot,"suliko-hello"),from);
  verifyAllExtracted(candidateRoot);
  ownBin("bb");ownBin("bb-app");
  telemetrySet=userSetTelemetry();
  assertNoServerRedirect();
 }catch(err){upgradeText("untouched");throw err}
 // 4. The proof below runs BB 0.49.0, so data of a newer BB is refused as in a first setup.
 const same=owned.digest===args.sha;
 const guard=win?[process.execPath,path.join(repoRoot,"scripts","d112-bb-data-guard.mjs")]:["bash",path.join(repoRoot,"scripts","d112-bb-data-check.sh")];
 const newerData=!same&&spawnSync(guard[0],[guard[1],"user-data"],{stdio:["ignore","ignore","inherit"],windowsHide:true}).status!==0;
 // 5. The launcher needs no BB 0.49.0, so it is updated also when Hello stays: the same version is
 // installed already, or a newer BB has used the data.
 let refreshed;
 try{refreshed=refreshLauncher(owned)}catch(err){recover();upgradeText("untouched");throw err}
 if(refreshed)upgradeText("launcher");
 if(same){upgradeText("current",refreshed);console.log("D258_ALREADY_INSTALLED");return;}
 if(newerData){upgradeText("bb-data-refused");fail("bb-data-refused");}
 // 6. Setups up to rc.1 left BB's telemetry on.
 if(!telemetrySet){
  try{persistTelemetryOff(a=>shell(process.execPath,[ownBin("bb-app"),...a],"persist-telemetry-off-failed",30000,base,env))}
  catch(err){upgradeText("untouched");throw err}
  upgradeText("telemetry");
 }
 // 7. Swap, prove, commit; on any failure the earlier version goes back.
 const cliNames=[...readInventory()].filter(x=>x.startsWith("cli/"));
 let proving=false;
 try{
  await swapCandidate({...files,from:owned.digest,to:args.sha,oldNames:listTree(candidateRoot,"candidate"),cliNames,
   stage:dir=>{
    extractCandidate(dir);verifyAllExtracted(dir);
    if(fs.readdirSync(dir).join()!=="suliko-hello")fail("candidate-archive-traversal");
    assertManifest(path.join(dir,"suliko-hello"),to);
    return listTree(dir,"candidate");
   },
   prove:()=>{proving=true;console.log("D258_STAGE=swapped");return proveActive(to.version)}});
 }catch(err){
  if(err.category==="owned-bb-not-stopped"){upgradeText("unfinished");throw err;}
  const end=recover();
  // An error after the owner marker was written does not undo a version that BB runs.
  if(end!=="finished"){
   if(end!=="restored"||!proving)upgradeText("untouched");
   else{
    let runs=true;
    try{await proveActive(from.version)}catch{runs=false}
    upgradeText(runs?"restored":"unconfirmed");
    if(err.category==="live-sec02-hello-not-converged")upgradeText("unsafe");
   }
   throw err;
  }
 }
 console.log("D258_UPGRADED_REVIEWED_CANDIDATE_ACTIVE=PASS");
 console.log("D165_CANDIDATE_SHA256="+args.sha);
 upgradeText("completed",to.version);
 try{recoverUpgrade(files)}
 catch(err){upgradeText(err.category==="foreign-files-in-upgrade-folder"?err.category:"leftover")}
}
if(args.mode==="dry-run"){
 console.log("D165_PREVIEW_ONLY exact reviewed candidate source + one-entry published CLI setup requires --plugin-sha and --candidate-file; no writes.");
}else if(args.mode==="uninstall"||args.mode==="check-uninstall"){
 checkParents();
 if(!fs.existsSync(root)){console.log("D165_NO_MANAGED_PROVISION_TO_REMOVE; BB user data untouched.");}
 else{
  await lockSetup();
  if(!fs.existsSync(marker)){console.log("D165_UNTRACKED_PROVISION_PRESERVED; no owner marker.");}
  else{
   if(upgradeUnfinished(root)){upgradeText("unfinished");fail("unfinished-upgrade");}
   const {launch,metadata}=assertOwnedSetup();
   if(args.mode==="check-uninstall")console.log("D292_OWNED_PROVISION_REMOVABLE; nothing deleted.");
   else{
    // Nothing under UserData is deleted; this is deliberately user-owned.
    for(const f of [prefix,candidateRoot])fs.rmSync(f,{recursive:true,force:true});
    fs.unlinkSync(launch);
    fs.rmSync(inventoryFile,{force:true});
    fs.unlinkSync(marker);
    for(const f of metadata)fs.unlinkSync(f);
    fs.rmdirSync(root);
    console.log("D165_OWNED_CLI_CANDIDATE_LAUNCHER_REMOVED; USER_BB_DATA_PRESERVED");
   }
  }
 }
}else if(args.mode==="upgrade"){
 await upgrade();
}else if(args.mode==="check-install"){
 installing=args.mode;
 checkParents();
 if(fs.existsSync(sub))await lockSetup();
 await assertCanInstall();
 console.log("D165_INSTALL_CHECK=PASS; nothing was changed.");
}else{
 installing="install";
 console.log("D165_STAGE=provision-entry");
 checkParents();
 console.log("D165_STAGE=parents-checked");
 if(args.mode!=="install")fail("invalid-setup-mode");
 const reviewed=assertCandidate();
 console.log("D165_STAGE=candidate-sha-verified");
 verifyTar();
 console.log("D165_STAGE=candidate-archive-verified");
 regular(gui);
 const keep=protectionFiles();
 fs.mkdirSync(sub,{recursive:true,mode:0o700});
 await lockSetup();
 await assertCanInstall();
 fs.mkdirSync(root,{recursive:false,mode:0o700});
 halfDone=true;
 const own={};
 try{
  fs.mkdirSync(candidateRoot,{mode:0o700});
  extractCandidate(candidateRoot);
  console.log("D165_STAGE=candidate-extracted");
  verifyAllExtracted(candidateRoot);
  const plugin=path.join(candidateRoot,"suliko-hello");
  assertManifest(plugin,reviewed);
  fs.mkdirSync(prefix,{mode:0o700});
  if(!fs.existsSync(data))fs.mkdirSync(data,{mode:0o700});
  const nodeDir=path.dirname(process.execPath);
  const npmPaths=[
    path.join(nodeDir,"node_modules","npm","bin","npm-cli.js"),
    path.resolve(nodeDir,"..","lib","node_modules","npm","bin","npm-cli.js")
  ];
  const npmCli=npmPaths.find(f=>{try{return fs.lstatSync(f).isFile()}catch{return false}});
  if(!npmCli)fail("pinned-npm-not-found");
  // D197: never resolve a mutable transitive range at user install time.
  // This repo-reviewed npm lock pins the full published dependency graph with
  // sha512 integrity; we copy it only into our newly owned, empty CLI prefix.
  const lockRoot=path.join(repoRoot,"scripts","d197-bb-cli-lock");
  const rootManifestBytes=readRegular(path.join(lockRoot,"package.json"),10000);
  const lockBytes=readRegular(path.join(lockRoot,"package-lock.json"),200000);
  if(sha("sha256").update(lockBytes).digest("hex")!==
    "a403ccc4d46028b5df665787e7b0f128c848abf111f7685c72da092b9025f72b")
    fail("unreviewed-npm-lock-source");
  const rootManifest=JSON.parse(rootManifestBytes.toString("utf8"));
  const lock=JSON.parse(lockBytes.toString("utf8"));
  const bbLock=lock.packages?.["node_modules/bb-app"];
  if(rootManifest.name!=="suliko-pinned-bb-app-cli"||
     rootManifest.dependencies?.["bb-app"]!=="0.49.0"||
     Object.keys(rootManifest.dependencies||{}).length!==1||
     lock.lockfileVersion!==3||
     lock.packages?.[""].dependencies?.["bb-app"]!=="0.49.0"||
     bbLock?.version!=="0.49.0"||
     !/^sha512-[A-Za-z0-9+/]+=*$/.test(bbLock.integrity||""))
    fail("unreviewed-npm-lock-source");
  for(const [name,item] of Object.entries(lock.packages)){
    if(!name)continue;
    // npm packages bundled within the independently integrity-pinned npm tarball
    // have no separate integrity, as represented in npm's official lock format.
    if(item.inBundle===true && name.startsWith("node_modules/npm/node_modules/"))continue;
    if(!/^sha512-[A-Za-z0-9+/]+=*$/.test(item.integrity||"")||
       !item.resolved?.startsWith("https://registry.npmjs.org/"))
      fail("unreviewed-npm-lock-source");
  }
  fs.writeFileSync(path.join(prefix,"package.json"),rootManifestBytes,{flag:"wx",mode:0o600});
  fs.writeFileSync(path.join(prefix,"package-lock.json"),lockBytes,{flag:"wx",mode:0o600});
  const npm=args=>shell(process.execPath,[npmCli,...args],"published-npm-install",420000,base,env);
  const meta=JSON.parse(npm(["view","bb-app@0.49.0","--json"]));
  if(meta.name!=="bb-app"||meta.version!=="0.49.0"||
    meta.dist?.integrity!==bbLock.integrity)fail("unreviewed-bb-app-metadata");
  npm(["--prefix",prefix,"ci","--ignore-scripts","--no-audit","--no-fund"]);
  if(!readRegular(path.join(prefix,"package-lock.json"),200000).equals(lockBytes))
    fail("npm-lock-content-drift");
  console.log("D165_STAGE=published-cli-installed");
  // npm took a while: look again before the first command that talks to a server.
  assertNoServerRedirect();
  await assertPortsFree();
  assertBbNotRunning();
  // Only a leftover gets here. BB replaces its record at every start, but not this one if its number is in use.
  if(runtimeRecord())fs.rmSync(recordFile);
  persistTelemetryOff(a=>shell(process.execPath,[ownBin("bb-app"),...a],"persist-telemetry-off-failed",30000,base,env));
  const runBB=await startOwnBb(own),{server}=own;
  let plugins=null;
  const getPlugins=()=>{
   const doc=JSON.parse(runBB(["plugin","list","--json"]));
   if(!Array.isArray(doc.plugins))fail("live-plugin-state-invalid");
   return doc.plugins;
  };
  for(let i=0;i<60;i++){
   if(server.exitCode!==null)fail("published-cli-server-exited");
   try{plugins=getPlugins();break}catch{}
   await sleep(1500);
  }
  if(!plugins)fail("published-cli-server-not-ready");
  // D297: BB overwrites a disable issued during its startup load pass; wait it out first.
  const alive=()=>server.exitCode===null&&server.signalCode===null;
  try{({plugins}=await waitStartupSettled({read:getPlugins,alive}))}
  catch(err){
   if(!alive())fail("published-cli-server-exited");
   if(err?.category==="forbidden-duplicate")fail("duplicate-forbidden-stock-plugin");
   console.error("D291_STARTUP_NOT_SETTLED reason="+(err?.category??"runtime"));
   fail(["load-pass-not-started","forbidden-still-starting"].includes(err?.category)?"stock-startup-not-settled":
    err?.category==="json-or-cli-unavailable"?"stock-plugin-state-unreadable":"stock-plugin-state-unrecognized");
  }
  await assertOwnServer(server);
  for(const id of FORBIDDEN_IDS){
   const rows=plugins.filter(x=>x.id===id);
   if(rows.length>1)fail("duplicate-forbidden-stock-plugin");
   // D112: also when it is already off. BB then records the user's choice; without one the
   // plugin follows the default of whatever BB version runs next.
   if(rows.length===1)runBB(["plugin","disable",id]);
  }
  runBB(["plugin","install",plugin,"--yes"],90000);
  console.log("D165_STAGE=plugin-installed");
  let safe=false,reason="not-converged";
  for(let i=0;i<16;i++){
   const state=inspectStrictNativePluginState(getPlugins());
   if(state.safe){safe=true;break;}
   reason=state.lastCategory;
   if(i>=2&&i%3===2){
    for(const offender of state.forbiddenOffenders)runBB(["plugin","disable",offender.id]);
    if(state.helloPresent&&!state.helloActive)runBB(["plugin","enable","suliko-hello"]);
   }
   await sleep(1000);
  }
  if(!safe)fail("live-sec02-hello-not-converged");
  console.log("D165_STAGE=strict-state-converged");
  await proveLoopback();
  await assertOwnServer(server);
  console.log("D165_STAGE=loopback-verified");
  const launch=path.join(root,win?"launch-suliko.ps1":"launch-suliko.sh");
  // D112: a newer BB brings plugins that this one does not know yet; the launcher starts this.
  fs.mkdirSync(protection,{mode:0o700});
  for(const [file,bytes] of keep)fs.writeFileSync(file,bytes,{flag:"wx",mode:0o600});
  fs.writeFileSync(launch,launcherText(),{flag:"wx",mode:0o700});
  // D299: what this setup made, for uninstall to compare against.
  const inventory=[...listTree(prefix,"cli"),...listTree(candidateRoot,"candidate")];
  fs.writeFileSync(inventoryFile,JSON.stringify(inventory),{flag:"wx",mode:0o600});
  fs.writeFileSync(marker,mainRecord(args.sha)+"\n",{flag:"wx",mode:0o600});
  console.log("D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS");
  console.log("D165_CANDIDATE_SHA256="+args.sha);
  const start=(win?'pwsh -NoProfile -File "':'bash "')+launch+'"';
  console.log("Quit any running BB, then start it with the Suliko launcher: "+start);
  console.log("დახურეთ გაშვებული BB და გახსენით Suliko-ს გამშვებით: "+start);
  console.log("Opening BB directly uses BB's own telemetry setting.");
  console.log("BB-ის პირდაპირ გახსნისას მოქმედებს BB-ის საკუთარი ტელემეტრიის პარამეტრი.");
 }finally{
  try{await stopOwnBb(own)}
  catch{console.log("D165_STOP_STATUS_NOT_VERIFIED; only owned server process was terminated.")}
 }
}
