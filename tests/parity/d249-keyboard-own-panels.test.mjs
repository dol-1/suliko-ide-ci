import test from 'node:test';
import assert from 'node:assert/strict';
import {hasVisibleFocusStyle} from './d249-keyboard-own-panels.mjs';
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
