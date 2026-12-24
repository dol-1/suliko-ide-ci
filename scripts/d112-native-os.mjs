// D112: what differs between Linux, Windows and macOS for the BB upgrade measurement. Only that:
// every verdict stays in d112-bb-upgrade-measure.mjs, which is the same on all three.
// Windows: BB calls its native host alpha; the CLI that setup installs is the published bb-app,
// started here with node, as in D155 and D165. WSL2 would only repeat the Linux run.
import fs from "node:fs";
import path from "node:path";
import {spawnSync} from "node:child_process";
const fail=reason=>{throw Object.assign(new Error(reason),{reason})};
const WIN="win32",MAC="darwin";

// Where the real setup puts its files for this user, as d165-user-provision.mjs has it.
export function layout(home,platform=process.platform){
 const local=path.join(home,"LocalAppData"),win=platform===WIN;
 const sub=win?path.join(local,"SulikoIDE"):path.join(home,".local","share","suliko-ide");
 return {sub,data:path.join(sub,"UserData"),setupRoot:path.join(sub,"UserSetup"),
  folders:win?[home,local,path.join(home,"RoamingAppData")]:[home],
  app:win?path.join(sub,"InstalledBB"):platform===MAC?path.join(home,"Applications","bb.app"):null};
}
const userEnv=(home,platform)=>platform===WIN?
 {HOME:home,USERPROFILE:home,LOCALAPPDATA:path.join(home,"LocalAppData"),APPDATA:path.join(home,"RoamingAppData")}:{HOME:home};
// The environment of BB itself: nothing of the CI job, only what the system needs.
export function baseEnv(home,platform=process.platform,from=process.env){
 const keep=platform===WIN?["PATH","PATHEXT","SystemRoot","SystemDrive","windir","ComSpec","TEMP","TMP","ProgramData","ProgramFiles","ProgramFiles(x86)"]:
  platform===MAC?["PATH","TMPDIR","USER"]:["PATH"];
 return {...Object.fromEntries(keep.filter(k=>from[k]!==undefined).map(k=>[k,from[k]])),...userEnv(home,platform),LANG:"C.UTF-8"};
}
export function setupEnv(home,platform=process.platform){
 const {BB_DATA_DIR:_a,BB_TELEMETRY:_b,...outer}=process.env;
 return {...outer,...userEnv(home,platform)};
}
// The command that a user runs. candidate is null for uninstall.
export function setupCommand(repo,candidate,platform=process.platform){
 if(platform===WIN)return ["pwsh",["-NoProfile","-NonInteractive","-File",path.join(repo,"scripts","suliko-setup.ps1"),
  ...(candidate?["-Install","-AllowUnsignedVerified","-PluginSha",candidate.sha,"-CandidateFile",candidate.file]:["-Uninstall"])]];
 return ["bash",[path.join(repo,"scripts","suliko-setup.sh"),
  ...(candidate?["--install","--plugin-sha",candidate.sha,"--candidate-file",candidate.file]:["--uninstall"])]];
}
// npm is a .cmd file on Windows, which cannot be started without a shell: run its script with node.
export function npmCommand(args,platform=process.platform){
 if(platform!==WIN)return ["npm",args];
 return [process.execPath,[path.join(path.dirname(process.execPath),"node_modules","npm","bin","npm-cli.js"),...args]];
}

