import { headersFor, inspect } from "./d064-compat-watch.mjs";
import { test } from "node:test";
import { strict as assert } from "node:assert";
const pin="7b26cae79ec978fafd0a5db0e8517e94f12eb8f4",head="030b1b729f28acedc6f86cd65a71cb3678da8124";
const plugin=()=>({engines:{bbPluginSdk:">=0.6.132 <0.6.133"},devDependencies:{"@get-bb/plugin-sdk":"0.6.132"}});
const data=(mainVersion,overrides={})=>({mainVersion,pinVersion:"0.6.132",pinSha:pin,mainSha:head,manifests:[plugin(),plugin()],...overrides});
test("reviewed pin accepted",()=>assert.equal(inspect(data("0.6.132")).state,"same-version"));
test("newer upstream is a notice, not an approval",()=>{for(const v of["0.6.133","0.6.329","1.0.0"])assert.equal(inspect(data(v)).state,"newer-upstream")});
test("upstream older than the pin fails closed",()=>assert.throws(()=>inspect(data("0.6.131")),/older than the pin/));
test("unreadable upstream version fails closed",()=>{for(const v of[undefined,"0.7.0-rc.1"])assert.throws(()=>inspect(data(v)),/semver/)});
test("frozen pin divergence rejected",()=>assert.throws(()=>inspect(data("0.6.329",{pinVersion:"0.6.131"})),/Frozen SDK/));
test("unrecognized plugin range rejected",()=>assert.throws(()=>inspect(data("0.6.329",{manifests:[{...plugin(),engines:{bbPluginSdk:">=0.6.132"}}]})),/range syntax/));
test("unexpected dependency pin rejected",()=>assert.throws(()=>inspect(data("0.6.329",{manifests:[{...plugin(),devDependencies:{"@get-bb/plugin-sdk":"0.6.141"}}]})),/dependency pin/));
test("the job token goes to the GitHub API only",()=>{
  assert.equal(headersFor("https://api.github.com/repos/get-bb/bb/branches/main","t").Authorization,"Bearer t");
  for(const url of["https://raw.githubusercontent.com/get-bb/bb/x","https://api.github.com.evil.test/x","http://api.github.com/x"])assert.equal("Authorization"in headersFor(url,"t"),false);
  assert.equal("Authorization"in headersFor("https://api.github.com/x",""),false);
});
test("invalid branch SHA rejected",()=>assert.throws(()=>inspect(data("0.6.329",{mainSha:"invalid"})),/SHA/));
