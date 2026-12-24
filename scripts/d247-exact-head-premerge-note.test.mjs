import test from 'node:test';
import assert from 'node:assert/strict';
import * as gate from './d247-exact-head-premerge-note.mjs';
const {assess:assessRaw,render,fetchExactRuns,fetchAttempts,classifyJob,parseDispositions,
  DISPOSITION_SCHEMA}=gate;
const sha='a'.repeat(40),old='b'.repeat(40),branch='feat/d247-exact-head-premerge-note';
const a='.github/workflows/d165-e1-one-command-3os.yml',b='.github/workflows/d063-gitleaks.yml';
const inventory=()=>({schema:'suliko-d217-affected-workflows-v1',head:sha,base:old,
  branch,mustCheckExactHead:[a,b],blockedByUnrunnable:[]});
const ok=(path,id,attempt=1)=>({id,path,run_attempt:attempt,head_sha:sha,head_branch:branch,
  event:'push',status:'completed',conclusion:'success'});
let jobId=1;
// Shape of one job from GET /actions/runs/<id>/attempts/<n>/jobs.
const job=(name,conclusion,steps=[conclusion],extra={})=>({id:jobId++,name,status:'completed',conclusion,
  runner_id:1000007982,runner_name:'GitHub Actions 1000007982',
  steps:steps.map(c=>({status:'completed',conclusion:c})),...extra});
const noRunner=name=>job(name,'cancelled',[],{runner_id:0,runner_name:'',annotations:
  ['The job was not acquired by Runner of type hosted even after multiple attempts']});
const attempt=(conclusion,jobs,status='completed')=>({status,conclusion,jobs});
// Default history: one job per attempt that mirrors the run; overrides are keyed "<id>/<attempt>".
function history(runs,over={}){
  const map=new Map();
  for(const run of runs)for(let n=1;n<=run.run_attempt;n++){
    const c=run.conclusion,done=run.status==='completed';
    map.set(run.id+'/'+n,attempt(c,[job('job-of-'+run.path,c??null,[done?'success':null],
      {status:run.status,...(c==='cancelled'?{annotations:[]}:{})})],run.status));
  }
  for(const [key,value] of Object.entries(over))map.set(key,value);
  return map;
}
const assess=(i,runs,opts,over)=>assessRaw(i,runs,{...opts,attempts:history(runs,over)});
test('D247 GREEN requires all exact-head paths and correct provenance',()=>{
 const r=assess(inventory(),[ok(a,100),ok(b,101)],{sha,branch});
 assert.equal(r.green,true);
 assert.match(render(r),/EXACT-HEAD PREMERGE GREEN/);
 assert.match(render(r),/actions\/runs\/101/);
});
test('D247 MISSING and older green SHA never authorize current source',()=>{
 const r=assess(inventory(),[{...ok(a,100),head_sha:old},ok(b,101)],{sha,branch});
 assert.equal(r.green,false);assert.equal(r.rows[0].verdict,'MISSING');
});
test('D247 cancelled and skipped count RED, not GREEN',()=>{
 for(const conclusion of ['cancelled','skipped','failure','timed_out']){
  const r=assess(inventory(),[{...ok(a,100),conclusion},ok(b,101)],{sha,branch});
  assert.equal(r.green,false);assert.equal(r.rows[0].verdict,'RED');
 }
});
test('D247 a skipped job is named as not proven and changes no verdict',()=>{
 const runs=[ok(a,100),ok(a,101),ok(b,102)],skip=name=>job(name,'skipped',[]);
 const r=assess(inventory(),runs,{sha,branch},{
  '100/1':attempt('success',[job('contract','success'),skip('real-self-update'),skip('later')]),
  '101/1':attempt('success',[job('contract','success'),skip('real-self-update'),job('later','success')])});
 assert.equal(r.green,true);assert.deepEqual(r.history,[]);
 const lines=render(r).split('\n').filter(l=>l.includes('SKIPPED, not proven'));
 assert.deepEqual(lines,['SKIPPED, not proven (does not block; some jobs are skipped by design): '+a+': real-self-update']);
 assert.doesNotMatch(render(assess(inventory(),runs,{sha,branch})),/SKIPPED, not proven/);
});
test('D247 its own evidence job, skipped by design on push, is not named',()=>{
 const r=selfAssess([selfRuns[0]],pushed);
 assert.doesNotMatch(render(r),/SKIPPED, not proven/);
});
test('D247 newer failed attempt supersedes previous successful attempt of same run',()=>{
 const r=assess(inventory(),[ok(a,100,1),{...ok(a,100,2),conclusion:'failure'},ok(b,101)],{sha,branch});
 assert.equal(r.rows[0].attempt,2);assert.equal(r.rows[0].verdict,'RED');
});
test('D247 newest pending supersedes old exact-head success, no false GO',()=>{
 const r=assess(inventory(),[ok(a,100),{...ok(a,102),status:'in_progress',conclusion:null},ok(b,101)],{sha,branch});
 assert.equal(r.green,false);assert.equal(r.rows[0].verdict,'PENDING');
});
test('D247 unrunnable workflow is BLOCKED even when other path succeeded',()=>{
 const i=inventory();i.blockedByUnrunnable=[{workflow:a}];
 const r=assess(i,[ok(a,100),ok(b,101)],{sha,branch});
 assert.equal(r.green,false);assert.equal(r.rows[0].verdict,'BLOCKED');
});
test('D247 mismatched inventory head and duplicated required names refused',()=>{
 const i=inventory();i.head=old;
 assert.throws(()=>assess(i,[],{sha,branch}),/D247_D217_NOT_EXACT_HEAD/);
 const d=inventory();d.mustCheckExactHead=[a,a];
 assert.throws(()=>assess(d,[],{sha,branch}),/D247_DUPLICATE_REQUIRED/);
});
test('D247 API pagination bounded, filtered by head, never treats old green as current',async()=>{
 let calls=0;
 const fetchImpl=async()=>{calls++;return {ok:true,json:async()=>({total_count:2,workflow_runs:[ok(a,1),{...ok(b,2),head_sha:old}]})}};
 const runs=await fetchExactRuns({sha,branch,token:'synthetic',fetchImpl});
 assert.equal(calls,1);assert.deepEqual(runs.map(x=>x.id),[1]);
});