// A failed helper says why. Only its stderr is shown: no command line and no environment.
const zero=o=>o.status===0;
const output=(cmd,args,reason,good=zero,timeout=90000)=>{
 const o=spawnSync(cmd,args,{encoding:"utf8",timeout,windowsHide:true,maxBuffer:5e6});
 if(o.error||!good(o)){
  console.error("D112_HELPER_FAILED "+reason+" program="+path.basename(cmd)+" exit="+o.status+" signal="+o.signal+" error="+(o.error?.code??"none")+
   "\n"+String(o.stderr??"").split("\n").slice(-15).join("\n").slice(-2000));
  fail(reason);
 }
 return o.stdout;
};
const pwsh=(code,reason,timeout)=>output("pwsh",["-NoProfile","-NonInteractive","-Command","$ErrorActionPreference='Stop';"+code],reason,zero,timeout);
const json=text=>[JSON.parse(text.trim()||"[]")].flat();
// Every TCP listener: raw is what d164 reads, list has the owner of each.
export function listeners(platform=process.platform){
 if(platform===WIN){
  const raw=pwsh("ConvertTo-Json -Compress -InputObject @(Get-NetTCPConnection -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess)","listener-query");
  return {os:"Windows",raw,list:parseListeners(raw,platform)};
 }
 // lsof ends with 1 when it found nothing, but also after an error. Only the first is silent.
 const raw=platform===MAC?output("lsof",["-nP","-iTCP","-sTCP:LISTEN"],"listener-query",
  o=>o.status===0||o.status===1&&!o.stdout&&!o.stderr):output("ss",["-ltnpH"],"listener-query");
 return {os:platform===MAC?"macOS":"Linux",raw,list:parseListeners(raw,platform)};
}
export function parseListeners(raw,platform){
 if(platform===WIN)return json(raw).map(x=>({pids:[x.OwningProcess],port:x.LocalPort,
  address:(x.LocalAddress.includes(":")?"["+x.LocalAddress+"]":x.LocalAddress)+":"+x.LocalPort}));
 return raw.split("\n").flatMap(line=>{
  const mac=platform===MAC&&/^\S+\s+(\d+)\s.*\bTCP\s+(\S+)\s+\(LISTEN\)/.exec(line);
  const address=platform===MAC?mac&&mac[2]:line.trim().split(/\s+/)[3];
  if(!address)return [];
  const pids=platform===MAC?[+mac[1]]:[...line.matchAll(/pid=(\d+)/g)].map(m=>+m[1]);
  return [{pids,port:Number(address.split(":").at(-1)),address}];
 });
}
// rows: [pid, parent pid, creation time]. Windows keeps the parent's number after the parent has
// ended and hands it out again, so a process older than its "parent" is not its child.
export function descendants(root,rows){
 const found=new Map(rows.filter(([pid])=>pid===root).map(([pid,,created])=>[pid,created]));
 for(let grew=true;grew;){
  grew=false;
  for(const [pid,parent,created] of rows)if(found.has(parent)&&!found.has(pid)&&created>=found.get(parent)){found.set(pid,created);grew=true}
 }
 return [...found.keys()];
}
const alive=pid=>{try{process.kill(pid,0);return true}catch(e){return e.code!=="ESRCH"}};
const windowsProcesses=()=>json(pwsh("ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process | ForEach-Object { "+
 "@{p=$_.ProcessId;pp=$_.ParentProcessId;c=$(if($_.CreationDate){([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()}else{0})} })","process-query"))
 .map(x=>[x.p,x.pp,x.c]);
// macOS: ps is setuid and cannot be started inside the sandbox; pgrep can.
function macChildren(root){
 const found=[root];
 for(let i=0;i<found.length;i++)for(const x of output("pgrep",["-P",String(found[i])],"process-query",o=>o.status===0||o.status===1).split("\n"))if(x)found.push(+x);
 return found;
}
// The processes of one BB run that are still there. Linux finds them by their data folder, so a
// detached helper is not missed. Windows and macOS follow the process tree and remember it,
// because a child outlives its parent there unnoticed. So the first look must come while the root
// still runs; a tracker that never saw its root cannot say that nothing is left.
export function processTracker(data,root,platform=process.platform,table=windowsProcesses){
 if(platform!==WIN&&platform!==MAC)return ()=>fs.readdirSync("/proc").filter(x=>/^\d+$/.test(x)).filter(pid=>{
  try{return fs.readFileSync("/proc/"+pid+"/environ","utf8").split("\0").includes("BB_DATA_DIR="+data)}catch{return false}
 }).map(Number);
 const known=new Map(),seen=()=>known.size?known:fail("process-tree-not-seen");
 if(platform===MAC)return ()=>{
  if(alive(root))for(const pid of macChildren(root))known.set(pid,0);
  return [...seen().keys()].filter(alive);
 };
 // Windows: a process is the remembered one only while its creation time is the same.
 return ()=>{
  const rows=table(),now=new Map(rows.map(([pid,,created])=>[pid,created]));
  if(now.has(root)&&(!known.has(root)||known.get(root)===now.get(root)))for(const pid of descendants(root,rows))known.set(pid,now.get(pid));
  return [...seen()].filter(([pid,created])=>now.get(pid)===created).map(([pid])=>pid);
 };
}

