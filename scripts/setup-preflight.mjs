// The part of suliko-setup --dry-run that needs Node.js: node setup-preflight.mjs [SHA-256 of the
// plugin file]. Read-only. d165-user-provision.mjs stops at its first reason, so what the user can
// correct is listed here one by one, and then its own read-only check is asked as well: whatever that
// refuses is named too. easy-install.test.mjs runs both sides against the same broken folders.
// Prints one line per problem (id, tab, detail; the texts are in setup-preflight.tsv; a ~ in front of
// the id: only if no such problem is named yet) and a last line that proves that every check ran.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {candidate,laterReviewedCandidate,RC1_VERSION} from "./rc-candidates.mjs";
import {validateRcPins} from "./d215-rc-pin.mjs";
const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
export const LOCK_SHA256="a403ccc4d46028b5df665787e7b0f128c848abf111f7685c72da092b9025f72b";
export const SERVER_PORTS={win32:"38895",darwin:"38914",linux:"38906"};
export const DAEMON_PORTS={win32:"38896",darwin:"38915",linux:"38907"};
// One open file is looked at and read, so nothing can take its place between the two.
function readRegular(file,max){
 const {O_RDONLY,O_NOFOLLOW=0,O_NONBLOCK=0}=fs.constants,fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
 try{
  const st=fs.fstatSync(fd);
  if(!st.isFile()||st.size<1||st.size>max)throw Error("not a regular file");
  const bytes=fs.readFileSync(fd);
  // Windows has no O_NOFOLLOW.
  if(!O_NOFOLLOW&&fs.lstatSync(file).isSymbolicLink())throw Error("link");
  return bytes;
 }finally{fs.closeSync(fd)}
}
const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
export function settingsProblems(data,platform){
 const found=[],own={},serverUrl="http://127.0.0.1:"+SERVER_PORTS[platform];
 for(const [name,max] of [["config.json",10000000],["env.json",200000]]){
  let doc;
  try{doc=JSON.parse(readRegular(path.join(data,name),max).toString("utf8"))}
  catch(err){if(err.code!=="ENOENT")found.push(["bb-settings-unusable",name]);continue}
  if(name==="env.json"&&(!plain(doc)||Object.keys(doc).some(k=>k!=="env")||
    (doc.env!==undefined&&(!plain(doc.env)||Object.values(doc.env).some(v=>typeof v!=="string")))))
   found.push(["bb-settings-unusable",name]);
  else own[name]=doc??{};
 }
 const env=own["env.json"]?.env??{},config=own["config.json"]??{};
 if(config.serverUrl!==undefined&&config.serverUrl!==serverUrl)found.push(["bb-redirected","config.json: serverUrl"]);
 for(const [name,right] of [["BB_SERVER_URL",serverUrl],["BB_CLI",""],["BB_DATA_DIR",data],["BB_SERVER_BIND_HOST","127.0.0.1"],
  ["BB_SERVER_PORT",SERVER_PORTS[platform]],["BB_HOST_DAEMON_PORT",DAEMON_PORTS[platform]]])
  if(env[name]!==undefined&&env[name]!==right)found.push(["bb-redirected","env.json: "+name]);
 return found;
}
export function bundleProblems(digest){
 const found=[],damaged=(name,check)=>{try{if(check())return}catch{}found.push(["bundle-damaged",name])};
 damaged("scripts/d197-bb-cli-lock/package-lock.json",()=>crypto.createHash("sha256")
  .update(readRegular(path.join(repoRoot,"scripts","d197-bb-cli-lock","package-lock.json"),200000)).digest("hex")===LOCK_SHA256);
 damaged("scripts/d197-bb-cli-lock/package.json",()=>JSON.parse(readRegular(path.join(repoRoot,"scripts","d197-bb-cli-lock","package.json"),10000).toString("utf8")).dependencies["bb-app"]==="0.49.0");
 // Without arguments it does nothing but end with 2. A file that was cut off can end with 0, as if BB's data were good.
 damaged("scripts/d112-bb-data-guard.mjs",()=>spawnSync(process.execPath,[path.join(repoRoot,"scripts","d112-bb-data-guard.mjs")],{timeout:60000,windowsHide:true}).status===2);
 const before=found.length;let known,approved;
 damaged("marketplace/rc/EXPECTED_SHA",()=>approved=readRegular(path.join(repoRoot,"marketplace","rc","EXPECTED_SHA"),500).toString("utf8").trim());
 damaged("marketplace/rc/EXPECTED_SHA.candidate",()=>{
  known=/^sha256=(.*)$/m.exec(readRegular(path.join(repoRoot,"marketplace","rc","EXPECTED_SHA.candidate"),500).toString("utf8"))[1].trim();
  return validateRcPins(approved??"UNSET",known,candidate(RC1_VERSION).digest);
 });
 if(digest&&found.length===before&&digest!==known&&!laterReviewedCandidate(digest))found.push(["candidate-not-reviewed",""]);
 return found;
}
export function npmProblems(node=process.execPath){
 const dir=path.dirname(node);
 const there=f=>{try{return fs.lstatSync(f).isFile()}catch{return false}};
 return [path.join(dir,"node_modules","npm","bin","npm-cli.js"),path.resolve(dir,"..","lib","node_modules","npm","bin","npm-cli.js")].some(there)?[]:[["npm-missing",""]];
}
// What the installation answers when it is asked, before it downloads or changes anything, whether it can go on.
export function setupProblems(){
 const place=process.platform==="win32"?"%LOCALAPPDATA%\\SulikoIDE":"~/.local/share/suliko-ide";
 const r=spawnSync(process.execPath,[path.join(repoRoot,"scripts","d165-user-provision.mjs"),"--check-install"],{encoding:"utf8",timeout:120000,windowsHide:true});
 if(r.status===0&&/^D165_INSTALL_CHECK=PASS\b/m.test(r.stdout))return [];
 if(r.error)return [["setup-refused","no answer"]];
 const cause=/^D165_SAFE_PROVISION_CAUSE=(\S+)/m.exec(r.stderr)?.[1];
 if(!cause)return [["bundle-damaged","scripts/d165-user-provision.mjs"]];
 // It says this one beside another reason, because a user can see to both at once.
 const running=/^D165_BB_STILL_RUNNING$/m.test(r.stdout)?[["bb-running",""]]:[];
 return [...running,...({
  "bb-still-running":[["bb-running",""]],
  "bb-server-redirected":[["~bb-redirected","config.json, env.json"]],
  "unusable-bb-config-file":[["bb-settings-unusable","config.json"]],
  "unusable-bb-env-file":[["bb-settings-unusable","env.json"]],
  "bb-port-in-use":[["~port-busy",/ uses port (\d+) /.exec(r.stderr)?.[1]??""]],
  "unsafe-user-parent":[["~folder-linked",place]],"redirected-user-data":[["~folder-linked",place]],
  // The setup scripts' own part of the check always looks for this folder, and tells its two states apart.
  "existing-provision-root-refused":[],"redirected-managed-root":[],
 }[cause]??[["setup-refused",cause]])];
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const win=process.platform==="win32",base=win?process.env.LOCALAPPDATA:process.env.HOME;
 const data=win?path.join(base,"SulikoIDE","UserData"):path.join(base,".local","share","suliko-ide","UserData");
 const found=[...settingsProblems(data,process.platform),...bundleProblems(process.argv[2]),
  // Another Node.js is replaced for setup anyway, together with its npm.
  ...(process.versions.node==="22.19.0"?npmProblems():[]),
  // Root is refused before that question.
  ...(process.getuid?.()===0?[]:setupProblems())];
 for(const line of found)console.log(line.join("\t"));
 console.log("SETUP_PREFLIGHT_DONE");
}
