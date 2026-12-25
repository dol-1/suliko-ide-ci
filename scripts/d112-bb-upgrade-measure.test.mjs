// D112: the verdict of the BB upgrade gate, without BB. The real run is the gate itself.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import {assertIsolated,exitOf,helloProblem,isLoopback,judge,openSink,resultOf,rpcProblem,template,versionsToMeasure} from "./d112-bb-upgrade-measure.mjs";
const at=f=>new URL("../"+f,import.meta.url);
const record=JSON.parse(fs.readFileSync(at("config/bb-compat/recorded-newer-bb.json"),"utf8"));
const newest=record.tested.at(-1);
const row=(id,state,provenance="builtin")=>({id,provenance,enabled:state!=="off",status:state==="off"?"disabled":state});
const known=()=>[...Object.entries(record.builtins).map(([id,s])=>row(id,s)),row("suliko-hello","running","direct")];
const change=(id,state)=>[...known().filter(p=>p.id!==id),...(state?[row(id,state,id==="suliko-hello"?"direct":"builtin")]:[])];
const result=(version,plugins)=>{const v=judge(record,version,plugins);return [resultOf(v),[...v.unsafe,...v.review].join("|"),v]};
test("D112 the recorded release is green, and says what is known and what is not decided",()=>{
 const [r,problems,v]=result(newest,known());
 assert.equal(r,"SAFE_AND_RECORDED");assert.equal(problems,"");
 assert.deepEqual(v.notes,[]);assert.deepEqual(v.open,record.open);
});
test("D112 a newer release needs review when Hello is refused or a new plugin is on",()=>{
 let [r,problems]=result("9.9.9",change("suliko-hello","incompatible"));
 assert.equal(r,"NEW_BB_NEEDS_REVIEW");assert.match(problems,/Hello does not run on BB 9\.9\.9 \(status: incompatible\)/);
 const running=known();
 assert.equal(result("9.9.9",running)[0],"SAFE_AND_RECORDED");
 [r,problems]=result("9.9.9",[...running,row("shiny","running")]);
 assert.equal(r,"NEW_BB_NEEDS_REVIEW");assert.match(problems,/new built-in plugin that is on by default: shiny/);
 // On by default but not running yet is still on.
 assert.equal(result("9.9.9",[...running,row("shiny","needs-configuration")])[0],"NEW_BB_NEEDS_REVIEW");
 assert.equal(result("9.9.9",[...running,row("shiny","off")])[0],"SAFE_AND_RECORDED");
 [r,problems]=result("9.9.9",running.map(p=>p.id==="workflows"?row("workflows","running"):p));
 assert.equal(r,"NEW_BB_NEEDS_REVIEW");assert.match(problems,/was off is now on: workflows/);
});
test("D113 Hello must run on every recorded release; nothing in the record can excuse it",()=>{
 for(const version of record.tested)for(const state of [null,"error","incompatible","needs-configuration","off"]){
  const [r,problems]=result(version,change("suliko-hello",state));
  assert.equal(r,"NEW_BB_NEEDS_REVIEW",version+" "+state);assert.match(problems,/Suliko Hello does not run on BB /);
 }
 assert.equal(record.hello,undefined);
 const excused=judge({...record,hello:"incompatible"},newest,change("suliko-hello","incompatible"));
 assert.equal(resultOf(excused),"NEW_BB_NEEDS_REVIEW");
});
test("D113 running means this commit's Hello, its panel, its service and its answers",()=>{
 const good={enabled:true,status:"running",source:"path:/x/hello",app:{bundle:{compatible:true}},services:[{name:"bb-version-guard",state:"running"}]};
 assert.equal(helloProblem([{id:"suliko-hello",...good}],"/x/hello"),null);
 for(const [bad,why] of [[{status:"needs-configuration"},/status/],[{enabled:false},/status/],[{source:"path:/x/rc1"},/another copy/],
  [{app:{bundle:null}},/panel/],[{app:{bundle:{compatible:false}}},/panel/],[{app:undefined},/panel/],
  [{services:[]},/service/],[{services:[{name:"bb-version-guard",state:"stopped"}]},/service/]])
  assert.match(helloProblem([{id:"suliko-hello",...good,...bad}],"/x/hello"),why,JSON.stringify(bad));
 assert.match(helloProblem([],"/x/hello"),/status/);
 const yes={supported:true,currentVersion:"0.52.0"},ok={ok:true,ts:"2026-12-24T00:00:00.000Z"};
 assert.equal(rpcProblem(yes,ok,"0.52.0"),null);
 for(const [c,p] of [[{...yes,supported:false},ok],[{...yes,currentVersion:"0.49.0"},ok],[null,ok],[yes,{ok:false}],[yes,null]])
  assert.match(rpcProblem(c,p,"0.52.0"),/answer/);
});
test("D113 one bad release decides the exit code, in any order",()=>{
 for(const [codes,want] of [[[0],0],[[0,0],0],[[0,3],3],[[3,0],3],[[0,1],1],[[1,0],1],[[1,3],1],[[3,1],1]])assert.equal(exitOf(codes),want,codes.join());
 assert.match(fs.readFileSync(at("scripts/d112-bb-upgrade-measure.mjs"),"utf8"),/\n if\(!codes\.length\)fail\("no-newer-version-recorded"\);\n return exitOf\(codes\);\n/);
});
test("D113 Hello is checked on the pinned and on the newer BB, and every problem reaches the verdict",()=>{
 const src=fs.readFileSync(at("scripts/d112-bb-upgrade-measure.mjs"),"utf8");
 for(const line of ['  const helloProblems=await withServer({pkg:pinned,data,home,sink},async({list,bb,alive})=>{',
  '   if(bb(["plugin","install",hello,"--yes"]).status!==0)fail("hello-install-on-the-pinned-bb");\n   const problems=await checkHello({list,bb},record.tested[0],hello,work);',
  '   const on=inspectStrictNativePluginState(list()).forbiddenOffenders;\n',
  '  const before=sink.count();\n  const helloProblems=',
  '   if(seen.seen.hello==="running")helloProblems.push(...await checkHello({list,bb},version,hello,work));\n   seen.review.push(...helloProblems);\n'])
  assert.equal(src.split(line).length,2,line);
});
test("D113 a recorded run measures every tested release after the pinned one",()=>{
 assert.deepEqual(versionsToMeasure({tested:["0.49.0","0.52.0","0.53.0"]},"recorded"),["0.52.0","0.53.0"]);
 assert.deepEqual(versionsToMeasure(record,"recorded"),["0.52.0"]);
 assert.deepEqual(versionsToMeasure(record,"9.9.9"),["9.9.9"]);
 // The record describes the built-in plugins of the newest release only.
 const later={...record,tested:[...record.tested,"9.9.9"]},plugins=[...known(),row("only-then","running")];
 assert.equal(resultOf(judge(later,"0.52.0",plugins)),"SAFE_AND_RECORDED");
 assert.equal(resultOf(judge(later,"9.9.9",plugins)),"NEW_BB_NEEDS_REVIEW");
 assert.equal(resultOf(judge(later,"0.52.0",[...known(),row("memory","running")])),"UNSAFE_OR_NOT_MEASURED");
});
test("D112 a forbidden plugin that is on is unsafe, also in the recorded release",()=>{
 assert.equal(record.builtins["account-pool"],"off");
 const [r,problems]=result(newest,change("account-pool","running"));
 assert.equal(r,"UNSAFE_OR_NOT_MEASURED");assert.match(problems,/forbidden plugin is not off: account-pool/);
 assert.equal(result(newest,[...known(),row("memory","running")])[0],"UNSAFE_OR_NOT_MEASURED");
 assert.equal(result(newest,known().filter(p=>p.provenance!=="builtin"))[0],"UNSAFE_OR_NOT_MEASURED");
});
test("D112 a plugin that Suliko turns off once must be off in this gate, also in an older recorded release",()=>{
 const older={...record,tested:[...record.tested,"9.9.9"]};
 for(const id of ["bb--mcp-gateway","bb--skills"])for(const v of [judge(record,newest,change(id,"running")),judge(older,newest,change(id,"running"))]){
  assert.equal(resultOf(v),"UNSAFE_OR_NOT_MEASURED",id);assert.match(v.unsafe.join(),new RegExp("turns off once is on: "+id));
 }
 for(const id of ["bb--harness","bulk-reply"])assert.equal(record.builtins[id],"running",id);
});
test("D112 the state to record keeps every open question and adds the new ones",()=>{
 const v=judge(record,"9.9.9",[...known(),row("shiny","running")]),t=template(record,"9.9.9",v);
 assert.deepEqual(v.open,record.open,"still said for a later release");
 assert.deepEqual(t.tested,[...record.tested,"9.9.9"]);assert.deepEqual(Object.keys(t),Object.keys(record));
 assert.deepEqual(template(record,newest,v).tested,record.tested);
 assert.deepEqual(t.open.slice(0,record.open.length),record.open);
 assert.equal(t.open.length,record.open.length+1);assert.match(t.open.at(-1),/shiny.* since 9\.9\.9$/);
 // Once recorded, the same release is green and says the question again.
 const next=judge(t,"9.9.9",[...known(),row("shiny","running")]);
 assert.equal(resultOf(next),"SAFE_AND_RECORDED");assert.deepEqual(next.open,t.open);
});
test("D112 a process with a network is refused before BB starts",async()=>{
 await assert.rejects(assertIsolated({lo:[{internal:true}],eth0:[{internal:false}]}),{reason:"network-not-isolated"});
 const src=fs.readFileSync(at("scripts/d112-bb-upgrade-measure.mjs"),"utf8");
 assert.match(src,/async function observe\([^\n]*\{\n await assertIsolated\(\);\n await assertWildcardListed\(\);\n const sink=/);
 assert.equal(src.split("withServer({").length,5,"BB is started only in observe");
});
test("D112 only loopback addresses count as loopback",()=>{
 for(const a of ["127.0.0.1:1","[::1]:80","[::ffff:127.0.0.1]:80"])assert.ok(isLoopback(a),a);
 for(const a of ["0.0.0.0:80","*:80","[::]:80","192.168.1.4:80","[fe80::1]%eth0:80",""])assert.ok(!isLoopback(a),a);
});
test("D112 the sink sees both telemetry ways and lets nothing through",async()=>{
 const sink=await openSink();
 try{
  assert.equal((await fetch(sink.url+"/api/other")).status,403);
  assert.equal(sink.count(),0);
  assert.equal((await fetch(sink.url+"/telemetry",{method:"POST",body:"{}"})).status,200);
  assert.equal(sink.count(),1);
  const reply=await new Promise(ok=>{const s=net.connect(21214,"127.0.0.1",()=>s.write("CONNECT us.i.posthog.com:443 HTTP/1.1\r\n\r\n"));s.once("data",d=>ok(String(d)))});
  assert.match(reply,/^HTTP\/1\.1 403/);assert.equal(sink.count(),2);
 }finally{await sink.close()}
});
test("D112 a change is measured with the recorded release, only the schedule and a person look for a newer one",()=>{
 const caller=fs.readFileSync(at(".github/workflows/d111-linux-selfupdate-measure.yml"),"utf8");
 assert.match(caller,/github\.event_name == 'workflow_dispatch'\n    uses: \.\/\.github\/workflows\/d112-bb-upgrade-measure\.yml/);
 const yml=fs.readFileSync(at(".github/workflows/d112-bb-upgrade-measure.yml"),"utf8");
 assert.match(yml,/\n  workflow_call:/);assert.match(yml,/\n  schedule:\n    - cron: /);assert.match(yml,/\n  workflow_dispatch:\n    inputs:\n      version:/);
 assert.ok(yml.includes("push) wanted=recorded ;;"));assert.ok(yml.includes("schedule) wanted=latest ;;"));
 assert.doesNotMatch(yml,/continue-on-error/);
 // D113: the package under test is this commit's Hello, and a change to it starts the gate.
 assert.ok(yml.includes('node scripts/d166-package-candidate.mjs "$GITHUB_WORKSPACE" "$RUNNER_TEMP/d113-stage" --head'));
 assert.ok(yml.includes('export D112_HELLO="$RUNNER_TEMP/d113-stage/suliko-hello"'));
 assert.ok(yml.includes("- 'plugins/suliko-hello/**'"));
 assert.match(yml,/^  group: .*github\.event_name/m);
});
