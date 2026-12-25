#!/usr/bin/env node
// D291: read-only wait until stock BB finished loading the forbidden plugins at startup.
// Why: BB 0.49.0 listens before its startup load pass (start-server.ts:505,529). The pass
// reads all plugin rows once (plugin-runtime.ts:2204-2212), so a disable issued while a
// plugin is still `starting` is overwritten by the stale enabled row and the plugin stays
// enabled=false/status=running for good. Disabling after it left `starting` cannot hit this.
// This never disables, retries or accepts anything: callers keep their strict final checks.
import {spawnSync} from 'node:child_process';
import {FORBIDDEN_IDS,OFF_ONCE_IDS} from './d163-strict-native-plugin-state.mjs';
// Every plugin that Suliko turns off, whoever waits here.
const TURNED_OFF=[...FORBIDDEN_IDS,...OFF_ONCE_IDS];
// Closed status list of BB 0.49.0 (packages/server-contract/src/api/plugins.ts:10-19) without `starting`.
const LEFT_STARTING=new Set(['running','error','incompatible','missing','disabled','degraded','needs-configuration']);
const refuse=category=>{throw Object.assign(new Error('D291 startup load not settled reason='+category),{category})};
// Returns one fixed public category; never plugin JSON, details or paths.
export function startupLoadCategory(plugins){
 if(!Array.isArray(plugins))return 'json-or-cli-unavailable';
 for(const id of TURNED_OFF)
  if(plugins.filter(x=>x?.id===id).length>1)return 'forbidden-duplicate';
 if(plugins.some(x=>TURNED_OFF.includes(x?.id)&&typeof x.status==='string'&&x.status!=='starting'&&!LEFT_STARTING.has(x.status)))
  return 'forbidden-unknown-status';
 // Rows are registered before the pass starts, so one enabled plugin that has left
 // `starting` proves the list is complete; until then a forbidden row may be missing.
 // A user may disable every plugin, so a named disabled builtin proves it too: `name` is
 // only in memory, written by loadOne, and only npm/git rollback loads before the pass.
 if(!plugins.some(x=>LEFT_STARTING.has(x?.status)&&(x.enabled===true||
    x.enabled===false&&x.provenance==='builtin'&&typeof x.name==='string'&&x.name!=='')))
  return 'load-pass-not-started';
 if(plugins.some(x=>TURNED_OFF.includes(x?.id)&&!LEFT_STARTING.has(x.status)))
  return 'forbidden-still-starting';
 return 'settled';
}
export async function waitStartupSettled({read,alive=()=>true,timeoutMs=120000,intervalMs=1000,
 now=()=>performance.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 const deadline=now()+timeoutMs;
 let waited=null;
 for(let attempt=1;;attempt++){
  let plugins=null;
  try{plugins=await read()}catch{}
  const category=startupLoadCategory(plugins);
  if(category==='settled')return {plugins,attempt,waited};
  if(category==='forbidden-duplicate'||category==='forbidden-unknown-status'||now()>=deadline)refuse(category);
  if(!alive())refuse('server-exited');
  waited=category;
  await sleep(intervalMs);
 }
}
// CLI: node d291-stock-startup-settled.mjs <bb.js> ; settled plugin list JSON on stdout
// (callers capture it, never log it), one fixed-category line on stderr.
async function main(){
 const bb=process.argv[2];
 if(!bb||process.argv.length!==3)refuse('usage');
 const read=()=>{
  const out=spawnSync(process.execPath,[bb,'plugin','list','--json'],{encoding:'utf8',
   timeout:20000,windowsHide:true,stdio:['ignore','pipe','ignore'],maxBuffer:8_000_000});
  return out.status===0?JSON.parse(out.stdout).plugins:null;
 };
 const {plugins,attempt,waited}=await waitStartupSettled({read});
 console.error('D291_STARTUP_SETTLED reads='+attempt+' last-wait-reason='+(waited??'none'));
 process.stdout.write(JSON.stringify({plugins})+'\n');
}
if(process.argv[1]?.endsWith('d291-stock-startup-settled.mjs'))
 main().catch(e=>{console.error('D291_STARTUP_NOT_SETTLED reason='+(e?.category??'runtime'));process.exitCode=1});
