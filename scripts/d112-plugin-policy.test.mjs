// D112: the plugins that Suliko keeps off, the copies of that list, the two that it turns off once by
// the owner's decision, and the protection that Suliko's launcher starts beside BB for them.
// Stand-ins only: no real BB runs here; the real run is d112-bb-upgrade-measure.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import http from "node:http";
import path from "node:path";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {FORBIDDEN_IDS,OFF_ONCE_IDS,inspectStrictNativePluginState,unreviewedBuiltins} from "./d163-strict-native-plugin-state.mjs";
import {reviewedBuiltins} from "./d113-tested-bb.mjs";
import {startupLoadCategory} from "./d291-stock-startup-settled.mjs";
import {freshServer,keepOff,messages} from "./d112-keep-plugins-off.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(dir,".."),win=process.platform==="win32";
const read=f=>fs.readFileSync(path.join(repo,f),"utf8");
const sorted=x=>[...x].sort();
// Lists of quoted ids: three or more of ours in a row, in any order and with either quote.
const all=[...FORBIDDEN_IDS,...OFF_ONCE_IDS,"bb--harness","bulk-reply","bb--tailscale"].join("|"),item="([\"'])(?:"+all+")\\1";
const lists=text=>[...text.matchAll(new RegExp("(?:([\"'])(?:"+all+")\\1[,\\s]*){3,}","g"))].map(m=>[...m[0].matchAll(new RegExp(item,"g"))].map(x=>x[0].slice(1,-1)));

