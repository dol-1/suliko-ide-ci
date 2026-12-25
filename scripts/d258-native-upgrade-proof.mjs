// D258: the product's own "suliko-setup --upgrade" against a real installed BB, on a disposable
// public CI runner. CI only: no release, tag or download of anything that setup does not pin.
//   prepare <rc1 archive> <head stage> <out>   build the three test candidates
//   native <candidate dir>                     install rc.1, upgrade, force a failure, uninstall
// The two new candidates have versions that no real one gets, so the product refuses them whatever
// the status of rc.2 is by now. "reviewed" for the test candidates is
// written only into a scratch copy of the product; this checkout and its refusal stay as they are.
// The forced failure is a reviewed candidate whose plugin throws when BB loads it: the product's
// own proof has to notice it and put the earlier version back. Nothing is injected into the product.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {FORBIDDEN_IDS,inspectStrictNativePluginState,waitForStrictState} from "./d163-strict-native-plugin-state.mjs";
import {verifyNativeLoopback} from "./d164-native-listener-guard.mjs";
import {waitStartupSettled} from "./d291-stock-startup-settled.mjs";
import {testedRange} from "./d113-tested-bb.mjs";
import {bbInUse,UPGRADE_FOLDER} from "./d258-plugin-upgrade.mjs";
import {proveLauncherTelemetryOff} from "./d298-launcher-telemetry-proof.mjs";

const fail=category=>{throw Object.assign(new Error(category),{category})};
export const ARCHIVES=Object.freeze({
 old:"suliko-hello-v0.1.0-rc.1.tar.gz",
 next:"suliko-hello-v0.1.0-rc.98.tar.gz",
 broken:"suliko-hello-v0.1.0-rc.99.tar.gz",
});
export const VERSIONS=Object.freeze({old:"0.1.0-rc.1",next:"0.1.0-rc.98",broken:"0.1.0-rc.99"});
const digestOf=file=>crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const once=(text,part,to,category)=>{
 if(text.split(part).length!==2)fail(category);
 return text.replace(part,()=>to);
};

// The scratch copy of rc-candidates.mjs with rc.98 and rc.99 added as reviewed, both test only. The real
// entries stay as they are. bbRange: what the head's own Hello declares. A Windows checkout has CRLF line ends.
export function testReviewedRecord(source,{commit,next,broken},bbRange=testedRange()){
 if(!/^[a-f0-9]{40}$/.test(commit)||![next,broken].every(d=>/^[a-f0-9]{64}$/.test(d))||next===broken)
  fail("d258-bad-test-pins");
 if([VERSIONS.next,VERSIONS.broken].some(v=>source.includes(v)))fail("d258-test-version-is-taken");
 const start=source.indexOf("\nconst record=["),end=source.indexOf("\n];",start);
 if(start<0||end<0||source.indexOf("\nconst record=[",start+1)>=0)fail("d258-record-shape");
 const entry=(version,digest)=>"\n "+JSON.stringify({version,tag:"refs/tags/suliko-hello/v"+version,status:"reviewed",sourceCommit:commit,digest,
  review:"https://gitlab.com/dol-1-group/suliko-ide/-/issues/1#note_1",bbRange})+",";
 return source.slice(0,end)+entry(VERSIONS.next,next)+entry(VERSIONS.broken,broken)+source.slice(end);
}
export function withVersion(manifestText,version){
 const manifest=JSON.parse(manifestText);
 if(manifest.name!=="bb-plugin-suliko-hello")fail("d258-wrong-plugin");
 manifest.version=version;
 return JSON.stringify(manifest,null,2)+"\n";
}
// The source that BB may build from and the built file that it may load both throw.
export function brokenServerSource(text){
 const head="export default function plugin(bb: BbPluginApi) {\n";
 return once(text,head,head+'  if (Date.now() > 0) throw new Error("D258 forced load failure");\n',"d258-server-entry-not-found");
}
export const BROKEN_SERVER_BUILD='export default function plugin() {\n  throw new Error("D258 forced load failure");\n}\n';

