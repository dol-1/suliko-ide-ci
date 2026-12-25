import test from "node:test";
import assert from "node:assert/strict";
import {parseSetupArgs} from "./d165-setup-args.mjs";
const pin="a".repeat(64);
test("D165 valid explicit pinned candidate",()=>assert.deepEqual(parseSetupArgs(["--install","--plugin-sha",pin,"--candidate-file","/runner/candidate.tar.gz"]),{mode:"install",sha:pin,candidateFile:"/runner/candidate.tar.gz"}));
test("D258 upgrade needs the same explicit pinned candidate",()=>assert.deepEqual(parseSetupArgs(["--upgrade","--plugin-sha",pin,"--candidate-file","/a"]),{mode:"upgrade",sha:pin,candidateFile:"/a"}));
test("D165 default safety",()=>assert.equal(parseSetupArgs([]).mode,"dry-run"));
test("the read-only check before an install is its own mode",()=>assert.equal(parseSetupArgs(["--check-install"]).mode,"check-install"));
test("D292 read-only uninstall check is its own mode",()=>assert.equal(parseSetupArgs(["--check-uninstall"]).mode,"check-uninstall"));
test("D165 uninstall cannot be persuaded to load arbitrary candidate",()=>assert.equal(parseSetupArgs(["--uninstall"]).mode,"uninstall"));
for(const args of [
 ["--upgrade"],["--upgrade","--install"],["--upgrade","--plugin-sha",pin],["--install"],["--install","--plugin-sha","UNSET","--candidate-file","/tmp/a"],
 ["--install","--plugin-sha",pin.slice(1),"--candidate-file","/tmp/a"],
 ["--install","--plugin-sha",pin.toUpperCase(),"--candidate-file","/tmp/a"],
 ["--install","--plugin-sha",pin,"--candidate-file","relative"],
 ["--install","--plugin-sha",pin,"--candidate-file","/a\nunsafe"],
 ["--uninstall","--plugin-sha",pin],["--install","--uninstall"],["--check-uninstall","--uninstall"],["--check-uninstall","--plugin-sha",pin],["--check-install","--install"],["--check-install","--plugin-sha",pin],
 ["--install","--install"],["--install","--plugin-sha",pin,"--plugin-sha",pin,"--candidate-file","/tmp/a"],
 ["--install","--candidate-file","/tmp/a"],["--unknown"]]){
 test("D165 fail closed "+JSON.stringify(args),()=>assert.throws(()=>parseSetupArgs(args)));
}
