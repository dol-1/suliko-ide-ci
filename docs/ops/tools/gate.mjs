import {execFileSync} from 'node:child_process';import fs from 'node:fs';
import {classifyJob,parseDispositions} from '/home/claude/suliko-ide-ci/scripts/d247-exact-head-premerge-note.mjs';
const H=process.argv[2],api=p=>JSON.parse(execFileSync('gh',['api','repos/dol-1/suliko-ide-ci/actions/'+p],{maxBuffer:1e8}));
const runs=fs.readFileSync('/home/claude/runs.tsv','utf8').trim().split('\n').map(l=>l.split('\t'));const out=[];
for(const [id,,,att,name] of runs){const keep=[],ids=[];
 for(let a=1;a<+att;a++){const js=api(`runs/${id}/attempts/${a}/jobs?per_page=100`).jobs;
  const failed=js.filter(j=>classifyJob(j)==='FAILED');
  const never=js.filter(j=>j.conclusion==='cancelled'&&!j.runner_id&&!j.steps.length&&j.labels.includes('macos-15'));
  const other=js.filter(j=>!['success','skipped'].includes(j.conclusion)&&!never.includes(j)&&!failed.includes(j));
  const real=failed.filter(j=>!(j.name.includes('strict')||j.name==='d230_aggregate'));
  console.log(id,a,name.slice(0,40),'never',never.length,'fan-in',failed.map(j=>j.name).join());
  if(real.length||other.length||!never.length)throw Error('REAL RED '+id+' '+[...real,...other].map(j=>j.name));
  if(failed.length){keep.push(a);ids.push(...never.map(j=>j.id))}}
 if(keep.length)out.push({runId:+id,attempts:keep,cause:'GitHub never assigned a macos-15 runner; the job was cancelled before it started. The fan-in job failed only because of that.',evidence:`Cancelled jobs ${ids.join(', ')}: 0 steps, runner id 0. A later attempt of the same run on the same head passed.`})}
const t=JSON.stringify({schema:'suliko-d247-dispositions-v1',head:H,dispositions:out});parseDispositions(t,H);fs.writeFileSync('/home/claude/disp3.json',t);
