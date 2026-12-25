// D112: one list of plugins that Suliko keeps off, the copies of it, and the protection that
// Suliko's launcher starts beside BB. Stand-ins only: no real BB runs here; the real run is
// d112-bb-upgrade-measure.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {FORBIDDEN_IDS,unreviewedBuiltins} from "./d163-strict-native-plugin-state.mjs";
import {FILES,freshServer,keepOff,knownBuiltins,messages} from "./d112-keep-plugins-off.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(dir,".."),win=process.platform==="win32";
const read=f=>fs.readFileSync(path.join(repo,f),"utf8");
const sorted=x=>[...x].sort();
// Lists of quoted ids: three or more of ours in a row, in any order and with either quote.
const any=FORBIDDEN_IDS.join("|"),item="([\"'])(?:"+any+")\\1";
const lists=text=>[...text.matchAll(new RegExp("(?:([\"'])(?:"+any+")\\1[,\\s]*){3,}","g"))].map(m=>[...m[0].matchAll(new RegExp(item,"g"))].map(x=>x[0].slice(1,-1)));

test("every written-out copy of the list names the same plugins",()=>{
 const git=spawnSync("git",["ls-files","-z"],{cwd:repo,encoding:"utf8",maxBuffer:20e6});
 assert.equal(git.status,0,git.stderr);
 const found=new Map();
 for(const f of git.stdout.split("\0").filter(x=>/\.(ya?ml|sh|ps1|mjs|js|cjs|ts|tsx|py|json)$/.test(x)&&!/d112-plugin-policy\.test\.mjs$/.test(x))){
  if(!fs.existsSync(path.join(repo,f)))continue;
  const all=lists(read(f));
  if(all.length)found.set(f,all);
 }
 for(const [f,all] of found)for(const list of all)assert.deepEqual(sorted(list),sorted(FORBIDDEN_IDS),f);
 // The search itself works: the places that cannot import the list are among those found.
 for(const f of ["scripts/d163-strict-native-plugin-state.mjs","scripts/d246-stock-state-readiness.ps1","scripts/d151-ci-e1-one-entry-linux.sh",
  ".github/workflows/d059-live-ci.yml",".github/workflows/d126-windows-same-run-sec02.yml"])assert.ok(found.has(f),f);
 assert.deepEqual(lists("['bb--mcp', \"memory\",\n 'connect']"),[["bb--mcp","memory","connect"]]);
});
test("the scripts that check a BB take the list from its one source",()=>{
 for(const f of ["suliko-doctor.mjs","d198-doctor-live.mjs","d059-live-ci-readonly.mjs","d059-native-ci-probe.mjs","d153-published-npm-sec02-native.mjs",
  "d159-installed-gui-published-native.mjs","d165-user-provision.mjs","d291-stock-startup-settled.mjs","d112-keep-plugins-off.mjs"])
  assert.match(read("scripts/"+f),/import \{ ?[^}]*FORBIDDEN_IDS[^}]*\} from ["']\.\/d163-strict-native-plugin-state\.mjs["'];/,f);
 assert.match(read("scripts/verify-hardened.sh"),/import \{FORBIDDEN_IDS\} from "\.\/scripts\/d163-strict-native-plugin-state\.mjs";/);
});
test("fixtures, the user guide and the record of the newest tested BB agree with the list",()=>{
 const ids=f=>JSON.parse(read("tests/fixtures/hardened/"+f)).plugins.map(p=>p.id);
 assert.deepEqual(sorted(ids("disabled.json")),sorted(FORBIDDEN_IDS));
 for(const id of FORBIDDEN_IDS)assert.ok(read("config/hardened/README.md").includes("`"+id+"`"),id);
 const {builtins}=JSON.parse(read("config/bb-compat/recorded-newer-bb.json"));
 for(const id of FORBIDDEN_IDS)assert.ok([undefined,"off"].includes(builtins[id]),id);
 for(const id of ["bb--harness","bb--mcp-gateway","bb--skills","bulk-reply"])assert.equal(builtins[id],"off",id);
});

const builtin=(id,on=true,status=on?"running":"disabled")=>({id,provenance:"builtin",enabled:on,status});
const fakeBb=(rows,{ignore=[],stale=0}={})=>{
 const calls=[],saved=[];let left=stale;
 return {calls,saved,rows,
  read:()=>structuredClone(rows),save:s=>saved.push(structuredClone(s)),pause:async()=>{},wait:async({read})=>({plugins:await read()}),
  disable:id=>{
   calls.push(id);
   const row=rows.find(p=>p.id===id);
   if(!row||ignore.includes(id))throw Error("unknown plugin");
   row.enabled=false;row.status=left-->0?"running":"disabled";
  }};
};
const old=()=>["bb--mcp","account-pool","connect"].map(id=>builtin(id,false));
const state=()=>({known:knownBuiltins(repo),handled:["bb--mcp","account-pool","connect"]});

