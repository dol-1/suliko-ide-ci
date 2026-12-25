// D249: keyboard-only access inside our own installed plugin panels. BB's UI is never asserted:
// two temporary markers inside our <section> bound the Tab walk.
const CONTROLS='a[href],button:not(:disabled),input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled),summary,[tabindex]:not([tabindex="-1"])';
const transparent=/transparent|rgba\([^)]*,\s*0\)|\/\s*0\)/g;

// A focus indicator must be visible AND appear because of focus (differ from the resting style).
export function hasVisibleFocusStyle(rest,focused){
  const outline=s=>s.outlineStyle!=="none"&&Number.parseFloat(s.outlineWidth)>=1&&
    !new RegExp(transparent.source).test(s.outlineColor??"")
    ?[s.outlineStyle,s.outlineWidth,s.outlineColor].join(" "):"";
  // Drop fully transparent shadow layers (utility-CSS placeholders).
  const shadow=s=>(s.boxShadow&&s.boxShadow!=="none"?s.boxShadow.split(/,(?![^(]*\))/):[])
    .filter(layer=>!new RegExp(transparent.source).test(layer)).join(",").trim();
  return [outline,shadow].some(read=>read(focused)!==""&&read(focused)!==read(rest));
}

const readStyle=el=>{const s=getComputedStyle(el);return {outlineStyle:s.outlineStyle,
  outlineWidth:s.outlineWidth,outlineColor:s.outlineColor,boxShadow:s.boxShadow};};

// Every control in the panel is reached by Tab in DOM order, shows focus, and Shift+Tab walks back.
export async function verifyOwnPanelKeyboard(page,panel,{id}){
  const controls=panel.locator(CONTROLS).filter({visible:true});
  const count=await controls.count();
  if(count<1)throw Error("D249_NO_KEYBOARD_CONTROL:"+id);
  const rest=[];
  for(let i=0;i<count;i++)rest.push(await controls.nth(i).evaluate(readStyle));
  await panel.evaluate(section=>{
    for(const edge of ["start","end"]){
      const marker=document.createElement("span");
      marker.tabIndex=0;marker.dataset.d249=edge;marker.textContent=".";
      if(edge==="start")section.prepend(marker);else section.append(marker);
    }
  });
  const focused=locator=>locator.evaluate(el=>el===document.activeElement);
  try{
    await panel.locator('[data-d249="start"]').focus();
    for(let i=0;i<count;i++){
      await page.keyboard.press("Tab");
      const control=controls.nth(i+1); // nth(0) is the start marker while markers exist
      if(!await focused(control))throw Error("D249_TAB_ORDER:"+id+":"+i);
      if(!hasVisibleFocusStyle(rest[i],await control.evaluate(readStyle)))
        throw Error("D249_NO_VISIBLE_FOCUS:"+id+":"+i);
    }
    await page.keyboard.press("Tab");
    if(!await focused(panel.locator('[data-d249="end"]')))throw Error("D249_FOCUS_DOES_NOT_LEAVE:"+id);
    for(let i=count;i>0;i--){
      await page.keyboard.press("Shift+Tab");
      if(!await focused(controls.nth(i)))throw Error("D249_REVERSE_TAB:"+id+":"+(i-1));
    }
  }finally{
    await panel.evaluate(section=>section.querySelectorAll("[data-d249]").forEach(x=>x.remove()));
  }
  console.log("D249 own panel keyboard",id,"controls",count,"order, visible focus, no trap: PASS");
}

// Keyboard activation of our own read-only ping: a real localized RPC result, not the loading text.
export async function verifyHelloKeyboardPing(panel,key="Enter"){
  await panel.getByRole("button").first().press(key);
  await panel.getByRole("status").filter({hasText:/Connected at|დაკავშირებულია/})
    .waitFor({state:"visible",timeout:15000});
}

// The KA/EN switch by keyboard: the other language appears, then the first one comes back.
export async function verifyLanguageSwitch(page,lang,labels){
  const now=lang==="en"?"en":"ka",other=now==="en"?"ka":"en";
  const names={ka:"ქართული",en:"English"};
  for(const next of [other,now]){
    await page.getByRole("group",{name:"Language / ენა"}).getByRole("button",{name:names[next]}).press("Enter");
    await page.getByRole("region",{name:labels[next==="en"?"en":"ka"],exact:true}).waitFor({state:"visible",timeout:15000});
  }
  console.log("D249 own panel language switch by keyboard",lang,"PASS");
}

// D270: the installed Remote MOCK panel shows its default offline/unknown state and no write control.
export async function verifyRemoteMockState(panel,lang){
  const texts=lang==="en"?[
    "Some devices are offline; status is informational only.",
    "Outcome unknown. Poll status later; never replay a write automatically.",
    "Demo Laptop — online","Demo Test Host — offline"
  ]:[
    "ზოგი მოწყობილობა გამორთულია; სტატუსი მხოლოდ საინფორმაციოა.",
    "შედეგი უცნობია. გადაამოწმეთ სტატუსი მოგვიანებით; ჩაწერის ოპერაცია ავტომატურად არ გაიმეოროთ.",
    "Demo Laptop — ჩართულია","Demo Test Host — გამორთულია"
  ];
  for(const text of texts)await panel.getByText(text,{exact:true}).waitFor({state:"visible",timeout:15000});
  if(await panel.getByRole("alert").count())throw Error("D270_REMOTE_MOCK_ERROR_SHOWN");
  if(await panel.getByRole("link").count()!==1)throw Error("D270_REMOTE_MOCK_LINK_COUNT");
  if(await panel.getByRole("button",{name:/approve|დამტკიც|execute|run command/i}).count())
    throw Error("D270_REMOTE_MOCK_WRITE_CONTROL");
}