// What one run of the product has to show. Text is the product's own fixed vocabulary.
export const EXPECT=Object.freeze({
 upgraded:{status:0,has:["D258_STAGE=swapped","D258_UPGRADED_REVIEWED_CANDIDATE_ACTIVE=PASS","is installed, and BB runs it"]},
 rolledBack:{status:1,has:["D258_STAGE=swapped","D165_SAFE_PROVISION_CAUSE=new-plugin-not-active",
  "The earlier version is back in place, and BB runs it."]},
 // The product names this cause "unclassified" today: its digest pin check throws without a category.
 unreviewed:{status:1,has:["D165_SAFE_PROVISION_CAUSE=candidate-source-not-reviewed|D165_SAFE_PROVISION_CAUSE=unclassified",
  "the installed version is unchanged"],
  lacks:["D258_STAGE=swapped"]},
 // The PowerShell and shell setups may stop before the helper on a wrong digest.
 wrongDigest:{status:1,has:["digest mismatch|candidate-digest-mismatch"],lacks:["D258_STAGE=swapped"]},
});
export function judgeRun({status,output},{status:wanted,has,lacks=[]}){
 if((status===0)!==(wanted===0))return "exit-status";
 const missing=has.find(any=>!any.split("|").some(t=>output.includes(t)));
 if(missing)return "missing: "+missing;
 const extra=lacks.find(t=>output.includes(t));
 return extra?"unexpected: "+extra:null;
}
// Every file below dir with its digest; links are listed as links and never followed.
export function snapshot(dir,skip=()=>false,rel="",found={}){
 for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
  const name=rel+ent.name,full=path.join(dir,ent.name);
  if(skip(name))continue;
  if(ent.isSymbolicLink())found[name]="link:"+fs.readlinkSync(full);
  else if(ent.isDirectory()){found[name+"/"]="dir";snapshot(full,skip,name+"/",found)}
  else found[name]=digestOf(full);
 }
 return found;
}
export function changedEntries(before,after){
 return [...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>before[k]!==after[k]).sort();
}
// BB rewrites its build output in place whenever it loads the plugin.
export const isBbBuild=name=>/^suliko-hello\/dist(\/|$)/.test(name);

// ---- prepare (Linux builder) --------------------------------------------------------------
function tarball(stage,file){
 const run=(exe,args,cwd)=>{const r=spawnSync(exe,args,{cwd,stdio:["ignore","inherit","inherit"],timeout:60000});if(r.status!==0)fail("d258-pack")};
 const plain=file.slice(0,-3);
 run("tar",["--sort=name","--mtime=UTC 1970-01-01","--owner=0","--group=0","--numeric-owner","--format=posix",
  "--pax-option=delete=atime,delete=ctime","-cf",plain,"suliko-hello"],stage);
 run("gzip",["-n",plain],stage);
}
export function prepare(oldArchive,headStage,out,pack=tarball){
 fs.mkdirSync(out,{recursive:true,mode:0o700});
 fs.copyFileSync(oldArchive,path.join(out,ARCHIVES.old),fs.constants.COPYFILE_EXCL);
 const at=(...p)=>path.join(headStage,"suliko-hello",...p),read=p=>fs.readFileSync(p,"utf8");
 const manifest=read(at("package.json")),server=read(at("server.ts")),build=read(at("dist","server.js"));
 fs.writeFileSync(at("package.json"),withVersion(manifest,VERSIONS.next));
 pack(headStage,path.join(out,ARCHIVES.next));
 fs.writeFileSync(at("package.json"),withVersion(manifest,VERSIONS.broken));
 fs.writeFileSync(at("server.ts"),brokenServerSource(server));
 fs.writeFileSync(at("dist","server.js"),BROKEN_SERVER_BUILD);
 pack(headStage,path.join(out,ARCHIVES.broken));
 fs.writeFileSync(at("package.json"),manifest);fs.writeFileSync(at("server.ts"),server);fs.writeFileSync(at("dist","server.js"),build);
}

