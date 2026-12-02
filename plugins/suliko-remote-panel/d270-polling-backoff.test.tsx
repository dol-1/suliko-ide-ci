// @vitest-environment jsdom
// D270 exercises actual mounted read-only poller, not a live Remote client.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { RemotePanel } from "./app.js";
import { demoRemote, type RemoteReadOnlyMockPort } from "./mock-remote.js";
afterEach(()=>{cleanup();vi.useRealTimers();document.documentElement.lang="en";});
describe("D270 mounted bounded polling",()=>{
 it("backs off 30/60/120/120, resets to 15s after success and stops on unmount",async()=>{
  vi.useFakeTimers(); document.documentElement.lang="en";
  let calls=0;
  const port:RemoteReadOnlyMockPort={...demoRemote,list_devices:async()=>{
   calls++;
   if(calls<=4)throw Error("SYNTHETIC_D270");
   return [];
  },list_pending_approvals:async()=>[]};
  const view=render(<RemotePanel readPort={port}/>);
  await act(async()=>{await Promise.resolve();await Promise.resolve();});
  expect(calls).toBe(1);
  expect(screen.getByRole("alert")).toBeTruthy();
  for(const delay of [30_000,60_000,120_000,120_000]){
   const prior=calls;
   await act(async()=>{await vi.advanceTimersByTimeAsync(delay-1);});
   expect(calls).toBe(prior);
   await act(async()=>{await vi.advanceTimersByTimeAsync(1);});
   expect(calls).toBe(prior+1);
  }
  expect(calls).toBe(5);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("No devices available in this snapshot.")).toBeTruthy();
  await act(async()=>{await vi.advanceTimersByTimeAsync(14_999);});
  expect(calls).toBe(5);
  await act(async()=>{await vi.advanceTimersByTimeAsync(1);});
  expect(calls).toBe(6);
  view.unmount();
  await act(async()=>{await vi.advanceTimersByTimeAsync(240_000);});
  expect(calls).toBe(6);
 });
});
