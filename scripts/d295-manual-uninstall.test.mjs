// D295: the manual steps of the install pages are read from the pages and run in a synthetic
// HOME: Suliko's copy goes to the Trash or Recycle Bin whole and can be restored from there; a
// foreign app beside it and user data stay.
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
  assert.doesNotMatch(code,/\bfind\b|-delete\b|\bunlink\b|\bshred\b|DeletePermanently|\.Delete\(|::Delete\(/,id);
  if(id.startsWith('LINUX-'))assert.match(code,/ && gio trash ~\/\S+ \|\| echo 'Nothing was moved\.'$/,id);
  // A fixed name in the Trash would block or nest a second move.
  if(id.startsWith('MACOS-')){
   assert.match(code,/ mv -n \S+ ~\/\.Trash\/suliko-\S+-\$\(date \+%Y%m%d-%H%M%S\)-\$RANDOM /,id);
   // With several leftovers the last failure must not hide the earlier moves.
   assert.match(code,id==='MACOS-LEFTOVER'?/ && n=\$\(\(n\+1\)\) \|\| echo "Not moved: \$d"; done; \[ \$n != 0 \] \|\| echo 'Nothing was moved\.'$/:
    /-\$RANDOM \|\| echo 'Nothing was moved\.'$/,id);
  }
  if(id.startsWith('WINDOWS-')){
   // Without a desktop session .NET ignores SendToRecycleBin and deletes permanently.
   const removals=code.match(/FileSystem\]::\w+\(.*\)/g);
   assert.equal(removals?.length,1,id);
   assert.match(removals[0],/^FileSystem\]::Delete(Directory|File)\(\$[sf], 'AllDialogs', 'SendToRecycleBin'\)$/,id);
   const guard=code.indexOf("\n    if (-not [Environment]::UserInteractive) { throw '"),stop=code.indexOf('\n  } catch { "Nothing was moved. $_"; return }\n');
   assert(guard>0&&guard<stop&&stop<code.indexOf(removals[0]),id+': no session guard before the removal');
  }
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
function exec(h,file,args,input){
 const r=spawnSync(file,args,{env:h.env,input,encoding:'utf8',timeout:120000,windowsHide:true});
 assert(!r.error&&r.signal===null,String(r.error??r.signal));
 return {status:r.status,output:r.stdout+r.stderr};
}
// bash reads the documented text from stdin, unchanged: it is never an argument of a shell command line.
const documented=(h,id)=>{
 const {shell,code}=docs[id];
 const r=shell==='bash'?exec(h,'bash',[],code):exec(h,'pwsh',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(code,'utf16le').toString('base64')]);
 assert.equal(r.status,0,id+': '+r.output);
 return r.output;
};
// Relative path and bytes of everything in a file or folder.
function content(item){
 // Opened once and examined through the descriptor; a link is not followed where the system can refuse it.
 const fd=fs.openSync(item,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
 try{if(!fs.fstatSync(fd).isDirectory())return {'':fs.readFileSync(fd,'hex')};}finally{fs.closeSync(fd);}
 const files=fs.readdirSync(item,{recursive:true,withFileTypes:true}).filter(f=>!f.isDirectory())
  .map(f=>path.join(f.parentPath,f.name)).sort();
 return Object.fromEntries(files.map(f=>[path.relative(item,f),fs.readFileSync(f,'hex')]));
}
const list=dir=>fs.existsSync(dir)?fs.readdirSync(dir):[];
// Every item in the Trash or Recycle Bin as {stored, from}, read without the tool that moved it.
function trash(h){
 if(mac)return list(path.join(h.dir,'.Trash')).map(n=>({stored:path.join(h.dir,'.Trash',n)}));
 if(linux){
  const dir=path.join(h.dir,'.local','share','Trash');
  return list(path.join(dir,'info')).map(n=>({stored:path.join(dir,'files',n.replace(/\.trashinfo$/,'')),
   from:decodeURIComponent(/^Path=(.*)$/m.exec(fs.readFileSync(path.join(dir,'info',n),'utf8'))[1])}));
 }
 const found=[],bin=path.join(path.parse(h.dir).root,'$Recycle.Bin');
 for(const sid of list(bin)){
  let names;
  try{names=fs.readdirSync(path.join(bin,sid));}catch(e){if(['EPERM','EACCES','ENOTDIR'].includes(e.code))continue;throw e;}
  for(const n of names.filter(n=>n.startsWith('$I'))){
   // $I: version 2, size, time, path length, original path in UTF-16.
   const b=fs.readFileSync(path.join(bin,sid,n));
   if(b.length>28&&b.readBigInt64LE(0)===2n)
    found.push({stored:path.join(bin,sid,'$R'+n.slice(2)),from:b.toString('utf16le',28).replace(/\0+$/,'')});
  }
 }
 return found;
}
// The step ran, and the item is in the Trash or Recycle Bin, whole.
function moved(h,id,item){
 const was=content(item),before=new Set(trash(h).map(x=>x.stored));
 const output=documented(h,id);
 assert(!output.includes('Nothing was moved.'),id+': the check did not pass: '+output);
 assert(!fs.existsSync(item),id+': still there');
 const added=trash(h).filter(x=>!before.has(x.stored)&&(mac||path.relative(x.from,item)===''));
 assert.equal(added.length,1,id+': not in the Trash or Recycle Bin, so not recoverable');
 assert.deepEqual(content(added[0].stored),was,id+': the copy in the Trash is not whole');
}
function notMoved(h,id,reason=''){
 const output=documented(h,id);
 assert(output.includes('Nothing was moved.'+reason),id+': a failed check moved something or gave another reason: '+output);
}
// UserSetup is a link to a folder that carries Suliko's record: neither the link nor the folder moves.
function linkedSetup(h,id,reason){
 const real=setupFolder(path.join(h.dir,'elsewhere'),'launch-suliko.'+(win?'ps1':'sh'));
 const link=path.join(h.sub,'UserSetup'),was=content(real);
 fs.symlinkSync(real,link,win?'junction':'dir');
 notMoved(h,id,reason);
 assert(fs.lstatSync(link).isSymbolicLink(),id+': link moved');
 assert.deepEqual(content(real),was,id+': the folder behind the link changed');
 assert.equal(trash(h).filter(x=>!x.from||!path.relative(h.dir,x.from).startsWith('..')).length,0,id);
}
// Suliko's own folder is a link: the setup folder behind it stays where it is.
function linkedParent(h,id,reason){
 const sub=path.join(h.dir,'elsewhere','suliko-ide');
 const real=setupFolder(sub,'launch-suliko.'+(win?'ps1':'sh')),was=content(real);
 fs.rmSync(h.sub,{recursive:true,force:true});fs.mkdirSync(path.dirname(h.sub),{recursive:true});
 fs.symlinkSync(sub,h.sub,win?'junction':'dir');
 notMoved(h,id,reason);
 assert.deepEqual(content(real),was,id+': the folder behind the linked parent changed');
}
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

// These two blocks are plain bash, grep and mv, so their refusals also run on Linux.
test('D295 a linked suliko-ide parent is refused; several leftovers are reported truthfully',{skip:win},()=>{
 linkedParent(home('posix-parent-linux'),'LINUX-SETUP');
 linkedParent(home('posix-parent-mac'),'MACOS-SETUP');
 const h=home('posix-leftovers');
 put(path.join(h.dir,'Applications','.suliko-owned-bb-0.49.0-arm64.sha256'),records['MACOS-LEFTOVER']+'\n');
 const dirs=['aaa','zzz'].map(n=>path.join(h.dir,'Applications','.suliko-uninstall.'+n));
 for(const d of dirs)put(path.join(d,'part'),'part');
 // Stand-in mv: the last leftover cannot be moved.
 const bin=path.join(h.dir,'stub-bin');
 put(path.join(bin,'mv'),'#!/bin/bash\n[[ "$2" = *.zzz ]] && exit 1\nexec /bin/mv "$@"\n');
 fs.chmodSync(path.join(bin,'mv'),0o700);
 h.env.PATH=bin+path.delimiter+h.env.PATH;
 const output=documented(h,'MACOS-LEFTOVER');
 assert(!fs.existsSync(dirs[0])&&fs.existsSync(dirs[1]),output);
 assert(output.includes('Not moved: '+dirs[1])&&!output.includes('Nothing was moved.'),output);
 notMoved(h,'MACOS-LEFTOVER');
 assert(fs.existsSync(dirs[1]));
 kept(h);
});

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
 moved(h,'LINUX-SETUP',folder);
 // The same step works again after a new installation.
 setupFolder(h.sub,'launch-suliko.sh');
 moved(h,'LINUX-SETUP',folder);
 uninstalled(h,copy);
 for(const f of [path.join(h.sub,'bb-x86_64.AppImage'),path.join(h.dir,'.local','bin','suliko-bb-desktop'),path.join(h.cache,asset)])
  assert(!fs.existsSync(f),'Suliko copy left: '+f);
 kept(h);

 const c=home('linux-installer');
 put(path.join(c.cache,asset),'changed');
 put(path.join(c.cache,'.suliko-managed-'+asset+'.sha256'),records['LINUX-INSTALLER']+'\n');
 refused(c,'installer-cache');
 moved(c,'LINUX-INSTALLER',path.join(c.cache,asset));
 uninstalled(c);
 assert(!fs.existsSync(c.cache));
 kept(c);

 // Without Suliko's exact record nothing is moved.
 const f=home('linux-unverified');
 put(path.join(f.sub,'UserSetup','mine'),'mine');put(path.join(f.sub,'UserSetup','.suliko-owned-v1'),'mine');
 put(path.join(f.cache,asset),'mine');
 notMoved(f,'LINUX-SETUP');notMoved(f,'LINUX-INSTALLER');
 assert(fs.existsSync(path.join(f.sub,'UserSetup','mine'))&&fs.existsSync(path.join(f.cache,asset)));
 linkedSetup(home('linux-link'),'LINUX-SETUP');
});

