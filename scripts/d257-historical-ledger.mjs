// D257 bounded source-backed D237 reconstruction; read-only GitHub API.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {readPushTrigger,matchBranch} from "../historical/scripts/d217-affected-workflows.mjs";
const e=process.env,sha="02544da33f784cc73e4daba09170ece3d30f8cd8",repo="dol-1/suliko-ide-ci";
assert(e.CI==="true"&&e.GITHUB_ACTIONS==="true"&&e.GITHUB_REPOSITORY===repo);
assert(path.isAbsolute(e.GITHUB_WORKSPACE)&&path.isAbsolute(e.RUNNER_TEMP));
const historical=path.join(e.GITHUB_WORKSPACE,"historical");
assert.equal(execFileSync("git",["-C",historical,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),sha);
const api=(resource,fields=[])=>JSON.parse(execFileSync("gh",["api","-X","GET",resource,...fields.flatMap(x=>["-f",x])],{encoding:"utf8",timeout:25000,maxBuffer:4000000,stdio:["ignore","pipe","pipe"]}));
const original=api("repos/"+repo+"/actions/runs/43991549027");
const start=Date.parse(original.run_started_at),end=Date.parse(original.updated_at);
const exact=api("repos/"+repo+"/actions/runs",["head_sha="+sha,"per_page=100"]);
assert(exact.total_count<=100,"D257 exact runs need pagination");
const exactPush=exact.workflow_runs.filter(r=>r.head_branch==="main"&&r.event==="push"&&r.head_sha===sha);
const cutoff=new Date(Date.now()-7*86400000).toISOString().slice(0,10);
const folder=path.join(historical,".github/workflows");
const files=fs.readdirSync(folder).filter(f=>/^[a-zA-Z0-9_.-]+\.ya?ml$/.test(f)).sort();
const rows=[];
for(const file of files){
 const src=fs.readFileSync(path.join(folder,file),"utf8"),trigger=readPushTrigger(src);
 if(!trigger||!matchBranch("main",trigger))continue;
 const name=/^name:\s*(.+?)\s*$/m.exec(src)?.[1]?.trim().replace(/^['"]|['"]$/g,"");
 assert(name,"D229 unnamed workflow");
 const on=src.split(/\r?\n/);const idx=on.findIndex(l=>/^on:\s*$/.test(l));let declaration=[];
 for(let i=idx+1;i<on.length;i++){if(/^\S/.test(on[i])&&!/^#/.test(on[i]))break;declaration.push(on[i]);}
 const extras=["schedule","workflow_dispatch","workflow_call","pull_request"].filter(k=>declaration.some(l=>new RegExp("^  "+k+":").test(l)));
 const eventType=[trigger.paths||trigger.pathsIgnore.length?"push paths-filtered":"push main (no paths filter)",...extras].join(", ");
 const all=exactPush.filter(x=>x.name===name);
 const before=all.filter(x=>Date.parse(x.updated_at)<=start);
 const during=all.filter(x=>Date.parse(x.created_at)<=end&&Date.parse(x.updated_at)>start);
 let last=null,recent=null,lookup="ok";
 const resource="repos/"+repo+"/actions/workflows/"+file+"/runs";
 try{
  const v=api(resource,["branch=main","status=success","per_page=1"]);last=v.workflow_runs[0]||null;
  const n=api(resource,["created=>="+cutoff,"per_page=1"]);recent=n.total_count;
 }catch{lookup="unavailable";}
 rows.push({file,name,trigger:eventType,pre_snapshot:before.map(x=>({id:x.id,conclusion:x.conclusion,updated:x.updated_at})),overlap:during.map(x=>({id:x.id,conclusion:x.conclusion,updated:x.updated_at})),exact_now:all.map(x=>({id:x.id,conclusion:x.conclusion,updated:x.updated_at})),last_main_success:last?{id:last.id,sha:last.head_sha,created:last.created_at}:null,recent_runs:recent,lookup});
}
assert.equal(rows.length,70,"D257 historical D229 eligibility count changed");
const safe=s=>String(s).replace(/[|\r\n<>]/g,"?").slice(0,200);
const url=id=>"https://github.com/"+repo+"/actions/runs/"+id;
const md=["# D257 historical D237 ledger","", "Historical D229 eligibility 70; original log 45 MISSING. Original artifact unavailable; this is a reconstruction with exact historical source and present API, not the original D224 last-100 snapshot.", "Historical run interval: "+original.run_started_at+" to "+original.updated_at+". No criterion change. A run before/overlapping this interval is only a candidate for historical evidence; current API is not original bounded API.", "","| Workflow | Trigger | Exact SHA before snapshot start | Overlap | Exact SHA now | Last main success now | Runs since UTC date "+cutoff+" |","|---|---|---|---|---|---|---|"];
const list=a=>a.map(x=>"["+safe(x.conclusion||"pending")+"]("+url(x.id)+")").join(", ")||"not observed";
for(const r of rows){
 md.push("| "+safe(r.file)+" | "+safe(r.trigger)+" | "+list(r.pre_snapshot)+" | "+list(r.overlap)+" | "+list(r.exact_now)+" | "+(r.last_main_success?"["+r.last_main_success.sha+"]("+url(r.last_main_success.id)+") "+r.last_main_success.created:"not observed / "+r.lookup)+" | "+(r.recent_runs??"unknown")+" |");
}
md.push("", "No run since cutoff is an inactivity candidate, not a deletion decision. Review purpose manually. No merge/release/beta inference.");
const out=path.join(e.RUNNER_TEMP,"d257-ledger");fs.mkdirSync(out,{mode:0o700});
fs.writeFileSync(path.join(out,"ledger.md"),md.join("\n")+"\n",{flag:"wx",mode:0o600});
fs.writeFileSync(path.join(out,"ledger.json"),JSON.stringify({sha,historical_run:43991549027,start:original.run_started_at,end:original.updated_at,cutoff,rows},null,2)+"\n",{flag:"wx",mode:0o600});
for(const line of md)console.log(line);
console.log("D257_ROWS="+rows.length+" LOOKUP_UNAVAILABLE="+rows.filter(r=>r.lookup!=="ok").length);
