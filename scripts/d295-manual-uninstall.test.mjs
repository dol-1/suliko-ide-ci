// D295: the manual steps of the install pages are read from the pages and run in a synthetic
// HOME: Suliko's copy goes, a foreign app beside it and user data stay.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=f=>fs.readFileSync(path.join(repo,f),'utf8');
const win=process.platform==='win32',mac=process.platform==='darwin',linux=process.platform==='linux';
function blocks(lang){
 const found={};
 const page=read('site/docs/install.'+lang+'.md').replaceAll('\r\n','\n');
 for(const [,id,shell,code] of page.matchAll(/<!-- D295:([A-Z-]+) -->\n```(bash|powershell)\n([\s\S]*?)\n```/g)){
  assert(!found[id],lang+' duplicate block '+id);
  found[id]={shell,code};
 }
 return found;
}
const docs=blocks('en');
const setup=read('scripts/suliko-setup.sh'),winSetup=read('scripts/suliko-setup.ps1');
const shas={linux:/asset="bb-0\.49\.0-x86_64\.AppImage"; sha="([a-f0-9]{64})"/.exec(setup)[1],
 mac:/asset="bb-0\.49\.0-arm64\.dmg"; sha="([a-f0-9]{64})"/.exec(setup)[1],
 win:/^\$sha = '([a-f0-9]{64})'/m.exec(winSetup)[1]};
const team=/^mac_team_id='([A-Z0-9]{10})'$/m.exec(setup)[1];
const requirement=/^mac_requirement="(.+)"$/m.exec(setup)[1].replaceAll('\\"','"').replace('$mac_team_id',team);
const records={
 'LINUX-INSTALLER':'SULIKO-IDE-VERIFIED-v1 bb-0.49.0-x86_64.AppImage '+shas.linux,
 'MACOS-INSTALLER':'SULIKO-IDE-VERIFIED-v1 bb-0.49.0-arm64.dmg '+shas.mac,
 'WINDOWS-INSTALLER':'SULIKO-IDE-VERIFIED-v1 bb-0.49.0-x64.exe '+shas.win,
 'MACOS-LEFTOVER':'SULIKO-IDE-MAC-USER-APP-v1 bb-0.49.0-arm64.dmg '+shas.mac,
 'MACOS-APP':'SULIKO-IDE-MAC-USER-APP-v1 bb-0.49.0-arm64.dmg '+shas.mac};

test('D295 KA and EN carry the same commands, bound to the pins of the setup scripts',()=>{
 assert.deepEqual(blocks('ka'),docs);
 assert.deepEqual(Object.keys(docs).sort(),['LINUX-INSTALLER','LINUX-SETUP','MACOS-APP','MACOS-INSTALLER',
  'MACOS-LEFTOVER','MACOS-SETUP','WINDOWS-INSTALLER','WINDOWS-SETUP']);
 for(const [id,{code}] of Object.entries(docs)){
  assert.doesNotMatch(code,/\brm\b|\brmdir\b|Remove-Item|\bdel\b|\bsudo\b|UserData|[/\\]\.bb\b/,id);
  if(records[id])assert(code.includes(records[id]),id+': record differs from the setup script');
 }
 assert(docs['MACOS-APP'].code.includes("'="+requirement+"'"),'publisher requirement differs');
});

