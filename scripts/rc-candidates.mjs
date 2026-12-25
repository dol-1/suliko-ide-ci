// The one record of Suliko Hello release candidates. Plain data and pure checks: no I/O, no network.
// Setup and the packer read it. rc.1 is published and immutable; its commit and digest are also
// pinned in marketplace/rc, and both sides must agree (d166-rc1-source.mjs).
//
// status   sourceCommit  digest  what the code allows
// reserved null          null    nothing: the version is only named here
// building set           null    the packer, from exactly that commit; setup still refuses it
// reviewed set           set     setup accepts exactly that archive
// Changing a status needs a reviewed MR. It is not a tag, a release or a permission to publish.
import {commitPattern,digestPattern} from "./d215-rc-pin.mjs";
const fail=reason=>{throw new Error("RC_CANDIDATES_FAIL_CLOSED: "+reason)};
export const RC1_VERSION="0.1.0-rc.1";
export function validateCandidates(list){
 for(const c of list){
  if(!/^0\.1\.0-rc\.[1-9]\d*$/.test(c.version)||c.tag!=="refs/tags/suliko-hello/v"+c.version||
   typeof c.bbRange!=="string"||!c.bbRange)fail("malformed-candidate");
  const commit=commitPattern.test(c.sourceCommit??"")&&!/^0+$/.test(c.sourceCommit);
  const digest=digestPattern.test(c.digest??"")&&!/^0+$/.test(c.digest);
  if(!(c.status==="reserved"&&c.sourceCommit===null&&c.digest===null||
   c.status==="building"&&commit&&c.digest===null||c.status==="reviewed"&&commit&&digest))fail("status-does-not-match-pins");
 }
 for(const key of ["version","digest"]){
  const values=list.map(c=>c[key]).filter(v=>v!==null);
  if(new Set(values).size!==values.length)fail("duplicate-"+key);
 }
 return Object.freeze(list.map(c=>Object.freeze({...c})));
}
const record=[
 {version:RC1_VERSION,tag:"refs/tags/suliko-hello/v0.1.0-rc.1",status:"reviewed",
  sourceCommit:"1c7470934ab694ce69ac92e70de300d6f6c50743",
  digest:"8ca5634595b0ed8d3f26719163dc63126a2aea92dff59f529bcd55b712f8af6a",
  bbRange:">=0.49.0 <0.49.1"},
 // Not built, not reviewed, not tagged. Publishing it is the owner's decision (RC2-DECISION.md).
 {version:"0.1.0-rc.2",tag:"refs/tags/suliko-hello/v0.1.0-rc.2",status:"reserved",
  sourceCommit:null,digest:null,bbRange:"0.49.0 || 0.52.0"},
];
// Checked on use, not on import: a damaged record stops an install, but never an uninstall.
let checked;
export const rcCandidates=()=>checked??=validateCandidates(record);
export const candidate=(version,list=rcCandidates())=>list.find(c=>c.version===version)??fail("unknown-candidate");
// The packer builds a later candidate only from its recorded commit.
export function buildableCandidate(version,list=rcCandidates()){
 const c=candidate(version,list);
 if(c.version===RC1_VERSION||c.status==="reserved")fail("candidate-not-approved-for-building");
 return c;
}
// Setup: a reviewed candidate other than rc.1 with exactly this digest, or undefined. rc.1 itself
// is still decided by its marketplace/rc pins, as is every digest that is not found here.
export const laterReviewedCandidate=(digest,list=rcCandidates())=>
 list.find(c=>c.version!==RC1_VERSION&&c.status==="reviewed"&&c.digest===digest);
