import test from "node:test";
import assert from "node:assert/strict";
import {validateUpgradePlan,runOwnedUpgrade} from "./d258-upgrade-contract.mjs";
const oldSha="a".repeat(64),newSha="b".repeat(64);
const manifest=version=>({name:"bb-plugin-suliko-hello",version,engines:{bb:">=0.49.0 <0.49.1"},devDependencies:{"@get-bb/plugin-sdk":"0.6.132"}});
const valid={ownerRecord:"SULIKO-IDE-OWN-PROVISION-v1 "+oldSha+"\n",oldManifest:manifest("0.1.0-rc.1"),newManifest:manifest("0.1.0-rc.2-ci"),requestedSha:newSha,stagedSha:newSha,reviewedSha:newSha};
test("preflight binds old owned and reviewed distinct new candidate",()=>assert.deepEqual(validateUpgradePlan(valid),{oldSha,newSha,oldVersion:"0.1.0-rc.1",newVersion:"0.1.0-rc.2-ci"}));
for(const patch of [{ownerRecord:"foreign"},{stagedSha:oldSha},{reviewedSha:oldSha},{requestedSha:"bad"},{newManifest:manifest("0.1.0-rc.1")},{requestedSha:oldSha,stagedSha:oldSha,reviewedSha:oldSha}]){
 test("reject invalid upgrade "+Object.keys(patch).join(","),()=>assert.throws(()=>validateUpgradePlan({...valid,...patch})));
}
function fixture(failure){
 const trace=[];const adapter={};
 for(const stage of ["preflight","backup","install","verify","commit","restore","verifyRestored"]){
  adapter[stage]=async()=>{trace.push(stage);if(stage===failure)return false;return stage==="backup"?{owned:true}:true;};
 }
 return {trace,adapter};
}
const plan=validateUpgradePlan(valid);
test("ordered transaction commits only after verify",async()=>{const {trace,adapter}=fixture();assert.equal(await runOwnedUpgrade(adapter,plan),"D258_UPGRADE_VERIFIED");assert.deepEqual(trace,["preflight","backup","install","verify","commit"]);});
for(const stage of ["preflight","backup","install","verify","commit"]){
 test("fail closed "+stage,async()=>{const {trace,adapter}=fixture(stage);await assert.rejects(runOwnedUpgrade(adapter,plan),/D258_/);if(["preflight","backup"].includes(stage)){assert(!trace.includes("install"));assert(!trace.includes("restore"));}else{assert.deepEqual(trace.slice(-2),["restore","verifyRestored"]);}});
}
test("failed rollback must remain red and retain backup",async()=>{const {adapter}=fixture("verify");adapter.restore=async()=>false;await assert.rejects(runOwnedUpgrade(adapter,plan),/ROLLBACK_UNVERIFIED_BACKUP_RETAINED/);});
