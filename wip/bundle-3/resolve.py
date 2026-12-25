#!/usr/bin/env python3
"""WIP bundle 3: conflict resolutions and follow-up edits, tested locally on 2026-12-25. Never merge this folder.
Start from work/bundle-3 2bef3845. Run in the worktree root, then git add -A and test. Local final tree was 486c9df6.
4: git merge --squash 287837f9 ; resolve.py 4
5: git show 581cf1c9:docs/ops/OWNER-TRIAL.ka.md > docs/ops/OWNER-TRIAL.ka.md, then update its text by hand ; resolve.py 5
6: git merge --squash 461d055e ; resolve.py 6   (tested with 306e9a26, which lacks only one test line)
7: git diff ac31b4a6 e048ef93 | git apply --3way --index ; resolve.py 7a ; git add -A ;
   git apply --index with the reviewed d258-proof.patch ; resolve.py 7b
"""
import re,sys
C=re.compile(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',re.S)
def edit(p,f):
    s=open(p,encoding='utf-8',newline='').read(); s=f(s); open(p,'w',encoding='utf-8',newline='').write(s)
def sub(p,*prs):
    def f(s):
        for a,b in prs:
            if s.count(a)!=1 and b in s: continue  # already there
            assert s.count(a)==1,(p,a[:70],s.count(a)); s=s.replace(a,b)
        return s
    edit(p,f)
def conflict(p,*fs):
    i=iter(fs)
    edit(p,lambda s:C.sub(lambda m:next(i)(m.group(1),m.group(2)),s))
ours=lambda o,t:o
theirs=lambda o,t:t
both=lambda o,t:o+t
D3Y,D3T='.github/workflows/d300-macos-small-gates.yml','scripts/d300-macos-small-gates.test.mjs'
EI,SP='scripts/easy-install.test.mjs','scripts/setup-preflight.mjs'
UP,PR='scripts/d258-plugin-upgrade.test.mjs','scripts/d258-native-upgrade-proof.mjs'
step=sys.argv[1]
if step=='4':
    # 270 of bundle-2 plus one 10-minute step
    conflict(D3Y,lambda o,t:'    timeout-minutes: 280\n')
    sub(D3T,('timeout-minutes: 270\\n','timeout-minutes: 280\\n'))
    conflict('scripts/d165-native-one-command.mjs',both)
    # CodeQL: no lstat then read by name, no temporary path in a shell command line
    sub(SP,(''' if(fs.lstatSync(file).isSymbolicLink())throw Error("link");
 const st=fs.statSync(file);
 if(!st.isFile()||st.size<1||st.size>max)throw Error("not a regular file");
 return fs.readFileSync(file);
''',''' // Checked and read by one open descriptor, as in d165-user-provision.mjs. Windows has no O_NOFOLLOW.
 if(!fs.constants.O_NOFOLLOW&&fs.lstatSync(file).isSymbolicLink())throw Error("link");
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
 try{
  const st=fs.fstatSync(fd);
  if(!st.isFile()||st.size<1||st.size>max)throw Error("not a regular file");
  return fs.readFileSync(fd);
 }finally{fs.closeSync(fd)}
'''))
    sub(EI,('''const tree=d=>names(d).map(f=>{
 const at=path.join(d,f),s=fs.lstatSync(at);
 return f+"|"+s.mode+"|"+s.mtimeMs+"|"+(s.isSymbolicLink()?fs.readlinkSync(at):s.isFile()?sha(fs.readFileSync(at)):"");
});
''','''// Opened once and examined through the descriptor. A link is not followed, and only its own entry is read.
const tree=d=>names(d).map(f=>{
 const at=path.join(d,f),line=(s,what)=>f+"|"+s.mode+"|"+s.mtimeMs+"|"+what;let fd;
 try{fd=fs.openSync(at,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW)}
 catch(e){if(e.code!=="ELOOP")throw e;const to=fs.readlinkSync(at);return line(fs.lstatSync(at),to)}
 try{const s=fs.fstatSync(fd);return line(s,s.isFile()?sha(fs.readFileSync(fd)):"")}finally{fs.closeSync(fd)}
});
// bash reads the text from stdin: no path of this computer becomes part of a shell command line.
const bash=(input,args=[],over={})=>spawnSync("bash",args,{encoding:"utf8",...over,input});
'''),
    ('spawnSync("bash",["-nc",line]).status','bash(line,["-n"]).status'),
    ('spawnSync("bash",["-c",line+"\\nnode --version"],{encoding:"utf8",env:','bash(line+"\\nnode --version",[],{env:'),
    (''' r=spawnSync("bash",["-c",'unset HOME; exec bash "$@"',"x",path.join(bundle,"scripts","suliko-setup.sh"),"--dry-run"],{encoding:"utf8"});
''',''' const {HOME:_unset,...homeless}=process.env;
 r=spawnSync("bash",[path.join(bundle,"scripts","suliko-setup.sh"),"--dry-run"],{encoding:"utf8",env:homeless});
'''),
    (''' const r=spawnSync("bash",["-euo","pipefail","-c",'umask 077; asset="$1"; . "$2"; '+call,"x",system==="mac"?"x.dmg":"x.AppImage",path.join(bundle,"scripts","suliko-shortcut.sh")],
  {encoding:"utf8",env:''',''' const r=bash('umask 077; asset="$1"; . "$2"; '+call,["-euo","pipefail","-s",system==="mac"?"x.dmg":"x.AppImage",path.join(bundle,"scripts","suliko-shortcut.sh")],
  {env:'''),
    ('''.mode&0o100);command="'"+path.join(at,"Contents/MacOS/suliko-ide")+"'";\n''','.mode&0o100);\n'),
    ('''  assert.equal(spawnSync("bash",["-c",command],{env:{PATH:process.env.PATH,HOME:h},cwd:"/"}).status,0);
''','''  const from={env:{PATH:process.env.PATH,HOME:h},cwd:"/"};
  assert.equal((command?bash(command,[],from):spawnSync(path.join(at,"Contents/MacOS/suliko-ide"),[],from)).status,0);
'''))
elif step=='5':
    sub('docs/release/PILOT-BUNDLE.md',("D-165 runs it against BB's published server, not against the desktop app that the launcher starts.","D-165 runs it against BB's published server on the three systems, and against the desktop app that the launcher starts on Linux only."))
elif step=='6':
    seven=lambda x:[l for l in x.splitlines(True) if l.startswith('7. ')][0]
    keep=lambda o,t:o.replace(seven(o),seven(t))  # rc2-build's points, the owner's plugin decision as point 7
    conflict('docs/release/RC2-DECISION.md',keep,keep)
    P='scripts/d165-user-provision.mjs'
    conflict(P,lambda o,t:t.splitlines(True)[0]+o.splitlines(True)[1],theirs)
    sub(P,(' if(!/^SULIKO-IDE-OWN-PROVISION-v1 [a-f0-9]{64}$/.test(m))fail(',' if(!SETUP_MARKER_PATTERN.test(m))fail('),
        ('"launch-suliko.sh",".suliko-owned-v1",path.basename','"launch-suliko.sh",SETUP_MARKER_NAME,path.basename'))
    conflict('scripts/d198-doctor-live.mjs',lambda o,t:o+''.join(t.splitlines(True)[1:]),lambda o,t:t.replace('profileHardened:true','profileHardened'))
    conflict('scripts/suliko-doctor.mjs',lambda o,t:o+'}\n'+t)
    conflict('scripts/suliko-stage-linux.sh',lambda o,t:o.replace('"--check-remove-stage" )','"--check-remove-stage" && "$1" != "--refresh-launcher" )'))
    conflict('tests/doctor/doctor.test.mjs',lambda o,t:o+t.splitlines(True)[1],
        lambda o,t:o.replace("status:'running'}]}))\");","status:'running'},\" +")+''.join(t.splitlines(True)[2:]))
    # easy-install and policy-final each add a 10-minute step: 280 + 10
    sub(D3Y,('\n    timeout-minutes: 280\n','\n    timeout-minutes: 290\n')); sub(D3T,('timeout-minutes: 280\\n','timeout-minutes: 290\\n'))
    sub('scripts/pilot-bundle.test.mjs',('sha(fs.readFileSync(b.candidate)))),"unclassified"','sha(fs.readFileSync(b.candidate)))),"candidate-source-not-reviewed"'))
    # rc2-build's record needs a review reference
    sub(UP,('digest:c.sha})+",\\n"));','digest:c.sha,\n  review:"https://gitlab.com/dol-1-group/suliko-ide/-/issues/1#note_1"})+",\\n"));'),
        ('assert.ok(fs.lstatSync(command).isFile());assert.match(fs.readFileSync(command,"utf8"),/exec bash "\\$setup\\/launch-suliko\\.sh"/)}','assert.match(fs.readFileSync(command,"utf8"),/exec bash "\\$setup\\/launch-suliko\\.sh"/);assert.ok(fs.lstatSync(command).isFile())}'))
    sub('scripts/d112-plugin-policy.test.mjs',('  for(let i=0;i<100&&!(fs.existsSync(done)&&fs.readFileSync(done,"utf8"));i++)','  const written=()=>{try{return fs.readFileSync(done,"utf8")}catch{return ""}};\n  for(let i=0;i<100&&!written();i++)'))
    # Setup now also reads config/bb-compat before its first change, so the check must name a missing one.
    sub(SP,(' const before=found.length;let known,approved;',''' // The launcher's plugin protection is made from this record.
 damaged("config/bb-compat/recorded-newer-bb.json",()=>plain(JSON.parse(readRegular(path.join(repoRoot,"config","bb-compat","recorded-newer-bb.json"),200000).toString("utf8")).builtins));
 const before=found.length;let known,approved;'''))
    sub(EI,('["scripts","marketplace"])fs.cpSync','["scripts","marketplace","config/bb-compat"])fs.cpSync'),
    (''' const lock=path.join(bundle,"scripts/d197-bb-cli-lock/package-lock.json"),bytes=fs.readFileSync(lock);
 fs.appendFileSync(lock,"\\n");
 let r=check(newHome());assert.deepEqual(ids(r),["bundle-damaged"]);assert.match(r.stdout,/package-lock\\.json/);
 fs.writeFileSync(lock,bytes);
''',''' let r;
 for(const [file,change] of [["scripts/d197-bb-cli-lock/package-lock.json",f=>fs.appendFileSync(f,"\\n")],["config/bb-compat/recorded-newer-bb.json",f=>fs.rmSync(f)]]){
  const f=path.join(bundle,file),bytes=fs.readFileSync(f);
  change(f);r=check(newHome());fs.writeFileSync(f,bytes);
  assert.deepEqual(ids(r),["bundle-damaged"],file);assert.ok(r.stdout.includes(file),file);
 }
'''))
elif step=='7a':
    conflict(UP,ours)
elif step=='7b':
    sub(PR,(''' // The product names this cause "unclassified" today: its digest pin check throws without a category.
 unreviewed:{status:1,has:["D165_SAFE_PROVISION_CAUSE=candidate-source-not-reviewed|D165_SAFE_PROVISION_CAUSE=unclassified",
  "the installed version is unchanged"],
''',''' unreviewed:{status:1,has:["D165_SAFE_PROVISION_CAUSE=candidate-source-not-reviewed","the installed version is unchanged"],
'''),
    ('so Suliko turned it off"]},','so Suliko turned it off","Suliko\'s launcher was updated."]},'))
    sub('.github/workflows/d258-native-upgrade-proof.yml',("      - 'scripts/d258-plugin-upgrade.mjs'\n","      - 'scripts/d258-plugin-upgrade.mjs'\n      - 'scripts/d112-keep-plugins-off.mjs'\n      - 'scripts/d163-strict-native-plugin-state.mjs'\n"))
