import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findWeakChains, lintShellChains, lintWorkflowExpressions, scanShellGuards, scanWorkflowDirectory } from "./d152-workflow-expression-check.mjs";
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