const put=(f,text)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text,{flag:'wx'});};
const root=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||os.tmpdir(),'d295-'));
// A complete setup folder as provisioning leaves it. A changed launcher makes the uninstall refuse.
function setupFolder(sub,launcher){
 const folder=path.join(sub,'UserSetup');
 put(path.join(folder,'cli','owned.txt'),'owned');
 put(path.join(folder,'candidate','owned.txt'),'owned');
 put(path.join(folder,launcher),'changed launcher');
 put(path.join(folder,'.suliko-owned-v1'),'SULIKO-IDE-OWN-PROVISION-v1 '+'a'.repeat(64)+'\n');
 put(path.join(folder,'.suliko-inventory-v1.json'),JSON.stringify(['cli/owned.txt','candidate/owned.txt']));
 return folder;
}
function home(name){
 const dir=path.join(root,name),local=path.join(dir,'Local');
 const sub=win?path.join(local,'SulikoIDE'):path.join(dir,'.local','share','suliko-ide');
 const keep=[path.join(sub,'UserData','sentinel'),path.join(dir,'.bb','sentinel'),
  win?path.join(local,'Programs','bb','bb.exe'):path.join(dir,'Applications',mac?'other.app':'foreign-bb.AppImage','sentinel'),
  ...(win?[path.join(dir,'Roaming','bb','sentinel')]:[])];
 for(const f of keep)put(f,'keep '+f);
 const env={...process.env,HOME:dir,USERPROFILE:dir,LOCALAPPDATA:local,APPDATA:path.join(dir,'Roaming')};
 delete env.XDG_DATA_HOME;
 return {dir,local,sub,keep,env,cache:win?path.join(sub,'Cache'):path.join(dir,'.cache','suliko-ide')};
}
const kept=h=>{for(const f of h.keep)assert.equal(fs.readFileSync(f,'utf8'),'keep '+f,'foreign app or user data touched: '+f);};
function exec(h,file,args){
 const r=spawnSync(file,args,{env:h.env,encoding:'utf8',timeout:120000,windowsHide:true});
 assert(!r.error&&r.signal===null,String(r.error??r.signal));
 return {status:r.status,output:r.stdout+r.stderr};
}
const documented=(h,id)=>{
 const {shell,code}=docs[id];
 const r=shell==='bash'?exec(h,'bash',['-c',code]):exec(h,'pwsh',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(code,'utf16le').toString('base64')]);
 assert.equal(r.status,0,id+': '+r.output);
 return r.output;
};
const moved=(h,id)=>assert(!documented(h,id).includes('Nothing was moved.'),id+': the check did not pass');
const notMoved=(h,id)=>assert(documented(h,id).includes('Nothing was moved.'),id+': a failed check moved something');
const script=(h,scripts=path.join(repo,'scripts'))=>win?
 exec(h,'pwsh',['-NoProfile','-NonInteractive','-File',path.join(scripts,'suliko-setup.ps1'),'-Uninstall']):
 exec(h,'bash',[path.join(scripts,'suliko-setup.sh'),'--uninstall']);
function refused(h,reason,scripts){
 const r=script(h,scripts);
 assert(r.status!==0&&r.output.includes('(reason: '+reason+')')&&r.output.includes('Nothing was deleted.')&&
  r.output.includes('არაფერი წაშლილა.'),reason+': '+r.output);
}
function uninstalled(h,scripts){
 const r=script(h,scripts);
 assert.equal(r.status,0,r.output);
}
// Stand-ins for the macOS tools. The strict check fails for an app with extra data.
function stubs(h){
 const bin=path.join(h.dir,'stub-bin');
 const tool=(name,text)=>{put(path.join(bin,name),'#!/bin/bash\n'+text);fs.chmodSync(path.join(bin,name),0o700);};
 tool('codesign',`app="\${@: -1}"
[[ -f "$app/SIGNER" ]] || exit 1
[[ "$(cat "$app/SIGNER")" = pinned ]] || exit 1
[[ " $* " != *" --strict "* || ! -f "$app/EXTRA" ]]
`);
 h.env.PATH=bin+path.delimiter+h.env.PATH;
}
function macApp(h,signer='pinned'){
 const app=path.join(h.dir,'Applications','bb.app');
 put(path.join(app,'Contents','MacOS','bb'),'synthetic');fs.chmodSync(path.join(app,'Contents','MacOS','bb'),0o700);
 put(path.join(app,'SIGNER'),signer);
 put(path.join(h.dir,'Applications','.suliko-owned-bb-0.49.0-arm64.sha256'),records['MACOS-APP']+'\n');
 return app;
}

