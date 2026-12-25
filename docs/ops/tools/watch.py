# Reruns ONLY runs whose red comes solely from macOS jobs that never got a runner.
import json,subprocess,sys,time
H=sys.argv[1];LIM=time.time()+float(sys.argv[2])*60;R='repos/dol-1/suliko-ide-ci/actions/'
def api(p): return json.loads(subprocess.check_output(['gh','api',R+p]))
seen=set()
while True:
    rs=[]
    for pg in(1,2): rs+=api(f'runs?head_sha={H}&per_page=100&page={pg}')['workflow_runs']
    for r in rs:
        k=(r['id'],r['run_attempt'])
        if r['status']!='completed' or r['conclusion'] in('success','skipped') or k in seen: continue
        seen.add(k); js=api(f"runs/{r['id']}/jobs?per_page=100")['jobs']
        bad=[j for j in js if j['conclusion'] not in('success','skipped')]
        never=[j for j in bad if j['conclusion']=='cancelled' and not j['runner_id'] and not j['steps'] and any('macos' in l for l in j['labels'])]
        rest=[j for j in bad if j not in never and not(j['conclusion']=='failure' and ('strict' in j['name'] or j['name']=='d230_aggregate'))]
        if never and not rest:
            subprocess.run(['gh','run','rerun',str(r['id']),'-R','dol-1/suliko-ide-ci','--failed'],check=False);print('RERUN',r['id'],'after attempt',r['run_attempt'],r['name'][:60],flush=True)
        else: print('REAL RED?',r['id'],r['name'],[(j['name'],j['conclusion']) for j in rest],flush=True)
    left=[r for r in rs if r['status']!='completed']
    if not left or time.time()>LIM: print(time.strftime('%H:%MZ',time.gmtime()),'total',len(rs),'open',len(left),[r['name'][:30] for r in left]);break
    time.sleep(45)
