// D298: the verdicts of the launcher telemetry proof. No BB code runs here.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {judge,launchEnv,openSink,withoutTelemetryLine} from "./d298-launcher-telemetry-proof.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url)),win=process.platform==="win32";
const off={control:false,ready:true,channel:true,vendorRequests:0,idFile:false};

test("D298 proof: a launcher run passes only when both signals are absent and the sink was used",()=>{
 assert.equal(judge(off),null);
 for(const bad of [{vendorRequests:1},{idFile:true},{vendorRequests:1,ready:false,channel:false}])
  assert.equal(judge({...off,...bad}),"d298-telemetry-on-through-launcher");
 assert.match(judge({...off,ready:false}),/not-proven$/);
 assert.match(judge({...off,channel:false}),/not-proven$/);
});
test("D298 proof: an undetected control is a failure, not a pass",()=>{
 const on={control:true,ready:true,channel:true,vendorRequests:1,idFile:true};
 assert.equal(judge(on),null);
 for(const bad of [{vendorRequests:0},{idFile:false},{ready:false},{channel:false}])
  assert.match(judge({...on,...bad}),/not-proven$/);
});
test("D298 proof: the sink names the destination, refuses the tunnel and connects nowhere",async()=>{
 const sink=await openSink();
 try{
  const ask=text=>new Promise((ok,no)=>{
   let got="";const s=net.connect(Number(new URL(sink.url).port),"127.0.0.1",()=>s.write(text));
   s.on("data",d=>{got+=d}).on("close",()=>ok(got)).on("error",no);
  });
  assert.match(await ask("CONNECT us.i.posthog.com:443 HTTP/1.1\r\n\r\n"),/^HTTP\/1\.1 403 /);
  await ask("GET http://Example.test/x HTTP/1.1\r\n\r\n");
  await ask("garbage\r\n");
  assert.deepEqual(sink.hosts,["us.i.posthog.com","example.test","unparsed"]);
 }finally{await sink.close()}
});
test("D298 proof: BB inherits no telemetry choice, only the sink and an invalid key",()=>{
 const e=launchEnv({PATH:"p",BB_TELEMETRY:"false",bb_telemetry:"0",BB_DATA_DIR:"d",https_proxy:"http://real",NO_PROXY:"*",
  BB_DESKTOP_APP_URL:"u",NODE_OPTIONS:"-r x",BB_SERVER_PORT:"1"},"http://127.0.0.1:9");
 assert.deepEqual(e,{PATH:"p",BB_SERVER_PORT:"1",HTTPS_PROXY:"http://127.0.0.1:9",HTTP_PROXY:"http://127.0.0.1:9",
  NO_PROXY:"127.0.0.1,localhost,::1",BB_POSTHOG_API_KEY:"invalid"});
});
test("D298 proof: the control is the real launcher minus exactly its telemetry line",()=>{
 const src=fs.readFileSync(path.join(dir,"d165-user-provision.mjs"),"utf8");
 const from=src.indexOf("function launcherText("),to=src.indexOf("function userSetTelemetry(");
 assert.ok(from>=0&&to>from);
 const make=new Function("win","gui","data",src.slice(from,to)+"return launcherText;")(win,"/g","/d");
 assert.equal(withoutTelemetryLine(make()),make(true));
 assert.throws(()=>withoutTelemetryLine(make(true)),/telemetry-line-missing/);
});
