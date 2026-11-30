import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import {spawnSync} from "node:child_process";
import {upgradeOwnedCandidate} from "./d258-native-candidate.mjs";
const digest=b=>crypto.createHash("sha256").update(b).digest("hex");
const manifest=version=>({name:"bb-plugin-suliko-hello",version,engines:{bb:">=0.49.0 <0.49.1"},devDependencies:{"@get-bb/plugin-sdk":"0.6.132"}});
function fixture(t){
 const base=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),"d258-native-"));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const setupRoot=path.join(base,"UserSetup"),data=path.join(base,"UserData"),old=path.join(setupRoot,"candidate","suliko-hello"),stage=path.join(base,"stage","suliko-hello");
 for(const p of [old,stage,data,path.join(setupRoot,"cli")])fs.mkdirSync(p,{recursive:true});
 const owner=path.join(setupRoot,".suliko-owned-v1"),oldRecord="SULIKO-IDE-OWN-PROVISION-v1 "+"a".repeat(64)+"\n";
 fs.writeFileSync(owner,oldRecord);fs.writeFileSync(path.join(setupRoot,process.platform==="win32"?"launch-suliko.ps1":"launch-suliko.sh"),"fixture");
 fs.writeFileSync(path.join(old,"package.json"),JSON.stringify(manifest("0.1.0-rc.1")));
 fs.writeFileSync(path.join(stage,"package.json"),JSON.stringify(manifest("0.1.0-rc.2-ci")));
 const sentinel=path.join(data,"sentinel");fs.writeFileSync(sentinel,"preserve");
 const tar=spawnSync("tar",["-czf","../candidate.tar.gz","suliko-hello"],{cwd:path.dirname(stage)});assert.equal(tar.status,0);
 const archive=path.join(base,"candidate.tar.gz"),requestedSha=digest(fs.readFileSync(archive)),calls=[];
 const live=Object.fromEntries(["proveOffline","install","verify","restore","verifyRestored"].map(k=>[k,async()=>{calls.push(k);return true;}]));
 const options={setupRoot,archive,requestedSha,reviewedSha:requestedSha,live};
 const version=()=>JSON.parse(fs.readFileSync(path.join(old,"package.json"))).version;
 const preserved=()=>assert.equal(fs.readFileSync(sentinel,"utf8"),"preserve");
 return {options,live,calls,version,preserved,owner,oldRecord,tx:path.join(setupRoot,".d258-transaction")};
}
test("native files are staged, bound and committed in order",async t=>{
 const f=fixture(t);assert.equal(await upgradeOwnedCandidate(f.options),"D258_UPGRADE_VERIFIED");
 assert.equal(f.version(),"0.1.0-rc.2-ci");assert.equal(fs.readFileSync(f.owner,"utf8"),"SULIKO-IDE-OWN-PROVISION-v1 "+f.options.requestedSha+"\n");
 assert.deepEqual(f.calls,["proveOffline","proveOffline","install","verify"]);assert(!fs.existsSync(f.tx));f.preserved();
});
test("failed live verification restores old candidate and marker",async t=>{
 const f=fixture(t);f.live.verify=async()=>false;
 await assert.rejects(upgradeOwnedCandidate(f.options),/ROLLBACK_VERIFIED/);
 assert.equal(f.version(),"0.1.0-rc.1");assert.equal(fs.readFileSync(f.owner,"utf8"),f.oldRecord);assert(!fs.existsSync(f.tx));f.preserved();
});
test("unverified rollback keeps backup and lock",async t=>{
 const f=fixture(t);f.live.verify=async()=>false;f.live.verifyRestored=async()=>false;
 await assert.rejects(upgradeOwnedCandidate(f.options),/BACKUP_RETAINED/);
 assert(fs.existsSync(path.join(f.tx,"backup","suliko-hello","package.json")));f.preserved();
});
test("bad digest rejected before any mutation",async t=>{
 const f=fixture(t);f.options.requestedSha="b".repeat(64);
 await assert.rejects(upgradeOwnedCandidate(f.options));assert.equal(f.version(),"0.1.0-rc.1");assert(!fs.existsSync(f.tx));assert.deepEqual(f.calls,[]);f.preserved();
});
test("offline refusal never stages candidate",async t=>{
 const f=fixture(t);f.live.proveOffline=async()=>false;
 await assert.rejects(upgradeOwnedCandidate(f.options));assert(!fs.existsSync(f.tx));assert.equal(f.version(),"0.1.0-rc.1");f.preserved();
});
