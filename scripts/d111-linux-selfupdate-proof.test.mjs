// D111: the proof must not pass, and must say why, when BB offered or installed no update.
import test from "node:test";
import assert from "node:assert/strict";
import {newer,newText,offersUpdate,parseFeed,updaterState} from "./d111-linux-selfupdate-proof.mjs";
const sha="A".repeat(86)+"==";
const feed=v=>"version: "+v+"\nfiles:\n  - url: bb-"+v+"-x86_64.AppImage\n    sha512: "+sha+"\n    size: 1\npath: bb-"+v+"-x86_64.AppImage\nsha512: "+sha+"\nreleaseDate: '2026-12-10T19:42:06.478Z'\n";
test("D111 proof: versions are compared as numbers",()=>{
 for(const [a,b,want] of [["0.52.0","0.49.0",true],["0.100.0","0.49.0",true],["1.0.0","0.49.0",true],["0.49.1","0.49.0",true],
  ["0.49.0","0.49.0",false],["0.48.9","0.49.0",false],["0.5.0","0.49.0",false]])assert.equal(newer(a,b),want,a);
});
test("D111 proof: a feed without a newer or readable release is not measured",()=>{
 assert.deepEqual(parseFeed(feed("0.52.0")),{version:"0.52.0",sha512:sha});
 for(const v of ["0.49.0","0.48.0"])assert.throws(()=>parseFeed(feed(v)),{category:"not-measured-no-newer-release"});
 for(const bad of ["","<html>",feed("latest"),feed("0.52.0").replace(/^sha512.*$/m,""),feed("0.52.0")+"version: 0.53.0\n"])
  assert.throws(()=>parseFeed(bad),{category:"not-measured-feed-unreadable"});
});
test("D111 proof: only a readable feed without a newer release may skip the proof",()=>{
 assert.equal(offersUpdate(feed("0.52.0")),true);
 for(const v of ["0.49.0","0.48.0"])assert.equal(offersUpdate(feed(v)),false);
 for(const bad of ["","<html>",feed("latest")])assert.throws(()=>offersUpdate(bad),{category:"not-measured-feed-unreadable"});
});
test("D111 proof: the log of an earlier start does not count for a later one",()=>{
 const old="Desktop auto-update downloaded: 0.52.0; it\n",at=text=>updaterState(newText(new Map([["a.log",old]]),new Map(text)),"0.52.0");
 assert.equal(at([["a.log",old]]),null);
 assert.equal(at([["a.log",old+"start\n"],["b.log","x"]]),null);
 assert.equal(at([["a.log",old+old]]),"downloaded");
 assert.equal(at([["a.log",old],["b.log",old]]),"downloaded");
 assert.equal(at([["a.log","rotated "+old]]),"downloaded");
});
test("D111 proof: only BB's own report of exactly the published version counts as downloaded",()=>{
 assert.equal(updaterState("Desktop auto-update available: 0.52.0; downloading in background.","0.52.0"),null);
 assert.equal(updaterState("Desktop auto-update downloaded: 0.52.0; it will install on restart or quit.","0.52.0"),"downloaded");
 for(const [log,want] of [["Desktop auto-update downloaded: 0.53.0; it","not-measured-other-version-downloaded"],
  ["Desktop auto-update not available: 0.49.0.","not-measured-no-newer-release"],
  ["Desktop auto-update check failed; update","not-measured-download-failed"],["Desktop auto-update download failed; x","not-measured-download-failed"]])
  assert.equal(updaterState(log,"0.52.0"),want);
});
