// D135: strict official signed macOS arm64 installed bb.app Hello panel.
// CI-only synthetic user, unmodified BB 0.49.0. No owner host, credentials,
// Remote, third-party provider, release, admin, or changes to existing source code-signature checks.
import { _electron, expect } from "@playwright/test";
import { basename, resolve, isAbsolute, sep } from "node:path";
import { createServer } from "node:net";
const env=process.env;
const bin=env.D135_OFFICIAL_EXE, tmp=env.RUNNER_TEMP, data=env.BB_DATA_DIR;
if(env.CI!=="true" || env.GITHUB_ACTIONS!=="true" || env.RUNNER_OS!=="macOS" ||
   env.BB_TELEMETRY!=="false" || !tmp || !bin || !isAbsolute(bin) || !data ||
   !resolve(bin).startsWith(resolve(tmp)+sep) ||
   !resolve(data).startsWith(resolve(tmp)+sep) ||
   basename(bin)!=="bb" ||
   !resolve(bin).includes("/Applications/bb.app/Contents/MacOS/") ||
   env.D135_BB_WEB_URL!=="http://127.0.0.1:38914/") {
 throw Error("D135 refuses non-disposable official macOS signed app GUI test");
}
// D292: TEST-ONLY updater isolation, same non-forwarding loopback proxy as the
// Windows D129/D174 harness. Stock BB downloads its successor in the background
// and replaces bb.app after quit, which races the uninstall under test.
// Real users are NOT isolated: their BB still updates itself.
const proxy=createServer(socket=>socket.destroy());
await new Promise((ok,no)=>{proxy.once("error",no);proxy.listen(0,"127.0.0.1",ok);});
let app=null;
try{
app=await _electron.launch({executablePath:resolve(bin),args:["--proxy-server=http://127.0.0.1:"+proxy.address().port],timeout:60000,env:{
 ...env,
 BB_DATA_DIR:data,
 BB_SERVER_BIND_HOST:"127.0.0.1",
 BB_SERVER_PORT:"38914",
 BB_HOST_DAEMON_PORT:"38915",
 BB_DESKTOP_APP_URL:"http://127.0.0.1:38914",
 BB_DESKTOP_ATTACH_WITHOUT_PROMPT:"1",
 BB_TELEMETRY:"false"
}});
 const page=await app.firstWindow();
 const projects=page.getByRole("button",{name:/projects?/i}).first();
 await projects.waitFor({state:"visible",timeout:60000});
 const skip=page.getByRole("button",{name:/skip setup/i}).first();
 if(await skip.isVisible().catch(()=>false))await skip.click();
 if(await projects.isEnabled().catch(()=>false)){
  await projects.click();
  const synthetic=page.getByText(/d135-macos-synthetic/i).first();
  await synthetic.waitFor({state:"visible",timeout:15000});
  await synthetic.click();
 }
 const hello=page.getByRole("link",{name:/suliko hello/i})
   .or(page.getByRole("button",{name:/suliko hello/i})).first();
 await expect(hello).toBeVisible({timeout:45000});
 // BB draws the entry it remembers before the plugin's frontend is loaded. Until then the entry is
 // aria-busy and BB drops a click on it.
 await expect(hello).not.toHaveAttribute("aria-busy","true",{timeout:45000});
 await hello.click();
 await expect(page.getByLabel("Suliko Hello panel")).toBeVisible({timeout:20000});
 console.log("D135_OFFICIAL_INSTALLED_MACOS_HELLO_PANEL=PASS");
 await page.waitForTimeout(15000);
 if(app.process().exitCode!==null||page.isClosed())
   throw Error("D135 installed official signed macOS app exited prematurely");
 await expect(page.getByLabel("Suliko Hello panel")).toBeVisible();
 console.log("D135_OFFICIAL_INSTALLED_MACOS_GUI_15S=PASS");
} finally {
 try{if(app)await app.close();}
 finally{await new Promise((ok,no)=>proxy.close(err=>err?no(err):ok()));}
}
