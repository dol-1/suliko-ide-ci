// D198 only: owned published BB CLI and native OS read-only probes.
// Never echo BB stdout, credentials, user paths or socket metadata.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {verifyNativeLoopback,sulikoLayout,SETUP_MARKER_PATTERN} from './d164-native-listener-guard.mjs';

// Suliko's plugin ids, as BB derives them from the manifest names (bb-plugin-<id>).
export const OWNED_PLUGIN_IDS=Object.freeze(['suliko-hello','suliko-remote-mock']);
const allowlist=['account-pool','bb--mcp','connect','bb--connect-next','memory',
 ...OWNED_PLUGIN_IDS];
let safeStage='platform';
const fail=()=>{throw Object.assign(new Error('D198_SAFE_LIVE_PROBE_NOT_VERIFIED'),{safeStage})};
const nonlink=(p,dir=false)=>{
 const v=fs.lstatSync(p);
 if(v.isSymbolicLink()||(dir?!v.isDirectory():!v.isFile()))fail();
 return v;
};
// A terminal inside the user's own BB hands down BB_SERVER_URL, BB_CLI and more, which would
// send the doctor's BB command to that BB. No inherited BB_* variable reaches a child process.
const run=(exe,args,cwd,max=400000,timeout=30000,bbEnv={})=>{
 const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^BB_/i.test(k))),...bbEnv};
 const out=spawnSync(exe,args,{cwd,env,encoding:'utf8',
   windowsHide:true,timeout,stdio:['ignore','pipe','pipe'],maxBuffer:max});
 if(out.error||out.status!==0||typeof out.stdout!=='string'||out.stdout.length>max)fail();
 return out.stdout; // never printed, parsed to an exact whitelist only
};
// Windows looks for a bare program name in the child's folder before PATH, so a planted
// pwsh.exe there would run. As in setup, it is started by its absolute path only.
export function pwshProgram(env=process.env,lstat=fs.lstatSync){
 const folders=[env.ProgramFiles?path.win32.join(env.ProgramFiles,'PowerShell','7'):'',
  ...(env.PATH||'').split(';').map(x=>x.replaceAll('"',''))];
 for(const folder of folders){
  if(!/^[A-Za-z]:[\\/]/.test(folder))continue;
  const file=path.win32.join(folder,'pwsh.exe');
  // The Microsoft Store entry is a link that only lstat can read.
  try{if(!lstat(file).isDirectory())return file}catch{}
 }
 fail();
}
// The RUNNING server's version: BB may have updated itself while the owned CLI stays at 0.49.0.
// One loopback GET; only a plain x.y.z leaves here, anything else is "unknown" and never fails.
const versionProbe="fetch('http://127.0.0.1:'+process.argv[1]+'/api/v1/system/version',"+
 "{redirect:'error',signal:AbortSignal.timeout(10000)}).then(r=>r.ok?r.json():null)"+
 ".then(j=>{const v=j?.currentVersion;if(typeof v==='string'&&v.length<=64)process.stdout.write(v)},()=>{})";
export function runningBbVersion(port){
 try{
  // Its own limit: the fetch signal does not reliably end a response body that never ends.
  const out=run(process.execPath,['-e',versionProbe,String(port)],process.cwd(),64,12000);
  return /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(out)?out:'unknown';
 }catch{return 'unknown'}
}
// The marker that a finished Suliko setup writes. Without it nothing is derived.
export function hasSetupMarker(file){
 try{
  const st=fs.lstatSync(file);
  return st.isFile()&&!st.isSymbolicLink()&&st.size<=500&&SETUP_MARKER_PATTERN.test(fs.readFileSync(file,'utf8').trim());
 }catch{return false}
}
// The port in the runtime record that BB writes into the data folder that it uses. The
// Suliko launcher sets no port, so a BB started with it is on BB's own default, not on
// the port that setup used.
export function recordedPort(data){
 try{
  const file=path.join(data,'bb-app-runtime.json'),st=fs.lstatSync(file);
  if(!st.isFile()||st.isSymbolicLink()||st.size>10000)return null;
  const url=new URL(JSON.parse(fs.readFileSync(file,'utf8')).serverUrl);
  if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname))return null;
  return Number(url.port)||null;
 }catch{return null}
}
// One loopback GET. BB says which data folder it serves: that decides whose BB it is.
const configProbe="fetch('http://127.0.0.1:'+process.argv[1]+'/api/v1/system/config',"+
 "{redirect:'error',signal:AbortSignal.timeout(10000)}).then(r=>r.ok?r.json():null)"+
 ".then(j=>{if(j)process.stdout.write(JSON.stringify({dataDir:j.dataDir,hostDaemonPort:j.hostDaemonPort}))},()=>{})";
