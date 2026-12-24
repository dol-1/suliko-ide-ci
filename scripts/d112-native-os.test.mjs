// D112 on Windows and macOS: what differs from Linux, without BB. The real run is the workflow.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import {BLOCKED,NETWORK_FACT,SANDBOX_PROFILE,baseEnv,descendants,layout,listeners,npmCommand,parseListeners,processTracker,setupCommand,withFirewall} from "./d112-native-os.mjs";
import {assertIsolated,assertWildcardListed,isLoopback,withServer} from "./d112-bb-upgrade-measure.mjs";
const read=f=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8");

test("D112 the listener list of each system gives owner, port and address",()=>{
 const ss='LISTEN 0 511 127.0.0.1:21212 0.0.0.0:* users:(("node",pid=12,fd=20))\n';
 const lsof="COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME\nnode 12 runner 20u IPv6 0x1 0t0 TCP [::1]:21212 (LISTEN)\n";
 const win='[{"LocalAddress":"::","LocalPort":21212,"OwningProcess":12}]';
 for(const [platform,raw,address,loopback] of [["linux",ss,"127.0.0.1:21212",true],["darwin",lsof,"[::1]:21212",true],["win32",win,"[::]:21212",false]]){
  assert.deepEqual(parseListeners(raw,platform),[{pids:[12],port:21212,address}],platform);
  assert.equal(isLoopback(address),loopback,platform);
 }
});
test("D112 the process tree includes grandchildren and nothing else",()=>{
 assert.deepEqual(descendants(10,[[10,1,5],[11,10,6],[13,12,8],[12,11,7],[99,1,9]]).sort(),[10,11,12,13]);
 // 98 is older than the process that now has its parent's number.
 assert.deepEqual(descendants(10,[[10,1,5],[98,10,4]]),[10]);
});
test("D112 Windows forgets a process when another one gets its number",()=>{
 let rows=[[10,1,5],[11,10,6]];
 const left=processTracker("",10,"win32",()=>rows);
 assert.deepEqual(left(),[10,11]);
 rows=[[11,10,6]];assert.deepEqual(left(),[11]);
 rows=[[10,1,20],[11,1,21],[12,10,22]];assert.deepEqual(left(),[]);
});
test("D112 the firewall gets its earlier state back, also after a partial rule failure",()=>{
 for(const broken of [false,true]){
  const calls=[],ps=(code,reason)=>{
   calls.push([reason,code]);
   if(reason==="firewall-state")return '[{"Name":"Domain","Enabled":"False"},{"Name":"Private","Enabled":"True"},{"Name":"Public","Enabled":"False"}]';
   if(broken&&reason==="firewall-rule")throw Error("partial");
   return "";
  };
  const go=()=>withFirewall([],()=>"ran",{ps,git:()=>["C:\\g\\git.exe"]});
  if(broken)assert.throws(go,/partial/);else assert.equal(go(),"ran");
  assert.deepEqual(calls.map(x=>x[0]),["firewall-state","firewall-rule","firewall-restore"]);
  assert.ok(calls[1][1].includes("git.exe"));
  assert.match(calls[2][1],/Remove-NetFirewallRule;.*Domain -Enabled False;.*Private -Enabled True;.*Public -Enabled False$/);
 }
 // Only Linux has a loopback of its own.
 for(const platform of ["win32","darwin"])assert.doesNotMatch(NETWORK_FACT[platform],/private|loopback only/);
 assert.match(NETWORK_FACT.win32,/other programs are not blocked/);
 assert.match(NETWORK_FACT.darwin,/shared with the runner/);
});
test("D112 BB gets no variable of the CI job, and each system gets its own user folders",()=>{
 const from={PATH:"p",SystemRoot:"r",TMPDIR:"t",GITHUB_TOKEN:"x",ACTIONS_RUNTIME_TOKEN:"x",BB_DATA_DIR:"x"};
 for(const platform of ["linux","darwin","win32"]){
  const env=baseEnv("/h",platform,from);
  assert.equal(env.HOME,"/h");
  assert.ok(!Object.values(env).includes("x"),platform);
 }
 assert.equal(baseEnv("/h","win32",from).LOCALAPPDATA,path.join("/h","LocalAppData"));
 assert.equal(layout("/h","win32").data,path.join("/h","LocalAppData","SulikoIDE","UserData"));
 assert.equal(layout("/h","darwin").data,path.join("/h",".local","share","suliko-ide","UserData"));
});
test("D112 each system runs its real setup command, and npm without a shell",()=>{
 const candidate={sha:"s",file:"f"};
 for(const platform of ["linux","darwin"]){
  const [cmd,args]=setupCommand("/r",candidate,platform);
  assert.equal(cmd,"bash");assert.deepEqual(args.slice(1),["--install","--plugin-sha","s","--candidate-file","f"]);
  assert.deepEqual(setupCommand("/r",null,platform)[1].slice(1),["--uninstall"]);
 }
 assert.deepEqual(setupCommand("/r",candidate,"win32")[1].slice(4),["-Install","-AllowUnsignedVerified","-PluginSha","s","-CandidateFile","f"]);
 assert.deepEqual(setupCommand("/r",null,"win32")[1].slice(4),["-Uninstall"]);
 assert.equal(npmCommand(["view"],"win32")[0],process.execPath);
 assert.deepEqual(npmCommand(["view"],"darwin"),["npm",["view"]]);
});
test("D112 only a refused connection counts as isolated; a timeout or a connection does not",async()=>{
 for(const codes of Object.values(BLOCKED))for(const code of [...codes.v4,...codes.v6])assert.ok(!["connected","timeout","ECONNREFUSED"].includes(code),code);
 await assert.rejects(assertIsolated({},"freebsd"),{reason:"network-not-isolated"});
 assert.match(SANDBOX_PROFILE,/\(deny network\*\)/);
 const allowed=SANDBOX_PROFILE.match(/\(allow network[^)]*\([^)]*\)\)/g);
 for(const allow of allowed.filter(x=>!/^\(allow network-(bind|inbound) /.test(x)))assert.match(allow,/^\(allow network-outbound \(remote (ip "localhost:\*"|unix-socket)\)\)$/);
 // BB may listen anywhere, so that the listener check can see it and refuse it.
 for(const what of ["bind","inbound"])assert.ok(allowed.includes("(allow network-"+what+' (local ip "*:*"))'),what);
});
test("D112 the listener check is trusted only after it saw a listener on every address",async()=>{
 const query=address=>()=>({list:parseListeners("node "+process.pid+" u 20u IPv4 0x1 0t0 TCP "+address+" (LISTEN)\n","darwin")});
 await assertWildcardListed(query("*:21215"));
 for(const address of ["127.0.0.1:21215","*:21216"])await assert.rejects(assertWildcardListed(query(address)),{reason:"wildcard-listener-not-seen"});
});
// Puts small programs first in PATH.
async function withPrograms(programs,use){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"d112-bin-")),before=process.env.PATH;
 try{
  for(const [name,text] of Object.entries(programs))fs.writeFileSync(path.join(dir,name),"#!/bin/sh\n"+text+"\n",{mode:0o755});
  process.env.PATH=dir+":"+before;
  return await use(dir);
 }finally{process.env.PATH=before;fs.rmSync(dir,{recursive:true,force:true})}
}
const posix={skip:process.platform==="win32"};
test("D112 lsof without a match is an empty list; lsof with an error is not",posix,async()=>{
 await withPrograms({lsof:"exit 1"},()=>assert.deepEqual(listeners("darwin").list,[]));
 for(const text of ["echo broken >&2; exit 1","echo partial; exit 1","exit 2"])
  await withPrograms({lsof:text},()=>assert.throws(()=>listeners("darwin"),{reason:"listener-query"}),text);
});
test("D112 a tracker that never saw its root does not report an empty list",posix,async()=>{
 assert.throws(processTracker("",10,"win32",()=>[[99,1,5]]),{reason:"process-tree-not-seen"});
 const ended=await new Promise(ok=>{const c=spawn("true");c.once("close",()=>ok(c.pid))});
 assert.throws(processTracker("",ended,"darwin"),{reason:"process-tree-not-seen"});
});
test("D112 a helper is still known after its launcher crashed",{skip:process.platform!=="linux"},async()=>{
 await withPrograms({ss:"exit 0"},async dir=>{
  fs.writeFileSync(path.join(dir,"package.json"),'{"bin":{"bb-app":"app.js","bb":"app.js"}}');
  fs.writeFileSync(path.join(dir,"app.js"),'if(process.argv[2]==="start"){require("child_process").spawn(process.execPath,["-e","setTimeout(()=>{},60000)"],{detached:true,stdio:"ignore"}).unref();setTimeout(()=>process.exit(1),1500)}');
  const left=await withServer({pkg:dir,data:dir,home:dir,sink:{url:"http://127.0.0.1:1"},every:100,
   track:(data,root)=>processTracker(data,root,"darwin")},async({alive,processes})=>{
   while(alive())await new Promise(r=>setTimeout(r,50));
   const found=processes();for(const pid of found)process.kill(pid,"SIGKILL");
   return found;
  });
  assert.equal(left.length,1);
 });
});
test("D112 Windows and macOS measure the recorded versions with the same script, one macOS job",()=>{
 const yml=read(".github/workflows/d112-bb-upgrade-native.yml");
 assert.equal(yml.split("node scripts/d112-bb-upgrade-measure.mjs recorded\n").length,3);
 assert.equal(yml.match(/runs-on: macos/g).length,1);
 assert.doesNotMatch(yml,/matrix|continue-on-error|\d+\.52\.0|0\.49\.0/);
 assert.match(yml,/\npermissions:\n  contents: read\n/);
 assert.match(yml,/branches: \['feat\/\*\*', 'fix\/\*\*', 'cc\/\*\*', main\]/);
 // Every script that the measurement starts, and all that these import, is in the path filter.
 const used=["d112-bb-upgrade-measure.mjs","suliko-setup.sh","suliko-setup.ps1","d165-user-provision.mjs","d112-bb-data-check.sh","d166-package-candidate.mjs","d166-rc1-source.mjs"];
 for(const file of used){
  assert.ok(yml.includes("- 'scripts/"+file+"'"),file);
  if(file.endsWith(".mjs"))for(const [,next] of read("scripts/"+file).matchAll(/\b(?:from|import)\s*\(?\s*["']\.\/([\w./-]+)["']/g))if(!used.includes(next))used.push(next);
 }
 assert.ok(used.includes("rc-candidates.mjs"));
});
test("D112 macOS runs only on main and by hand, and a branch run says that it was not measured",()=>{
 const jobs=Object.fromEntries(read(".github/workflows/d112-bb-upgrade-native.yml").split("\njobs:\n")[1].split(/^(?=  [\w-]+:$)/m).map(x=>[/^  ([\w-]+):$/m.exec(x)?.[1],x]));
 const repo="github.repository == 'dol-1/suliko-ide-ci'",when=x=>/^    if: (.*)$/m.exec(x)[1];
 assert.equal(when(jobs.macos),repo+" && (github.ref == 'refs/heads/main' || github.event_name == 'workflow_dispatch')");
 for(const job of ["packages","windows"])assert.equal(when(jobs[job]),repo,job);
 assert.match(jobs.packages,/        if: github\.ref != 'refs\/heads\/main' && github\.event_name != 'workflow_dispatch'\n(?:        .*\n)*?.*macOS NOT measured::(?:.*\n)*?.*macOS was NOT measured in this run.*GITHUB_STEP_SUMMARY/);
});
test("D112 the Linux workflow runs this file too and starts when it changes",()=>{
 const yml=read(".github/workflows/d112-bb-upgrade-measure.yml");
 assert.match(yml,/run: node --test .*scripts\/d112-native-os\.test\.mjs/);
 assert.ok(yml.includes("- 'scripts/d112-native-os.test.mjs'"));
});
