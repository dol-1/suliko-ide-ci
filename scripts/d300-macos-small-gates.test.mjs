// D300: the small macOS gates share one runner; nothing may drop out of that job unnoticed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {analyze,matchBranch,matchPath,readPushTrigger} from './d217-affected-workflows.mjs';
const DIR='.github/workflows/',SHARED='d300-macos-small-gates.yml';
const ORIGINS=['d058-preflight.yml','d058-portable-stage.yml','d059-live-ci.yml','d084-e1-portable-stage.yml',
 'd089-lock-spdx.yml','d112-newer-bb-refusal.yml','e1-3os-ownership-negatives.yml'];
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
const shared=read(DIR+SHARED),trigger=readPushTrigger(shared);
const steps=shared.split(/^    steps:\n/m)[1].split(/^(?=      - )/m).filter(s=>/^      - /.test(s));
const named=start=>{
 const at=steps.findIndex(s=>s.startsWith('      - name: '+start));
 assert.ok(at>=0,start);
 return at;
};
test('D300 the shared job runs for every source path and branch of the seven origins',()=>{
 for(const f of ORIGINS){
  const origin=readPushTrigger(read(DIR+f));
  for(const branch of ['main','feat/a/b','fix/a','cc/a'])
   if(matchBranch(branch,origin))assert.ok(matchBranch(branch,trigger),f+' '+branch);
  // The own file of an origin holds no macOS step any more, so only its other paths count.
  for(const p of origin.paths.filter(p=>p!==DIR+f))
   assert.ok(trigger.paths.includes(p)||matchPath(p.replaceAll('**','x'),trigger.paths),f+' '+p);
 }
 // D-295 has no origin workflow; the uninstall that it runs also uses the provisioning script.
 for(const p of ['scripts/d295-manual-uninstall.test.mjs','site/docs/install.en.md','site/docs/install.ka.md',
  'scripts/suliko-setup.sh','scripts/d165-user-provision.mjs'])assert.ok(trigger.paths.includes(p),p);
 const files=Object.fromEntries([...ORIGINS,SHARED].map(f=>[DIR+f,read(DIR+f)]));
 for(const changed of ['scripts/suliko-setup.sh','scripts/d089-os-lock-subset.mjs','scripts/d112-bb-data-guard.mjs',
  'plugins/suliko-hello/pnpm-lock.yaml',DIR+SHARED])
  assert.ok(analyze([changed],files,'fix/x').featureRunnable.some(x=>x.workflow===DIR+SHARED),changed);
});
test('D300 one standard macOS runner, none left in the origins',()=>{
 assert.deepEqual(shared.match(/runs-on: .*/g),['runs-on: macos-15']);
 for(const f of ORIGINS)assert.doesNotMatch(read(DIR+f),/^(?!\s*#).*macos-\d/m,f);
 assert.match(shared,/^permissions:\n  contents: read\njobs:/m);
 assert.doesNotMatch(shared,/secrets\.|: write/);
});
test('D300 every gate runs after a failed one, and no failure can be hidden',()=>{
 assert.match(steps[0],/uses: actions\/checkout@[a-f0-9]{40}\n[\s\S]*persist-credentials: false/);
 for(const s of steps.slice(1))assert.match(s,/\n        if: \$\{\{ !cancelled\(\) \}\}\n/,s.split('\n')[0]);
 assert.doesNotMatch(shared,/continue-on-error|\|\| true|set \+e/);
});
test('D300 each gate keeps its real check and its old environment',()=>{
 const gates=[
  ['D-058 Bash dry-run',['run: bash scripts/d058-preflight-posix.sh']],
  ['D-141 Preserve untracked app',['FORGED-OWNER-MARKER','ln -s "$HOME/ForeignApps"','d141-neg-macos',
   "test \"$(cat \"$HOME/ForeignApps/bb.app/SENTINEL\")\" = 'FOREIGN-MAC-SENTINEL'"]],
  ['D-059 Fixed schema',['run: node --test scripts/d059-live-ci-readonly.test.mjs']],
  ['D-112 Real setup scripts',["D112_REQUIRE: '1'",'run: node --test scripts/d112-newer-bb-refusal.test.mjs']],
  ['D-058 Download official Mac',['d058-test-home','--download-verified','node scripts/d058-stage-portable.test.mjs']],
  ['D-084 Isolated macOS',['d084-fresh-mac-home','--stage\n','--remove-stage','--uninstall','test "$elapsed" -lt 900']],
  ['D-295 Run the documented',['run: node --test scripts/d295-manual-uninstall.test.mjs']],
  ['D-089 Synthetic no-drift',['node --test scripts/d089-os-lock-subset.test.mjs']],
  ['D-089 Install frozen',['--frozen-lockfile --ignore-scripts','node scripts/d089-os-lock-subset.mjs']]];
 for(const [name,needles] of gates)for(const n of needles)assert.ok(steps[named(name)].includes(n),name+': '+n);
 assert.equal(steps.length,gates.length+2);
 // The first two used the Node of the runner image; D-089 installs into the checkout.
 const node=steps.findIndex(s=>s.includes('uses: actions/setup-node@'));
 assert.ok(named('D-141')<node&&named('D-058 Bash')<node&&node<named('D-059'));
 assert.equal(named('D-089 Install frozen'),steps.length-1);
});
test('D300 the D-058 preflight body is one script for Linux and macOS',()=>{
 assert.match(read(DIR+'d058-preflight.yml'),/if: runner\.os != 'Windows'\n        shell: bash\n        run: bash scripts\/d058-preflight-posix\.sh\n/);
 const body=read('scripts/d058-preflight-posix.sh');
 assert.match(body,/^set -euo pipefail$/m);
 for(const s of ['bad checksum accepted','--download-verified','followed a foreign cache symlink','followed a linked managed cache',
  'symlink verification was allowed','bb-0.49.0-arm64.dmg'])assert.ok(body.includes(s),s);
});