function serverConfig(port){
 try{return JSON.parse(run(process.execPath,['-e',configProbe,String(port)],process.cwd(),4000,12000))}
 catch{return null}
}
export function sameFolder(a,b,platform=process.platform){
 if(typeof a!=='string'||!path.isAbsolute(a))return false;
 const norm=x=>platform==='win32'?path.resolve(x).toLowerCase():path.resolve(x);
 return norm(a)===norm(b);
}
// env.json in BB's data folder wins over the process environment (BB 0.49.0).
function savedTelemetry(data){
 try{
  const file=path.join(data,'env.json'),st=fs.lstatSync(file);
  if(!st.isFile()||st.isSymbolicLink()||st.size>200000)return 'unusable';
  return JSON.parse(fs.readFileSync(file,'utf8')).env?.BB_TELEMETRY;
 }catch(e){return e?.code==='ENOENT'?undefined:'unusable'}
}
const validPort=p=>Number.isSafeInteger(p)&&p>=1024&&p<=65535;
export function collectOwnedLiveDoctor() {
 let running;
 try{
 const env=process.env;
 const win=process.platform==='win32',mac=process.platform==='darwin',linux=process.platform==='linux';
 if(!(win||mac||linux)||process.versions.node!=='22.19.0')fail();
 if(!win&&typeof process.getuid==='function'&&process.getuid()===0)fail();
 const home=win?env.LOCALAPPDATA:env.HOME;
 if(!home||!path.isAbsolute(home)||path.parse(home).root===home)fail();
 safeStage='owned-root';
 nonlink(home,true);
 const {sub,root,data,marker}=sulikoLayout(process.platform,home);
 // Every parent traversed by the owned BB path must be a real directory.
 if(!win){nonlink(path.join(home,'.local'),true);nonlink(path.join(home,'.local','share'),true);}
 nonlink(sub,true);
 nonlink(root,true);nonlink(data,true);
 // With Suliko's setup marker the BB_* variables may be left out. One that is set must
 // still be Suliko's own; without the marker all of them are required, as before.
 const owned=hasSetupMarker(marker);
 const differs=(name,value)=>owned?env[name]!==undefined&&env[name]!==value:env[name]!==value;
 if(owned)safeStage='environment';
 if(differs('BB_DATA_DIR',data)||differs('BB_SERVER_BIND_HOST','127.0.0.1')||
    differs('BB_TELEMETRY','false'))fail();
 safeStage='profile';
 const pkgdir=path.join(root,'cli','node_modules','bb-app');
 for(const p of [path.join(root,'cli'),path.join(root,'cli','node_modules'),pkgdir])nonlink(p,true);
 const manifestFile=path.join(pkgdir,'package.json');
 nonlink(manifestFile);
 const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
 if(manifest.name!=='bb-app'||manifest.version!=='0.49.0'||typeof manifest.bin?.bb!=='string')fail();
 const bin=path.resolve(pkgdir,manifest.bin.bb);
 if(!bin.startsWith(pkgdir+path.sep))fail();
 nonlink(bin);
 safeStage='published-cli';
 const given=name=>env[name]===undefined?undefined:Number(env[name]);
 let serverPort=given('BB_SERVER_PORT'),daemonPort=given('BB_HOST_DAEMON_PORT'),profileHardened=true;
 if(owned){
   safeStage='environment';
   if([serverPort,daemonPort].some(p=>p!==undefined&&!validPort(p)))fail();
   safeStage='not-running';
   serverPort??=recordedPort(data)??undefined;
   if(!validPort(serverPort))fail();
   const config=serverConfig(serverPort);
   if(!config)fail();
   safeStage='foreign-bb';
   if(!sameFolder(config.dataDir,data))fail();
   safeStage='environment';
   if(daemonPort!==undefined&&daemonPort!==config.hostDaemonPort)fail();
   daemonPort=config.hostDaemonPort;
   const saved=savedTelemetry(data);
   profileHardened=saved==='false'||(saved===undefined&&env.BB_TELEMETRY==='false');
 }
 safeStage='port-contract';
 if(!validPort(serverPort)||!validPort(daemonPort)||serverPort===daemonPort)fail();
 safeStage='port-contract';
 const os=win?'Windows':mac?'macOS':'Linux';
 const snapshot=()=>{
   if(linux)return run('ss',['-ltnH'],home);
   if(mac)return run('lsof',['-nP','-iTCP','-sTCP:LISTEN'],home);
   const code='$ports=@('+serverPort+','+daemonPort+');'+
      '$rows=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $ports -contains [int]$_.LocalPort } | Select-Object LocalAddress,LocalPort);'+
      'ConvertTo-Json -InputObject $rows -Compress';
   return run(pwshProgram(),['-NoProfile','-NonInteractive','-Command',code],home);
 };
 // A real freshly started host daemon may register its own loopback listener
 // after the CLI responds. Retry ONLY transient absent-listener observations;
 // never downgrade an exposed/non-loopback or unparseable listener to success.
 let observed=false;
 for(let attempt=0;attempt<12;attempt++){
   try{
     verifyNativeLoopback(os,snapshot(),[serverPort,daemonPort]);
     observed=true;break;
   }catch(e){
     if(e?.category!=='listener-not-observed')throw e;
     if(attempt<11)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,500);
   }
 }
 if(!observed)fail();
 safeStage='native-loopback';
 running=runningBbVersion(serverPort);
 const status=JSON.parse(run(process.execPath,[bin,'plugin','list','--json'],home,400000,30000,{
   BB_DATA_DIR:data,BB_TELEMETRY:'false',BB_SERVER_BIND_HOST:'127.0.0.1',
   BB_SERVER_URL:'http://127.0.0.1:'+serverPort,BB_SERVER_PORT:String(serverPort),BB_HOST_DAEMON_PORT:String(daemonPort)}));
 if(!Array.isArray(status.plugins)||status.plugins.length>200)fail();
 safeStage='plugin-list';
 const plugins={};
 for(const id of allowlist){
   const rows=status.plugins.filter(x=>x&&x.id===id);
   if(rows.length>1)fail();
   if(rows.length===0){plugins[id]='absent';continue;}
   plugins[id]=pluginState(id,rows[0]);
 }
 // Detect names only: *never* read, print or serialize a provider key VALUE.
 // This is explicit env-presence evidence, not a claim about BB's secret store.
 const providerKeyPresent=['ANTHROPIC_API_KEY','OPENAI_API_KEY','GOOGLE_API_KEY']
   .some(n=>Object.hasOwn(env,n));
 return {
  bbVersion:manifest.version,listenerHost:'127.0.0.1',profileHardened,
  plugins,providerKeyPresent,runningBbVersion:running
 };
 }catch(e){throw Object.assign(new Error('D198_SAFE_LIVE_PROBE_NOT_VERIFIED'),{safeStage,safeRunningBbVersion:running})}
}
// D112: Suliko's own plugin counts only when it runs; a stock one also when it does not.
export function pluginState(id,row){
 if(row.enabled===false&&row.status==='disabled')return 'disabled';
 return row.enabled===true&&(id.startsWith('suliko-')?row.status==='running':row.status!=='disabled')?'enabled':'unknown';
}