test('D295 Linux: the documented steps unblock the uninstall and remove only Suliko',{skip:!linux},()=>{
 // A copy of the scripts that differs only in the pinned digest, so a stand-in can be staged.
 const bytes='synthetic stand-in AppImage',digest=crypto.createHash('sha256').update(bytes).digest('hex');
 const copy=path.join(root,'scripts');
 fs.cpSync(path.join(repo,'scripts'),copy,{recursive:true});
 for(const name of ['suliko-setup.sh','suliko-stage-linux.sh'])
  fs.writeFileSync(path.join(copy,name),read('scripts/'+name).replaceAll(shas.linux,digest));
 const h=home('linux-setup'),asset='bb-0.49.0-x86_64.AppImage';
 put(path.join(h.cache,asset),bytes);
 put(path.join(h.cache,'.suliko-managed-'+asset+'.sha256'),'SULIKO-IDE-VERIFIED-v1 '+asset+' '+digest+'\n');
 assert.equal(exec(h,'bash',[path.join(copy,'suliko-stage-linux.sh'),'--stage']).status,0);
 const folder=setupFolder(h.sub,'launch-suliko.sh');
 refused(h,'plugin-setup',copy);
 moved(h,'LINUX-SETUP');
 assert(!fs.existsSync(folder));
 uninstalled(h,copy);
 for(const f of [path.join(h.sub,'bb-x86_64.AppImage'),path.join(h.dir,'.local','bin','suliko-bb-desktop'),path.join(h.cache,asset)])
  assert(!fs.existsSync(f),'Suliko copy left: '+f);
 kept(h);

 const c=home('linux-installer');
 put(path.join(c.cache,asset),'changed');
 put(path.join(c.cache,'.suliko-managed-'+asset+'.sha256'),records['LINUX-INSTALLER']+'\n');
 refused(c,'installer-cache');
 moved(c,'LINUX-INSTALLER');
 uninstalled(c);
 assert(!fs.existsSync(c.cache));
 kept(c);

 // Without Suliko's exact record nothing is moved.
 const f=home('linux-unverified');
 put(path.join(f.sub,'UserSetup','mine'),'mine');put(path.join(f.sub,'UserSetup','.suliko-owned-v1'),'mine');
 put(path.join(f.cache,asset),'mine');
 notMoved(f,'LINUX-SETUP');notMoved(f,'LINUX-INSTALLER');
 assert(fs.existsSync(path.join(f.sub,'UserSetup','mine'))&&fs.existsSync(path.join(f.cache,asset)));
});

test('D295 macOS: the documented steps unblock the uninstall and remove only Suliko',{skip:!mac},()=>{
 const parsed=spawnSync('csreq',['-r','='+requirement,'-t'],{encoding:'utf8',timeout:30000});
 assert.equal(parsed.status,0,'documented requirement does not parse: '+parsed.stderr);
 const h=home('mac-setup');stubs(h);
 const app=macApp(h),folder=setupFolder(h.sub,'launch-suliko.sh');
 refused(h,'plugin-setup');
 moved(h,'MACOS-SETUP');
 assert(!fs.existsSync(folder));
 uninstalled(h);
 assert(!fs.existsSync(app),'Suliko copy left');
 kept(h);

 const c=home('mac-installer'),asset='bb-0.49.0-arm64.dmg';
 put(path.join(c.cache,asset),'changed');
 put(path.join(c.cache,'.suliko-managed-'+asset+'.sha256'),records['MACOS-INSTALLER']+'\n');
 refused(c,'installer-cache');
 moved(c,'MACOS-INSTALLER');
 uninstalled(c);
 kept(c);

 const l=home('mac-leftover');stubs(l);
 const left=macApp(l),aside=path.join(l.dir,'Applications','.suliko-uninstall.abcdefgh');
 fs.mkdirSync(aside);fs.renameSync(left,path.join(aside,'bb.app'));
 refused(l,'macos-app');
 moved(l,'MACOS-LEFTOVER');
 uninstalled(l);
 assert(!fs.existsSync(aside));
 kept(l);

 const x=home('mac-extra');stubs(x);
 const extra=macApp(x);put(path.join(extra,'EXTRA'),'finder');
 assert.notEqual(script(x).status,0);
 moved(x,'MACOS-APP');
 assert(!fs.existsSync(extra),'Suliko copy left');
 uninstalled(x);
 kept(x);

 const f=home('mac-foreign');stubs(f);
 const foreign=macApp(f,'other publisher');
 notMoved(f,'MACOS-APP');notMoved(f,'MACOS-SETUP');
 assert(fs.existsSync(foreign));
});