test('D295 macOS: the documented steps unblock the uninstall and remove only Suliko',{skip:!mac},()=>{
 const parsed=spawnSync('csreq',['-r','='+requirement,'-t'],{encoding:'utf8',timeout:30000});
 assert.equal(parsed.status,0,'documented requirement does not parse: '+parsed.stderr);
 const h=home('mac-setup');stubs(h);
 const app=macApp(h),folder=setupFolder(h.sub,'launch-suliko.sh');
 refused(h,'plugin-setup');
 moved(h,'MACOS-SETUP',folder);
 // The same step works again after a new installation.
 setupFolder(h.sub,'launch-suliko.sh');
 moved(h,'MACOS-SETUP',folder);
 uninstalled(h);
 assert(!fs.existsSync(app),'Suliko copy left');
 kept(h);

 const c=home('mac-installer'),asset='bb-0.49.0-arm64.dmg';
 put(path.join(c.cache,asset),'changed');
 put(path.join(c.cache,'.suliko-managed-'+asset+'.sha256'),records['MACOS-INSTALLER']+'\n');
 refused(c,'installer-cache');
 moved(c,'MACOS-INSTALLER',path.join(c.cache,asset));
 uninstalled(c);
 kept(c);

 const l=home('mac-leftover');stubs(l);
 const left=macApp(l),aside=path.join(l.dir,'Applications','.suliko-uninstall.abcdefgh');
 fs.mkdirSync(aside);fs.renameSync(left,path.join(aside,'bb.app'));
 refused(l,'macos-app');
 moved(l,'MACOS-LEFTOVER',aside);
 uninstalled(l);
 kept(l);

 const x=home('mac-extra');stubs(x);
 const extra=macApp(x);put(path.join(extra,'EXTRA'),'finder');
 assert.notEqual(script(x).status,0);
 moved(x,'MACOS-APP',extra);
 uninstalled(x);
 kept(x);

 const f=home('mac-foreign');stubs(f);
 const foreign=macApp(f,'other publisher');
 notMoved(f,'MACOS-APP');notMoved(f,'MACOS-SETUP');
 assert(fs.existsSync(foreign));
 linkedSetup(home('mac-link'),'MACOS-SETUP');
});