test("on BB 0.49.0 the new plugins are absent: nothing is done and nothing is said",async()=>{
 const bb=fakeBb([...old(),builtin("navigation")]),r=await keepOff({...bb,state:state()});
 assert.deepEqual(bb.calls,[]);assert.deepEqual(bb.saved,[]);assert.deepEqual(messages(r),[]);
});
test("after a self-update every new plugin of the list is turned off once",async()=>{
 const fresh=["bb--harness","bb--mcp-gateway","bb--skills","bulk-reply"],bb=fakeBb([...old(),...fresh.map(id=>builtin(id)),builtin("navigation")]),s=state();
 const r=await keepOff({...bb,state:s});
 assert.deepEqual(r,{turnedOff:fresh,failed:[],unreviewed:[]});assert.deepEqual(bb.calls,fresh);
 assert.ok(bb.rows.filter(p=>fresh.includes(p.id)).every(p=>!p.enabled&&p.status==="disabled"));
 assert.ok(bb.rows.find(p=>p.id==="navigation").enabled,"a reviewed plugin outside the list stays on");
 assert.deepEqual(bb.saved.at(-1).handled,[...state().handled,...fresh]);
 assert.equal(messages(r).length,2);assert.match(messages(r)[0],/bb--skills/);assert.match(messages(r)[1],/გამორთო/);
 // The user turns one on again: that is the user's choice, and it stays.
 Object.assign(bb.rows.find(p=>p.id==="bb--skills"),builtin("bb--skills"));bb.calls.length=0;
 assert.deepEqual(messages(await keepOff({...bb,state:s})),[]);
 assert.deepEqual(bb.calls,[]);assert.ok(bb.rows.find(p=>p.id==="bb--skills").enabled);
});
test("a plugin that the user installed is not touched; one that is off already is stored silently",async()=>{
 const own={...builtin("bb--tailscale"),provenance:"catalog"},bb=fakeBb([...old(),own,builtin("bb--skills",false)]);
 const r=await keepOff({...bb,state:state()});
 assert.deepEqual(bb.calls,["bb--skills"]);assert.ok(bb.rows.find(p=>p.id==="bb--tailscale").enabled);assert.deepEqual(messages(r),[]);
});
test("off counts only when BB says so, and a failure is said and tried again at the next start",async()=>{
 const late=fakeBb([...old(),builtin("bb--skills")],{stale:1});
 assert.deepEqual((await keepOff({...late,state:state()})).turnedOff,["bb--skills"]);assert.equal(late.calls.length,2);
 const s=state(),stuck=fakeBb([...old(),builtin("bb--harness"),builtin("bulk-reply")],{ignore:["bb--harness"]}),r=await keepOff({...stuck,state:s});
 assert.deepEqual([r.failed,r.turnedOff],[["bb--harness"],["bulk-reply"]]);
 assert.ok(!s.handled.includes("bb--harness"));assert.match(messages(r).join(),/could not check or turn off new BB plugins: bb--harness/);
});
test("a new built-in plugin that nobody reviewed is named, not changed",async()=>{
 const bb=fakeBb([...old(),builtin("shiny"),builtin("quiet",false),{...builtin("mine"),provenance:"direct"},builtin("BAD\u001b[1m")]);
 const r=await keepOff({...bb,state:state()});
 assert.deepEqual(r.unreviewed,["(unnamed)","shiny"]);assert.deepEqual(bb.calls,[]);
 assert.match(messages(r)[0],/not reviewed.*shiny/);
 assert.deepEqual(unreviewedBuiltins(knownBuiltins(repo).map(id=>builtin(id)),knownBuiltins(repo)),[]);
});
test("only a loopback BB that started just now is used",()=>{
 const good={serverUrl:"http://127.0.0.1:38886",startedAt:"2026-01-01T00:00:10Z",pid:7},since=Date.parse("2026-01-01T00:00:05Z");
 assert.equal(freshServer(good,since),"http://127.0.0.1:38886");
 for(const bad of [{startedAt:"2026-01-01T00:00:01Z"},{startedAt:"x"},{serverUrl:"http://192.168.1.2:1"},{serverUrl:"x"},{pid:0},{pid:undefined}])
  assert.equal(freshServer({...good,...bad},since),null,JSON.stringify(bad));
 assert.equal(freshServer(null,since),null);
});
// The copied files as setup leaves them, started as the launcher starts them, with a stand-in BB.
function installed(tmp){
 const cli=path.join(tmp,"cli"),keep=path.join(cli,"suliko-protection"),pkg=path.join(cli,"node_modules","bb-app"),data=path.join(tmp,"data");
 for(const d of [keep,pkg,data])fs.mkdirSync(d,{recursive:true});
 for(const f of FILES)fs.copyFileSync(path.join(dir,f),path.join(keep,f));
 fs.writeFileSync(path.join(keep,"node-path"),process.execPath);
 fs.writeFileSync(path.join(keep,"state.json"),JSON.stringify(state()));
 fs.writeFileSync(path.join(pkg,"package.json"),JSON.stringify({name:"bb-app",bin:{bb:"bb.cjs"}}));
 fs.writeFileSync(path.join(data,"rows.json"),JSON.stringify([...old(),builtin("bb--skills"),builtin("navigation")]));
 fs.writeFileSync(path.join(pkg,"bb.cjs"),`const fs=require("node:fs"),f=require("node:path").join(process.env.BB_DATA_DIR,"rows.json"),[,,,what,id]=process.argv;
if(process.env.BB_SERVER_URL!=="http://127.0.0.1:1")process.exit(1);
const plugins=JSON.parse(fs.readFileSync(f,"utf8"));
if(what==="list")console.log(JSON.stringify({plugins}));
else{const p=plugins.find(x=>x.id===id);p.enabled=false;p.status="disabled";fs.writeFileSync(f,JSON.stringify(plugins))}`);
 return {keep,data,skills:()=>JSON.parse(fs.readFileSync(path.join(data,"rows.json"),"utf8")).find(p=>p.id==="bb--skills").enabled};
}
const temp=use=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d112-უსახლო o'x-"));
 try{return use(tmp)}finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5})}
};
const record=data=>fs.writeFileSync(path.join(data,"bb-app-runtime.json"),JSON.stringify({serverUrl:"http://127.0.0.1:1",startedAt:new Date().toISOString(),pid:process.pid}));
test("the installed copy works alone, without the repository",()=>temp(tmp=>{
 const f=installed(tmp);record(f.data);
 const r=spawnSync(process.execPath,[path.join(f.keep,FILES[0])],{encoding:"utf8",timeout:60000,env:{...process.env,BB_DATA_DIR:f.data}});
 assert.equal(r.status,0,r.stderr);assert.match(r.stderr,/turned off new BB plugins: bb--skills\./);assert.equal(f.skills(),false);
 assert.ok(JSON.parse(fs.readFileSync(path.join(f.keep,"state.json"),"utf8")).handled.includes("bb--skills"));
}));
test("Suliko's launcher starts the protection and BB; without Node it says so and still starts BB",()=>temp(tmp=>{
 const src=read("scripts/d165-user-provision.mjs"),from=src.indexOf("function launcherText("),to=src.indexOf("function userSetTelemetry(");
 assert.ok(from>=0&&to>from);
 const f=installed(tmp),gui=path.join(tmp,win?"bb.cmd":"bb"),launch=path.join(tmp,win?"launch.ps1":"launch.sh"),done=path.join(tmp,"done");
 fs.writeFileSync(gui,win?"@echo BB_STARTED\r\n":"#!/bin/sh\necho BB_STARTED\n",{mode:0o700});
 fs.writeFileSync(path.join(f.keep,FILES[0]),`import fs from "node:fs";fs.writeFileSync(${JSON.stringify(done)},process.env.BB_DATA_DIR)`);
 fs.writeFileSync(launch,new Function("win","gui","data","protection",src.slice(from,to)+"return launcherText();")(win,gui,f.data,f.keep));
 const run=()=>{const r=spawnSync(win?"pwsh":"bash",win?["-NoProfile","-File",launch]:[launch],{encoding:"utf8",timeout:60000});assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/BB_STARTED/);return r.stdout+r.stderr};
 assert.doesNotMatch(run(),/Node\.js/);
 for(let i=0;i<100&&!fs.existsSync(done);i++)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,100);
 assert.equal(fs.readFileSync(done,"utf8"),f.data);
 fs.writeFileSync(path.join(f.keep,"node-path"),path.join(tmp,"gone"));
 assert.match(run(),/its Node\.js was not found/);
}));