// D296: a newer green run or attempt must never hide what happened earlier on the same SHA.
const green=[ok(a,200),ok(b,201)];
const cancelledRun=id=>({...ok(a,id),conclusion:'cancelled'});
const only=(r,cls)=>r.history.filter(f=>f.cls===cls);
const explain=(entries,head=sha)=>parseDispositions(JSON.stringify({schema:DISPOSITION_SCHEMA,head,
  dispositions:entries}),sha);
const entry=(runId,attempts=[1])=>({runId,attempts,cause:'runner image regression',
  evidence:'log line 120 of the failed job'});
// Real shape of run 46792475745 (d162): run cancelled, Windows job and fan-in failed.
const d162=attempt('cancelled',[job('native_same_data (ubuntu-24.04)','success'),
  job('native_same_data (macos-15)','success'),
  job('native_same_data (windows-2025)','failure',['success','failure','skipped']),
  job('strict_three_os_fan_in','failure',['success','failure'])]);
// Real shape of run 46794553889 (d265): one job itself "cancelled" but a step had failed.
const d265=attempt('cancelled',[
  job('native (windows-2025)','cancelled',['success','failure','skipped'],{annotations:[]}),
  job('native (ubuntu-24.04)','failure',['success','failure','skipped']),
  job('native (macos-15)','failure',['success','failure','skipped'])]);
for(const [id,shape,count] of [[46792475745,d162,2],[46794553889,d265,3]])
  test('D296 failed job inside cancelled run '+id+' blocks a newer green run',()=>{
    const r=assess(inventory(),[cancelledRun(id),{...ok(a,id+1)},ok(b,201)],{sha,branch},{[id+'/1']:shape});
    assert.equal(r.green,false);assert.equal(r.rows[0].verdict,'RED-HISTORY');
    assert.equal(only(r,'FAILED').length,count);
    assert.match(render(r),new RegExp('runs/'+id+'/attempts/1.*FAILED \\| NONE'));
  });
const rerun=[{...ok(a,51287512371,2)},ok(b,201)];
const firstFailed={'51287512371/1':attempt('failure',
  [job('linux-same-synthetic-runtime','failure',['success','failure','skipped'])])};
