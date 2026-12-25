// D163: pure deterministic strict live-state classifier for CI-only stock BB.
// No BB process, imports, IO, environment, data logs, network or native GUI.
// SEC-02: the plugins that must stay off; a check fails when one is on. Every copy that cannot import
// this list (shell, PowerShell, workflows, fixtures) must agree: d112-plugin-policy.test.mjs.
export const FORBIDDEN_IDS=Object.freeze(["bb--mcp","account-pool","connect","bb--connect-next","memory"]);
// D112, the owner's decision of 2026-12-25: of the plugins that are new in BB 0.52.0, Suliko turns off
// these two, once. A user who turns one on again keeps it on, so no check may fail because of them.
// bb--harness and bulk-reply stay as BB ships them. bb--tailscale was not decided and is never touched.
// The pinned BB 0.49.0 has none of them.
export const OFF_ONCE_IDS=Object.freeze(["bb--mcp-gateway","bb--skills"]);
// Built-in plugins that are on and that nobody reviewed yet. A warning, never a reason to refuse:
// BB can bring a new one with any update. An id of an unexpected form is not repeated.
export function unreviewedBuiltins(plugins,known){
 return plugins.filter(p=>p?.provenance==="builtin"&&p.enabled!==false&&!known.includes(p.id))
  .map(p=>typeof p.id==="string"&&/^[a-z0-9-]{1,60}$/.test(p.id)?p.id:"(unnamed)").sort();
}
const reject=category=>{throw Object.assign(new Error("D163"),{category})};
export function inspectStrictNativePluginState(plugins){
 if(!Array.isArray(plugins))reject("invalid-live-plugins");
 const offenders=[];
 for(const id of FORBIDDEN_IDS){
  const rows=plugins.filter(x=>x?.id===id);
  if(rows.length>1)reject("duplicate-stock-plugin");
  if(rows.length===1&&(rows[0].enabled!==false||rows[0].status!=="disabled")){
   const enabled=rows[0].enabled===true?"true":rows[0].enabled===false?"false":"other";
   const rawStatus=rows[0].status;
   const status=rawStatus==="disabled"?"disabled":rawStatus==="running"?"running":
    rawStatus==="needs-configuration"?"needs-configuration":rawStatus==="error"?"error":"other";
   offenders.push({id,category:"forbidden-"+id+"-enabled-"+enabled+"-status-"+status});
  }
 }
 const own=plugins.filter(x=>x?.id==="suliko-hello"||x?.id==="bb-plugin-suliko-hello");
 if(own.length>1)reject("duplicate-own-plugin");
 const helloPresent=own.length===1;
 // D112: a refused plugin stays enabled=true with status "incompatible"; only running counts.
 const helloEnabled=helloPresent&&own[0].enabled===true;
 const helloActive=helloEnabled&&own[0].status==="running";
 // The Hello category takes precedence over forbidden categories, as in D160.
 const lastCategory=!helloActive?(helloEnabled?"own-hello-not-running":helloPresent?"own-hello-not-enabled":"own-hello-missing"):
  offenders.length?offenders[offenders.length-1].category:"not-yet-observed";
 return {safe:offenders.length===0&&helloActive,forbiddenOffenders:offenders,
  helloPresent,helloActive,lastCategory};
}
// After a restart BB lists its plugins before it has loaded them, so Hello can be enabled but not
// running yet. Only that one state is waited out. A forbidden plugin that is not fully off, or a
// missing Hello, ends the wait at once: the caller sees the unsafe state. The caller does the IO.
export async function waitForStrictState({read,sleep,tries=40,pause=1500}){
 let state;
 for(let i=0;i<tries;i++){
  if(i)await sleep(pause);
  state=inspectStrictNativePluginState(await read());
  if(state.safe||state.lastCategory!=="own-hello-not-running"||state.forbiddenOffenders.length)return state;
 }
 return state;
}