test('D295 Windows: the documented steps unblock the uninstall and remove only Suliko',
 {skip:!(win&&process.env.GITHUB_ACTIONS==='true')},()=>{
 // The registration is the runner's real HKCU: it must be absent before and is removed after.
 const app='2d84d6a4-3903-54d3-a782-c944fbc4ea95';
 const keys=['HKCU\\Software\\'+app,'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\'+app];
 const reg=(...args)=>spawnSync('reg',args,{encoding:'utf8',timeout:30000,windowsHide:true}).status===0;
 for(const key of keys)assert(!reg('query',key),'runner not clean: BB already registered');
 const h=home('win'),target=path.join(h.sub,'InstalledBB'),asset='bb-0.49.0-x64.exe';
 const uninstaller=path.join(target,'Uninstall bb.exe');
 // Synthetic "uninstaller": a copy of Node.js; the preload only removes bb.exe beside it.
 const hook=path.join(root,'hook.cjs');
 put(hook,`const fs=require("node:fs"),path=require("node:path");
if(path.basename(process.execPath)==="Uninstall bb.exe"){fs.rmSync(path.join(path.dirname(process.execPath),"bb.exe"));process.exit(0);}
`);
 h.env.NODE_OPTIONS=((h.env.NODE_OPTIONS??'')+' --require '+hook.replaceAll('\\','/')).trim();
 put(path.join(target,'bb.exe'),'synthetic not executable');
 fs.copyFileSync(process.execPath,uninstaller);
 const record='SULIKO-IDE-USER-NSIS-v2 '+asset+' '+shas.win+' uninstaller-sha256='+
  crypto.createHash('sha256').update(fs.readFileSync(uninstaller)).digest('hex');
 const value=crypto.randomBytes(16).toString('hex');
 const id=f=>BigInt.asUintN(64,fs.statSync(f,{bigint:true}).ino).toString(16).padStart(16,'0');
 put(path.join(h.sub,'.suliko-installed-bb-0.49.0-x64.sha256'),record+'\n');
 for(const f of [path.join(target,'bb.exe'),uninstaller])fs.writeFileSync(f+':suliko-installed-copy',value);
 put(path.join(target,'.suliko-installed-copy'),record+' bb='+id(path.join(target,'bb.exe'))+' uninstaller='+id(uninstaller)+' copy='+value+'\n');
 put(path.join(h.cache,asset),'changed');
 put(path.join(h.cache,'.suliko-managed-'+asset+'.sha256'),records['WINDOWS-INSTALLER']+'\n');
 const folder=setupFolder(h.sub,'launch-suliko.ps1');
 try{
  assert(reg('add',keys[0],'/v','InstallLocation','/d',target,'/f'));
  assert(reg('add',keys[1],'/v','UninstallString','/d','"'+uninstaller+'" /currentuser','/f'));
  refused(h,'installer-cache');
  moved(h,'WINDOWS-INSTALLER');
  assert(!fs.existsSync(path.join(h.cache,asset)));
  refused(h,'plugin-setup');
  moved(h,'WINDOWS-SETUP');
  assert(!fs.existsSync(folder));
  uninstalled(h);
  assert(!fs.existsSync(path.join(target,'bb.exe')),'Suliko copy left');
  kept(h);
 }finally{for(const key of keys)reg('delete',key,'/f');}
 const f=home('win-unverified');
 put(path.join(f.sub,'UserSetup','mine'),'mine');put(path.join(f.sub,'UserSetup','.suliko-owned-v1'),'mine');
 put(path.join(f.cache,asset),'mine');
 notMoved(f,'WINDOWS-SETUP');notMoved(f,'WINDOWS-INSTALLER');
 assert(fs.existsSync(path.join(f.sub,'UserSetup','mine'))&&fs.existsSync(path.join(f.cache,asset)));
});
