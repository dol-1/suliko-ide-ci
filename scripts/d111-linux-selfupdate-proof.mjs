// D111: the real official BB updates itself from BB's own public feed, and Suliko's
// launchers must still start it with telemetry off. Disposable public Linux CI only.
//  current  full setup by the scripts under test, update, both launchers, reinstall, uninstall
//  rc.1     BB staged by rc.1's own scripts: moved by --install before an update; after one its
//           launcher is broken and --install must stop, because 0.49.0 may not read newer data
// A start counts only when BB's own server answers with the expected version.
// Without an update there is nothing to prove, so that ends red as NOT_MEASURED.
// --feed only asks first whether BB offers anything newer than the pin. If it does not,
// the workflow skips the proof: a grey job and a warning, neither a pass nor a failure.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {FORBIDDEN_IDS,OFF_ONCE_IDS} from "./d163-strict-native-plugin-state.mjs";
import {TELEMETRY_URL,ownedRecord,proveLauncherTelemetryOff} from "./d298-launcher-telemetry-proof.mjs";
export const PINNED="0.49.0";
const FEED="https://github.com/get-bb/bb/releases/download/desktop-latest/latest-linux.yml";
const fail=category=>{throw Object.assign(new Error(category),{category})};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const numbers=v=>v.split(".").map(Number);
export const newer=(a,b)=>{
 const [x,y]=[numbers(a),numbers(b)],i=x.findIndex((n,k)=>n!==y[k]);
 return i>=0&&x[i]>y[i];
};
export function parseFeed(text){
 const one=key=>[...text.matchAll(new RegExp("^"+key+": '?([^'\\s]+)'?\\s*$","gm"))].map(m=>m[1]);
 const [version,...v]=one("version"),[sha512,...s]=one("sha512");
 if(!/^\d+\.\d+\.\d+$/.test(version??"")||v.length||!/^[A-Za-z0-9+/]{86}==$/.test(sha512??"")||s.length)fail("not-measured-feed-unreadable");
 if(version===PINNED)fail("not-measured-no-newer-release");
 // BB's feed never goes back by itself: a withdrawn release or a wrong feed needs a look.
 if(!newer(version,PINNED))fail("feed-behind-pin");
 return {version,sha512};
}
// What BB's own updater log says, or null while it is still working.
export function updaterState(log,version){
 const done=/Desktop auto-update downloaded: ([^;\s]+);/.exec(log)?.[1];
 if(done)return done===version?"downloaded":"not-measured-other-version-downloaded";
 if(/Desktop auto-update not available/.test(log))return "not-measured-no-newer-release";
 if(/Desktop auto-update (download|check) failed/.test(log))return "not-measured-download-failed";
 return null;
}
// What was added to the log files since the earlier reading; a file that shrank is new.
export function newText(earlier,now){
 return [...now].map(([file,text])=>text.startsWith(earlier.get(file)??"")?text.slice((earlier.get(file)??"").length):text).join("\n");
}

