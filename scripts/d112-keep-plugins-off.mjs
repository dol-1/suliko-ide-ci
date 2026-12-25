// D112 (suliko-ide#112): a BB that updated itself brings built-in plugins that did not exist when
// Suliko's setup ran. BB 0.49.0 refuses to store "off" for a plugin it does not know ("unknown
// plugin"), so setup cannot do it in advance. Suliko's launcher therefore starts this file beside
// BB: it turns every plugin of Suliko's list off once, when BB first has it, with BB's own command.
//  - Only built-in plugins, that is, those BB installed by itself. One that the user installed stays.
//  - Only once per plugin: a user who turns it on again later keeps it on.
//  - A new built-in plugin that nobody reviewed is only named, once, and never changed.
//  - It never stops or delays BB, and gives up when LIMITS.total is over. If it cannot do its work,
//    it says so. Only when BB was closed again it says nothing: the next start does the work.
// Setup copies this file and its two imports into UserSetup/cli/suliko-protection and adds node-path,
// reviewed.json (never written again) and state.json.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {execFile} from "node:child_process";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import {FORBIDDEN_IDS,unreviewedBuiltins} from "./d163-strict-native-plugin-state.mjs";
import {waitStartupSettled} from "./d291-stock-startup-settled.mjs";
const here=path.dirname(fileURLToPath(import.meta.url));
export const FILES=["d112-keep-plugins-off.mjs","d163-strict-native-plugin-state.mjs","d291-stock-startup-settled.mjs"];
const STATE="state.json",MESSAGE="message.txt";
// What this file itself can leave in that folder later on; uninstall accepts these names there.
export const LATER=[STATE+".tmp",MESSAGE];
// Milliseconds: until BB has started, and for everything together.
const LIMITS={start:180000,total:360000};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// Every built-in plugin that was reviewed: those of the newest tested BB, and Suliko's own list.
export function knownBuiltins(repo=path.resolve(here,"..")){
 const record=JSON.parse(fs.readFileSync(path.join(repo,"config","bb-compat","recorded-newer-bb.json"),"utf8"));
 return [...new Set([...Object.keys(record.builtins),...FORBIDDEN_IDS])].sort();
}
const isOff=row=>row.enabled===false&&row.status==="disabled";
const isNames=x=>Array.isArray(x)&&x.every(y=>typeof y==="string");
// A damaged or missing state costs only what it remembered: each plugin of the list is then turned
// off once more, also one that the user had turned on again, and the message says so.
function readState(file){
 try{
  const {handled,announced=[]}=JSON.parse(fs.readFileSync(file,"utf8"));
  if([handled,announced].every(isNames))return {handled,announced};
 }catch{}
 return {handled:[],announced:[]};
}
// Replaced as a whole, so that a stop half way leaves the old file. Windows can hold a file for a moment.
async function saveState(file,state){
 for(let i=0;;i++){
  try{fs.writeFileSync(file+".tmp",JSON.stringify(state),{mode:0o600});fs.renameSync(file+".tmp",file);return}
  catch(err){if(i===4)throw err;await sleep(200)}
 }
}
// read: BB's plugin rows. disable: BB's own command. known: the reviewed built-in plugins, null if that
// list is lost; without it no plugin can be called new.
// save: remembers what was done, after each one. result: filled step by step, also for a caller that stops the wait.
export async function keepOff({read,disable,known,state,save,alive=()=>true,wait=waitStartupSettled,pause=()=>sleep(1500),
 result={turnedOff:[],failed:[],unreviewed:[]}}){
 const {plugins}=await wait({read,alive});
 const remember=async()=>{try{await save(state)}catch{result.unsaved=true}};
 for(const {id,...row} of plugins.filter(p=>FORBIDDEN_IDS.includes(p.id)&&p.provenance==="builtin"&&!state.handled.includes(p.id))){
  let off=false;
  // Also when it is already off: BB then stores the user's choice instead of following its default.
  for(let i=0;i<3&&!off;i++){
   if(i)await pause();
   if(!alive())break;
   try{await disable(id);off=(await read()).some(p=>p.id===id&&isOff(p))}catch{}
  }
  if(!off){result.failed.push(id);continue}
  state.handled.push(id);await remember();
  if(!isOff(row))result.turnedOff.push(id);
 }
 // BB was closed: that explains every failure, and the next start does the rest.
 if(!alive()){result.failed=[];return result}
 const fresh=known?plugins.filter(p=>unreviewedBuiltins([p],[...known,...state.announced]).length):[];
 if(fresh.length){
  result.unreviewed=unreviewedBuiltins(fresh,[]);
  state.announced.push(...fresh.map(p=>String(p.id)));await remember();
 }
 return result;
}
// BB writes this record at every start. An older one can name a port that another BB uses now.
export function freshServer(record,since){
 try{
  const url=new URL(record.serverUrl);
  return Date.parse(record.startedAt)>=since&&url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname)&&
   Number.isSafeInteger(record.pid)&&record.pid>0?url.origin:null;
 }catch{return null}
}
export function messages({turnedOff=[],failed=[],unreviewed=[],stopped=false,unsaved=false}){
 const out=[];
 if(turnedOff.length)out.push("Suliko turned off new BB plugins: "+turnedOff.join(", ")+". You can turn them on in BB's plugin settings.",
  "Suliko-მ გამორთო BB-ის ახალი პლაგინები: "+turnedOff.join(", ")+". მათი ჩართვა BB-ის პლაგინების პარამეტრებში შეგიძლიათ.");
 if(failed.length||stopped)out.push("Suliko could not check or turn off new BB plugins"+(failed.length?": "+failed.join(", "):"")+". BB goes on working.",
  "Suliko-მ BB-ის ახალი პლაგინები ვერ შეამოწმა ან ვერ გამორთო"+(failed.length?": "+failed.join(", "):"")+". BB მუშაობას აგრძელებს.");
 if(unsaved)out.push("Suliko could not save what it did, so it does the same again when BB starts next time.",
  "Suliko-მ ვერ შეინახა, რა გააკეთა, ამიტომ BB-ის შემდეგი გახსნისას იმავეს გაიმეორებს.");
 if(unreviewed.length)out.push("Suliko has not reviewed these new BB plugins, and left them on: "+unreviewed.join(", "),
  "BB-ის ეს ახალი პლაგინები Suliko-ს ჯერ არ შეუმოწმებია და ჩართული დატოვა: "+unreviewed.join(", "));
 return out;
}
async function main(){
 const since=Date.now()-10000,data=process.env.BB_DATA_DIR,file=path.join(here,STATE);
 const result={turnedOff:[],failed:[],unreviewed:[]},cut=new AbortController(),timer=setTimeout(()=>cut.abort(),LIMITS.total);
 let empty=null;
 try{
  if(!path.isAbsolute(data??""))throw Error("data");
  const state=readState(file);
  let known=null;
  try{known=JSON.parse(fs.readFileSync(path.join(here,"reviewed.json"),"utf8"))}catch{}
  if(!isNames(known)){known=null;result.stopped=true}
  let record,url=null;
  for(const end=Date.now()+LIMITS.start;!url;){
   try{record=JSON.parse(fs.readFileSync(path.join(data,"bb-app-runtime.json"),"utf8"));url=freshServer(record,since)}catch{}
   // BB did not start in time, or it was running already and did not start at all.
   if(!url&&Date.now()>=end)throw Error("no-new-start");
   if(!url)await sleep(1000);
  }
  const pkg=path.join(here,"..","node_modules","bb-app");
  const bin=path.resolve(pkg,JSON.parse(fs.readFileSync(path.join(pkg,"package.json"),"utf8")).bin.bb);
  // BB's command takes its server from config.json, then env.json, both in its data folder, and only then from
  // the environment; BB_CLI makes it run another program. So it gets an empty folder and nothing inherited.
  empty=fs.mkdtempSync(path.join(os.tmpdir(),"suliko-"));
  const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^BB_/i.test(k))),
   BB_DATA_DIR:empty,BB_SERVER_URL:url,BB_CLI:"",BB_TELEMETRY:"false"};
  const bb=async args=>{
   const run=promisify(execFile)(process.execPath,[bin,"plugin",...args],{timeout:45000,signal:cut.signal,windowsHide:true,maxBuffer:8000000,env});
   run.child.stdin.end();
   return (await run).stdout;
  };
  const alive=()=>{
   if(cut.signal.aborted)return false;
   try{process.kill(record.pid,0);return true}catch(err){return err.code==="EPERM"}
  };
  await keepOff({state,known,alive,result,read:async()=>JSON.parse(await bb(["list","--json"])).plugins,
   disable:id=>bb(["disable",id]),save:x=>saveState(file,x)});
 }catch(err){
  // BB was closed again before it had loaded its plugins.
  if(err?.category!=="server-exited")result.stopped=true;
 }
 clearTimeout(timer);
 if(cut.signal.aborted)result.stopped=true;
 if(empty)try{fs.rmSync(empty,{recursive:true,force:true,maxRetries:5})}catch{}
 const text=messages(result).join("\n");
 if(!text)return;
 // On Windows it runs without a window, so the launcher shows the message at the next start.
 if(process.argv[2]==="--later")fs.writeFileSync(path.join(here,MESSAGE),text+"\n",{mode:0o600});
 else console.error(text);
}
if(process.argv[1]?.endsWith(FILES[0]))await main();
