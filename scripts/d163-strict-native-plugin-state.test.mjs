// D163: public pure negative SEC02 contract tests; no installed runtime.
import {test} from "node:test";
import assert from "node:assert/strict";
import {FORBIDDEN_IDS,inspectStrictNativePluginState as inspect,waitForStrictState} from "./d163-strict-native-plugin-state.mjs";
const hello={id:"suliko-hello",enabled:true,status:"running"};
const disabled=id=>({id,enabled:false,status:"disabled"});
const checkError=(rows,category)=>assert.throws(()=>inspect(rows),error=>error?.category===category);
test("exact reviewed forbidden IDs are immutable",()=>{
 assert.deepEqual([...FORBIDDEN_IDS],["bb--mcp","account-pool","connect","bb--connect-next","memory",
  "bb--harness","bb--mcp-gateway","bb--skills","bulk-reply","bb--tailscale"]);
 assert.equal(Object.isFrozen(FORBIDDEN_IDS),true);
});
test("allow only own enabled Hello and absent or BOTH-fields disabled stock",()=>{
 for(const rows of [[hello],[...FORBIDDEN_IDS.map(disabled),hello],[{id:"unrelated",enabled:true},hello]]){
  const result=inspect(rows);
  assert.equal(result.safe,true);
  assert.deepEqual(result.forbiddenOffenders,[]);
  assert.equal(result.helloActive,true);
 }
});
test("fail-closed if own Hello missing, disabled, duplicated or unrecognized",()=>{
 assert.equal(inspect([]).lastCategory,"own-hello-missing");
 assert.equal(inspect([]).safe,false);
 for(const name of ["suliko-hello","bb-plugin-suliko-hello"]){
  for(const enabled of [false,null,undefined,0]){
   const state=inspect([{id:name,enabled}]);
   assert.equal(state.safe,false);
   assert.equal(state.lastCategory,"own-hello-not-enabled");
  }
 }
 // D112: BB keeps a refused plugin enabled=true; status "incompatible" was measured with 0.52.0.
 for(const status of ["incompatible","starting","error","degraded","disabled","needs-configuration","missing",undefined]){
  const state=inspect([{id:"suliko-hello",enabled:true,status}]);
  assert.equal(state.safe,false);assert.equal(state.helloActive,false);
  assert.equal(state.lastCategory,"own-hello-not-running");
 }
 checkError([hello,{id:"bb-plugin-suliko-hello",enabled:true}],"duplicate-own-plugin");
 checkError([hello,hello],"duplicate-own-plugin");
});
test("all forbidden plugin IDs reject enabled, stale, missing or malformed live flags",()=>{
 for(const id of FORBIDDEN_IDS){
  for(const row of [
   {id,enabled:true,status:"running"},
   {id,enabled:false,status:"running"},
   {id,enabled:false,status:"needs-configuration"},
   {id,enabled:false,status:"error"},
   {id,enabled:false},
   {id,status:"disabled"},
   {id,enabled:null,status:"disabled"},
   {id,enabled:true,status:"disabled"}
  ]){
   const state=inspect([row,hello]);
   assert.equal(state.safe,false);
   assert.deepEqual(state.forbiddenOffenders.map(x=>x.id),[id]);
   assert.match(state.lastCategory,new RegExp("^forbidden-"+id+"-enabled-(true|false|other)-status-(running|needs-configuration|error|disabled|other)$"));
  }
  checkError([disabled(id),disabled(id),hello],"duplicate-stock-plugin");
 }
});
test("only fixed categories are returned, private strings never echoed",()=>{
 const secret="private-token-user-home-do-not-emit";
 const state=inspect([{id:"bb--mcp",enabled:false,status:secret,details:secret},hello]);
 assert.equal(state.safe,false);
 assert.equal(state.lastCategory,"forbidden-bb--mcp-enabled-false-status-other");
 assert.equal(JSON.stringify(state).includes(secret),false);
});
test("a stock forbidden state is not overridden by healthy own Hello",()=>{
 const state=inspect([{id:"connect",enabled:false,status:"running"},hello]);
 assert.equal(state.helloActive,true);
 assert.equal(state.safe,false);
 assert.equal(state.forbiddenOffenders.length,1);
});
test("explicitly reject nonarray JSON and malformed inputs",()=>{
 for(const input of [null,{},false,"secret",0])checkError(input,"invalid-live-plugins");
});
// One list per read; a read more than expected fails the test.
const waits=async(lists,tries=40)=>{
 let reads=0,sleeps=0;
 const state=await waitForStrictState({tries,sleep:async()=>{sleeps++},read:async()=>{assert.ok(reads<lists.length,"one read too many");return lists[reads++]}});
 return {state,reads,sleeps};
};
const loading={id:"suliko-hello",enabled:true,status:"starting"};
test("after a restart the wait lasts until Hello runs",async()=>{
 const r=await waits([[disabled("connect"),loading],[disabled("connect"),loading],[disabled("connect"),hello]]);
 assert.deepEqual([r.state.safe,r.reads,r.sleeps],[true,3,2]);
 assert.deepEqual((({state,reads})=>[state.safe,reads])(await waits([[hello]])),[true,1]);
});
test("only a loading Hello is waited out; unsafe states end the wait at once",async()=>{
 const on={id:"connect",enabled:true,status:"running"};
 for(const list of [[on,hello],[on,loading],[{id:"connect",enabled:false,status:"running"},loading],[],[{...hello,enabled:false}]]){
  const r=await waits([list]);
  assert.deepEqual([r.state.safe,r.reads],[false,1]);
 }
 // A forbidden plugin that comes up while Hello is still loading is not missed.
 const late=await waits([[disabled("connect"),loading],[on,loading]]);
 assert.deepEqual([late.state.safe,late.reads],[false,2]);
});
test("a Hello that never runs stays unsafe after the last try",async()=>{
 const r=await waits([[loading],[loading],[loading]],3);
 assert.deepEqual([r.state.safe,r.state.lastCategory,r.reads],[false,"own-hello-not-running",3]);
});
