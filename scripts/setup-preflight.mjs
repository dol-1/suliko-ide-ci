// The part of suliko-setup --dry-run that needs Node.js: node setup-preflight.mjs [SHA-256 of the
// plugin file]. Read-only. It repeats the checks that d165-user-provision.mjs makes before its first
// change; easy-install.test.mjs runs both against the same broken folders.
// Prints one line per problem (id, tab, detail; the texts are in setup-preflight.tsv) and a last
// line that proves that every check ran.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {fileURLToPath} from "node:url";
import {candidate,laterReviewedCandidate,RC1_VERSION} from "./rc-candidates.mjs";
import {validateRcPins} from "./d215-rc-pin.mjs";
const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
export const LOCK_SHA256="a403ccc4d46028b5df665787e7b0f128c848abf111f7685c72da092b9025f72b";
export const SERVER_PORTS={win32:"38895",darwin:"38914",linux:"38906"};
function readRegular(file,max){
 if(fs.lstatSync(file).isSymbolicLink())throw Error("link");
 const st=fs.statSync(file);
 if(!st.isFile()||st.size<1||st.size>max)throw Error("not a regular file");
 return fs.readFileSync(file);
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
 for(const [name,right] of [["BB_SERVER_URL",serverUrl],["BB_CLI",""],["BB_DATA_DIR",data]])
  if(env[name]!==undefined&&env[name]!==right)found.push(["bb-redirected","env.json: "+name]);
 return found;
}
export function bundleProblems(digest){
 const found=[],damaged=(name,check)=>{try{if(check())return}catch{}found.push(["bundle-damaged",name])};
 damaged("scripts/d197-bb-cli-lock/package-lock.json",()=>crypto.createHash("sha256")
  .update(readRegular(path.join(repoRoot,"scripts","d197-bb-cli-lock","package-lock.json"),200000)).digest("hex")===LOCK_SHA256);
 damaged("scripts/d197-bb-cli-lock/package.json",()=>JSON.parse(readRegular(path.join(repoRoot,"scripts","d197-bb-cli-lock","package.json"),10000).toString("utf8")).dependencies["bb-app"]==="0.49.0");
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
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const win=process.platform==="win32",base=win?process.env.LOCALAPPDATA:process.env.HOME;
 const data=win?path.join(base,"SulikoIDE","UserData"):path.join(base,".local","share","suliko-ide","UserData");
 const found=[...settingsProblems(data,process.platform),...bundleProblems(process.argv[2]),
  // Another Node.js is replaced for setup anyway, together with its npm.
  ...(process.versions.node==="22.19.0"?npmProblems():[])];
 for(const line of found)console.log(line.join("\t"));
 console.log("SETUP_PREFLIGHT_DONE");
}
