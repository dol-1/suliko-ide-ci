// D112 (suliko-ide#112): a BB that updated itself brings built-in plugins that did not exist when
// Suliko's setup ran. BB 0.49.0 refuses to store "off" for a plugin it does not know ("unknown
// plugin"), so setup cannot do it in advance. Suliko's launcher therefore starts this file beside
// BB: it turns every plugin of Suliko's list off once, when BB first has it, with BB's own command.
//  - Only built-in plugins, that is, those BB installed by itself. One that the user installed stays.
//  - Only once per plugin: a user who turns it on again later keeps it on.
//  - A new built-in plugin that nobody reviewed is only named, never changed.
//  - It never stops or delays BB. If it cannot do its work, it says so.
// Setup copies this file, its two imports and state.json into UserSetup/cli/suliko-protection.
import fs from "node:fs";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {FORBIDDEN_IDS,unreviewedBuiltins} from "./d163-strict-native-plugin-state.mjs";
import {waitStartupSettled} from "./d291-stock-startup-settled.mjs";
const here=path.dirname(fileURLToPath(import.meta.url));
export const FILES=["d112-keep-plugins-off.mjs","d163-strict-native-plugin-state.mjs","d291-stock-startup-settled.mjs"];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// Every built-in plugin that was reviewed: those of the newest tested BB, and Suliko's own list.
export function knownBuiltins(repo=path.resolve(here,"..")){
 const record=JSON.parse(fs.readFileSync(path.join(repo,"config","bb-compat","recorded-newer-bb.json"),"utf8"));
 return [...new Set([...Object.keys(record.builtins),...FORBIDDEN_IDS])].sort();
}
const isOff=row=>row.enabled===false&&row.status==="disabled";
// read: BB's plugin rows. disable: BB's own command. save: remembers what was done, after each one.
export async function keepOff({read,disable,state,save,alive=()=>true,wait=waitStartupSettled,pause=()=>sleep(1500)}){
 const {plugins}=await wait({read,alive});
 const todo=plugins.filter(p=>FORBIDDEN_IDS.includes(p.id)&&p.provenance==="builtin"&&!state.handled.includes(p.id)).map(p=>p.id);
 const turnedOff=[],failed=[];
 for(const id of todo){
  const wasOn=!isOff(plugins.find(p=>p.id===id));
  let off=false;
  // Also when it is already off: BB then stores the user's choice instead of following its default.
  for(let i=0;i<3&&!off;i++){
   if(i)await pause();
   try{await disable(id);off=(await read()).some(p=>p.id===id&&isOff(p))}catch{}
  }
  if(!off){failed.push(id);continue}
  state.handled.push(id);save(state);
  if(wasOn)turnedOff.push(id);
 }
 return {turnedOff,failed,unreviewed:unreviewedBuiltins(plugins,state.known)};
}
// BB writes this record at every start. An older one can name a port that another BB uses now.
export function freshServer(record,since){
 try{
  const url=new URL(record.serverUrl);
  return Date.parse(record.startedAt)>=since&&url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname)&&
   Number.isSafeInteger(record.pid)&&record.pid>0?url.origin:null;
 }catch{return null}
}
export function messages({turnedOff=[],failed=[],unreviewed=[],stopped=false}){
 const out=[];
 if(turnedOff.length)out.push("Suliko turned off new BB plugins: "+turnedOff.join(", ")+". You can turn them on in BB's plugin settings.",
  "Suliko-მ გამორთო BB-ის ახალი პლაგინები: "+turnedOff.join(", ")+". მათი ჩართვა BB-ის პლაგინების პარამეტრებში შეგიძლიათ.");
 if(failed.length||stopped)out.push("Suliko could not check or turn off new BB plugins"+(failed.length?": "+failed.join(", "):"")+". BB goes on working.",
  "Suliko-მ BB-ის ახალი პლაგინები ვერ შეამოწმა ან ვერ გამორთო"+(failed.length?": "+failed.join(", "):"")+". BB მუშაობას აგრძელებს.");
 if(unreviewed.length)out.push("Suliko has not reviewed these new BB plugins, and left them on: "+unreviewed.join(", "),
  "BB-ის ეს ახალი პლაგინები Suliko-ს ჯერ არ შეუმოწმებია და ჩართული დატოვა: "+unreviewed.join(", "));
 return out;
}
async function main(){
 const since=Date.now()-10000,data=process.env.BB_DATA_DIR,file=path.join(here,"state.json");
 const say=result=>{for(const line of messages(result))console.error(line)};
 try{
  const state=JSON.parse(fs.readFileSync(file,"utf8"));
  if(![state.known,state.handled].every(x=>Array.isArray(x)&&x.every(y=>typeof y==="string"))||!path.isAbsolute(data??""))throw Error("state");
  let record,url=null;
  // BB can be slow to start, or was already running: then there is nothing to do here.
  for(let i=0;i<180&&!url;i++){
   if(i)await sleep(1000);
   try{record=JSON.parse(fs.readFileSync(path.join(data,"bb-app-runtime.json"),"utf8"));url=freshServer(record,since)}catch{}
  }
  if(!url)return;
  const pkg=path.join(here,"..","node_modules","bb-app");
  const bin=path.resolve(pkg,JSON.parse(fs.readFileSync(path.join(pkg,"package.json"),"utf8")).bin.bb);
  const bb=args=>{
   const o=spawnSync(process.execPath,[bin,"plugin",...args],{encoding:"utf8",timeout:45000,windowsHide:true,
    stdio:["ignore","pipe","ignore"],maxBuffer:8000000,env:{...process.env,BB_SERVER_URL:url}});
   if(o.error||o.status!==0)throw Error("bb");
   return o.stdout;
  };
  const alive=()=>{try{process.kill(record.pid,0);return true}catch(err){return err.code==="EPERM"}};
  say(await keepOff({state,alive,read:()=>JSON.parse(bb(["list","--json"])).plugins,disable:id=>bb(["disable",id]),
   save:x=>fs.writeFileSync(file,JSON.stringify(x))}));
 }catch(err){
  // BB was closed again before it had loaded its plugins: the next start does the work.
  if(err?.category!=="server-exited")say({stopped:true});
 }
}
if(process.argv[1]?.endsWith(FILES[0]))await main();
