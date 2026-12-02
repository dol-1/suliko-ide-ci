// D268: read-only historical D229 cohort, rolling activity and D257 replay.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {readPushTrigger,matchBranch} from '../historical/scripts/d217-affected-workflows.mjs';
const e=process.env, repo='dol-1/suliko-ide-ci';
assert(e.CI==='true'&&e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY===repo);
assert(path.isAbsolute(e.GITHUB_WORKSPACE)&&path.isAbsolute(e.RUNNER_TEMP));
const baseline=JSON.parse(fs.readFileSync(new URL('./d268-d257-baseline.json',import.meta.url),'utf8'));
const historical=path.join(e.GITHUB_WORKSPACE,'historical');
assert.equal(execFileSync('git',['-C',historical,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),baseline.source_sha);
const api=(resource,fields=[])=>JSON.parse(execFileSync('gh',['api','-X','GET',resource,...fields.flatMap(x=>['-f',x])],{encoding:'utf8',timeout:30000,maxBuffer:4000000,stdio:['ignore','pipe','pipe']}));
const metadata=api('repos/'+repo);
assert(metadata.visibility==='public'&&metadata.private===false,'D268 public-only');
const cutoff=new Date(Date.now()-7*86400000).toISOString().slice(0,10);
const folder=path.join(historical,'.github/workflows');
const files=fs.readdirSync(folder).filter(f=>/^[a-zA-Z0-9_.-]+\.ya?ml$/.test(f)).sort();
const expected=new Map(baseline.rows.map(r=>[r.file,r.recent_runs]));
const rows=[];
for(const file of files){
 const src=fs.readFileSync(path.join(folder,file),'utf8'), trigger=readPushTrigger(src);
 if(!trigger||!matchBranch('main',trigger))continue;
 assert(expected.has(file),'D268 historical cohort drift');
 const lines=src.split(/\r?\n/),idx=lines.findIndex(l=>/^on:\s*$/.test(l));let declaration=[];
 for(let i=idx+1;i<lines.length;i++){if(/^\S/.test(lines[i])&&!/^#/.test(lines[i]))break;declaration.push(lines[i]);}
 const extras=['schedule','workflow_dispatch','workflow_call','pull_request'].filter(k=>declaration.some(l=>new RegExp('^  '+k+':').test(l)));
 const eventType=[trigger.paths||trigger.pathsIgnore.length?'push paths-filtered':'push main (no paths filter)',...extras].join(', ');
 const resource='repos/'+repo+'/actions/workflows/'+file+'/runs';
 let last=null,recent=null,replay=null,lookup='ok';
 try{
  const v=api(resource,['branch=main','status=success','per_page=1']);last=v.workflow_runs[0]||null;
  const n=api(resource,['created=>='+cutoff,'per_page=1']);assert(Number.isSafeInteger(n.total_count)&&n.total_count>=0);recent=n.total_count;
  const historicalCount=api(resource,['created='+baseline.cutoff+'T00:00:00Z..'+baseline.snapshot_end,'per_page=1']);assert(Number.isSafeInteger(historicalCount.total_count)&&historicalCount.total_count>=0);replay=historicalCount.total_count;
 }catch{lookup='unavailable';}
 const status=lookup!=='ok'?'unknown':recent===0?'inactive-candidate':'active';
 const baselineStatus=expected.get(file)===0?'inactive-candidate':'active';
 const replayStatus=replay===null?'unknown':replay===0?'inactive-candidate':'active';
 rows.push({file,trigger:eventType,last_main_success:last?{id:last.id,sha:last.head_sha,created:last.created_at}:null,recent_runs:recent,status,baseline_runs:expected.get(file),baseline_status:baselineStatus,replay_runs:replay,replay_status:replayStatus,lookup});
}
assert.equal(rows.length,70,'D268 historical D229 cohort count');
assert.equal(new Set(rows.map(r=>r.file)).size,70);
const counts=(field)=>({active:rows.filter(r=>r[field]==='active').length,inactive:rows.filter(r=>r[field]==='inactive-candidate').length,unknown:rows.filter(r=>r[field]==='unknown').length});
const rolling=counts('status'), replay=counts('replay_status'), recorded=counts('baseline_status');
assert.deepEqual(recorded,{active:23,inactive:47,unknown:0});
const diffs=rows.filter(r=>r.baseline_runs!==r.replay_runs);
const changed=rows.filter(r=>r.baseline_status!==r.status);
const safe=s=>String(s??'').replace(/[|\r\n<>]/g,'?').slice(0,200);
const url=id=>'https://github.com/'+repo+'/actions/runs/'+id;
const md=['# D268 weekly workflow ledger','','Historical D229 cohort: 70 pinned main-eligible workflows at '+baseline.source_sha+'. Rolling activity uses the original D257 seven-day UTC-date cutoff (all branch/event runs), not a deletion criterion. Latest main success is queried separately.','Generated UTC: '+new Date().toISOString(),'Rolling cutoff: '+cutoff,'Recorded D257 baseline: 70 / 47 inactive candidates / 23 active. Historical replay: '+JSON.stringify(replay)+'. Current rolling: '+JSON.stringify(rolling)+'.','Replay bounds use original run end; differences can reflect runs added during the original scan, current API retention or changed visibility. Unknown is not inactive.','', '| Workflow | Trigger | Last main success | Rolling runs | State | D257 runs | Replay runs |','|---|---|---|---|---|---|---|'];
for(const r of rows){md.push('| '+safe(r.file)+' | '+safe(r.trigger)+' | '+(r.last_main_success?'['+safe(r.last_main_success.sha)+']('+url(r.last_main_success.id)+') '+safe(r.last_main_success.created):'not observed / '+r.lookup)+' | '+(r.recent_runs??'unknown')+' | '+r.status+' | '+r.baseline_runs+' | '+(r.replay_runs??'unknown')+' |');}
md.push('','## Historical replay differences','',...diffs.map(r=>'- '+r.file+': recorded '+r.baseline_runs+', replay '+(r.replay_runs??'unknown')+'; '+r.lookup),'','## Rolling classification changes','',...changed.map(r=>'- '+r.file+': '+r.baseline_status+' → '+r.status),'','No retirement, merge, release or beta inference.');
const columns=['file','trigger','last_main_sha','last_main_success_utc','last_main_run','recent_runs','status','baseline_runs','replay_runs','lookup'];
const csvCell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
const csv=[columns.join(','),...rows.map(r=>[r.file,r.trigger,r.last_main_success?.sha,r.last_main_success?.created,r.last_main_success?.id,r.recent_runs,r.status,r.baseline_runs,r.replay_runs,r.lookup].map(csvCell).join(','))].join('\n')+'\n';
const out=path.join(e.RUNNER_TEMP,'d268-ledger');fs.mkdirSync(out,{mode:0o700});
for(const [file,data] of [['ledger.md',md.join('\n')+'\n'],['ledger.csv',csv],['ledger.json',JSON.stringify({source_sha:baseline.source_sha,cutoff,recorded,replay,rolling,rows},null,2)+'\n']])fs.writeFileSync(path.join(out,file),data,{flag:'wx',mode:0o600});
console.log('D268_ROWS='+rows.length+' BASELINE='+JSON.stringify(recorded)+' REPLAY='+JSON.stringify(replay)+' ROLLING='+JSON.stringify(rolling)+' REPLAY_DIFFS='+diffs.length);
assert.equal(rolling.unknown,0,'D268 lookup incomplete; preserve artifact, no classification acceptance');
assert.equal(replay.unknown,0,'D268 historical replay incomplete');