test('D295 Windows: the documented steps unblock the uninstall and remove only Suliko',
 {skip:!(win&&process.env.GITHUB_ACTIONS==='true')},t=>{
 // The registration is the runner's real HKCU: it must be absent before and is removed after.
 const app='2d84d6a4-3903-54d3-a782-c944fbc4ea95';
 const keys=['HKCU\\Software\\'+app,'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\'+app];
 const reg=(...args)=>spawnSync('reg',args,{encoding:'utf8',timeout:30000,windowsHide:true}).status===0;
 for(const key of keys)assert(!reg('query',key),'runner not clean: BB already registered');
 const h=home('win'),target=path.join(h.sub,'InstalledBB'),asset='bb-0.49.0-x64.exe';
 const f=home('win-unverified');
 put(path.join(f.sub,'UserSetup','mine'),'mine');put(path.join(f.sub,'UserSetup','.suliko-owned-v1'),'mine');
 put(path.join(f.cache,asset),'mine');
 notMoved(f,'WINDOWS-SETUP');notMoved(f,'WINDOWS-INSTALLER');
 assert(fs.existsSync(path.join(f.sub,'UserSetup','mine'))&&fs.existsSync(path.join(f.cache,asset)));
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
 const session=exec(h,'pwsh',['-NoProfile','-NonInteractive','-Command','[Environment]::UserInteractive']).output.trim();
 assert(['True','False'].includes(session),session);
 const noDesktop=' This is not a local desktop session';
 try{
  // The session check is the last one, so with either kind of runner these refusals name the BB.
  const spot=(name,value)=>{
   for(const key of keys)reg('delete',key,'/f');
   assert(reg('add',keys[name==='InstallLocation'?0:1],'/v',name,'/d',value,'/f'));
  };
  const was=content(folder),inside=' The BB registered in Windows is inside UserSetup.',unclear=' The BB registered in Windows has an unclear location.';
  for(const [name,value,reason] of [
   ['InstallLocation',folder,inside],
   ['InstallLocation',folder+'\\BB\\',inside],
   ['InstallLocation','"'+folder.toUpperCase()+'\\bb"',inside],
   ['InstallLocation',folder.replaceAll('\\','/')+'//bb',inside],
   ['InstallLocation','\\\\?\\'+folder+'\\bb',inside],
   ['UninstallString','"'+folder.toLowerCase()+'\\bb\\Uninstall bb.exe" /currentuser',inside],
   ['UninstallString',folder+'\\bb\\Uninstall bb.exe /currentuser',unclear],
   ['InstallLocation','%LOCALAPPDATA%\\SulikoIDE\\UserSetup\\bb',' A path cannot be compared with certainty.'],
   ['InstallLocation',h.sub+'\\other\\..\\UserSetup\\bb',' A path cannot be compared with certainty.'],
   ['DisplayIcon',folder+'\\bb\\bb.exe,0',inside],
   ['DisplayIcon',target+'\\bb.exe,0',' The BB registered in Windows has no location.']]){
   spot(name,value);
   notMoved(h,'WINDOWS-SETUP',reason);
   assert.deepEqual(content(folder),was,value);
  }
  const alias=path.join(h.dir,'alias');
  fs.symlinkSync(folder,alias,'junction');
  spot('InstallLocation',alias+'\\bb');
  notMoved(h,'WINDOWS-SETUP',' The BB registered in Windows is behind a link.');
  fs.unlinkSync(alias);
  for(const key of keys)reg('delete',key,'/f');
  const own=path.join(folder,'bb','Uninstall bb.exe');
  put(own,'unregistered BB');
  notMoved(h,'WINDOWS-SETUP',' A BB is inside UserSetup.');
  fs.rmSync(path.dirname(own),{recursive:true});
  linkedSetup(home('win-link'),'WINDOWS-SETUP',' The folder is a link.');
  linkedParent(home('win-parent'),'WINDOWS-SETUP',' The folder is a link.');
  // A link further up, and a linked Cache folder or parent of it.
  const up=home('win-up'),movedLocal=path.join(up.dir,'elsewhere','Local');
  const far=setupFolder(path.join(movedLocal,'SulikoIDE'),'launch-suliko.ps1'),farWas=content(far);
  fs.rmSync(up.local,{recursive:true,force:true});
  fs.symlinkSync(movedLocal,up.local,'junction');
  notMoved(up,'WINDOWS-SETUP',' The folder is a link.');
  assert.deepEqual(content(far),farWas);
  for(const name of ['win-cache-link','win-cache-parent']){
   const c=home(name),real=path.join(c.dir,'elsewhere','suliko');
   const cache=name==='win-cache-link'?real:path.join(real,'Cache');
   put(path.join(cache,asset),'changed');
   put(path.join(cache,'.suliko-managed-'+asset+'.sha256'),records['WINDOWS-INSTALLER']+'\n');
   const link=name==='win-cache-link'?c.cache:c.sub;
   fs.rmSync(link,{recursive:true,force:true});fs.mkdirSync(path.dirname(link),{recursive:true});
   fs.symlinkSync(real,link,'junction');
   notMoved(c,'WINDOWS-INSTALLER',' The folder is a link.');
   assert.equal(fs.readFileSync(path.join(cache,asset),'utf8'),'changed');
  }
  if(session==='False'){
   notMoved(h,'WINDOWS-INSTALLER',noDesktop);notMoved(h,'WINDOWS-SETUP',noDesktop);
   assert.deepEqual(content(folder),was);
   assert.equal(fs.readFileSync(path.join(h.cache,asset),'utf8'),'changed');
   kept(h);
   if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    'D295 Windows: no desktop session on this runner, Recycle Bin move NOT RUN.\n');
   t.skip('no desktop session: the refusals are checked, the move to the Recycle Bin is NOT RUN');
   return;
  }
  // A sibling whose name only starts the same is outside.
  spot('InstallLocation',folder+'2\\bb');
  moved(h,'WINDOWS-SETUP',folder);
  setupFolder(h.sub,'launch-suliko.ps1');
  for(const key of keys)reg('delete',key,'/f');
  assert(reg('add',keys[0],'/v','InstallLocation','/d',target,'/f'));
  assert(reg('add',keys[1],'/v','UninstallString','/d','"'+uninstaller+'" /currentuser','/f'));
  refused(h,'installer-cache');
  moved(h,'WINDOWS-INSTALLER',path.join(h.cache,asset));
  refused(h,'plugin-setup');
  moved(h,'WINDOWS-SETUP',folder);
  uninstalled(h);
  assert(!fs.existsSync(path.join(target,'bb.exe')),'Suliko copy left');
  kept(h);
 }finally{for(const key of keys)reg('delete',key,'/f');}
});
