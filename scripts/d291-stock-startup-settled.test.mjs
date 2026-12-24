import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
test('D291 every main or release gate waits before its first disable',()=>{
 for(const f of ['.github/workflows/d129-windows-installed-desktop-hello.yml','.github/workflows/e1-windows-one-command.yml',
  '.github/workflows/e1-macos-one-command.yml','.github/workflows/d091-macos-installed-profile-hello.yml',
  '.github/workflows/e1-linux-one-command.yml','.github/workflows/d091-linux-installed-profile-hello.yml',
  'scripts/d153-published-npm-sec02-native.mjs']){
  const src=fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
  const wait=src.search(/node (\.\/)?scripts\/d291-stock-startup-settled\.mjs |await waitStartupSettled\(/);
  const disable=src.search(/plugin disable |"plugin", "disable"/);
  assert.ok(wait>0&&disable>wait,f);
 }
});
