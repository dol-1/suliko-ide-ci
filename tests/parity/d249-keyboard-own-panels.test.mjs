import test from 'node:test';
import assert from 'node:assert/strict';
import {hasVisibleFocusStyle,verifyRemoteMockState} from './d249-keyboard-own-panels.mjs';
const none={outlineStyle:'none',outlineWidth:'0px',outlineColor:'rgb(0, 0, 0)',boxShadow:'none'};
const ring={...none,outlineStyle:'auto',outlineWidth:'1px',outlineColor:'rgb(0, 95, 204)'};
test('D249 accepts an outline or shadow that appears on focus',()=>{
  assert.equal(hasVisibleFocusStyle(none,ring),true);
  assert.equal(hasVisibleFocusStyle(none,{...none,boxShadow:'rgb(0, 0, 0) 0px 0px 0px 2px'}),true);
});
test('D249 rejects missing, transparent or unchanged focus styles',()=>{
  assert.equal(hasVisibleFocusStyle(none,none),false);
  assert.equal(hasVisibleFocusStyle(none,{...ring,outlineColor:'rgba(0, 0, 0, 0)'}),false);
  assert.equal(hasVisibleFocusStyle(none,{...none,boxShadow:'rgba(0, 0, 0, 0) 0px 0px 0px 2px'}),false);
  const shadow={...none,boxShadow:'rgb(0, 0, 0) 0px 1px 2px 0px'};
  assert.equal(hasVisibleFocusStyle(shadow,shadow),false);
});
function fakePanel({missing,alerts=0,links=1,buttons=0}={}){
  const counts={alert:alerts,link:links,button:buttons};
  return {
    getByText:text=>({waitFor:async()=>{if(text===missing)throw Error("not visible");}}),
    getByRole:role=>({count:async()=>counts[role]})
  };
}
test('D270 accepts only the read-only offline/unknown mock state',async()=>{
  await verifyRemoteMockState(fakePanel(),'en');
  await assert.rejects(verifyRemoteMockState(fakePanel({missing:'Demo Test Host — offline'}),'en'),/not visible/);
  await assert.rejects(verifyRemoteMockState(fakePanel({alerts:1}),'en'),/ERROR_SHOWN/);
  await assert.rejects(verifyRemoteMockState(fakePanel({links:2}),'ka-GE'),/LINK_COUNT/);
  await assert.rejects(verifyRemoteMockState(fakePanel({buttons:1}),'ka-GE'),/WRITE_CONTROL/);
});