test('D296 failed attempt 1 with green attempt 2 (d161 run 51287512371) is RED-HISTORY',()=>{
  const r=assess(inventory(),rerun,{sha,branch},firstFailed);
  assert.equal(r.rows[0].verdict,'RED-HISTORY');assert.equal(r.green,false);
});
test('D296 written disposition for that run and attempt is accepted and printed',()=>{
  const r=assess(inventory(),rerun,{sha,branch,dispositions:explain([entry(51287512371)])},firstFailed);
  assert.equal(r.green,true);
  const note=render(r);
  assert.match(note,/run 51287512371 attempts 1 — cause: runner image regression — evidence: log line 120/);
  assert.match(note,/\| FAILED \| run 51287512371 \|/);
});
test('D296 disposition never covers an unlisted run or attempt',()=>{
  const two={...firstFailed,'300/1':attempt('failure',[job('x','failure')])};
  const runs=[...rerun,{...ok(a,300),conclusion:'failure'},ok(a,51287512372)];
  const r=assess(inventory(),runs,{sha,branch,dispositions:explain([entry(51287512371)])},two);
  assert.equal(r.rows[0].verdict,'RED-HISTORY');
  assert.throws(()=>assess(inventory(),green,{sha,branch,dispositions:explain([entry(999)])}),
    /MATCHES_NO_FAILURE_999_1/);
  assert.throws(()=>assess(inventory(),rerun,{sha,branch,dispositions:explain([entry(51287512371,[1,2])])},
    firstFailed),/MATCHES_NO_FAILURE_51287512371_2/);
});
test('D296 disposition cannot turn a red newest run green',()=>{
  const runs=[{...ok(a,100),conclusion:'failure'},ok(b,201)];
  const r=assess(inventory(),runs,{sha,branch,dispositions:explain([entry(100)])},
    {'100/1':attempt('failure',[job('x','failure')])});
  assert.equal(r.rows[0].verdict,'RED');assert.equal(r.green,false);
});
test('D296 disposition input is validated strictly',()=>{
  assert.deepEqual(parseDispositions('',sha),[]);
  const bad=[['x',/NOT_JSON/],['[]',/SHAPE/],['x'.repeat(16385),/TOO_LARGE/]];
  for(const [text,error] of bad)assert.throws(()=>parseDispositions(text,sha),error);
  assert.throws(()=>explain([entry(1)],old),/NOT_EXACT_HEAD/);
  assert.throws(()=>explain([]),/LIST/);
  assert.throws(()=>explain([entry(1),entry(1)]),/DUPLICATE_RUN/);
  for(const change of [{runId:'1'},{runId:0},{attempts:[]},{attempts:[1,1]},{cause:'short'},
    {cause:'          '},{evidence:'ping @someone about it'},{evidence:'a | b table break'},
    {evidence:'line one\nline two'},{extra:true},{evidence:undefined}])
    assert.throws(()=>explain([{...entry(1),...change}]),/D247_DISPOSITION/,JSON.stringify(change));
});
// Real shape of run 51285984462: runner never acquired, run conclusion "failure", no steps.
test('D296 job with no runner and no step is NOT-RUN; no disposition is possible',()=>{
  const runs=[{...ok(a,51285984462),conclusion:'failure'},ok(b,201)];
  const over={'51285984462/1':attempt('failure',[noRunner('macos-arm64-user')])};
  const r=assess(inventory(),runs,{sha,branch},over);
  assert.equal(r.rows[0].verdict,'NOT-RUN');assert.equal(r.green,false);
  assert.throws(()=>assess(inventory(),runs,{sha,branch,dispositions:explain([entry(51285984462)])},over),
    /MATCHES_NO_FAILURE/);
});
test('D296 NOT-RUN is closed only by real execution of the same job on the same SHA',()=>{
  const runs=[cancelledRun(100),ok(a,200),ok(b,201)];
  const lost={'100/1':attempt('cancelled',[noRunner('macos-arm64-user')])};
  assert.equal(assess(inventory(),runs,{sha,branch},lost).rows[0].verdict,'NOT-RUN');
  const ran={...lost,'200/1':attempt('success',[job('macos-arm64-user','success')])};
  assert.equal(assess(inventory(),runs,{sha,branch},ran).rows[0].verdict,'GREEN');
});
test('D296 job timeouts are failures, including the ones reported as cancelled',()=>{
  const timed=[job('t','timed_out',['cancelled']),
    job('t','cancelled',['success','cancelled'],
      {annotations:['The job has exceeded the maximum execution time of 5m0s']})];
  for(const j of timed){
    assert.equal(classifyJob(j),'FAILED');
    const r=assess(inventory(),[cancelledRun(100),...green],{sha,branch},{'100/1':attempt('cancelled',[j])});
    assert.equal(r.rows[0].verdict,'RED-HISTORY');
  }
});
test('D296 concurrency cancel without a failed step is not a failure but stays INCOMPLETE',()=>{
  const j=job('native','cancelled',['success','cancelled'],{annotations:[
    'Canceling since a higher priority waiting request for d165 exists','The operation was canceled.']});
  const r=assess(inventory(),[cancelledRun(100),...green],{sha,branch},{'100/1':attempt('cancelled',[j])});
  assert.equal(r.green,false);assert.equal(r.rows[0].verdict,'INCOMPLETE');
  assert.equal(only(r,'FAILED').length,0);
  assert.match(render(r),/\| native \| CANCELLED \| OPEN \|/);
  assert.match(render(r),/d165-e1-one-command-3os\.yml=INCOMPLETE/);
});
test('D296 history counts every event and branch on the exact SHA',()=>{
  const other={...ok(a,100),head_branch:'test/probe',event:'schedule',conclusion:'failure'};
  const r=assess(inventory(),[other,...green],{sha,branch});
  assert.equal(r.rows[0].verdict,'RED-HISTORY');
});
test('D296 an older unfinished run or a run failure without failed job never gives GREEN',()=>{
  const older={...ok(a,100),status:'in_progress',conclusion:null};
  assert.equal(assess(inventory(),[older,...green],{sha,branch}).rows[0].verdict,'PENDING');
  const r=assess(inventory(),[{...ok(a,100),conclusion:'failure'},...green],{sha,branch},
    {'100/1':attempt('failure',[])});
  assert.equal(r.rows[0].verdict,'RED-HISTORY');
});
test('D296 missing or unreadable data fails closed',()=>{
  assert.throws(()=>assessRaw(inventory(),green,{sha,branch}),/JOB_HISTORY_REQUIRED/);
  assert.throws(()=>assessRaw(inventory(),green,{sha,branch,attempts:new Map()}),/ATTEMPT_DATA_MISSING/);
  const check=(over,error)=>assert.throws(()=>assess(inventory(),green,{sha,branch},{'200/1':over}),error);
  check(attempt('success',null),/ATTEMPT_DATA_MISSING/);
  check(attempt('success',[]),/NO_JOBS_UNREADABLE/);
  check(attempt(null,[job('x','success')]),/ATTEMPT_UNREADABLE/);
  check(attempt('success',[{...job('x','success'),steps:undefined}]),/JOB_UNREADABLE/);
  check(attempt('success',[{...job('x','success'),runner_id:undefined}]),/JOB_UNREADABLE/);
  check(attempt('success',[job('x','stale',['success'])]),/CONCLUSION_UNKNOWN/);
  check(attempt('success',[job('x','cancelled',['success'])]),/ANNOTATIONS_UNREADABLE/);
  assert.throws(()=>assess(inventory(),[{...ok(a,100),run_attempt:null},...green.slice(1)],
    {sha,branch}),/D247_RUN_UNREADABLE/);
});
// Minimal GitHub API: routes by path, so the live fetchers are exercised without a network.
function api({total=1,jobs=[job('x','success')],info={},status=200}={}){
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    const body=url.includes('/annotations')?[{message:'exceeded the maximum execution time'}]:
      url.includes('/jobs?')?{total_count:total,
        jobs:jobs.map(j=>({run_id:7,head_sha:sha,...j}))}:
      {id:7,run_attempt:Number(url.split('/').pop()),head_sha:sha,status:'completed',conclusion:'success',...info};
    return {ok:status===200,status,json:async()=>body};
  };
  return {calls,fetchImpl};
}
const load=mock=>fetchAttempts({sha,runs:[ok(a,7,2)],required:[a],token:'synthetic',fetchImpl:mock.fetchImpl});
test('D296 fetch reads every attempt at job level and annotations of cancelled jobs',async()=>{
  const mock=api({jobs:[job('x','cancelled',['success','cancelled'])]});
  const map=await load(mock);
  assert.deepEqual([...map.keys()],['7/1','7/2']);
  assert.equal(classifyJob(map.get('7/1').jobs[0]),'FAILED');
  assert.ok(mock.calls.some(u=>u.includes('/attempts/1/jobs?')));
  assert.ok(mock.calls.some(u=>u.includes('/check-runs/')));
});
test('D296 truncated, mismatched or unavailable API data throws',async()=>{
  await assert.rejects(load(api({total:2})),/TRUNCATED/);
  await assert.rejects(load(api({status:404})),/HTTP_404/);
  await assert.rejects(load(api({info:{head_sha:old}})),/ATTEMPT_MISMATCH/);
  await assert.rejects(load(api({jobs:[{...job('x','success'),run_id:8}]})),/JOB_MISMATCH/);
  const short=async()=>({ok:true,json:async()=>({total_count:5,workflow_runs:[ok(a,1)]})});
  await assert.rejects(fetchExactRuns({sha,branch,token:'synthetic',fetchImpl:short}),/TRUNCATED/);
  const endless=async url=>{const p=Number(new URL(url).searchParams.get('page'));return {ok:true,
    json:async()=>({total_count:5000,workflow_runs:Array.from({length:100},(_,i)=>ok(a,p*100+i+1))})}};
  await assert.rejects(fetchExactRuns({sha,branch,token:'synthetic',fetchImpl:endless}),/PAGINATION_LIMIT/);
});
test('D296 workflow passes dispositions through env only, with read-only permissions',async()=>{
  const fs=await import('node:fs');
  const yml=fs.readFileSync(new URL('../.github/workflows/d247-premerge-note.yml',import.meta.url),'utf8');
  assert.deepEqual(yml.split('\n').filter(l=>l.includes('inputs.dispositions')),
    ['          D247_DISPOSITIONS: ${{ inputs.dispositions }}']);
  assert.match(yml,/^permissions: read-all$/m);
  assert.doesNotMatch(yml,/:\s*write\b/);
});