test("every written-out copy of the forbidden list names the same plugins, and none of the others",()=>{
 const git=spawnSync("git",["ls-files","-z"],{cwd:repo,encoding:"utf8",maxBuffer:20e6});
 assert.equal(git.status,0,git.stderr);
 const found=new Map();
 for(const f of git.stdout.split("\0").filter(x=>/\.(ya?ml|sh|ps1|mjs|js|cjs|ts|tsx|py|json)$/.test(x)&&!/d112-plugin-policy\.test\.mjs$/.test(x))){
  if(!fs.existsSync(path.join(repo,f)))continue;
  const copies=lists(read(f)).filter(list=>list.some(id=>FORBIDDEN_IDS.includes(id)));
  if(copies.length)found.set(f,copies);
 }
 for(const [f,copies] of found)for(const list of copies)assert.deepEqual(sorted(list),sorted(FORBIDDEN_IDS),f);
 // The search itself works: the places that cannot import the list are among those found.
 for(const f of ["scripts/d163-strict-native-plugin-state.mjs","scripts/d246-stock-state-readiness.ps1","scripts/d151-ci-e1-one-entry-linux.sh",
  ".github/workflows/d059-live-ci.yml",".github/workflows/d126-windows-same-run-sec02.yml"])assert.ok(found.has(f),f);
 assert.deepEqual(lists("['bb--mcp', \"memory\",\n 'bb--skills']"),[["bb--mcp","memory","bb--skills"]]);
});
test("the owner's decision of 2026-12-25 is what the lists, the record and the documents say",()=>{
 assert.deepEqual([...OFF_ONCE_IDS],["bb--mcp-gateway","bb--skills"]);assert.ok(Object.isFrozen(OFF_ONCE_IDS));
 const {builtins,open,decided}=JSON.parse(read("config/bb-compat/recorded-newer-bb.json"));
 for(const id of FORBIDDEN_IDS)assert.ok([undefined,"off"].includes(builtins[id]),id);
 assert.deepEqual(["bb--mcp-gateway","bb--skills","bb--harness","bulk-reply","bb--tailscale"].map(id=>builtins[id]),["off","off","running","running",undefined]);
 assert.deepEqual(open,[]);assert.match(decided[0],/^2026-12-25, the owner: .*turns off bb--mcp-gateway and bb--skills, once; bb--harness and bulk-reply stay as BB ships them;.*#112/);
 for(const id of [...FORBIDDEN_IDS,...OFF_ONCE_IDS,"bb--harness","bulk-reply","bb--tailscale"])assert.ok(read("config/hardened/README.md").includes("`"+id+"`"),id);
 const line=(f,start)=>read(f).split("\n").filter(x=>x.startsWith(start)).join("\n");
 for(const [f,start,said] of [["docs/release/RC2-DECISION.md","7. The SEC-02 allowlist",/on 2026-12-25: Suliko turns off `bb--mcp-gateway` and `bb--skills` once, `bb--harness` and `bulk-reply` stay on/],
  ["docs/release/RC2-DECISION.md","7. SEC-02-ის",/2026-12-25-ს მიიღეთ: Suliko `bb--mcp-gateway`-სა და `bb--skills`-ს ერთხელ გამორთავს, `bb--harness` და `bulk-reply` ჩართული რჩება/],
  ["docs/release/CHANGELOG.md","D112 plugins, English:",/decided on 2026-12-25 that Suliko turns off two of them, MCP connections and Skills, and leaves bb harness and Bulk reply/],
  ["docs/release/CHANGELOG.md","D112 პლაგინები, ქართული:",/2026-12-25-ს გადაწყვიტა, რომ Suliko ორს, MCP connections-სა და Skills-ს, გამორთავს, bb harness-სა და Bulk reply-ს კი ისე ტოვებს/]]){
  assert.match(line(f,start),said,f+" "+start);assert.doesNotMatch(line(f,start),/pending|not decided yet|ჯერ არ/,f+" "+start);
 }
});
test("no check fails because the user turned one of the two on again; one of the five still fails",()=>{
 const hello={id:"suliko-hello",enabled:true,status:"running"},on=id=>({id,provenance:"builtin",enabled:true,status:"running"});
 for(const id of [...OFF_ONCE_IDS,"bb--harness","bulk-reply","bb--tailscale"])assert.equal(inspectStrictNativePluginState([hello,on(id)]).safe,true,id);
 for(const id of FORBIDDEN_IDS)assert.equal(inspectStrictNativePluginState([hello,on(id)]).safe,false,id);
 // The wait before a plugin is turned off holds for them too: BB overwrites an earlier "off".
 for(const id of [...FORBIDDEN_IDS,...OFF_ONCE_IDS])assert.equal(startupLoadCategory([hello,{...on(id),status:"starting"}]),"forbidden-still-starting",id);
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
const known=reviewedBuiltins(),state=()=>({handled:[],announced:[]});

test("on BB 0.49.0 the new plugins are absent: nothing is done and nothing is said",async()=>{
 const bb=fakeBb([...old(),builtin("navigation")]),r=await keepOff({...bb,known,state:state()});
 assert.deepEqual(bb.calls,[]);assert.deepEqual(bb.saved,[]);assert.deepEqual(messages(r),[]);
});
test("after a self-update the two plugins are turned off once, and nothing else is touched",async()=>{
 const two=["bb--mcp-gateway","bb--skills"],rest=["bb--harness","bulk-reply","navigation"],bb=fakeBb([...old(),...two.map(id=>builtin(id)),...rest.map(id=>builtin(id))]),s=state();
 const r=await keepOff({...bb,known,state:s});
 assert.deepEqual(r,{turnedOff:two,failed:[],unreviewed:[]});assert.deepEqual(bb.calls,two);
 assert.ok(bb.rows.filter(p=>two.includes(p.id)).every(p=>!p.enabled&&p.status==="disabled"));
 assert.ok(bb.rows.filter(p=>rest.includes(p.id)).every(p=>p.enabled),"as BB ships them, and no warning");
 assert.deepEqual(bb.saved.at(-1).handled,two);
 assert.deepEqual(messages(r),["Suliko turned off new BB plugins: MCP connections (bb--mcp-gateway), Skills (bb--skills). You can turn them on again in BB's plugin settings, and they stay on.",
  "Suliko-მ გამორთო BB-ის ახალი პლაგინები: MCP connections (bb--mcp-gateway), Skills (bb--skills). მათი ისევ ჩართვა BB-ის პლაგინების პარამეტრებში შეგიძლიათ და ჩართული დარჩება."]);
 // The user turns one on again: that is the user's choice, and it stays.
 Object.assign(bb.rows.find(p=>p.id==="bb--skills"),builtin("bb--skills"));bb.calls.length=0;
 assert.deepEqual(messages(await keepOff({...bb,known,state:s})),[]);
 assert.deepEqual(bb.calls,[]);assert.ok(bb.rows.find(p=>p.id==="bb--skills").enabled);
});
test("a plugin that the user installed or a forbidden one that is on is not touched; one that is off already is stored silently",async()=>{
 const own={...builtin("bb--mcp-gateway"),provenance:"catalog"},tail={...builtin("bb--tailscale"),provenance:"catalog"},bb=fakeBb([...old().slice(1),builtin("bb--mcp"),own,tail,builtin("bb--skills",false)]);
 const r=await keepOff({...bb,known,state:state()});
 assert.deepEqual(bb.calls,["bb--skills"]);assert.ok(["bb--mcp","bb--mcp-gateway","bb--tailscale"].every(id=>bb.rows.find(p=>p.id===id).enabled));assert.deepEqual(messages(r),[]);
});
test("off counts only when BB says so, and a failure is said and tried again at the next start",async()=>{
 const late=fakeBb([...old(),builtin("bb--skills")],{stale:1});
 assert.deepEqual((await keepOff({...late,known,state:state()})).turnedOff,["bb--skills"]);assert.equal(late.calls.length,2);
 const s=state(),stuck=fakeBb([...old(),builtin("bb--mcp-gateway"),builtin("bb--skills")],{ignore:["bb--mcp-gateway"]}),r=await keepOff({...stuck,known,state:s});
 assert.deepEqual([r.failed,r.turnedOff],[["bb--mcp-gateway"],["bb--skills"]]);
 assert.ok(!s.handled.includes("bb--mcp-gateway"));assert.match(messages(r).join(),/could not check or turn off new BB plugins: MCP connections \(bb--mcp-gateway\)/);
});
test("a new built-in plugin that nobody reviewed is named, not changed",async()=>{
 const bb=fakeBb([...old(),builtin("shiny"),builtin("quiet",false),{...builtin("mine"),provenance:"direct"},builtin("BAD\u001b[1m")]);
 const r=await keepOff({...bb,known,state:state()});
 assert.deepEqual(r.unreviewed,["(unnamed)","shiny"]);assert.deepEqual(bb.calls,[]);
 assert.match(messages(r)[0],/not reviewed.*shiny/);
 assert.deepEqual(unreviewedBuiltins(known.map(id=>builtin(id)),known),[]);
});
test("a plugin that nobody reviewed is named once, not at every start",async()=>{
 const bb=fakeBb([...old(),builtin("shiny")]),s=state();
 assert.deepEqual((await keepOff({...bb,known,state:s})).unreviewed,["shiny"]);
 assert.deepEqual(bb.saved.at(-1)?.announced,["shiny"],"remembered for the next start");
 assert.deepEqual(messages(await keepOff({...bb,known,state:s})),[]);
 bb.rows.push(builtin("newer"),builtin("BAD\u001b[1m"));
 assert.deepEqual((await keepOff({...bb,known,state:s})).unreviewed,["(unnamed)","newer"]);
 assert.deepEqual(messages(await keepOff({...bb,known,state:s})),[]);
});
test("when BB quits, the protection stops quietly and leaves the rest to the next start",async()=>{
 for(const quitAt of [1,2]){
  const bb=fakeBb([...old(),builtin("bb--mcp-gateway"),builtin("bb--skills"),builtin("shiny")]),s=state(),turnOff=bb.disable;let on=true;
  bb.disable=id=>{if(bb.calls.length+1===quitAt){on=false;bb.calls.push(id);throw Error("ECONNREFUSED")}turnOff(id)};
  const r=await keepOff({...bb,alive:()=>on,known,state:s}),done=["bb--mcp-gateway"].slice(0,quitAt-1);
  assert.equal(bb.calls.length,quitAt,"no command after BB has quit");
  assert.deepEqual([r.turnedOff,r.failed,r.unreviewed],[done,[],[]]);
  assert.deepEqual(s.handled,done);assert.deepEqual(s.announced,[]);
  assert.doesNotMatch(messages(r).join(),/could not/);
 }
});
test("a state that cannot be saved does not keep the other plugins on, and is said",async()=>{
 const bb=fakeBb([...old(),builtin("bb--mcp-gateway"),builtin("bb--skills")]);
 const r=await keepOff({...bb,known,state:state(),save:()=>{throw Error("EBUSY")}});
 assert.deepEqual(r.turnedOff,["bb--mcp-gateway","bb--skills"]);assert.match(messages(r).join(),/could not save/);assert.match(messages(r).join(),/ვერ შეინახა/);
});
test("only a loopback BB that started just now is used",()=>{
 const good={serverUrl:"http://127.0.0.1:38886",startedAt:"2026-01-01T00:00:10Z",pid:7},since=Date.parse("2026-01-01T00:00:05Z");
 assert.equal(freshServer(good,since),"http://127.0.0.1:38886");
 for(const bad of [{startedAt:"2026-01-01T00:00:01Z"},{startedAt:"x"},{serverUrl:"http://192.168.1.2:1"},{serverUrl:"x"},{pid:0},{pid:undefined}])
  assert.equal(freshServer({...good,...bad},since),null,JSON.stringify(bad));
 assert.equal(freshServer(null,since),null);
});
// The copied files as setup leaves them, started as the launcher starts them. The stand-in BB command
// takes its server from the places and in the order of BB 0.49.0: config.json, env.json, environment.
const bbStub=`const fs=require("node:fs"),path=require("node:path"),args=process.argv.slice(3);
const json=n=>{try{return JSON.parse(fs.readFileSync(path.join(process.env.BB_DATA_DIR,n),"utf8"))}catch{return {}}};
const env={...process.env,...json("env.json").env};
if(env.BB_CLI){fs.appendFileSync(env.BB_CLI,"ran");process.exit(1)}
fetch((json("config.json").serverUrl??env.BB_SERVER_URL)+"/"+args.join("/")).then(async r=>{process.stdout.write(await r.text());process.exitCode=r.ok?0:1},()=>{process.exitCode=1});`;
// A stand-in BB server: it keeps its plugins and lists what it was asked.
async function standIn(rows=[...old(),builtin("bb--skills"),builtin("navigation")],answers=true){
 const asked=[],server=http.createServer((q,r)=>{
  asked.push(q.url);
  if(!answers)return;
  const [,verb,id]=q.url.split("/"),row=rows.find(p=>p.id===id);
  if(verb==="disable")Object.assign(row,{enabled:false,status:"disabled"});
  r.end(JSON.stringify({plugins:rows}));
 });
 await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
 return {asked,url:"http://127.0.0.1:"+server.address().port,on:id=>rows.find(p=>p.id===id).enabled,
  close:()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()})};
}
function installed(tmp){
 const cli=path.join(tmp,"cli"),keep=path.join(cli,"suliko-protection"),pkg=path.join(cli,"node_modules","bb-app"),data=path.join(tmp,"data"),scratch=path.join(tmp,"scratch");
 for(const d of [keep,pkg,data,scratch])fs.mkdirSync(d,{recursive:true});
 for(const f of [...["d112-keep-plugins-off.mjs","d163-strict-native-plugin-state.mjs","d291-stock-startup-settled.mjs"].map(x=>path.join(dir,x)),path.join(repo,"config","bb-compat","recorded-newer-bb.json")])
  fs.copyFileSync(f,path.join(keep,path.basename(f)));
 fs.writeFileSync(path.join(keep,"node-path"),process.execPath);
 fs.writeFileSync(path.join(pkg,"package.json"),JSON.stringify({name:"bb-app",bin:{bb:"bb.cjs"}}));
 fs.writeFileSync(path.join(pkg,"bb.cjs"),bbStub);
 return {keep,data,scratch,stateFile:path.join(keep,"state.json"),saved:()=>JSON.parse(fs.readFileSync(path.join(keep,"state.json"),"utf8")),
  record:(url,more={})=>fs.writeFileSync(path.join(data,"bb-app-runtime.json"),JSON.stringify({serverUrl:url,startedAt:new Date().toISOString(),pid:process.pid,...more})),
  limits(from,to){const f=path.join(keep,"d112-keep-plugins-off.mjs"),text=fs.readFileSync(f,"utf8");assert.ok(text.includes(from),from);fs.writeFileSync(f,text.replace(from,to))},
  run:(env={},args=[])=>new Promise((ok,no)=>{
   const child=spawn(process.execPath,[path.join(keep,"d112-keep-plugins-off.mjs"),keep,...args],{timeout:60000,stdio:["ignore","ignore","pipe"],
    env:{...process.env,BB_DATA_DIR:data,TMPDIR:scratch,TEMP:scratch,TMP:scratch,...env}});
   let said="";child.stderr.on("data",x=>{said+=x});child.once("error",no);
   child.once("close",status=>{try{assert.equal(status,0,said);assert.deepEqual(fs.readdirSync(scratch),[],"nothing left in the temporary folder");ok(said)}catch(err){no(err)}});
  })};
}
const temp=async use=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"d112-უსახლო o'x-"));
 try{return await use(tmp)}finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5})}
};
const withServers=async(count,use)=>{
 const all=await Promise.all(Array.from({length:count},()=>standIn()));
 try{return await use(...all)}finally{for(const x of all)await x.close()}
};
test("the installed copy works alone, without the repository",()=>temp(tmp=>withServers(1,async own=>{
 const f=installed(tmp);f.record(own.url);
 assert.match(await f.run(),/turned off new BB plugins: Skills \(bb--skills\)\./);assert.equal(own.on("bb--skills"),false);
 assert.ok(f.saved().handled.includes("bb--skills"));
 assert.equal(await f.run(),"","the next start has nothing to do");
})));
test("only Suliko's own BB is changed, wherever UserData or the environment point to another one",()=>temp(async tmp=>{
 const f=installed(tmp),cli=path.join(tmp,"other-cli");fs.writeFileSync(cli,"");
 const routes={
  "serverUrl in config.json":url=>[{"config.json":{serverUrl:url}},{}],
  "BB_SERVER_URL in env.json":url=>[{"env.json":{env:{BB_SERVER_URL:url}}},{}],
  "BB_CLI in env.json":()=>[{"env.json":{env:{BB_CLI:cli}}},{}],
  "the environment of another BB's terminal":url=>[{},{BB_SERVER_URL:url,BB_CLI:cli}]};
 for(const [name,route] of Object.entries(routes))await withServers(2,async(own,other)=>{
  const [files,env]=route(other.url);
  for(const x of ["config.json","env.json"])fs.rmSync(path.join(f.data,x),{force:true});
  for(const [x,doc] of Object.entries(files))fs.writeFileSync(path.join(f.data,x),JSON.stringify(doc));
  fs.writeFileSync(f.stateFile,JSON.stringify(state()));f.record(own.url);
  const said=await f.run(env);
  assert.deepEqual(other.asked,[],name+": the other BB was asked");assert.ok(other.on("bb--skills"),name);
  assert.equal(fs.readFileSync(cli,"utf8"),"",name+": the other BB's command ran");
  assert.equal(own.on("bb--skills"),false,name);assert.match(said,/turned off new BB plugins: Skills \(bb--skills\)\./,name);
  for(const [x,doc] of Object.entries(files))assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.data,x),"utf8")),doc,"UserData is only read");
 });
}));
test("a damaged or missing state file does not switch the protection off, and is repaired",()=>temp(async tmp=>{
 const f=installed(tmp);
 for(const text of ["","{\"handled\":[\"bb--mc","null","[]","{\"handled\":\"x\"}","{\"handled\":[1]}",null])await withServers(1,async own=>{
  if(text===null)fs.rmSync(f.stateFile);else fs.writeFileSync(f.stateFile,text);
  f.record(own.url);
  const said=await f.run();
  assert.equal(own.on("bb--skills"),false,String(text));assert.match(said,/turned off new BB plugins: Skills \(bb--skills\)\./);
  assert.doesNotMatch(said,/could not|not reviewed/,String(text));
  assert.ok(f.saved().handled.includes("bb--skills"));
 });
}));
test("a damaged list of reviewed plugins costs only its warning, and that is said",()=>temp(tmp=>withServers(1,async own=>{
 const f=installed(tmp);f.record(own.url);fs.writeFileSync(path.join(f.keep,"recorded-newer-bb.json"),"{\"builtins\":");
 const said=await f.run();
 assert.equal(own.on("bb--skills"),false);assert.match(said,/could not check/);assert.doesNotMatch(said,/not reviewed/);
})));
test("the state is replaced as a whole: a stop half way leaves the old one",()=>temp(tmp=>withServers(1,async own=>{
 const f=installed(tmp);fs.writeFileSync(f.stateFile,JSON.stringify(state()));const old=path.join(tmp,"old-state"),before=fs.readFileSync(f.stateFile,"utf8");f.record(own.url);
 fs.linkSync(f.stateFile,old);fs.writeFileSync(f.stateFile+".tmp","{\"hand");
 await f.run();
 assert.equal(fs.readFileSync(old,"utf8"),before,"written in place");assert.ok(f.saved().handled.includes("bb--skills"));
 assert.equal(fs.existsSync(f.stateFile+".tmp"),false);
})));
test("no new start of BB in time is said, not passed over in silence",()=>temp(tmp=>withServers(1,async own=>{
 const f=installed(tmp);f.limits("start:180000","start:1200");
 assert.match(await f.run(),/could not check or turn off new BB plugins/);
 f.record(own.url,{startedAt:"2026-01-01T00:00:00Z"});
 assert.match(await f.run(),/could not check or turn off new BB plugins/);assert.deepEqual(own.asked,[]);
 // It did start, and was closed again: nothing to say.
 f.record(own.url,{pid:spawnSync(process.execPath,["-e",""]).pid});await own.close();
 assert.equal(await f.run(),"");
})));
test("the protection ends at its time limit also when BB never answers",()=>temp(async tmp=>{
 const f=installed(tmp),own=await standIn(undefined,false);
 try{
  f.limits("total:360000","total:6000");f.record(own.url);
  const start=Date.now(),said=await f.run();
  assert.ok(Date.now()-start<30000,"ended late");assert.match(said,/could not check or turn off new BB plugins/);assert.ok(own.asked.length>0);
 }finally{await own.close()}
}));
test("without a window the message is kept for the next start",()=>temp(tmp=>withServers(1,async own=>{
 const f=installed(tmp);f.record(own.url);
 assert.equal(await f.run({},["--later"]),"");
 assert.match(fs.readFileSync(path.join(f.keep,"message.txt"),"utf8"),/turned off new BB plugins: Skills \(bb--skills\)\.[^]*გამორთო/);
 fs.rmSync(path.join(f.keep,"message.txt"));await f.run({},["--later"]);
 assert.equal(fs.existsSync(path.join(f.keep,"message.txt")),false,"nothing to say, no file");
})));
const source=read("scripts/d165-user-provision.mjs"),launcher=(isWin,gui,data,keep,age="")=>{
 const from=source.indexOf("function launcherText("),to=source.indexOf("function userSetTelemetry(");
 assert.ok(from>=0&&to>from);
 return new Function("win","gui","data","protection",source.slice(from,to)+"return launcherText("+age+");")(isWin,gui,data,keep);
};
test("Windows PowerShell 5.1 reads the launcher as it was written, also with a Georgian user name",()=>{
 // Without a byte order mark it takes a script for the ANSI code page, here 1252. In that page parts of
 // Georgian letters are curly quotes, and PowerShell takes those for quotes: the script does not parse.
 const asRead=bytes=>bytes.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]))?bytes.subarray(3).toString("utf8"):new TextDecoder("windows-1252").decode(bytes);
 const base="C:\\Users\\დავითი\\SulikoIDE\\",text=launcher(true,base+"bb.exe",base+"UserData",base+"UserSetup\\cli\\suliko-protection");
 const seen=asRead(Buffer.from(text,"utf8"));
 assert.equal(seen,text.replace(/^\ufeff/,""));assert.doesNotMatch(seen,/[\u2018-\u201f]/);assert.ok(seen.startsWith("$ErrorActionPreference="));
 assert.ok(seen.includes("$env:BB_DATA_DIR='"+base+"UserData'")&&seen.includes("დავითი\\SulikoIDE\\bb.exe'"));
 // The recognized older texts had no mark, and the shell launcher must not get one.
 for(const other of [...[1,2,3].map(age=>launcher(true,"g","d","p",age)),launcher(false,"/g","/d","/p")])assert.notEqual(other.charCodeAt(0),0xfeff);
});
test("on Windows the protection has no part in the launcher's console window, and its message is shown at the next start",()=>{
 const text=launcher(true,"C:\\u\\bb.exe","C:\\u\\d","C:\\u\\p");
 assert.doesNotMatch(text,/NoNewWindow|Start-Process/);
 assert.match(text,/UseShellExecute=\$false/);assert.match(text,/CreateNoWindow=\$true/);assert.ok(text.includes(`$run.Arguments='"'+$keep+'\\d112-keep-plugins-off.mjs" "'+$keep+'" --later'`));
 const shown=text.indexOf("message.txt"),start=text.indexOf("[Diagnostics.Process]::Start("),bb=text.indexOf("\n& 'C:\\u\\bb.exe'");
 assert.ok(shown>0&&shown<start&&start<bb);
});
test("Suliko's launcher starts the protection and BB; without Node it says so and still starts BB",()=>temp(tmp=>{
 const f=installed(tmp),gui=path.join(tmp,win?"bb.cmd":"bb"),launch=path.join(tmp,win?"launch.ps1":"launch.sh"),done=path.join(tmp,"done");
 fs.writeFileSync(gui,win?"@echo BB_STARTED\r\n":"#!/bin/sh\necho BB_STARTED\n",{mode:0o700});
 fs.writeFileSync(path.join(f.keep,"d112-keep-plugins-off.mjs"),`import fs from "node:fs";fs.writeFileSync(${JSON.stringify(done)},[process.env.BB_DATA_DIR,...process.argv.slice(2)].join("|"))`);
 fs.writeFileSync(launch,launcher(win,gui,f.data,f.keep));
 const run=shell=>{const r=spawnSync(shell,win?["-NoProfile","-ExecutionPolicy","Bypass","-File",launch]:[launch],{encoding:"utf8",timeout:60000});assert.equal(r.status,0,shell+r.stderr);assert.match(r.stdout,/BB_STARTED/,shell);return r.stdout+r.stderr};
 // On Windows also the old PowerShell 5.1, which "Run with PowerShell" in the file browser uses.
 for(const shell of win?["pwsh","powershell"]:["bash"]){
  fs.rmSync(done,{force:true});fs.writeFileSync(path.join(f.keep,"node-path"),process.execPath);
  if(win)fs.writeFileSync(path.join(f.keep,"message.txt"),"KEPT_MESSAGE\n");
  const first=run(shell);assert.doesNotMatch(first,/Node\.js/,shell);
  if(win){assert.match(first,/KEPT_MESSAGE/,shell);assert.equal(fs.existsSync(path.join(f.keep,"message.txt")),false,shell)}
  for(let i=0;i<100&&!(fs.existsSync(done)&&fs.readFileSync(done,"utf8"));i++)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,100);
  assert.equal(fs.readFileSync(done,"utf8"),[f.data,f.keep,...(win?["--later"]:[])].join("|"),shell);
  fs.writeFileSync(path.join(f.keep,"node-path"),path.join(tmp,"gone"));
  assert.match(run(shell),/its Node\.js was not found/,shell);
 }
}));