// ---- native -------------------------------------------------------------------------------
async function native(candidates){
 const e=process.env,win=process.platform==="win32",mac=process.platform==="darwin",linux=process.platform==="linux";
 if(e.CI!=="true"||e.GITHUB_ACTIONS!=="true"||e.GITHUB_REPOSITORY!=="dol-1/suliko-ide-ci"||
  !path.isAbsolute(e.RUNNER_TEMP||"")||!/^[a-f0-9]{40}$/.test(e.GITHUB_SHA||"")||process.versions.node!=="22.19.0"||
  !((win&&e.RUNNER_OS==="Windows")||(mac&&e.RUNNER_OS==="macOS")||(linux&&e.RUNNER_OS==="Linux"&&process.arch==="x64")))
  fail("d258-not-disposable-public-ci");
 const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
 const temp=fs.realpathSync(e.RUNNER_TEMP),scratch=fs.mkdtempSync(path.join(temp,"d258-proof-"));
 const home=path.join(scratch,"home"),local=path.join(home,"LocalAppData"),roaming=path.join(home,"RoamingAppData");
 for(const d of [home,local,roaming])fs.mkdirSync(d,{mode:0o700});
 const sub=win?path.join(local,"SulikoIDE"):path.join(home,".local","share","suliko-ide");
 const root=path.join(sub,"UserSetup"),data=path.join(sub,"UserData"),marker=path.join(root,".suliko-owned-v1");
 const plugin=path.join(root,"candidate","suliko-hello");
 const official=win?path.join(sub,"InstalledBB","bb.exe"):mac?path.join(home,"Applications","bb.app","Contents","MacOS","bb"):
  path.join(sub,"bb-x86_64.AppImage");
 const launcher=path.join(root,win?"launch-suliko.ps1":"launch-suliko.sh");
 const ports=win?[38895,38896]:mac?[38914,38915]:[38906,38907];
 const env={...e,HOME:home,USERPROFILE:home,LOCALAPPDATA:local,APPDATA:roaming,BB_DATA_DIR:data,BB_TELEMETRY:"false",
  BB_SERVER_BIND_HOST:"127.0.0.1",BB_SERVER_PORT:String(ports[0]),BB_HOST_DAEMON_PORT:String(ports[1]),
  ...(linux?{APPIMAGE_EXTRACT_AND_RUN:"1"}:{})};
 delete env.BB_SERVER_URL;

 // Files that are not Suliko's: none of them may change, appear or disappear.
 const foreignDirs=[path.join(home,".bb"),path.join(home,"Documents"),path.join(home,"d258-project")];
 for(const d of foreignDirs){fs.mkdirSync(d);fs.writeFileSync(path.join(d,"user-file.txt"),"D258 synthetic user file, never touched\n",{flag:"wx"})}
 fs.mkdirSync(data,{recursive:true,mode:0o700});
 const besideSetup=path.join(sub,"user-note.txt"),inData=path.join(data,"d258-user-data.txt");
 for(const f of [besideSetup,inData])fs.writeFileSync(f,"D258 synthetic user file, never touched\n",{flag:"wx"});
 const userFiles=()=>({...Object.assign({},...foreignDirs.map(d=>snapshot(d,()=>false,path.basename(d)+"/"))),
  "user-note.txt":digestOf(besideSetup),"UserData/d258-user-data.txt":digestOf(inData)});
 const userBefore=userFiles();
 const userUntouched=()=>{const changed=changedEntries(userBefore,userFiles());if(changed.length)fail("d258-user-file-changed")};

 const archives=Object.fromEntries(Object.entries(ARCHIVES).map(([k,n])=>[k,path.join(candidates,n)]));
 const digest=Object.fromEntries(Object.entries(archives).map(([k,f])=>[k,digestOf(f)]));
 const pinned=/^sha256=([a-f0-9]{64})$/m.exec(fs.readFileSync(path.join(repo,"marketplace","rc","EXPECTED_SHA.candidate"),"utf8"))?.[1];
 if(digest.old!==pinned)fail("d258-old-archive-is-not-the-pinned-rc1");
 // The product copy differs from this checkout in the candidate record only.
 const product=path.join(scratch,"product");
 for(const d of ["scripts","marketplace","config"])fs.cpSync(path.join(repo,d),path.join(product,d),{recursive:true});
 const record=path.join(product,"scripts","rc-candidates.mjs");
 fs.writeFileSync(record,testReviewedRecord(fs.readFileSync(record,"utf8"),{commit:e.GITHUB_SHA,next:digest.next,broken:digest.broken}));
 const edited=["scripts","marketplace","config"].flatMap(d=>changedEntries(snapshot(path.join(repo,d)),snapshot(path.join(product,d))).map(n=>d+"/"+n));
 if(edited.join()!=="scripts/rc-candidates.mjs")fail("d258-product-copy-differs-beyond-the-record");

 const userShell=win?"pwsh":"bash";
 const setup=(from,args)=>{
  const file=path.join(from,"scripts",win?"suliko-setup.ps1":"suliko-setup.sh");
  const r=spawnSync(userShell,[...(win?["-NoProfile","-NonInteractive","-File",file]:[file]),...args],
   {cwd:scratch,env,encoding:"utf8",timeout:750000,windowsHide:true,maxBuffer:5000000,stdio:["ignore","pipe","pipe"]});
  return {status:r.error?-1:r.status,output:(r.stdout||"")+"\n"+(r.stderr||"")};
 };
 // Only fixed product tokens and its own English outcome lines reach the public log.
 const show=output=>output.split(/\r?\n/).filter(l=>/^(D\d{3}_|Suliko |Reason:|Setup )/.test(l)).forEach(l=>console.log("  | "+l.slice(0,400)));
 const step=(name,run,expect)=>{
  const problem=judgeRun(run,expect);
  console.log("D258_RUN step="+name+" exit="+run.status+" result="+(problem??"as-expected"));
  show(run.output);
  if(problem)fail("d258-"+name);
 };
 const installArgs=(sha,file)=>win?["-Install","-AllowUnsignedVerified","-PluginSha",sha,"-CandidateFile",file]:
  ["--install","--plugin-sha",sha,"--candidate-file",file];
 const upgradeArgs=(sha,file)=>win?["-Upgrade","-PluginSha",sha,"-CandidateFile",file]:["--upgrade","--plugin-sha",sha,"--candidate-file",file];

 const cli=name=>{
  const pkg=path.join(root,"cli","node_modules","bb-app"),m=JSON.parse(fs.readFileSync(path.join(pkg,"package.json"),"utf8"));
  if(m.version!=="0.49.0")fail("d258-cli-version");
  return path.resolve(pkg,m.bin[name]);
 };
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const run=(exe,args,category,timeout=45000,ok=[0])=>{
  const r=spawnSync(exe,args,{cwd:scratch,env,encoding:"utf8",timeout,windowsHide:true,maxBuffer:3000000,stdio:["ignore","pipe","pipe"]});
  if(r.error||!ok.includes(r.status))fail(category);
  return r.stdout;
 };
 const listeners=()=>linux?run("ss",["-ltnH"],"d258-listener-query"):
  mac?run("lsof",["-nP","-iTCP","-sTCP:LISTEN"],"d258-listener-query",20000,[0,1]):
  run("pwsh",["-NoProfile","-NonInteractive","-Command","$p=@("+ports.join(",")+");$r=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $p -contains [int]$_.LocalPort } | Select-Object LocalAddress,LocalPort);ConvertTo-Json -InputObject $r -Compress"],"d258-listener-query");
 // Our own observation of the installed state, independent of the product's proof.
 let current=null;
 const stopBb=async()=>{
  if(!current)return;
  const {server,app}=current,running=()=>server.exitCode===null&&server.signalCode===null;
  await new Promise(done=>spawn(process.execPath,[app,"stop","--data-dir",data],{cwd:scratch,env,stdio:"ignore",windowsHide:true,timeout:35000})
   .once("error",done).once("close",done));
  for(let i=0;i<20&&running();i++)await sleep(500);
  if(running())server.kill("SIGKILL");
  let use;
  for(let i=0;i<30;i++){use=await bbInUse({data,ports});if(!use&&!running())break;await sleep(1000)}
  if(use||running())fail("d258-bb-not-stopped");
  current=null;
 };
 const withBb=async body=>{
  if(await bbInUse({data,ports}))fail("d258-bb-already-running");
  const app=cli("bb-app"),bb=cli("bb");
  const server=spawn(process.execPath,[app,"start","--data-dir",data,"--server-bind-host","127.0.0.1","--server-port",String(ports[0]),
   "--host-daemon-port",String(ports[1]),"--no-in-app-updates"],{cwd:scratch,env,stdio:"ignore",windowsHide:true});
  current={server,app};
  const alive=()=>server.exitCode===null&&server.signalCode===null;
  const bbRun=args=>run(process.execPath,[bb,...args],"d258-bb-cli");
  const read=()=>{if(!alive())fail("d258-bb-exited");return JSON.parse(bbRun(["plugin","list","--json"])).plugins};
  try{
   let up=false;
   for(let i=0;i<60&&!up&&alive();i++){try{read();up=true}catch{await sleep(1500)}}
   if(!up)fail("d258-bb-not-ready");
   await waitStartupSettled({read,alive});
   return await body({read,bbRun});
  }finally{await stopBb()}
 };
 const pluginNames=()=>snapshot(plugin,n=>isBbBuild("suliko-hello/"+n));
 const proveActive=(version,label,more=()=>{})=>withBb(async bb=>{
  let plugins;
  const state=await waitForStrictState({read:()=>plugins=bb.read(),sleep});
  if(!state.safe)fail("d258-unsafe-or-inactive: "+state.lastCategory);
  const own=plugins.find(p=>p.id==="suliko-hello");
  if(own.version!==version||own.status!=="running"||fs.realpathSync(own.rootDir)!==fs.realpathSync(plugin))fail("d258-wrong-version-active");
  let loopback=false;
  for(let i=0;i<12&&!loopback;i++){
   try{verifyNativeLoopback(win?"Windows":mac?"macOS":"Linux",listeners(),ports);loopback=true}
   catch(err){if(err.category==="listener-exposed-nonloopback")throw err;await sleep(1000)}
  }
  if(!loopback)fail("d258-loopback-not-proven");
  await more(bb);
  console.log("D258_ACTIVE step="+label+" version="+own.version+" forbidden-off="+
   FORBIDDEN_IDS.filter(id=>plugins.some(p=>p.id===id&&p.enabled===false)).length+"/"+FORBIDDEN_IDS.length);
 });
 const bbData=()=>{
  const settings=JSON.parse(fs.readFileSync(path.join(data,"env.json"),"utf8")).env;
  if(settings?.BB_TELEMETRY!=="false"||settings?.D258_USER_SETTING!=="kept")fail("d258-bb-settings-changed");
  if(!/\nexport BB_TELEMETRY=false\n|\n\$env:BB_TELEMETRY='false'\n/.test(fs.readFileSync(launcher,"utf8")))fail("d258-launcher-telemetry");
 };
 const project="d258-kept-project";
 const projectKept=async bb=>{if(!win&&!bb.bbRun(["project","list","--json"]).includes(project))fail("d258-bb-project-lost")};
 const kept=digestOfMarker=>{
  if(fs.readFileSync(marker,"utf8")!=="SULIKO-IDE-OWN-PROVISION-v1 "+digestOfMarker+"\n")fail("d258-owner-marker");
  if(fs.lstatSync(path.join(root,UPGRADE_FOLDER),{throwIfNoEntry:false}))fail("d258-upgrade-folder-left");
  bbData();userUntouched();
 };
 // A failed or refused run leaves setup, BB program files and settings exactly as they were.
 const refusedOrRolledBack=async(name,from,args,expect,activeSha,version)=>{
  const bbBuild=n=>n.startsWith("candidate/suliko-hello/dist/")||n==="candidate/suliko-hello/dist";
  const before=snapshot(root,bbBuild),gui=digestOf(official),names=pluginNames(),envBefore=digestOf(path.join(data,"env.json"));
  step(name,setup(from,args),expect);
  if(changedEntries(before,snapshot(root,bbBuild)).length||changedEntries(names,pluginNames()).length)fail("d258-"+name+"-changed-setup");
  if(digestOf(official)!==gui||digestOf(path.join(data,"env.json"))!==envBefore)fail("d258-"+name+"-changed-bb");
  kept(activeSha);
  await proveActive(version,name,projectKept);
  kept(activeSha);
 };

 let stage="install-rc1";
 try{
  const installed=setup(repo,installArgs(digest.old,archives.old));
  step(stage,installed,{status:0,has:["D165_OWNED_SETUP_SEC02_PINNED_RC_HELLO_LOOPBACK=PASS"]});
  run(process.execPath,[cli("bb-app"),"env","set","D258_USER_SETTING","kept","--data-dir",data],"d258-env-set");
  stage="rc1-live";
  await proveActive(VERSIONS.old,stage,async bb=>{
   // Native Windows BB 0.49.0 cannot create a project from its CLI (D174).
   if(!win)bb.bbRun(["project","create","--name",project,"--root",foreignDirs[2]]);
   else console.log("D258_BB_PROJECT_CHECK_NOT_RUN_ON_WINDOWS");
   await projectKept(bb);
  });
  kept(digest.old);
  stage="unreviewed-refused";
  await refusedOrRolledBack(stage,repo,upgradeArgs(digest.next,archives.next),EXPECT.unreviewed,digest.old,VERSIONS.old);
  stage="wrong-digest-refused";
  await refusedOrRolledBack(stage,product,upgradeArgs("0".repeat(64),archives.next),EXPECT.wrongDigest,digest.old,VERSIONS.old);
  stage="rc1-forced-failure";
  await refusedOrRolledBack(stage,product,upgradeArgs(digest.broken,archives.broken),EXPECT.rolledBack,digest.old,VERSIONS.old);
  stage="upgrade-next";
  const gui=digestOf(official);
  step(stage,setup(product,upgradeArgs(digest.next,archives.next)),EXPECT.upgraded);
  if(digestOf(official)!==gui)fail("d258-upgrade-changed-bb");
  kept(digest.next);
  await proveActive(VERSIONS.next,stage,projectKept);
  stage="next-forced-failure";
  await refusedOrRolledBack(stage,product,upgradeArgs(digest.broken,archives.broken),EXPECT.rolledBack,digest.next,VERSIONS.next);
  stage="launcher-telemetry";
  await proveLauncherTelemetryOff({launcher,official,data,ports,env,scratch});
  kept(digest.next);
  stage="uninstall";
  step(stage,setup(product,[win?"-Uninstall":"--uninstall"]),{status:0,has:["D165_OWNED_CLI_CANDIDATE_LAUNCHER_REMOVED"]});
  if(fs.existsSync(root)||fs.existsSync(official))fail("d258-uninstall-incomplete");
  userUntouched();
  if(JSON.parse(fs.readFileSync(path.join(data,"env.json"),"utf8")).env?.D258_USER_SETTING!=="kept")fail("d258-bb-settings-changed");
  console.log("D258_REAL_BB_UPGRADE_ROLLBACK_PRODUCT_PATH=PASS os="+process.platform);
  fs.rmSync(scratch,{recursive:true,force:true});
 }catch(err){
  // The category is fixed vocabulary; the scratch home stays for the runner to discard.
  console.error("D258_PROOF_FAILED stage="+stage+" category="+(err?.category??"runtime-"+(err?.code??err?.name)));
  process.exitCode=1;
  try{await stopBb()}catch{console.error("D258_PROOF_BB_NOT_STOPPED")}
 }
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [mode,...args]=process.argv.slice(2);
 if(mode==="prepare"&&args.length===3)prepare(...args.map(a=>path.resolve(a)));
 else if(mode==="native"&&args.length===1)await native(path.resolve(args[0]));
 else fail("usage: prepare <rc1 archive> <head stage> <out> | native <candidate dir>");
}