// Outbound network is refused to the measured BB. assertIsolated tries it from inside, with node.
export const BLOCKED={
 linux:{v4:["ENETUNREACH"],v6:["ENETUNREACH","EADDRNOTAVAIL","EAFNOSUPPORT"]},
 darwin:{v4:["EPERM"],v6:["EPERM","ENETUNREACH","EHOSTUNREACH","EADDRNOTAVAIL","EAFNOSUPPORT"]},
 win32:{v4:["EACCES"],v6:["EACCES","ENETUNREACH","EHOSTUNREACH","EADDRNOTAVAIL","EAFNOSUPPORT"]},
};
// The macOS sandbox holds for the process and everything it starts. It refuses outbound network but
// lets BB listen on any address: if it refused that, the listener check could never see a BB that
// tries. assertWildcardListed proves that the check would see one.
export const SANDBOX_PROFILE=['(version 1)','(allow default)','(deny network*)',
 '(allow network-bind (local ip "*:*"))','(allow network-inbound (local ip "*:*"))',
 '(allow network-outbound (remote ip "localhost:*"))',
 '(allow network-bind (local unix-socket))','(allow network-inbound (local unix-socket))',
 '(allow network-outbound (remote unix-socket))'].join("");
const RULE="suliko-d112-loopback-only";
// What the report may say about the network on each system.
export const NETWORK_FACT={linux:"Network: private loopback only",darwin:"Network: the sandbox refuses outbound connections except to loopback, which is shared with the runner; system services that BB asks (such as name lookup) are not blocked",
 win32:"Network: the firewall blocks outbound connections of node, git and the programs of the measured BB; other programs are not blocked"};
const programsIn=(dir,name)=>fs.readdirSync(dir,{recursive:true,withFileTypes:true})
 .filter(e=>e.isFile()&&name.test(e.name)).map(e=>path.join(e.parentPath,e.name));
// git reaches the network through git-remote-https, so both are blocked.
const gitPrograms=()=>programsIn(path.resolve(output("git",["--exec-path"],"git-query").trim(),"..","..",".."),/^git(-remote-https?)?\.exe$/i);
// Windows has no per-process network namespace. The firewall (off on hosted runners) is turned on
// and blocks outbound connections of node, git and every program in the measured folders.
// Remaining limit: any other program (PowerShell, curl, ssh, a download made by a system service)
// can still reach the network; assertIsolated proves the block for node only.
export function withFirewall(folders,run,{ps=pwsh,git=gitPrograms}={}){
 const quote=x=>"'"+x.replaceAll("'","''")+"'";
 const programs=[process.execPath,...git(),...folders.flatMap(dir=>programsIn(dir,/\.exe$/i))];
 const prior=json(ps("ConvertTo-Json -Compress -InputObject @(Get-NetFirewallProfile -Profile Domain,Private,Public | "+
  "ForEach-Object { @{Name=[string]$_.Name;Enabled=[string]$_.Enabled} })","firewall-state"));
 if(prior.length!==3||prior.some(x=>!/^(Domain|Private|Public)$/.test(x.Name)||!/^(True|False|NotConfigured)$/.test(x.Enabled)))fail("firewall-state");
 try{
  ps("Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True;"+
   "foreach($p in @("+programs.map(quote).join(",")+")){New-NetFirewallRule -DisplayName "+quote(RULE)+" -Direction Outbound -Action Block -Program $p | Out-Null}",
   "firewall-rule",180000);
  return run();
 }finally{
  ps("Get-NetFirewallRule -DisplayName "+quote(RULE)+" -ErrorAction SilentlyContinue | Remove-NetFirewallRule;"+
   prior.map(x=>"Set-NetFirewallProfile -Profile "+x.Name+" -Enabled "+x.Enabled).join(";"),"firewall-restore",180000);
 }
}
// Runs "node ...self" with the outbound network refused as NETWORK_FACT says. folders: where the programs of the measured BB are.
export function spawnIsolated(self,{home,folders},options,platform=process.platform){
 const env=baseEnv(home,platform),node=[process.execPath,...self];
 if(platform===MAC)return spawnSync("sandbox-exec",["-p",SANDBOX_PROFILE,...node],{...options,env});
 if(platform===WIN)return withFirewall(folders,()=>spawnSync(node[0],self,{...options,env}));
 // The same user again. sudo is what a hosted runner has; an unprivileged user namespace is the
 // other way. Neither possible: not measured.
 const up='ip link set lo up && exec "$@"',clean=["env","-i",...Object.entries(env).map(([k,v])=>k+"="+v),...node];
 const sudo=spawnSync("sudo",["-n","true"],{stdio:"ignore"}).status===0;
 return sudo?spawnSync("sudo",["-n","unshare","--net","sh","-c",up,"sh","setpriv","--reuid="+process.getuid(),"--regid="+process.getgid(),"--init-groups",...clean],options):
  spawnSync("unshare",["--user","--map-root-user","--net","sh","-c",up,"sh",...clean],options);
}
