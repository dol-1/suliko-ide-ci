import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {startupLoadCategory,waitStartupSettled} from './d291-stock-startup-settled.mjs';
const row=(id,enabled,status)=>({id,enabled,status});
const other=row('agent-annotations',true,'running');
// Model of BB 0.49.0 startup: rows are read once, then loaded one by one; a disable during
// that time updates the row and status, but the later load still uses the stale row.
function fakeBB(){
 const ids=['agent-annotations','connect','docs'],db=new Map(),status=new Map();
 let stale=null,next=0;
 const list=()=>[...db].map(([id,enabled])=>row(id,enabled,status.get(id)??(enabled?'starting':'disabled')));
 return {list,
  disable(id){db.set(id,false);status.set(id,'disabled')},
  tick(){
   if(db.size<ids.length){db.set(ids[db.size],true);return} // rows appear one by one
   stale??=[...db];
   if(next<stale.length){const [id,enabled]=stale[next++];if(enabled)status.set(id,'running')}
  }};
}
const finish=bb=>{for(let i=0;i<10;i++)bb.tick();return bb.list().find(x=>x.id==='connect')};
test('D291 model reproduces both failure shapes of disabling too early',()=>{
 const early=fakeBB();early.tick();early.tick();early.tick();early.tick(); // first plugin loaded
 early.disable('connect');
 assert.deepEqual(finish(early),row('connect',false,'running')); // 46801852624, 46801147727
 const partial=fakeBB();partial.tick(); // connect not registered yet, so nothing is disabled
 assert.equal(partial.list().some(x=>x.id==='connect'),false);
 assert.deepEqual(finish(partial),row('connect',true,'running')); // 46304910457 category
});
test('D291 disable after the wait is final from every starting point',async()=>{
 for(let lead=0;lead<8;lead++){
  const bb=fakeBB();for(let i=0;i<lead;i++)bb.tick();
  const got=await waitStartupSettled({read:bb.list,intervalMs:0,sleep:async()=>bb.tick()});
  assert.deepEqual(got.plugins.find(x=>x.id==='connect'),row('connect',true,'running'));
  bb.disable('connect');
  assert.deepEqual(finish(bb),row('connect',false,'disabled'),'lead '+lead);
 }
});
test('D291 categories are fixed and unfinished startup is never settled',()=>{
 assert.equal(startupLoadCategory(null),'json-or-cli-unavailable');
 assert.equal(startupLoadCategory([]),'load-pass-not-started');
 assert.equal(startupLoadCategory([row('account-pool',false,'disabled')]),'load-pass-not-started');
 assert.equal(startupLoadCategory([row('connect',true,'starting')]),'load-pass-not-started');
 assert.equal(startupLoadCategory([other,row('connect',true,'starting')]),'forbidden-still-starting');
 assert.equal(startupLoadCategory([other,row('connect',false,'starting')]),'forbidden-still-starting');
 assert.equal(startupLoadCategory([other,{id:'connect',enabled:true}]),'forbidden-still-starting');
 assert.equal(startupLoadCategory([other,row('memory',false,'disabled'),row('memory',false,'disabled')]),'forbidden-duplicate');
 assert.equal(startupLoadCategory([other]),'settled'); // absent forbidden plugins stay absent
 assert.equal(startupLoadCategory([other,row('connect',true,'needs-configuration')]),'settled');
 assert.equal(startupLoadCategory([other,row('connect',false,'disabled')]),'settled'); // idempotent rerun
});
test('D297 an all-disabled profile settles only on a named disabled builtin',()=>{
 const off=(id,name,provenance='builtin')=>({...row(id,false,'disabled'),name,provenance});
 assert.equal(startupLoadCategory([off('agent-annotations',null),off('connect',null)]),'load-pass-not-started');
 assert.equal(startupLoadCategory([off('agent-annotations',''),off('connect',null)]),'load-pass-not-started');
 assert.equal(startupLoadCategory([off('agent-annotations','Annotations'),off('connect',null)]),'settled');
 // A row that does not say `enabled` at all is not proof that the pass ran.
 const {enabled,...unsaid}=off('agent-annotations','Annotations');
 assert.equal(startupLoadCategory([unsaid,off('connect',null)]),'load-pass-not-started');
 // Rollback recovery can name an npm or git plugin before the pass starts.
 for(const provenance of ['npm','git'])
  assert.equal(startupLoadCategory([off('some-plugin','Some',provenance),off('connect',null)]),'load-pass-not-started',provenance);
 assert.equal(startupLoadCategory([off('agent-annotations','Annotations'),row('connect',true,'starting')]),'forbidden-still-starting');
});
test('D297 every wait that owns a server process ends when that process dies',()=>{
 for(const f of ['d165-user-provision','d165-native-one-command','d159-installed-gui-published-native','d059-native-ci-probe','d153-published-npm-sec02-native']){
  const calls=[...source('scripts/'+f+'.mjs').matchAll(/await waitStartupSettled\(\{([\s\S]*?)\}\)[);]/g)];
  // D258: the user setup waits twice, in a first setup and when it proves a replaced plugin.
  assert.equal(calls.length,f==='d165-user-provision'?2:1,f);
  for(const call of calls)assert.match(call[1],/(^|,)\s*alive\s*(:|,|$)/,f);
 }
});
test('D165 after the restart: startup load first, then the strict state, and an unsafe one fails',()=>{
 const src=source('scripts/d165-native-one-command.mjs').replaceAll('\r\n','\n');
 const settled=src.indexOf('\n ({plugins}=await waitStartupSettled({read:readPlugins,alive:serverAlive}));\n'),
  strict=src.indexOf('\n const strict=await waitForStrictState({'),
  refused=/\n if\(!strict\.safe\)\{\r?\n[^\n]*\n  fail\("d165-installed-strict-sec02-state-not-persistent"\);\r?\n \}/.exec(src)?.index??-1;
 assert.ok(settled>0&&strict>settled&&refused>strict,[settled,strict,refused].join());
});
test('D291 wait is bounded, fails closed with its category and refuses duplicates at once',async()=>{
 let clock=0,reads=0;
 const opts={timeoutMs:5,intervalMs:1,now:()=>clock,sleep:async ms=>{clock+=ms}};
 await assert.rejects(waitStartupSettled({...opts,read:()=>{reads++;return [other,row('connect',true,'starting')]}}),
  {category:'forbidden-still-starting'});
 assert.equal(reads,6);
 clock=0;
 await assert.rejects(waitStartupSettled({...opts,read:()=>{throw Error('C:\\Users\\private')}}),
  e=>e.category==='json-or-cli-unavailable'&&!e.message.includes('private'));
 clock=0;reads=0;
 await assert.rejects(waitStartupSettled({...opts,read:()=>{reads++;return [row('connect',true,'x'),row('connect',true,'x')]}}),
  {category:'forbidden-duplicate'});
 assert.equal(reads,1);
});
test('D297 a status outside BB 0.49.0\'s closed list is RED, never settled',async()=>{
 assert.equal(startupLoadCategory([other,row('connect',true,'held')]),'forbidden-unknown-status');
 assert.equal(startupLoadCategory([other,row('connect',false,'')]),'forbidden-unknown-status');
 // Such a status does not prove either that the load pass has started.
 assert.equal(startupLoadCategory([row('docs',true,'held')]),'load-pass-not-started');
 for(const status of ['running','error','incompatible','missing','disabled','degraded','needs-configuration'])
  assert.equal(startupLoadCategory([other,row('connect',true,status)]),'settled',status);
 let reads=0;
 await assert.rejects(waitStartupSettled({sleep:async()=>{},read:()=>{reads++;return [other,row('connect',true,'held')]}}),
  {category:'forbidden-unknown-status'});
 assert.equal(reads,1);
});
test('D297 a dead server ends the wait at once, but never overrules a settled read',async()=>{
 const starting=[other,row('connect',true,'starting')],done=[other,row('connect',true,'running')];
 let reads=0;
 await assert.rejects(waitStartupSettled({sleep:async()=>{},alive:()=>reads<2,read:()=>{reads++;return starting}}),
  {category:'server-exited'});
 assert.equal(reads,2);
 assert.equal((await waitStartupSettled({alive:()=>false,read:()=>done})).attempt,1);
});
// The real CLI against a stub bb.js: each read takes the next [exit code, stdout] reply.
function cli(replies,args){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'d291-cli-'));
 try{
  const bb=path.join(tmp,'bb.js');
  fs.writeFileSync(path.join(tmp,'replies.json'),JSON.stringify(replies));
  fs.writeFileSync(bb,`const fs=require('node:fs'),f=__dirname+'/replies.json',all=JSON.parse(fs.readFileSync(f,'utf8'));
if(process.argv.slice(2).join(' ')!=='plugin list --json')process.exit(9);
const [code,text]=all.length>1?all.shift():all[0];fs.writeFileSync(f,JSON.stringify(all));
process.stderr.write('PRIVATE-DETAIL');process.stdout.write(text);process.exitCode=code;`);
  const out=spawnSync(process.execPath,[fileURLToPath(new URL('./d291-stock-startup-settled.mjs',import.meta.url)),...(args??[bb])],
   {encoding:'utf8',timeout:30000});
  assert.doesNotMatch(out.stderr,/PRIVATE-DETAIL/);
  return out;
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
const reply=(...plugins)=>JSON.stringify({plugins});
test('D297 CLI prints the settled list only after a read that BB itself reports as successful',()=>{
 const good=reply(other,row('connect',true,'running')),stale=reply(other,row('connect',false,'disabled'));
 const out=cli([[1,stale],[0,'not json'],[0,good]]);
 assert.equal(out.status,0,out.stderr);
 assert.deepEqual(JSON.parse(out.stdout),JSON.parse(good));
 assert.match(out.stderr,/^D291_STARTUP_SETTLED reads=3 last-wait-reason=json-or-cli-unavailable\r?\n$/);
});
test('D297 CLI refusal exits nonzero with one fixed line and no plugin list',()=>{
 const connect=row('connect',true,'running');
 for(const [name,out,reason] of [
  ['duplicate',cli([[0,reply(other,connect,connect)]]),'forbidden-duplicate'],
  ['unknown status',cli([[0,reply(other,row('connect',true,'held'))]]),'forbidden-unknown-status'],
  ['no argument',cli([[0,reply(other)]],[]),'usage']]){
  assert.equal(out.status,1,name);
  assert.equal(out.stdout,'',name);
  assert.equal(out.stderr.trim(),'D291_STARTUP_NOT_SETTLED reason='+reason,name);
 }
});
const source=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
const shellGates=['.github/workflows/d129-windows-installed-desktop-hello.yml','.github/workflows/e1-windows-one-command.yml',
 '.github/workflows/e1-macos-one-command.yml','.github/workflows/d091-macos-installed-profile-hello.yml',
 '.github/workflows/e1-linux-one-command.yml','.github/workflows/d091-linux-installed-profile-hello.yml',
 '.github/workflows/d059-live-ci.yml','.github/workflows/d126-windows-same-run-sec02.yml',
 '.github/workflows/e1-linux-published-npm-gui.yml','scripts/d151-ci-e1-one-entry-linux.sh'];
test('D291 every main or release gate and the user setup wait before their first disable',()=>{
 for(const f of [...shellGates,'scripts/d153-published-npm-sec02-native.mjs','scripts/d165-user-provision.mjs',
  'scripts/d159-installed-gui-published-native.mjs','scripts/d059-native-ci-probe.mjs']){
  const src=source(f);
  const wait=src.search(/node (\.\/)?scripts\/d291-stock-startup-settled\.mjs |await waitStartupSettled\(/);
  const disable=src.search(/plugin disable |"plugin", ?"disable"/);
  assert.ok(wait>0&&disable>wait,f);
 }
});
test('D297 no shell gate can ignore a failed wait',()=>{
 for(const f of shellGates){
  const lines=source(f).split(/\r?\n/).map(x=>x.trim());
  const calls=lines.flatMap((x,i)=>/node (\.\/)?scripts\/d291-stock-startup-settled\.mjs /.test(x)?[i]:[]);
  assert.equal(calls.length,1,f);
  const [at]=calls,call=lines[at];
  if(call.startsWith('$json = & node ')){
   assert.match(call,/^\$json = & node \.\/scripts\/d291-stock-startup-settled\.mjs \$bbCli$/,f);
   assert.equal(lines[at+1],"if ($LASTEXITCODE -ne 0) { throw 'D291 stock startup load not settled' }",f);
  }else{
   // One plain command: no "||", "&&", ";", pipe, "if" or "!" that would hide its status.
   assert.match(call,/^node scripts\/d291-stock-startup-settled\.mjs (stock-bb\/packages\/bb-app\/dist\/bb\.js|"\$RUNNER_TEMP\/d141-published-npm-runtime\/node_modules\/\.bin\/bb"|"\$pkg\/node_modules\/\.bin\/bb") >("\$RUNNER_TEMP\/[a-z0-9-]+\.json"|\/dev\/null)$/,f);
   // The step runs under -e; only the macOS cleanup function, at a deeper indent, uses "set +e".
   const raw=source(f).split(/\r?\n/),indent=raw[at].slice(0,raw[at].search(/\S/));
   // A shell script has no "run: |"; its sets count from the first line.
   // A bare "set -e" only restores errexit after a helper that turned it off.
   const sets=raw.slice(lines.lastIndexOf('run: |',at)+1,at).filter(x=>x.startsWith(indent+'set ')&&x!==indent+'set -e');
   assert.deepEqual(sets,[indent+'set -euo pipefail'],f);
  }
 }
});
test('D297 a change to the wait runs every workflow whose script imports it',()=>{
 // D-159 runs through D-162, and the published CLI gate through D-157; the D152 test checks both links.
 for(const f of ['d059-live-ci','d125-doctor-native','d161-linux-installed-gui-published',
  'd126-windows-same-run-sec02','e1-linux-published-npm-gui','d162-native-3os-same-run','d165-e1-one-command-3os','d157-e1-same-run-gate','d152-workflow-expression-guard']){
  const paths=source('.github/workflows/'+f+'.yml').split('\n  workflow_dispatch:')[0];
  for(const s of ['d291-stock-startup-settled.mjs','d163-strict-native-plugin-state.mjs'])
   assert.ok(paths.includes('scripts/'+s),f+' '+s);
 }
});