async function readFeed(){
 const response=await fetch(FEED,{signal:AbortSignal.timeout(60000)}).catch(()=>null);
 if(!response?.ok)fail("not-measured-feed-unreadable");
 return response.text();
}
// Only a feed that offers exactly the pin may skip the proof; anything else unusable is an error.
export function offersUpdate(text){
 try{parseFeed(text);return true}
 catch(err){if(err.category==="not-measured-no-newer-release")return false;throw err}
}
async function feedOnly(){
 let offered;
 try{offered=offersUpdate(await readFeed())}
 catch(err){
  if(!err.category)throw err;
  console.log("::error::D111_FAILED category="+err.category);process.exitCode=1;return;
 }
 fs.appendFileSync(process.env.GITHUB_OUTPUT,"newer="+offered+"\n");
 if(offered)return console.log("D111 the public feed offers a newer BB; the proof runs");
 const text="D111_NOT_MEASURED reason=no-newer-release: BB offers nothing newer than the pinned "+PINNED+", so the real self-update was not proven in this run";
 console.log("::warning::"+text);
 fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,"### D-111\n- "+text+"\n");
}
async function main(){
 const e=process.env,tmp=e.RUNNER_TEMP,workspace=e.GITHUB_WORKSPACE;
 if(e.CI!=="true"||e.GITHUB_ACTIONS!=="true"||e.GITHUB_REPOSITORY!=="dol-1/suliko-ide-ci"||process.platform!=="linux"||
  process.arch!=="x64"||process.getuid()===0||process.versions.node!=="22.19.0"||!path.isAbsolute(tmp??"")||!path.isAbsolute(workspace??""))
  fail("not-owned-public-linux-ci");
 const candidate=path.join(tmp,"d111-output","suliko-hello-v0.1.0-rc.1.tar.gz");
 const digest=/^sha256=([a-f0-9]{64})$/m.exec(fs.readFileSync(path.join(workspace,"marketplace","rc","EXPECTED_SHA.candidate"),"utf8"))?.[1];
 if(!digest)fail("candidate-pin-missing");
 const facts=[];
 const say=text=>{facts.push(text);console.log("D111 "+text)};
 const drop=/^(BB_|APPIMAGE|APPDIR|ELECTRON_|XDG_|NODE_OPTIONS|(HTTPS?|ALL|NO)_PROXY$)/i;
 const clean=Object.fromEntries(Object.entries(e).filter(([k])=>!drop.test(k)));
 const ports=[38906,38907];
 const context=name=>{
  const home=path.join(tmp,"d111-"+name),sub=path.join(home,".local","share","suliko-ide");
  fs.mkdirSync(home,{mode:0o700});
  return {name,home,sub,stage:path.join(sub,"bb-x86_64.AppImage"),oldStage:path.join(sub,"bb-0.49.0-x86_64.AppImage"),
   link:path.join(home,".local","bin","suliko-bb-desktop"),setup:path.join(sub,"UserSetup"),data:path.join(sub,"UserData"),
   env:{...clean,HOME:home,BB_SERVER_PORT:String(ports[0]),BB_HOST_DAEMON_PORT:String(ports[1])}};
 };
 const bash=(c,args,want=0)=>{
  const r=spawnSync("bash",args,{env:c.env,cwd:workspace,encoding:"utf8",timeout:900000,maxBuffer:20000000});
  const text=(r.stdout??"")+(r.stderr??"");
  console.log("::group::"+c.name+" "+args.map(a=>path.basename(a)).join(" ")+" -> "+r.status+"\n"+text+"\n::endgroup::");
  if(r.error||r.status!==want)fail(c.name+"-unexpected-exit-"+path.basename(args[0])+(args[1]??""));
  return text;
 };
 const setup=(c,...args)=>bash(c,[path.join(workspace,"scripts","suliko-setup.sh"),...args]);
 // Programs of this scenario's BB: its own HOME, and an executable from an AppImage.
 const running=c=>fs.readdirSync("/proc").filter(p=>/^\d+$/.test(p)).flatMap(p=>{
  try{
   const exe=fs.readlinkSync("/proc/"+p+"/exe"),env=fs.readFileSync("/proc/"+p+"/environ","utf8").split("\0");
   if(!env.includes("HOME="+c.home)||!/\.AppImage|\/\.mount_|appimage_extracted/.test(exe))return [];
   const args=fs.readFileSync("/proc/"+p+"/cmdline","utf8").split("\0");
   return [{pid:Number(p),env,main:args.includes("--no-sandbox")&&!args.some(a=>a.startsWith("--type="))&&env.some(x=>x.startsWith("APPIMAGE="))}];
  }catch{return []}
 });
 const logs=c=>new Map(fs.readdirSync(c.home,{recursive:true}).filter(f=>f.endsWith(".log")).map(f=>{
  try{return [f,fs.readFileSync(path.join(c.home,f),"utf8")]}catch{return [f,""]}
 }));
 const listing=c=>[path.join(".local"),path.join(".cache","suliko-ide")].flatMap(d=>fs.existsSync(path.join(c.home,d))?
  fs.readdirSync(path.join(c.home,d),{recursive:true}).map(f=>{const x=fs.lstatSync(path.join(c.home,d,f));return [d,f,x.size,x.ino,x.mtimeMs].join("|")}):[]).sort().join("\n");
 let starts=0;
 // Start BB, wait until its server answers as this version, do the work, quit normally.
 async function withBb(c,launcher,appImage,version,{data=path.join(c.home,".bb"),extra={},updates=true,work=async()=>{}}={}){
  const since=Date.now(),earlier=logs(c),env={...c.env,...extra};
  // A proxy that forwards nothing keeps this start from downloading an update.
  const isolated=updates?[]:["--proxy-server=http://127.0.0.1:9"];
  const log=fs.openSync(path.join(c.home,"d111-start-"+(++starts)+".log"),"wx");
  const child=spawn("xvfb-run",["-a",launcher,"--no-sandbox",...isolated],{env,stdio:["ignore",log,log]});
  fs.closeSync(log);
  let main;
  try{
   for(let i=0;i<60&&!main;i++){await sleep(1000);main=running(c).find(p=>p.main);}
   if(!main)fail(c.name+"-bb-did-not-start");
   if(!main.env.includes("APPIMAGE="+appImage))fail(c.name+"-another-file-started");
   const healthy=async()=>{
    try{
     const record=JSON.parse(fs.readFileSync(path.join(data,"bb-app-runtime.json"),"utf8"));
     if(!ownedRecord(record,{since,port:ports[0],pids:new Set(running(c).map(p=>p.pid)),version}))return false;
     return (await (await fetch("http://127.0.0.1:"+ports[0]+"/health",{signal:AbortSignal.timeout(2000)})).json()).ok===true;
    }catch{return false}
   };
   let ready=false;
   for(let i=0;i<120&&!ready;i++){ready=await healthy();if(!ready)await sleep(1000);}
   if(!ready)fail(c.name+"-server-not-healthy-as-"+version);
   await work(main,()=>newText(earlier,logs(c)));
   if(!await healthy())fail(c.name+"-server-did-not-stay-healthy");
   if(!running(c).some(p=>p.pid===main.pid))fail(c.name+"-bb-exited-early");
   // A normal quit, as a user closing BB; a downloaded update is installed here.
   process.kill(main.pid,"SIGTERM");
   for(let i=0;i<120&&running(c).length;i++)await sleep(1000);
   if(running(c).length)fail(c.name+"-bb-did-not-quit");
  }catch(err){
   console.log("::group::BB log\n"+newText(earlier,logs(c)).slice(-6000)+"\n::endgroup::");throw err;
  }finally{
   for(const p of running(c))try{process.kill(p.pid,"SIGKILL")}catch{}
   if(child.exitCode===null)child.kill();
  }
 }
 const telemetryOff=(c,p)=>{if(!p.env.includes("BB_TELEMETRY=false"))fail(c.name+"-telemetry-not-off")};
 const update=(c,launcher,appImage,feed,extra,data)=>withBb(c,launcher,appImage,PINNED,{extra,data,work:async(main,log)=>{
  let state=null;
  for(let i=0;i<180&&!state;i++){await sleep(2000);state=updaterState(log(),feed.version);}
  if(state!=="downloaded")fail(state??"not-measured-timeout");
 }});
 const holdsUpdate=(file,feed)=>fs.existsSync(file)&&crypto.createHash("sha512").update(fs.readFileSync(file)).digest("base64")===feed.sha512;
 const images=c=>fs.readdirSync(c.sub).filter(f=>f.endsWith(".AppImage")).join(",");
 const expect=(value,category)=>{if(!value)fail(category)};

 let category=null;
 try{
  const feed=parseFeed(await readFeed());
  say("public feed offers BB "+feed.version+", pinned "+PINNED);

  const c=context("current"),user=path.join(c.setup,"launch-suliko.sh");
  expect(setup(c,"--install","--plugin-sha",digest,"--candidate-file",candidate).includes("D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS"),"current-setup-failed");
  await update(c,user,c.stage,feed,{},c.data);
  expect(images(c)==="bb-x86_64.AppImage"&&holdsUpdate(c.stage,feed),"current-update-not-in-place");
  say("BB replaced itself in place: bb-x86_64.AppImage is now the published "+feed.version+" file");
  // Newer BB sends its events once a minute, so each start is watched for longer than that.
  await proveLauncherTelemetryOff({settleMs:75000,launcher:user,official:c.stage,data:c.data,ports,scratch:tmp,version:feed.version,
   env:{...c.env,APPIMAGE_EXTRACT_AND_RUN:"1",BB_TELEMETRY_URL:TELEMETRY_URL}});
  say("plugin setup launcher starts BB "+feed.version+" with telemetry off; the control without the setting was detected");
  // D112: the plugins that came with the newer BB, as BB itself lists them. The same launcher turned them off.
  await withBb(c,user,c.stage,feed.version,{data:c.data,updates:false,work:async()=>{
   const bb=path.join(c.setup,"cli","node_modules","bb-app"),bin=JSON.parse(fs.readFileSync(path.join(bb,"package.json"),"utf8")).bin.bb;
   let on=null;
   for(let i=0;i<60&&(on===null||on.length);i++){
    await sleep(2000);
    const r=spawnSync(process.execPath,[path.join(bb,bin),"plugin","list","--json"],{env:{...c.env,BB_DATA_DIR:c.data,BB_SERVER_URL:"http://127.0.0.1:"+ports[0]},encoding:"utf8",timeout:45000,maxBuffer:20000000});
    try{const rows=JSON.parse(r.stdout).plugins;if(rows.length)on=rows.filter(p=>[...FORBIDDEN_IDS,...OFF_ONCE_IDS].includes(p.id)&&(p.enabled!==false||p.status!=="disabled")).map(p=>p.id)}catch{}
   }
   if(on===null||on.length){console.log("D111 plugins still on: "+(on??["not measured"]).join(" "));fail("current-plugins-on-after-update")}
  }});
  say("every plugin that Suliko turns off and BB "+feed.version+" has is off when it is started through the plugin setup launcher");
  await withBb(c,c.link,c.stage,feed.version,{data:c.data,work:async p=>{telemetryOff(c,p);await sleep(20000)}});
  say("suliko-bb-desktop starts the updated BB with BB_TELEMETRY=false; its server answers as "+feed.version);
  expect(bash(c,[path.join(workspace,"scripts","suliko-stage-linux.sh"),"--stage"]).includes("could not verify"),"current-restage-text");
  expect(holdsUpdate(c.stage,feed),"current-restage-changed-bb");
  const removed=setup(c,"--uninstall");
  expect(removed.includes("Left in place, not deleted: "+c.stage)&&removed.includes("ადგილზე დარჩა, არ წაშლილა: "+c.stage),"current-uninstall-text");
  expect(holdsUpdate(c.stage,feed)&&!fs.existsSync(c.link)&&!fs.existsSync(c.setup)&&fs.existsSync(c.data),"current-uninstall-result");
  const again=[path.join(workspace,"scripts","suliko-setup.sh"),"--install"];
  const withPlugin=[...again,"--plugin-sha",digest,"--candidate-file",candidate];
  expect(bash(c,again,1).includes("then run the same command again: "+c.stage),"current-reinstall-step");
  // Suliko's launchers opened only UserData. The user now opens the kept BB file directly, which
  // uses BB's own data folder.
  const own=path.join(c.home,".bb");
  expect(!fs.existsSync(path.join(own,"bb.db")),"current-launcher-used-bbs-own-data");
  await withBb(c,c.stage,c.stage,feed.version,{extra:{BB_TELEMETRY:"false"}});
  fs.renameSync(c.stage,path.join(c.home,"moved.AppImage"));
  // D112: the newer BB has used both folders, so 0.49.0 is not put in place for either of them.
  const untouched=listing(c),newerData="a newer version of BB has already used the BB data";
  for(const [args,folder] of [[again,"~/.bb"],[withPlugin,"~/.local/share/suliko-ide/UserData"]]){
   expect(bash(c,args,1).includes(newerData+" in this folder: "+folder+"."),"current-newer-data-not-refused");
   expect(listing(c)===untouched,"current-newer-data-refusal-changed-files");
  }
  // BB alone never opens UserData, so only BB's own folder is in its way.
  fs.renameSync(own,path.join(c.home,"newer-bb-data"));
  setup(c,"--install");
  // Fresh data on purpose: 0.49.0 does not start on data of a newer BB.
  const fresh=path.join(c.home,"fresh-bb");
  await withBb(c,c.link,c.stage,PINNED,{data:fresh,extra:{BB_DATA_DIR:fresh},updates:false,work:async p=>telemetryOff(c,p)});
  setup(c,"--uninstall");
  say("uninstall kept and named the updated BB; after the named step setup still refused the newer data in UserData and in BB's own folder; without the latter BB 0.49.0 alone was installed and runs");

  // BB_TELEMETRY=false is given only where rc.1's own launcher, which does not set it, or BB
  // itself is started. The new launchers get nothing and must set it themselves.
  const quiet={BB_TELEMETRY:"false"},rc1=[path.join(workspace,"rc1-source","scripts","suliko-setup.sh"),"--install"];
  const m=context("rc1-moved");
  bash(m,rc1);
  await withBb(m,m.link,m.oldStage,PINNED,{extra:quiet,updates:false});
  setup(m,"--install");
  expect(images(m)==="bb-x86_64.AppImage","rc1-not-moved");
  await update(m,m.link,m.stage,feed);
  expect(images(m)==="bb-x86_64.AppImage"&&holdsUpdate(m.stage,feed),"rc1-moved-update-not-in-place");
  await withBb(m,m.link,m.stage,feed.version,{work:async p=>telemetryOff(m,p)});
  say("rc.1 install not yet updated: --install moved it; it then updated in place and its server runs with telemetry off");

  const o=context("rc1-updated");
  bash(o,rc1);
  await update(o,o.link,o.oldStage,feed,quiet);
  const left=path.join(o.sub,"bb-"+feed.version+"-x86_64.AppImage");
  expect(!fs.existsSync(o.oldStage)&&holdsUpdate(left,feed),"rc1-update-behaved-differently");
  bash(o,[o.link,"--no-sandbox"],127);
  say("rc.1 defect reproduced: its launcher finds no BB after the update");
  // The newer BB now uses the data, as it does when the user restarts BB to update.
  await withBb(o,left,left,feed.version,{extra:quiet});
  const before=listing(o),refusal=bash(o,again,1);
  expect(refusal.includes(": "+left)&&refusal.includes("may not start with data that a newer BB has already used"),"rc1-refusal-text");
  expect(listing(o)===before&&holdsUpdate(left,feed),"rc1-refusal-changed-files");
  setup(o,"--uninstall");
  expect(holdsUpdate(left,feed)&&!fs.existsSync(o.link),"rc1-uninstall-result");
  await withBb(o,left,left,feed.version,{extra:quiet});
  say("rc.1 install already updated: --install changed nothing and named the newer BB; uninstall kept it and it still runs on its data");
 }catch(err){
  category=err?.category??"unexpected";
  if(!err?.category)console.error(err);
 }
 const result=category===null?"D111_REAL_SELF_UPDATE_LAUNCH_TELEMETRY_OFF=PASS":
  category.startsWith("not-measured-")?"D111_NOT_MEASURED reason="+category.slice(13)+" (red on purpose: nothing was proven)":"D111_FAILED category="+category;
 if(category!==null)console.log("::error::"+result);else console.log(result);
 if(e.GITHUB_STEP_SUMMARY)fs.appendFileSync(e.GITHUB_STEP_SUMMARY,"### D-111\n"+[...facts,result].map(x=>"- "+x+"\n").join(""));
 process.exitCode=category===null?0:1;
}
if(process.argv[1]&&fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url))await (process.argv[2]==="--feed"?feedOnly():main());
