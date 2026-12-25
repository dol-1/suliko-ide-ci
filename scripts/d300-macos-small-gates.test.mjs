// D300: the small macOS gates share one runner; nothing may drop out of that job unnoticed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {analyze,matchBranch,matchPath,readPushTrigger} from './d217-affected-workflows.mjs';
const DIR='.github/workflows/',SHARED='d300-macos-small-gates.yml';
const ORIGINS=['d058-preflight.yml','d058-portable-stage.yml','d059-doctor.yml','d059-live-ci.yml','d084-e1-portable-stage.yml',
 'd089-lock-spdx.yml','d112-newer-bb-refusal.yml','e1-3os-ownership-negatives.yml',
 'd169-fastcheck-property.yml','d190-docs-as-test-3os.yml','d273-uninstall-refusal.yml'];
// These two had only a macOS job, so the files are gone; their former paths stay here.
const RETIRED={'d084-macos-user-app-install.yml':['scripts/suliko-setup.sh','scripts/d058-stage-portable.mjs'],
 'd102-macos-staging-preview.yml':['scripts/suliko-macos-preview.sh','scripts/suliko-setup.sh']};
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
const shared=read(DIR+SHARED),trigger=readPushTrigger(shared);
const steps=shared.split(/^    steps:\n/m)[1].split(/^(?=      - )/m).filter(s=>/^      - /.test(s));
const named=start=>{
 const at=steps.findIndex(s=>s.startsWith('      - name: '+start));
 assert.ok(at>=0,start);
 return at;
};
test('D300 the shared job runs for every source path and branch of its origins',()=>{
 for(const f of ORIGINS){
  const origin=readPushTrigger(read(DIR+f));
  for(const branch of ['main','feat/a/b','fix/a','cc/a'])
   if(matchBranch(branch,origin))assert.ok(matchBranch(branch,trigger),f+' '+branch);
  // The own file of an origin holds no macOS step any more, so only its other paths count.
  for(const p of origin.paths.filter(p=>p!==DIR+f))
   assert.ok(trigger.paths.includes(p)||matchPath(p.replaceAll('**','x'),trigger.paths),f+' '+p);
 }
 for(const [f,paths] of Object.entries(RETIRED)){
  assert.ok(!fs.existsSync(new URL('../'+DIR+f,import.meta.url)),f+' would queue for macOS again');
  for(const p of paths)assert.ok(trigger.paths.includes(p),f+' '+p);
 }
 // D-295 has no origin workflow; the uninstall that it runs also uses the provisioning script.
 for(const p of ['scripts/d295-manual-uninstall.test.mjs','site/docs/install.en.md','site/docs/install.ka.md',
  'scripts/suliko-setup.sh','scripts/d165-user-provision.mjs'])assert.ok(trigger.paths.includes(p),p);
 const files=Object.fromEntries([...ORIGINS,SHARED].map(f=>[DIR+f,read(DIR+f)]));
 for(const changed of ['scripts/suliko-setup.sh','scripts/d089-os-lock-subset.mjs','scripts/d112-bb-data-guard.mjs',
  'plugins/suliko-hello/pnpm-lock.yaml','scripts/d169-pure-fuzz.mjs','scripts/d190-doc-command-guard.mjs',
  'scripts/d273-uninstall-refusal.test.mjs','scripts/d197-bb-cli-lock/package-lock.json','scripts/suliko-doctor.mjs',
  'config/bb-compat/recorded-newer-bb.json','tests/doctor/doctor.test.mjs',DIR+SHARED])
  assert.ok(analyze([changed],files,'fix/x').featureRunnable.some(x=>x.workflow===DIR+SHARED),changed);
});
test('D300 one standard macOS runner, none left in the origins',()=>{
 assert.deepEqual(shared.match(/runs-on: .*/g),['runs-on: macos-15']);
 // D273 keeps one macOS job: only it proves on the pushed commit that the genuine signed app is removed
 // and that re-signed or tampered copies are refused. It must not become conditional.
 const own='  macos-official-identity:\n    if: github.repository == \'dol-1/suliko-ide-ci\'\n    runs-on: macos-15\n';
 const official=read(DIR+'d273-uninstall-refusal.yml');
 assert.equal(official.split(own).length,2);
 assert.ok(official.split(own)[1].endsWith("          D292_OFFICIAL: '1'\n        run: node scripts/d273-uninstall-refusal.test.mjs\n"));
 for(const f of ORIGINS)assert.doesNotMatch(read(DIR+f).replace(own,''),/^(?!\s*#).*macos-\d/m,f);
 assert.match(shared,/^permissions:\n  contents: read\njobs:/m);
 assert.doesNotMatch(shared,/secrets\.|: write/);
});
test('D300 every gate runs after a failed one, and no failure can be hidden',()=>{
 assert.match(steps[0],/uses: actions\/checkout@[a-f0-9]{40}\n[\s\S]*persist-credentials: false/);
 for(const s of steps.slice(1))assert.match(s,/\n        if: \$\{\{ !cancelled\(\) \}\}\n/,s.split('\n')[0]);
 // Only the D-084 app launch may ignore a status: in its exit trap, and when it stops its own app.
 let rest=shared;
 for(const allowed of ['          cleanup() {\n            set +e\n',
  '          kill -TERM "$pid" >/dev/null 2>&1 || true\n          wait "$pid" >/dev/null 2>&1 || true\n          pid=""\n']){
  assert.equal(rest.split(allowed).length,2,allowed);
  assert.ok(steps[named('D-084 Official')].includes(allowed),allowed);
  rest=rest.replace(allowed,'');
 }
 assert.doesNotMatch(rest,/continue-on-error|\|\| true|set \+e/);
 // A hung gate must run into its own limit, never into the limit of the job, which would cancel the others.
 const limits=steps.flatMap(s=>/^        timeout-minutes: (\d+)$/m.exec(s)?.[1]??[]).map(Number);
 assert.equal(limits.length,steps.length-2);
 assert.ok(Number(/^    timeout-minutes: (\d+)$/m.exec(shared)[1])>=limits.reduce((a,b)=>a+b)+10);
});
test('D300 a fan-in that lost its macOS leg stays strict and does not claim macOS',()=>{
 for(const [f,job,needs] of [['d190-docs-as-test-3os.yml','strict-linux-windows','literal-docs-preflight'],
  ['d169-fastcheck-property.yml','strict_fan_in','parser-fuzz']]){
  const src=read(DIR+f),fan=src.split('\n  '+job+':\n')[1];
  assert.match(src,/^        os: \[ubuntu-24\.04, windows-2025\]$/m,f);
  assert.match(fan,/^    if: always\(\)/m,f);
  assert.ok(fan.includes('    needs: '+needs+'\n')&&fan.includes('MATRIX_RESULT: ${{ needs.'+needs+'.result }}'),f);
  assert.match(fan,/^          test "\$MATRIX_RESULT" = success(?:$| \|\| \{ echo '[^']+' >&2; exit 1; \}$)/m,f);
  assert.ok(fan.includes('macOS is a separate requirement, workflow D-300 on this commit'),f);
  assert.doesNotMatch(fan,/3 ?OS|three|all 3/i,f);
 }
});
test('D300 a check of these origins runs on macOS too, also one that is added later',()=>{
 for(const f of ['d169-fastcheck-property.yml','d190-docs-as-test-3os.yml','d273-uninstall-refusal.yml']){
  const commands=read(DIR+f).match(/\bnode (?:--\w+ )?scripts\/.*/g);
  assert.ok(commands.length>1,f);
  for(const c of commands)assert.ok(shared.includes(c+'\n'),f+' '+c);
 }
});
test('D300 each gate keeps its real check and its old environment',()=>{
 const gates=[
  ['D-058 Bash dry-run',['run: bash scripts/d058-preflight-posix.sh']],
  ['D-141 Preserve untracked app',['FORGED-OWNER-MARKER','ln -s "$HOME/ForeignApps"','d141-neg-macos',
   "test \"$(cat \"$HOME/ForeignApps/bb.app/SENTINEL\")\" = 'FOREIGN-MAC-SENTINEL'"]],
  ['D-102 Nonroot actual',["CI: 'true'",'test "$(xattr -p com.apple.quarantine "$qdst/file.txt")" = "$qvalue"',
   'test "$(PATH="$fake_bin:$PATH" id -u)" = 0','PATH="$fake_bin:$PATH" bash scripts/suliko-macos-preview.sh --dry-run',
   'D102 failed to reject symlinked Applications','codesign --verify --deep --strict "$app"','shasum -a 256 -c -',
   'D102 forged ownership must refuse uninstall','test ! -e "$marker"',"grep -qx 'foreign untouched'",'test "$elapsed" -lt 900']],
  ['D-084 Official',["BB_TELEMETRY: 'false'","BB_SERVER_BIND_HOST: '127.0.0.1'","BB_SERVER_PORT: '38893'","BB_HOST_DAEMON_PORT: '38894'",
   'd084-mac-user-home','trap cleanup EXIT','shasum -a 256 -c -','hdiutil attach -readonly','codesign --verify --deep --strict "$app"',
   '--proxy-server=http://127.0.0.1:9','sleep 15\n          kill -0 "$pid"','test ! -e "$app"\n          test ! -e "$dmg"','test "$elapsed" -lt 900']],
  ['D-059 Fixed schema',['run: node --test scripts/d059-live-ci-readonly.test.mjs']],
  ['D-059 Zero leak',['run: node --test tests/doctor/doctor.test.mjs\n']],
  ['D-112 Real setup scripts',["D112_REQUIRE: '1'",'run: node --test scripts/d112-newer-bb-refusal.test.mjs scripts/d112-plugin-policy.test.mjs\n']],
  ['D-058 Download official Mac',['d058-test-home','--download-verified','node scripts/d058-stage-portable.test.mjs']],
  ['D-084 Isolated macOS',['d084-fresh-mac-home','--stage\n','--remove-stage','--uninstall','test "$elapsed" -lt 900']],
  ['D-295 Run the documented',['run: node --test scripts/d295-manual-uninstall.test.mjs']],
  ['D-190 Fail if',['run: node scripts/d190-doc-command-guard.mjs --self-test\n']],
  ['D-190 Actually execute',['run: node scripts/d190-doc-command-guard.mjs\n']],
  ['D-273 Verify',['run: node scripts/d273-uninstall-refusal.test.mjs\n']],
  ['D-299 Refuse',['run: node --test scripts/d299-uninstall-foreign-files.test.mjs\n']],
  ['D-258 Replace',['run: node --test scripts/d258-plugin-upgrade.test.mjs\n']],
  ['D-169 Install exact',['--prefix "$RUNNER_TEMP/d169-fuzz"',"--ignore-scripts --no-audit --no-fund --save-exact 'fast-check@4.10.2'"]],
  ['D-169 Real 300-run',["CI: 'true'",'node --test scripts/d169-pure-fuzz.mjs\n']],
  ['D-089 Synthetic no-drift',['node --test scripts/d089-os-lock-subset.test.mjs']],
  ['D-089 Install frozen',['--frozen-lockfile --ignore-scripts','node scripts/d089-os-lock-subset.mjs']]];
 for(const [name,needles] of gates)for(const n of needles)assert.ok(steps[named(name)].includes(n),name+': '+n);
 assert.equal(steps.length,gates.length+2);
 // The first four used the Node of the runner image; D-089 installs into the checkout.
 const node=steps.findIndex(s=>s.includes('uses: actions/setup-node@'));
 for(const s of ['D-058 Bash','D-141','D-102','D-084 Official'])assert.ok(named(s)<node,s);
 assert.ok(node<named('D-059'));
 assert.equal(named('D-089 Install frozen'),steps.length-1);
});
// Exact settings: a needle that is merely present would not notice an added or changed line.
test('D300 the job, its checkout, its Node and every gate HOME and env are exactly as reviewed',()=>{
 const bare=s=>s.replace(/^ *#.*\n/gm,'');
 assert.equal(bare(shared.split(/^jobs:\n/m)[1].split(/^    steps:\n/m)[0]),
  "  macos-small-gates:\n    if: github.repository == 'dol-1/suliko-ide-ci'\n    runs-on: macos-15\n    timeout-minutes: 280\n");
 assert.doesNotMatch(shared,/^(?:env|defaults):/m);
 assert.equal(bare(steps[0]),'      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\n        with:\n          persist-credentials: false\n');
 assert.equal(bare(steps.find(s=>s.includes('uses: actions/setup-node@'))),
  "      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020\n        if: ${{ !cancelled() }}\n        with:\n          node-version: '22.19.0'\n          package-manager-cache: false\n");
 const settings={
  'D-102 Nonroot actual':{env:["CI: 'true'"],home:['export HOME="$RUNNER_TEMP/d102-owned-home"']},
  'D-141 Preserve':{home:['export HOME="$RUNNER_TEMP/d141-neg-macos"']},
  'D-084 Official':{env:["CI: 'true'","BB_TELEMETRY: 'false'","BB_SERVER_BIND_HOST: '127.0.0.1'","BB_SERVER_PORT: '38893'","BB_HOST_DAEMON_PORT: '38894'"],
   home:['export HOME="$RUNNER_TEMP/d084-mac-user-home"','HOME="$HOME" bash']},
  'D-112 Real setup scripts':{env:["D112_REQUIRE: '1'"]},
  'D-058 Download official Mac':{home:['export HOME="$RUNNER_TEMP/d058-test-home"']},
  'D-084 Isolated macOS':{home:['export HOME="$RUNNER_TEMP/d084-fresh-mac-home"']},
  'D-169 Install exact':{env:["CI: 'true'"]},
  'D-169 Real 300-run':{env:["CI: 'true'"]}};
 const want=new Map(Object.entries(settings).map(([name,s])=>[named(name),s]));
 for(const [i,step] of steps.entries()){
  const env=/^        env:\n((?:          .*\n)+)/m.exec(step)?.[1].trim().split(/\n */)??[];
  assert.deepEqual(env,want.get(i)?.env??[],step.split('\n')[0]);
  assert.deepEqual(step.match(/(?:export )?\bHOME(?:=|: )\S+(?: bash)?/g)??[],want.get(i)?.home??[],step.split('\n')[0]);
 }
});
test('D300 the D-058 preflight body is one script for Linux and macOS',()=>{
 assert.match(read(DIR+'d058-preflight.yml'),/if: runner\.os != 'Windows'\n        shell: bash\n        run: bash scripts\/d058-preflight-posix\.sh\n/);
 const body=read('scripts/d058-preflight-posix.sh');
 assert.match(body,/^set -euo pipefail$/m);
 for(const s of ['bad checksum accepted','--download-verified','followed a foreign cache symlink','followed a linked managed cache',
  'symlink verification was allowed','bb-0.49.0-arm64.dmg'])assert.ok(body.includes(s),s);
});