const stopped=name=>job(name,'cancelled',['success','cancelled'],{annotations:['The operation was canceled.']});
test('D296 cancelled job followed by a run that skipped it stays INCOMPLETE',()=>{
  const over={'100/1':attempt('cancelled',[stopped('macos')]),
    '200/1':attempt('success',[job('linux','success'),job('macos','skipped',[])])};
  const r=assess(inventory(),[cancelledRun(100),...green],{sha,branch},over);
  assert.equal(r.rows[0].verdict,'INCOMPLETE');assert.equal(r.green,false);
});
test('D296 successful run holding a cancelled job is INCOMPLETE',()=>{
  const r=assess(inventory(),green,{sha,branch},
    {'200/1':attempt('success',[job('linux','success'),stopped('macos')])});
  assert.equal(r.rows[0].verdict,'INCOMPLETE');assert.equal(r.green,false);
});
test('D296 cancelled job is closed by a pass of the same job only and stays listed',()=>{
  const runs=[cancelledRun(100),...green];
  const lost={'100/1':attempt('cancelled',[stopped('macos')])};
  const other=assess(inventory(),runs,{sha,branch},{...lost,'200/1':attempt('success',[job('linux','success')])});
  assert.equal(other.rows[0].verdict,'INCOMPLETE');
  const r=assess(inventory(),runs,{sha,branch},{...lost,'200/1':attempt('success',[job('macos','success')])});
  assert.equal(r.green,true);assert.match(render(r),/\| macos \| CANCELLED \| closed \|/);
});
test('D296 run cancelled before any job needs a newer completed success',()=>{
  const probe=id=>({...cancelledRun(id),head_branch:'test/probe'});
  const none=id=>({[id+'/1']:attempt('cancelled',[])});
  const open=assess(inventory(),[probe(300),...green],{sha,branch},none(300));
  assert.equal(open.rows[0].verdict,'INCOMPLETE');
  const closed=assess(inventory(),[probe(100),...green],{sha,branch},none(100));
  assert.equal(closed.green,true);
  assert.match(render(closed),/\(cancelled before any job\) \| CANCELLED \| closed \|/);
});

