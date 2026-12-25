import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findWeakChains, lintShellChains, lintWorkflowExpressions, scanShellGuards, scanWorkflowDirectory, workflowRunScripts } from "./d152-workflow-expression-check.mjs";
import { analyze, matchBranch, readPushTrigger } from "./d217-affected-workflows.mjs";
const prefix="$"+"{{";
const escaped="\\"+prefix;
test("real native matrix expression passes",()=>{
  assert.deepEqual(lintWorkflowExpressions("sample.yml","runs-on: "+prefix+" matrix.os }}"),[]);
});
test("escaped runner expression fails closed",()=>{
  const r=lintWorkflowExpressions("sample.yml","name: test\nruns-on: "+escaped+" matrix.os }}");
  assert.deepEqual(r,["escaped-expression:runs-on:line-2"]);
});
test("escaped concurrency expression is rejected",()=>{
  const r=lintWorkflowExpressions("sample.yml","concurrency:\n  group: ci-"+escaped+" github.ref }}");
  assert.deepEqual(r,["escaped-expression:group:line-2"]);
});
test("untrusted shell strings are neither echoed nor blocked",()=>{
  const s="steps:\n - run: echo '"+escaped+" private.invalid }}'";
  assert.deepEqual(lintWorkflowExpressions("sample.yml",s),[]);
});
test("empty runner and malformed source extension fail closed",()=>{
  assert.deepEqual(lintWorkflowExpressions("sample.yml","runs-on:  "),["empty-runner:line-1"]);
  assert.deepEqual(lintWorkflowExpressions("x.txt","runs-on: ubuntu-24.04"),["unsupported-workflow-input"]);
});
test("two workflows with one name are rejected; job and step names do not count",()=>{
  const scan=files=>{
    const dir=mkdtempSync(join(tmpdir(),"d152-"));
    try{
      for(const [file,text] of Object.entries(files))writeFileSync(join(dir,file),text);
      return scanWorkflowDirectory(dir).errors;
    }finally{rmSync(dir,{recursive:true,force:true})}
  };
  const step="jobs:\n  a:\n    name: Same\n    steps:\n      - name: Same\n";
  assert.deepEqual(scan({"a.yml":"name: One\n"+step,"b.yml":"name: Two\n"+step,"c.yml":step,"d.yml":step}),[]);
  for(const other of ["name: Same","name: 'Same'",'name: "Same"  # note',"name:   same  ","# x\nname: Same\r"])
    assert.deepEqual(scan({"a.yml":"name: Same\n"+step,"b.yaml":other+"\n"+step}),[{file:"b.yaml",reason:"duplicate-name:a.yml"}],other);
});
test("an && guard whose failure is ignored is rejected",()=>{
  for(const s of ["test -f a && test -x a\necho ok","{ test -f a && test -x a; }\necho ok",
    "if true; then test -f a && test -x a; fi\necho ok","for f in a b; do test -f $f && test -x $f; done",
    "f(){\n test -f a && test -x a\n echo ok\n}","(\n test -f a && test -x a\n echo ok\n)",
    "x=$(test -f a && test -x a; echo ok)","test -f a &&\n  test -x a\necho ok",
    "[[ -f a ]] && echo found\necho ok","cat >w <<'W'\n#!/usr/bin/env bash\ntest -f a && test -x a\necho ok\nW"])
    assert.equal(findWeakChains(s).length,1,s);
});
test("&& whose status is still checked passes",()=>{
  for(const s of ["test -f a && test -x a","echo ok\ntest -f a && test -x a","(cd d && make)\necho ok",
    "f(){ test -f a && test -x a; }\nf\necho ok","test -f a && test -x a || exit 1\necho ok",
    "if test -f a && test -x a; then echo ok; fi\necho ok","while test -f a && test -x a; do sleep 1; done",
    "[[ -f a && -x a ]]\necho ok","x=$(cd d && pwd)\necho ok","echo 'a && b' # c && d\necho ok",
    "node - <<'N'\nif (a && b) {}\nc();\nN\necho ok"])
    assert.deepEqual(findWeakChains(s),[],s);
});
test("workflow run blocks are read with file line numbers; PowerShell is not shell",()=>{
  const y="steps:\n  - name: a\n    run: |\n      test -f a && test -x a\n      echo ok\n  - shell: pwsh\n    run: |\n      a && b\n      c\n  - run: test -f a && test -x a\n";
  assert.deepEqual(lintShellChains("x.yml",y),["weak-guard:line-4"]);
  assert.deepEqual(lintShellChains("x.sh","if true; then\n"),["shell-parse"]);
});
test("set +e left off before later commands, mixed chains and a bare ! test are rejected",()=>{
  for(const s of ["set +e\nfalse\ntest -f a\necho ok","set +o errexit\ntest -f a\necho ok",
    "stop(){\n set +e\n kill 1\n}\nstop\ntest ! -e a\necho ok","stop(){ set +e; }\nclean(){ stop; }\nclean\necho ok",
    "a || b && c\necho ok","! test -e a\necho ok","! [[ -e a ]]\necho ok"])
    assert.equal(findWeakChains(s).length,1,s);
  for(const s of ["set +e\nrun\ncode=$?\nset -e\necho ok","stop(){ set +e; }\nstop\nset -e\necho ok",
    "stop(){ set +e; }\nclean(){ stop; }\ntrap clean EXIT\necho ok","stop(){ set +e; kill 1; set -e; }\nstop\necho ok",
    "! test -e a","if ! test -e a; then echo ok; fi\necho ok"])
    assert.deepEqual(findWeakChains(s),[],s);
});
test("expressions and PowerShell defaults are not read as shell",()=>{
  const run="    steps:\n      - run: |\n          a && b\n          c\n";
  for(const y of ["jobs:\n  w:\n    runs-on: windows-2025\n"+run,
    "jobs:\n  w:\n    runs-on: x\n    defaults:\n      run:\n        shell: pwsh\n"+run,
    "defaults:\n  run:\n    shell: 'pwsh'\njobs:\n  w:\n    runs-on: x\n"+run,
    "jobs:\n  w:\n    runs-on: x\n    steps:\n      - shell: 'pwsh'\n        run: |\n          a && b\n          c\n",
    "jobs:\n  w:\n    runs-on: x\n    steps:\n      - run: |\n          test ${{ a && b }} = 1\n          c\n"])
    assert.deepEqual(lintShellChains("x.yml",y),[],y);
  assert.deepEqual(lintShellChains("x.yml","jobs:\n  w:\n    runs-on: ubuntu-24.04\n"+run),["weak-guard:line-6"]);
});
test("no workflow or shell script of this repository has a weak && guard",()=>{
  const at=p=>fileURLToPath(new URL(p,import.meta.url));
  assert.deepEqual(scanShellGuards(at("../.github/workflows"),at(".")),[]);
});
const flow=n=>readFileSync(new URL("../.github/workflows/"+n+".yml",import.meta.url),"utf8");
const wf=n=>".github/workflows/"+n+".yml";
const code=n=>flow(n).split("\n").filter(l=>!/^\s*#/u.test(l)).join("\n");
// A push starts these checks once: a workflow that another one runs in full on the same head
// starts by itself only when its own file changes. The inputs are the path lists it had before.
const wait=["scripts/d291-stock-startup-settled.mjs","scripts/d291-stock-startup-settled.test.mjs","scripts/d163-strict-native-plugin-state.mjs"];
const hello="plugins/suliko-hello/server.ts",mac="tests/parity/d135-macos-official-installed-hello.mjs",win="tests/parity/d129-windows-installed-desktop.mjs";
const setup=["scripts/d202-exact-head-gate.mjs","scripts/suliko-setup.sh","scripts/suliko-setup.ps1"];
const covered=[
  ["e1-setup-3os","d157-e1-same-run-gate",[...setup,hello,mac,win,wf("e1-windows-one-command"),wf("e1-linux-one-command"),wf("e1-macos-one-command"),
    "scripts/suliko-stage-linux.sh","scripts/verify-hardened.sh","config/hardened/any","tests/parity/d134-linux-installed-appimage.mjs"]],
  ["e1-macos-one-command","d157-e1-same-run-gate",[...wait,hello,mac,"scripts/verify-hardened.sh","config/hardened/.env.hardened","scripts/suliko-setup.sh","scripts/d058-stage-portable.mjs"]],
  ["e1-npm-native-sec02-2os","d157-e1-same-run-gate",[...wait,"scripts/d153-published-npm-sec02-native.mjs"]],
  ["d159-installed-gui-published-native","d162-native-3os-same-run",[...setup,wait[0],wait[2],hello,mac,win,
    "scripts/d159-installed-gui-published-native.mjs","scripts/d159-installed-gui-published-native.test.mjs"]]];
test("every former input of a covered workflow makes D217 require the workflow that runs it",()=>{
  const all=Object.fromEntries(covered.flatMap(([a,b])=>[a,b]).map(n=>[wf(n),flow(n)]));
  for (const [name,by,inputs] of covered) {
    assert.deepEqual(readPushTrigger(flow(name)).paths,[wf(name)],name);
    for (const branch of ["feat/x","fix/a/b","cc/x","main"]) {
      if (branch==="main" && !matchBranch("main",readPushTrigger(flow(name)))) continue;
      for (const input of inputs) {
        const required=analyze([input],all,branch).featureRunnable.map(x=>x.workflow);
        assert.ok(required.includes(wf(by)),branch+" "+input+" "+by);
      }
    }
    // The covered workflow itself still runs when it changes: D217 always requires it then.
    assert.ok(analyze([wf(name)],all,"feat/x").featureRunnable.some(x=>x.workflow===wf(name)),name);
  }
});
// The first job of a workflow (comments already removed). head: everything before its steps but the
// system list and env. Of a step, rest is all but its name and script: if, env, shell, uses, with.
function firstJob(src) {
  const [top,jobs]=src.split("\njobs:\n"),job=jobs.split(/^(?=  \S)/mu)[0];
  const [before,steps]=job.split("\n    steps:\n");
  const env=(/^    env:\n((?:      .*\n?)*)/mu.exec(before+"\n")?.[1]??"").split("\n").filter(Boolean);
  const shared=(top+"\n").match(/^(?:env|defaults):.*\n(?:[ ].*\n)*/gmu)??[];
  return {env,head:[...shared,...before.split("\n").slice(1).filter(l=>!/^        os:|^    env:$/u.test(l)&&!env.includes(l))].join("\n"),
    steps:steps.split(/^(?=      - )/mu).map(step=>({
      rest:step.replace("      - ","        ").replace(/^        name:.*\n/mu,"").replace(/^        run:.*\n?(?:          .*\n?)*/mu,"").trimEnd(),
      commands:workflowRunScripts(step).flatMap(x=>x.text.split("\n")).map(x=>x.trim()).filter(x=>x&&!x.startsWith("echo "))}))};
}
// What of the first workflow's job the second one does not do under the same conditions. A step may
// only differ in its name, its summary lines and more files for "node --test".
function uncovered(one,both) {
  const want=firstJob(one),have=firstJob(both);
  const same=(a,b)=>a===b||(a.startsWith("node --test ")&&b.startsWith(a+" "));
  return [...(want.head===have.head?[]:["job conditions"]),...want.env.filter(x=>!have.env.includes(x)),
    ...want.steps.filter(a=>!have.steps.some(b=>a.rest===b.rest&&a.commands.length===b.commands.length&&a.commands.every((c,i)=>same(c,b.commands[i]))))
      .map(a=>a.commands.join("; ")||a.rest)];
}
test("the covering workflow really runs the covered one and fails with it",()=>{
  const gate=code("d157-e1-same-run-gate"),three=code("e1-setup-3os");
  for (const [job,file] of [["official-installed-gui","e1-setup-3os"],["published-hardened-cli","e1-npm-native-sec02-2os"]])
    assert.ok(gate.includes("  "+job+":\n    needs: source-integrity\n    uses: ./.github/workflows/"+file+".yml\n"),job);
  assert.match(gate,/needs: \[source-integrity, official-installed-gui, published-hardened-cli\]\n    if: \$\{\{ always\(\) \}\}/u);
  for (const name of ["SOURCE","GUI","CLI"]) assert.ok(gate.includes('test "$'+name+'" = success'),name);
  assert.ok(three.includes("  user-macos:\n    uses: ./.github/workflows/e1-macos-one-command.yml\n"));
  assert.ok(three.includes('test "$MAC" = success'));
  for (const name of ["e1-setup-3os","e1-macos-one-command","e1-npm-native-sec02-2os"]) assert.match(code(name),/^  workflow_call:$/mu,name);
  assert.match(code("e1-macos-one-command"),/runs-on: macos-15\n/u);
  // The published CLI: Windows and Linux in their own file, macOS as the last step of the macOS job.
  // That step may only add the cleanup of the plugin that the GUI step built in the shared checkout.
  assert.match(code("e1-npm-native-sec02-2os"),/os: \[windows-2025, ubuntu-24\.04\]\n/u);
  const cli=firstJob(code("e1-npm-native-sec02-2os")),user=firstJob(code("e1-macos-one-command"));
  const want=cli.steps.at(-1).commands,step=user.steps.at(-1);
  assert.deepEqual(want,["node --test scripts/d291-stock-startup-settled.test.mjs","node scripts/d153-published-npm-sec02-native.mjs"]);
  assert.deepEqual(step.commands,["git restore --source=HEAD --staged --worktree -- plugins/suliko-hello","git clean -ffdxq -- plugins/suliko-hello",
    'test -z "$(git status --porcelain --ignored -- plugins/suliko-hello)"',...want]);
  const ports=cli.env.filter(x=>/_PORT: /u.test(x));
  assert.equal(ports.length,2);
  assert.deepEqual(cli.env.filter(x=>!ports.includes(x)&&!user.env.includes(x)),[]);
  assert.equal(step.rest,["if: ${{ !cancelled() }}","timeout-minutes: 40","env:",...ports.map(x=>"  "+x.trim()),"shell: bash"].map(x=>"        "+x).join("\n"));
  // D-162 repeats D-159: same systems, and every step (see uncovered).
  const one=code("d159-installed-gui-published-native"),both=code("d162-native-3os-same-run");
  assert.match(one,/os: \[windows-2025, macos-15\]/u);
  assert.match(both,/os: \[ubuntu-24\.04, windows-2025, macos-15\]/u);
  assert.deepEqual(uncovered(one,both),[]);
  const real="      - name: Real per-user installed official GUI and genuine published BB CLI strict same disposable data\n";
  for (const [from,to] of [
    [real,real+"        if: runner.os != 'macOS'\n"],[real,real+"        continue-on-error: true\n"],
    [real,real+"        env:\n          BB_TELEMETRY: 'true'\n"],["      BB_TELEMETRY: 'false'\n",""],
    ["macos-15]\n","macos-15]\n        exclude:\n          - os: macos-15\n"],
    ["          node scripts/d159-installed","          [[ $RUNNER_OS != macOS ]] || exit 0\n          node scripts/d159-installed"],
    ["\njobs:\n","\nenv:\n  BB_TELEMETRY: 'true'\njobs:\n"]]) {
    assert.ok(both.includes(from),from);
    assert.notDeepEqual(uncovered(one,both.replace(from,to)),[],to);
  }
});
test("a Hello change starts the macOS D-091 job once, through D-085",()=>{
  const name="d091-macos-installed-profile-hello",by="d085-release-dry-run",all={[wf(name)]:flow(name),[wf(by)]:flow(by)};
  // The two inputs that D-091 no longer lists; both need D-085, on every branch where D-091 ran.
  for (const branch of ["feat/x","fix/a/b","cc/x","main"]) for (const input of [hello,mac])
    assert.deepEqual(analyze([input],all,branch).featureRunnable.map(x=>x.workflow),[wf(by)],branch+" "+input);
  // No other input may start both; each one that is left starts D-091 itself.
  for (const input of readPushTrigger(flow(name)).paths.filter(p=>p!==wf(name)))
    assert.deepEqual(analyze([input],all,"fix/x").featureRunnable.map(x=>x.workflow),[wf(name)],input);
  const release=code(by);
  assert.ok(release.includes("  installed-macos:\n    uses: ./.github/workflows/"+name+".yml\n    permissions: read-all\n"));
  assert.ok(release.includes("  dry-run:\n    needs: [installed-linux, installed-macos, installed-windows, strict-qa-seven-by-two]\n    runs-on:"));
  assert.match(code(name),/^  workflow_call:$/mu);
});
test("D-066 starts when any plugin that it installs changes",()=>{
  const src=code("d066-desktop-panels-axe"),installed=[...src.matchAll(/plugin install \.\/(plugins\/[\w-]+)/gu)].map(x=>x[1]);
  assert.equal(installed.length,2);
  for (const dir of installed) assert.ok(readPushTrigger(src).paths.includes(dir+"/**"),dir);
});
