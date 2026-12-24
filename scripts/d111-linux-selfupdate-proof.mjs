// D111: the real official BB updates itself from BB's own public feed, and Suliko's
// launchers must still start it with telemetry off. Disposable public Linux CI only.
//  current  full setup by the scripts under test, update, both launchers, reinstall, uninstall
//  rc.1     BB staged by rc.1's own scripts, update (its launcher breaks), repair by --install
// Without an update there is nothing to prove, so that ends red as NOT_MEASURED.
// --feed only asks first whether BB offers anything newer than the pin. If it does not,
// the workflow skips the proof: a grey job and a warning, neither a pass nor a failure.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {TELEMETRY_URL,proveLauncherTelemetryOff} from "./d298-launcher-telemetry-proof.mjs";
const PINNED="0.49.0";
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
 if(!newer(version,PINNED))fail("not-measured-no-newer-release");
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

async function readFeed(){
 const response=await fetch(FEED,{signal:AbortSignal.timeout(60000)}).catch(()=>null);
 if(!response?.ok)fail("not-measured-feed-unreadable");
 return response.text();
}
// Only "nothing newer" may skip the proof; an unreadable feed stays an error.
export function offersUpdate(text){
 try{parseFeed(text);return true}
 catch(err){if(err.category==="not-measured-no-newer-release")return false;throw err}
}
async function feedOnly(){
 const offered=offersUpdate(await readFeed());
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
 const logs=c=>{
  const files=fs.readdirSync(c.home,{recursive:true}).filter(f=>f.endsWith(".log")).map(f=>path.join(c.home,f));
  return files.map(f=>{try{return fs.readFileSync(f,"utf8")}catch{return ""}}).join("\n");
 };
 let starts=0;
 // Start through a Suliko launcher and check what the running BB got from it.
 async function withBb(c,launcher,appImage,work){
  const log=fs.openSync(path.join(c.home,"d111-start-"+(++starts)+".log"),"wx");
  const child=spawn("xvfb-run",["-a",launcher,"--no-sandbox"],{env:c.env,stdio:["ignore",log,log]});
  fs.closeSync(log);
  let main;
  try{
   for(let i=0;i<60&&!main;i++){await sleep(1000);main=running(c).find(p=>p.main);}
   if(!main)fail(c.name+"-bb-did-not-start");
   if(!main.env.includes("APPIMAGE="+appImage))fail(c.name+"-another-file-started");
   await work(main);
   if(!running(c).some(p=>p.pid===main.pid))fail(c.name+"-bb-exited-early");
   // A normal quit, as a user closing BB; a downloaded update is installed here.
   process.kill(main.pid,"SIGTERM");
   for(let i=0;i<120&&running(c).length;i++)await sleep(1000);
   if(running(c).length)fail(c.name+"-bb-did-not-quit");
  }catch(err){
   console.log("::group::BB log\n"+logs(c).slice(-6000)+"\n::endgroup::");throw err;
  }finally{
   for(const p of running(c))try{process.kill(p.pid,"SIGKILL")}catch{}
   if(child.exitCode===null)child.kill();
  }
 }
 const telemetryOff=(c,p)=>{if(!p.env.includes("BB_TELEMETRY=false"))fail(c.name+"-telemetry-not-off")};
 const update=(c,launcher,appImage,feed)=>withBb(c,launcher,appImage,async()=>{
  let state=null;
  for(let i=0;i<180&&!state;i++){await sleep(2000);state=updaterState(logs(c),feed.version);}
  if(state!=="downloaded")fail(state??"not-measured-timeout");
 });
 const holdsUpdate=(file,feed)=>fs.existsSync(file)&&crypto.createHash("sha512").update(fs.readFileSync(file)).digest("base64")===feed.sha512;
 const images=c=>fs.readdirSync(c.sub).filter(f=>f.endsWith(".AppImage")).join(",");
 const expect=(value,category)=>{if(!value)fail(category)};

 let category=null;
 try{
  const feed=parseFeed(await readFeed());
  say("public feed offers BB "+feed.version+", pinned "+PINNED);

  const c=context("current"),user=path.join(c.setup,"launch-suliko.sh");
  expect(setup(c,"--install","--plugin-sha",digest,"--candidate-file",candidate).includes("D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS"),"current-setup-failed");
  await update(c,user,c.stage,feed);
  expect(images(c)==="bb-x86_64.AppImage"&&holdsUpdate(c.stage,feed),"current-update-not-in-place");
  say("BB replaced itself in place: bb-x86_64.AppImage is now the published "+feed.version+" file");
  // Newer BB sends its events once a minute, so each start is watched for longer than that.
  await proveLauncherTelemetryOff({settleMs:75000,launcher:user,official:c.stage,data:c.data,ports,scratch:tmp,version:feed.version,
   env:{...c.env,APPIMAGE_EXTRACT_AND_RUN:"1",BB_TELEMETRY_URL:TELEMETRY_URL}});
  say("plugin setup launcher starts BB "+feed.version+" with telemetry off; the control without the setting was detected");
  await withBb(c,c.link,c.stage,async p=>{telemetryOff(c,p);await sleep(20000)});
  say("suliko-bb-desktop starts the updated BB with BB_TELEMETRY=false");
  expect(bash(c,[path.join(workspace,"scripts","suliko-stage-linux.sh"),"--stage"]).includes("could not verify"),"current-restage-text");
  expect(holdsUpdate(c.stage,feed),"current-restage-changed-bb");
  const removed=setup(c,"--uninstall");
  expect(removed.includes("Left in place, not deleted: "+c.stage)&&removed.includes("ადგილზე დარჩა, არ წაშლილა: "+c.stage),"current-uninstall-text");
  expect(holdsUpdate(c.stage,feed)&&!fs.existsSync(c.link)&&!fs.existsSync(c.setup)&&fs.existsSync(c.data),"current-uninstall-result");
  const again=[path.join(workspace,"scripts","suliko-setup.sh"),"--install"];
  expect(bash(c,again,1).includes("then run the same command again: "+c.stage),"current-reinstall-step");
  fs.renameSync(c.stage,path.join(c.home,"moved.AppImage"));
  setup(c,"--install");
  await withBb(c,c.link,c.stage,async p=>telemetryOff(c,p));
  setup(c,"--uninstall");
  say("uninstall kept and named the updated BB; after the named step install and launch worked");

  const o=context("rc1");
  bash(o,[path.join(workspace,"rc1-source","scripts","suliko-setup.sh"),"--install"]);
  await update(o,o.link,o.oldStage,feed);
  const left=path.join(o.sub,"bb-"+feed.version+"-x86_64.AppImage");
  expect(!fs.existsSync(o.oldStage)&&holdsUpdate(left,feed),"rc1-update-behaved-differently");
  bash(o,[o.link,"--no-sandbox"],127);
  say("rc.1 defect reproduced: its launcher finds no BB after the update");
  expect(setup(o,"--install").includes(left)&&holdsUpdate(left,feed),"rc1-repair-text");
  await update(o,o.link,o.stage,feed);
  expect(holdsUpdate(o.stage,feed),"rc1-repaired-update-not-in-place");
  await withBb(o,o.link,o.stage,async p=>{telemetryOff(o,p);await sleep(20000)});
  setup(o,"--uninstall");
  expect(holdsUpdate(left,feed)&&holdsUpdate(o.stage,feed)&&!fs.existsSync(o.link),"rc1-uninstall-result");
  say("rc.1 install repaired by --install; it then updated in place and started with telemetry off");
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