// D247 is itself required when an MR touches it; its dispatch run is the one generating the note.
const self='.github/workflows/d247-premerge-note.yml';
const selfInventory=()=>({...inventory(),mustCheckExactHead:[self,b]});
const dispatch=(path,id,extra={})=>({...ok(path,id),event:'workflow_dispatch',...extra});
const running={status:'in_progress',conclusion:null};
const fixtures=(c='success')=>job('negative-fixtures',c);
const evidence=(c,status='completed')=>job('source-evidence',c,[c],{status});
const pushed={'200/1':attempt('success',[fixtures(),job('source-evidence','skipped',[])])};
const inFlight=attempt(null,[fixtures(),evidence(null,'in_progress')],'in_progress');
const blockedEarlier=attempt('failure',[fixtures(),evidence('failure')]);
const selfAssess=(runs,over,opts={})=>assess(selfInventory(),runs,{sha,branch,...opts},over);
const selfRuns=[ok(self,200),ok(b,201)];
test('D296 own dispatch in progress does not count against the head',()=>{
  const r=selfAssess([...selfRuns,dispatch(self,300,running)],{...pushed,'300/1':inFlight});
  assert.equal(r.green,true);assert.equal(r.rows[0].id,200);assert.deepEqual(r.history,[]);
});
test('D296 an earlier BLOCKED own dispatch is not failure history',()=>{
  const runs=[...selfRuns,dispatch(self,250,{conclusion:'failure'}),dispatch(self,300,running)];
  const r=selfAssess(runs,{...pushed,'250/1':blockedEarlier,'300/1':inFlight});
  assert.equal(r.green,true);assert.deepEqual(r.history,[]);
});
test('D296 failed negative-fixtures in an own dispatch still blocks',()=>{
  const r=selfAssess([...selfRuns,dispatch(self,300,{conclusion:'failure'})],
    {...pushed,'300/1':attempt('failure',[fixtures('failure'),job('source-evidence','skipped',[])])});
  assert.equal(r.rows[0].verdict,'RED-HISTORY');assert.equal(r.rows[0].id,200);
  assert.deepEqual(only(r,'FAILED').map(f=>f.job),['negative-fixtures']);
});
test('D296 without a D247 push run the result is MISSING',()=>{
  for(const run of [dispatch(self,300,running),dispatch(self,300)]){
    const r=selfAssess([run,ok(b,201)],{'300/1':run.conclusion?
      attempt('success',[fixtures(),evidence('success')]):inFlight});
    assert.equal(r.rows[0].verdict,'MISSING');assert.equal(r.green,false);
  }
});
test('D296 D247 push run must have passed its fixtures job',()=>{
  const r=selfAssess(selfRuns,{'200/1':attempt('success',[fixtures('skipped')])});
  assert.equal(r.rows[0].verdict,'MISSING');assert.equal(r.green,false);
});
test('D296 only D247 dispatch runs are excluded, never another workflow',()=>{
  const runs=[...selfRuns,dispatch(self,300,running),dispatch(b,301,{conclusion:'failure'})];
  const r=selfAssess(runs,{...pushed,'300/1':inFlight,
    '301/1':attempt('failure',[job('source-evidence','failure')])});
  assert.equal(r.rows[0].verdict,'GREEN');assert.equal(r.rows[1].verdict,'RED');
  assert.equal(r.rows[1].id,301);assert.deepEqual(only(r,'FAILED').map(f=>f.runId),[301]);
});
test('D296 headline shows accepted dispositions, a clean GREEN stays plain',()=>{
  const first=note=>note.split('\n')[0];
  const r=assess(inventory(),rerun,{sha,branch,dispositions:explain([entry(51287512371)])},firstFailed);
  assert.equal(first(render(r)),'[ChatGPT] EXACT-HEAD PREMERGE GREEN WITH DISPOSITIONS (1)');
  assert.equal(first(render(assess(inventory(),green,{sha,branch}))),'[ChatGPT] EXACT-HEAD PREMERGE GREEN');
});
test('D296 runs are listed again after attempts and any change fails closed',async()=>{
  const listed={...ok(a,7),status:'completed'};
  const read=(second)=>{
    let lists=0;const mock=api();
    const fetchImpl=async url=>{
      if(!url.includes('/actions/runs?'))return mock.fetchImpl(url);
      const runs=lists++?second:[listed];
      return {ok:true,json:async()=>({total_count:runs.length,workflow_runs:runs})};
    };
    return gate.fetchHistory({sha,branch,required:[a],token:'synthetic',fetchImpl});
  };
  const same=await read([listed]);
  assert.deepEqual([...same.attempts.keys()],['7/1']);
  for(const second of [[listed,ok(b,8)],[{...listed,run_attempt:2}],[{...listed,status:'in_progress'}],
    [{...listed,conclusion:'failure'}],[]])
    await assert.rejects(read(second),/D247_RUNS_CHANGED_DURING_READ/);
});
test('D296 dispatch cannot cancel the push run: concurrency group carries the event name',async()=>{
  const fs=await import('node:fs');
  const yml=fs.readFileSync(new URL('../.github/workflows/d247-premerge-note.yml',import.meta.url),'utf8');
  assert.match(yml,/^  group: d247-premerge-\$\{\{ github\.ref \}\}-\$\{\{ github\.event_name \}\}$/m);
});
