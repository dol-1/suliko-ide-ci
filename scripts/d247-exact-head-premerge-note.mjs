// D247: exact-head public GitHub Actions premerge note generator, NO merge/release.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const REPO='dol-1/suliko-ide-ci';
const SHA=/^[a-f0-9]{40}$/;
const WORKFLOW=/^\.github\/workflows\/[a-zA-Z0-9_.-]+\.ya?ml$/;
const pathOf=run => String(run?.path??'').split('@',1)[0];
// The gate's own workflow. Its workflow_dispatch runs are how this note is generated, so they are
// never the candidate run; the push run with its fixtures job stays required on the exact head.
const SELF='.github/workflows/d247-premerge-note.yml';
const SELF_EVIDENCE_JOB='source-evidence',SELF_FIXTURES_JOB='negative-fixtures';
const ownDispatch=run => pathOf(run)===SELF&&run.event==='workflow_dispatch';
const safeRun=run => Number.isSafeInteger(run?.id)&&run.id>0 &&
  Number.isSafeInteger(run?.run_attempt)&&run.run_attempt>0;
// D296: every run and every attempt on the exact head is inspected at job level.
export const DISPOSITION_SCHEMA='suliko-d247-dispositions-v1';
const RUN_FAILED=new Set(['failure','timed_out','startup_failure']);
const RUN_DONE=new Set([...RUN_FAILED,'success','cancelled','skipped','neutral']);
const TIMEOUT_NOTE=/exceeded the maximum execution time/i;
// No control/bidi characters, table or HTML syntax, or mentions in operator text.
const TEXT=/^[^\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff|<>`@]{10,500}$/;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const exactKeys=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).sort().join()===[...keys].sort().join();
export function parseDispositions(text,sha) {
  if(text===undefined||text===null||text==='')return [];
  assert(typeof text==='string'&&text.length<=16384,'D247_DISPOSITION_TOO_LARGE');
  let data;
  try{data=JSON.parse(text)}catch{assert.fail('D247_DISPOSITION_NOT_JSON')}
  assert(exactKeys(data,['schema','head','dispositions']),'D247_DISPOSITION_SHAPE');
  assert(data.schema===DISPOSITION_SCHEMA,'D247_DISPOSITION_SCHEMA');
  assert(SHA.test(sha)&&data.head===sha,'D247_DISPOSITION_NOT_EXACT_HEAD');
  const list=data.dispositions;
  assert(Array.isArray(list)&&list.length>0&&list.length<=20,'D247_DISPOSITION_LIST');
  for(const d of list){
    assert(exactKeys(d,['runId','attempts','cause','evidence']),'D247_DISPOSITION_ENTRY_SHAPE');
    assert(positive(d.runId),'D247_DISPOSITION_RUN_ID');
    assert(Array.isArray(d.attempts)&&d.attempts.length>0&&d.attempts.every(positive)&&
      new Set(d.attempts).size===d.attempts.length,'D247_DISPOSITION_ATTEMPTS');
    for(const field of [d.cause,d.evidence])
      assert(typeof field==='string'&&TEXT.test(field)&&field.trim().length>=10,'D247_DISPOSITION_TEXT');
  }
  assert(new Set(list.map(d=>d.runId)).size===list.length,'D247_DISPOSITION_DUPLICATE_RUN');
  return list;
}
export function classifyJob(job) {
  assert(job!==null&&typeof job==='object'&&positive(job.id)&&typeof job.name==='string'&&job.name&&
    typeof job.status==='string'&&Array.isArray(job.steps)&&
    (job.runner_id===null||Number.isSafeInteger(job.runner_id)),'D247_JOB_UNREADABLE');
  if(job.steps.some(s=>s?.conclusion==='failure'||s?.conclusion==='timed_out'))return 'FAILED';
  if(job.status!=='completed')return 'PENDING';
  if(job.conclusion==='skipped')return 'SKIPPED';
  const assigned=job.runner_id>0||Boolean(job.runner_name);
  const executed=job.steps.some(s=>s?.status==='in_progress'||
    ['success','cancelled','neutral'].includes(s?.conclusion));
  if(!assigned&&!executed)return 'NOT-RUN';
  if(job.conclusion==='failure'||job.conclusion==='timed_out')return 'FAILED';
  if(job.conclusion==='success'||job.conclusion==='neutral')return 'PASSED';
  assert(job.conclusion==='cancelled','D247_JOB_CONCLUSION_UNKNOWN');
  // A job timeout is reported as "cancelled"; only the annotation tells it apart.
  assert(Array.isArray(job.annotations)&&job.annotations.every(a=>typeof a==='string'),
    'D247_JOB_ANNOTATIONS_UNREADABLE');
  return job.annotations.some(a=>TIMEOUT_NOTE.test(a))?'FAILED':'CANCELLED';
}
// All findings for one required workflow across every exact-head run and attempt.
function inspect(runs,attempts,isCandidate) {
  const found=[],passed=new Set(),succeeded=[],skipped=new Set();
  for(const run of runs){
    const own=ownDispatch(run);
    for(let attempt=1;attempt<=run.run_attempt;attempt++){
      const record=attempts.get(run.id+'/'+attempt);
      assert(record&&Array.isArray(record.jobs),'D247_ATTEMPT_DATA_MISSING');
      const done=record.status==='completed';
      assert(done?RUN_DONE.has(record.conclusion):typeof record.status==='string'&&record.status,
        'D247_ATTEMPT_UNREADABLE');
      if(done&&record.conclusion==='success'&&isCandidate(run))succeeded.push({id:run.id,attempt});
      const add=(cls,job,extra)=>found.push({cls,runId:run.id,attempt,job,...extra});
      let failed=0,notRun=0;
      for(const job of record.jobs){
        // Own dispatch: only the evidence job is ignored; a failed fixtures job still blocks.
        if(own&&job.name===SELF_EVIDENCE_JOB)continue;
        const cls=classifyJob(job);
        if(cls==='PASSED')passed.add(job.name);
        else if(cls!=='SKIPPED')add(cls,job.name);
        // The gate's own evidence job runs only on dispatch, so its skip says nothing.
        else if(!(pathOf(run)===SELF&&job.name===SELF_EVIDENCE_JOB))skipped.add(job.name);
        if(cls==='FAILED')failed++;
        if(cls==='NOT-RUN')notRun++;
      }
      if(own){
        // The run-level status of an own dispatch only reflects the evidence job.
        if(record.jobs.length===0&&done)
          assert(record.conclusion==='cancelled'||record.conclusion==='skipped'||
            RUN_FAILED.has(record.conclusion),'D247_NO_JOBS_UNREADABLE');
      }
      else if(!done)add('PENDING','(attempt not completed)');
      else if(RUN_FAILED.has(record.conclusion)&&failed===0&&notRun===0)
        add('FAILED','(attempt '+record.conclusion+' without a failed job)');
      else if(record.jobs.length===0){
        assert(record.conclusion==='cancelled'||record.conclusion==='skipped','D247_NO_JOBS_UNREADABLE');
        if(record.conclusion==='cancelled')add('CANCELLED','(cancelled before any job)',{noJob:true});
      }
    }
  }
  // NOT-RUN is closed only by real execution of the same job on the same SHA, never by text.
  // A cancelled job is closed only by a pass of the same job name; it stays listed either way.
  // A run cancelled before any job has no job to match and needs only a newer completed success.
  const newer=f=>succeeded.some(s=>s.id>f.runId||(s.id===f.runId&&s.attempt>f.attempt));
  // Skipped jobs are reported, never judged: only those that passed nowhere on this SHA.
  return {skipped:[...skipped].filter(name=>!passed.has(name)),
    found:found.filter(f=>!(f.cls==='NOT-RUN'&&passed.has(f.job)))
      .map(f=>f.cls==='CANCELLED'?{...f,closed:f.noJob?newer(f):passed.has(f.job)}:f)};
}
function validateInventory(inventory,sha,branch) {
  assert(SHA.test(sha),'D247_BAD_HEAD_SHA');
  assert(typeof branch==='string'&&branch.length>0&&branch!=='main'&&branch.length<=200,'D247_BAD_FEATURE_BRANCH');
  assert(inventory?.schema==='suliko-d217-affected-workflows-v1','D247_D217_SCHEMA');
  assert(inventory.head===sha && inventory.branch===branch,'D247_D217_NOT_EXACT_HEAD');
  assert(SHA.test(inventory.base)&&inventory.base!==sha,'D247_BASE_INVALID');
  const req=inventory.mustCheckExactHead;
  assert(Array.isArray(req)&&req.length>0&&req.length<=180,'D247_EMPTY_OR_LARGE_REQUIRED_SET');
  assert(req.every(x=>typeof x==='string'&&WORKFLOW.test(x)),'D247_BAD_REQUIRED_WORKFLOW');
  assert(new Set(req).size===req.length,'D247_DUPLICATE_REQUIRED');
  assert(Array.isArray(inventory.blockedByUnrunnable),'D247_MISSING_RUNNABILITY_INVENTORY');
  return req;
}
export function assess(inventory,runs,{sha,branch,attempts,dispositions=[]}) {
  const required=validateInventory(inventory,sha,branch);
  assert(Array.isArray(runs)&&runs.length<=5000,'D247_RUNS_INVALID');
  assert(attempts instanceof Map,'D247_JOB_HISTORY_REQUIRED');
  const blocked=new Set(inventory.blockedByUnrunnable.map(x=>x.workflow));
  const covers=new Map(dispositions.map(d=>[d.runId,d]));
  const used=new Set();
  const rows=[],history=[],skipped=[];
  for (const workflow of required) {
    // History counts every exact-SHA run, whatever its branch or event.
    const every=runs.filter(r=>r?.head_sha===sha && pathOf(r)===workflow);
    assert(every.every(safeRun),'D247_RUN_UNREADABLE');
    const unique=[...new Map([...every].sort((a,b)=>a.run_attempt-b.run_attempt).map(r=>[r.id,r])).values()];
    const isCandidate=r=>r.head_branch===branch &&
      (r.event==='push'||r.event==='workflow_dispatch') && !ownDispatch(r);
    const candidates=every.filter(isCandidate);
    candidates.sort((a,b)=>b.id-a.id || b.run_attempt-a.run_attempt);
    const run=candidates[0]??null;
    const inspected=inspect(unique,attempts,isCandidate);
    if(inspected.skipped.length)skipped.push({workflow,jobs:inspected.skipped});
    const found=inspected.found.map(f=>{
      const d=f.cls==='FAILED'?covers.get(f.runId):undefined;
      const disposition=d?.attempts.includes(f.attempt)?d:null;
      if(disposition)used.add(f.runId+'/'+f.attempt);
      return {...f,workflow,disposition};
    });
    history.push(...found);
    const open=found.some(f=>f.cls==='FAILED'&&!f.disposition);
    const notRun=found.some(f=>f.cls==='NOT-RUN');
    const pending=found.some(f=>f.cls==='PENDING');
    const unfinished=found.some(f=>f.cls==='CANCELLED'&&!f.closed);
    let verdict;
    if(blocked.has(workflow))verdict='BLOCKED';
    else if(run===null)verdict=open?'RED-HISTORY':'MISSING';
    else if(run.status!=='completed')verdict='PENDING';
    else if(run.conclusion!=='success')verdict=notRun&&!open?'NOT-RUN':'RED';
    else if(workflow===SELF&&!attempts.get(run.id+'/'+run.run_attempt).jobs
      .some(j=>j.name===SELF_FIXTURES_JOB&&classifyJob(j)==='PASSED'))verdict='MISSING';
    else verdict=open?'RED-HISTORY':notRun?'NOT-RUN':pending?'PENDING':unfinished?'INCOMPLETE':'GREEN';
    rows.push({workflow,verdict,id:run?.id??null,attempt:run?.run_attempt??null,
      conclusion:run?.conclusion??null,status:run?.status??null});
  }
  for(const d of dispositions)
    for(const attempt of d.attempts)
      assert(used.has(d.runId+'/'+attempt),'D247_DISPOSITION_MATCHES_NO_FAILURE_'+d.runId+'_'+attempt);
  const green=rows.filter(x=>x.verdict==='GREEN').length;
  return {green:green===rows.length,sha,branch,base:inventory.base,rows,history,skipped,dispositions,
    passed:green,total:rows.length,waived:used.size};
}
const cell=text=>String(text).replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e|<>`@]/g,' ').slice(0,200);
export function render(result,{at='source-check'}={}) {
  // A waived failure must be visible in the first line, never read as a clean GREEN.
  const state=!result.green?'BLOCKED':result.waived?'GREEN WITH DISPOSITIONS ('+result.waived+')':'GREEN';
  const head='[ChatGPT] EXACT-HEAD PREMERGE '+state;
  const lines=[head,
    'Generated at: '+at,
    'Repository: '+REPO,
    'Feature branch: '+result.branch,
    'Exact source HEAD: '+result.sha,
    'Reviewed D217 merge base: '+result.base,
    'Actual workflow outcomes: '+result.passed+'/'+result.total+' GREEN',
    '| D217 required workflow | Result | GitHub Actions run | Attempt | Conclusion |',
    '| --- | --- | --- | --- | --- |'];
  for (const r of result.rows) {
    const link=r.id===null?'MISSING':'https://github.com/'+REPO+'/actions/runs/'+r.id;
    lines.push('| '+r.workflow+' | '+r.verdict+' | '+link+' | '+
      (r.attempt===null?'—':r.attempt)+' | '+(r.conclusion??(r.status??'MISSING'))+' |');
  }
  if(result.history.length){
    lines.push('','Exact-head job history (every run and attempt):',
      '| Workflow | Run | Attempt | Job | Finding | Disposition |',
      '| --- | --- | --- | --- | --- | --- |');
    for(const f of result.history)
      lines.push('| '+f.workflow+' | https://github.com/'+REPO+'/actions/runs/'+f.runId+'/attempts/'+f.attempt+
        ' | '+f.attempt+' | '+cell(f.job)+' | '+f.cls+' | '+
        (f.disposition?'run '+f.runId:f.cls==='FAILED'?'NONE':
          f.cls==='CANCELLED'?(f.closed?'closed':'OPEN'):'n/a')+' |');
  }
  if(result.skipped.length)
    lines.push('','SKIPPED, not proven (does not block; some jobs are skipped by design): '+
      result.skipped.map(s=>s.workflow+': '+s.jobs.map(cell).join(', ')).join('; '));
  if(result.dispositions.length){
    lines.push('','Written dispositions accepted for failed history:');
    for(const d of result.dispositions)
      lines.push('- run '+d.runId+' attempts '+d.attempts.join(',')+' — cause: '+d.cause+
        ' — evidence: '+d.evidence);
  }
  if(!result.green){
    lines.push('MISSING/RED/RED-HISTORY/NOT-RUN/PENDING/INCOMPLETE/BLOCKED: '+
      result.rows.filter(x=>x.verdict!=='GREEN').map(x=>x.workflow+'='+x.verdict).join(', '));
    lines.push('NO MERGE: every required exact-head workflow must truly complete success; older SHA, old attempt, skipped, cancelled, and missing never count as GREEN.');
  }else{
    lines.push('Every D217 required exact-head workflow is completed/success. This note alone is NOT merge authorization: review, SHA lock, required native/QA evidence and postmain remain separate gates.');
  }
  return lines.join('\n')+'\n';
}
async function getJson(url,token,fetchImpl) {
  const response=await fetchImpl(url,{headers:{Authorization:'Bearer '+token,
    Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},redirect:'error'});
  if(!response.ok)throw Error('D247_GITHUB_API_HTTP_'+response.status);
  return response.json();
}
const API='https://api.github.com/repos/'+REPO;
// Complete or nothing: the collected count must equal total_count.
async function fetchAll(url,key,maxPages,token,fetchImpl) {
  const out=new Map();
  for(let page=1;page<=maxPages;page++){
    const body=await getJson(url+'per_page=100&page='+page,token,fetchImpl);
    if(!Array.isArray(body?.[key])||!Number.isSafeInteger(body.total_count))
      throw Error('D247_GITHUB_API_SHAPE');
    for(const item of body[key]){
      if(!positive(item?.id))throw Error('D247_GITHUB_API_SHAPE');
      out.set(item.id,item);
    }
    if(body[key].length<100){
      if(out.size!==body.total_count)throw Error('D247_GITHUB_API_TRUNCATED');
      return [...out.values()];
    }
  }
  throw Error('D247_PAGINATION_LIMIT_FAIL_CLOSED');
}
export async function fetchExactRuns({sha,branch,token,fetchImpl=fetch}) {
  assert(SHA.test(sha)&&branch&&typeof token==='string'&&token.length>0,'D247_LIVE_CREDENTIALS_OR_HEAD');
  // GitHub returns at most 1000 filtered runs; more shows up as TRUNCATED or PAGINATION.
  const runs=await fetchAll(API+'/actions/runs?head_sha='+sha+'&','workflow_runs',10,token,fetchImpl);
  return runs.filter(x=>x.head_sha===sha);
}
async function fetchAnnotations(jobId,token,fetchImpl) {
  const out=[];
  for(let page=1;page<=5;page++){
    const body=await getJson(API+'/check-runs/'+jobId+'/annotations?per_page=100&page='+page,token,fetchImpl);
    if(!Array.isArray(body))throw Error('D247_GITHUB_API_SHAPE');
    out.push(...body.map(a=>String(a?.message??'')));
    if(body.length<100)return out;
  }
  throw Error('D247_PAGINATION_LIMIT_FAIL_CLOSED');
}
export async function fetchAttempts({sha,runs,required,token,fetchImpl=fetch}) {
  const wanted=new Set(required),out=new Map();
  let budget=400;
  for(const run of runs){
    if(run.head_sha!==sha||!wanted.has(pathOf(run)))continue;
    assert(safeRun(run),'D247_RUN_UNREADABLE');
    for(let attempt=1;attempt<=run.run_attempt;attempt++){
      assert(--budget>=0,'D247_ATTEMPT_LIMIT_FAIL_CLOSED');
      const url=API+'/actions/runs/'+run.id+'/attempts/'+attempt;
      const info=await getJson(url,token,fetchImpl);
      assert(info?.id===run.id&&info.run_attempt===attempt&&info.head_sha===sha,
        'D247_ATTEMPT_MISMATCH');
      const jobs=await fetchAll(url+'/jobs?','jobs',10,token,fetchImpl);
      for(const job of jobs){
        assert(job.run_id===run.id&&job.head_sha===sha,'D247_JOB_MISMATCH');
        if(job.conclusion==='cancelled'&&job.runner_id>0)
          job.annotations=await fetchAnnotations(job.id,token,fetchImpl);
        else if(job.conclusion==='cancelled')job.annotations=[];
      }
      out.set(run.id+'/'+attempt,{status:info.status,conclusion:info.conclusion,jobs});
    }
  }
  return out;
}
const snapshot=runs=>runs.map(r=>[r.id,r.run_attempt,r.status,r.conclusion].join(':')).sort().join();
// A run or rerun started while attempts were being read would be invisible, so list again.
export async function fetchHistory({sha,branch,required,token,fetchImpl=fetch}) {
  const runs=await fetchExactRuns({sha,branch,token,fetchImpl});
  const attempts=await fetchAttempts({sha,runs,required,token,fetchImpl});
  const after=await fetchExactRuns({sha,branch,token,fetchImpl});
  assert(snapshot(after)===snapshot(runs),'D247_RUNS_CHANGED_DURING_READ');
  return {runs,attempts};
}
async function main(){
  const args=process.argv.slice(2),value=key=>{const idx=args.indexOf(key);return idx<0?null:args[idx+1]};
  const input=value('--inventory'),branch=value('--branch')??process.env.GITHUB_REF_NAME;
  const sha=value('--head')??process.env.GITHUB_SHA;
  if(!input||!fs.existsSync(input))throw Error('D247_D217_FILE_REQUIRED');
  const inventory=JSON.parse(fs.readFileSync(input,'utf8'));
  const given=value('--dispositions');
  assert(!(given&&process.env.D247_DISPOSITIONS),'D247_DISPOSITION_TWO_SOURCES');
  const dispositions=parseDispositions(
    given?fs.readFileSync(given,'utf8'):process.env.D247_DISPOSITIONS,sha);
  let runs,attempts;
  if(args.includes('--live')){
    if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!==REPO)
      throw Error('D247_PUBLIC_ACTIONS_ONLY');
    const token=process.env.GITHUB_TOKEN;
    const required=validateInventory(inventory,sha,branch);
    ({runs,attempts}=await fetchHistory({sha,branch,required,token}));
  }else{
    const file=value('--runs');
    if(!file)throw Error('D247_RUNS_FIXTURE_REQUIRED');
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    runs=data.workflow_runs;
    assert(Array.isArray(data.attempts),'D247_JOB_HISTORY_REQUIRED');
    attempts=new Map(data.attempts.map(a=>[a.runId+'/'+a.attempt,a]));
  }
  const result=assess(inventory,runs,{sha,branch,attempts,dispositions});
  process.stdout.write(render(result,{at:new Date().toISOString()}));
  if(!result.green)process.exitCode=1;
}
if(process.argv[1]?.endsWith('d247-exact-head-premerge-note.mjs'))main().catch(e=>{
  console.error('D247_FAIL_CLOSED_'+(e?.message??'UNEXPECTED'));
  process.exitCode=1;
});
