// D258 draft: pure transaction contract. No filesystem/network/BB mutations here.
// The native adapter must stage verified bytes, enforce exclusive owned/offline
// state, back up only the owned plugin state, and prove rollback before use.
const digest=/^[a-f0-9]{64}$/;
const marker=/^SULIKO-IDE-OWN-PROVISION-v1 ([a-f0-9]{64})$/;
export function validateUpgradePlan({ownerRecord,oldManifest,newManifest,requestedSha,stagedSha,reviewedSha}){
 const m=typeof ownerRecord==="string"&&marker.exec(ownerRecord.trimEnd());
 if(!m||!digest.test(requestedSha??"")||requestedSha!==stagedSha||requestedSha!==reviewedSha||m[1]===requestedSha)
  throw Error("D258_INVALID_OWNED_DIGEST");
 const valid=x=>x?.name==="bb-plugin-suliko-hello"&&x.engines?.bb===">=0.49.0 <0.49.1"&&x.devDependencies?.["@get-bb/plugin-sdk"]==="0.6.132";
 if(!valid(oldManifest)||!valid(newManifest)||oldManifest.version!=="0.1.0-rc.1"||newManifest.version!=="0.1.0-rc.2-ci")
  throw Error("D258_INVALID_CANDIDATE_IDENTITY");
 return Object.freeze({oldSha:m[1],newSha:requestedSha,oldVersion:oldManifest.version,newVersion:newManifest.version});
}
// No caller can claim success based on an attempted install or rollback.
// An adapter must retain its backup if restore or post-restore proof fails.
export async function runOwnedUpgrade(adapter,plan){
 for(const key of ["preflight","backup","install","verify","commit","restore","verifyRestored"])
  if(typeof adapter?.[key]!=="function")throw Error("D258_MISSING_ADAPTER");
 if(await adapter.preflight(plan)!==true)throw Error("D258_PREFLIGHT_FAILED");
 const backup=await adapter.backup(plan);
 if(!backup)throw Error("D258_BACKUP_FAILED");
 try{
  if(await adapter.install(plan,backup)!==true)throw Error("D258_INSTALL_FAILED");
  if(await adapter.verify(plan,backup)!==true)throw Error("D258_VERIFY_FAILED");
  if(await adapter.commit(plan,backup)!==true)throw Error("D258_COMMIT_FAILED");
 }catch{
  try{
   if(await adapter.restore(plan,backup)!==true||await adapter.verifyRestored(plan,backup)!==true)
    throw Error("D258_ROLLBACK_UNVERIFIED");
  }catch{throw Error("D258_ROLLBACK_UNVERIFIED_BACKUP_RETAINED");}
  throw Error("D258_UPGRADE_FAILED_ROLLBACK_VERIFIED");
 }
 return "D258_UPGRADE_VERIFIED";
}
