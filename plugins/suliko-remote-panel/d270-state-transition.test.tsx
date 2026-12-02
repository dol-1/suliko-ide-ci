// @vitest-environment jsdom
// D270 read-only state transitions in one mounted mock panel; never a live port.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { RemotePanel } from "./app.js";
import { demoRemote, type RemoteReadOnlyMockPort, type TestDevice } from "./mock-remote.js";
afterEach(() => { cleanup(); vi.useRealTimers(); document.documentElement.lang="en"; });
const copies = [
 {lang:"en",loading:"Loading mock data…",offline:"Some devices are offline; status is informational only.",error:"Unable to load demo data.",empty:"No devices available in this snapshot.",noApprovals:"No pending approvals."},
 {lang:"ka-GE",loading:"იტვირთება სატესტო მონაცემები…",offline:"ზოგი მოწყობილობა გამორთულია; სტატუსი მხოლოდ საინფორმაციოა.",error:"სატესტო მონაცემები ვერ ჩაიტვირთა.",empty:"ამ ჩანაწერში მოწყობილობები არ არის.",noApprovals:"მოლოდინში თანხმობა არ არის."},
];
describe("D270 mock-only state transition", () => {
 for(const copy of copies) it("clears stale approval on error and recovers empty: "+copy.lang,async()=>{
   vi.useFakeTimers(); document.documentElement.lang=copy.lang;
   let resolveFirst!: (value: readonly TestDevice[])=>void;
   let requests=0;
   const pending=new Promise<readonly TestDevice[]>(resolve=>{resolveFirst=resolve;});
   const port: RemoteReadOnlyMockPort={...demoRemote,
     list_devices:async()=>{ requests++; if(requests===1)return pending; if(requests===2)throw Error("SYNTHETIC_D270_DIAGNOSTIC"); return []; },
     list_pending_approvals:async()=>requests===1?demoRemote.list_pending_approvals():[],
   };
   render(<RemotePanel readPort={port}/>);
   expect(screen.getByRole("status").textContent).toBe(copy.loading);
   expect(screen.queryByRole("link")).toBeNull();
   await act(async()=>{resolveFirst(await demoRemote.list_devices());});
   expect(screen.getByText(copy.offline)).toBeTruthy();
   expect(screen.getByRole("link").getAttribute("href")).toBe("https://remote.example.invalid/approvals/demo-approval-1");
   await act(async()=>{await vi.advanceTimersByTimeAsync(15_000);});
   expect(screen.getByRole("alert").textContent).toBe(copy.error);
   expect(screen.queryByRole("link")).toBeNull();
   expect(screen.queryByText(/Demo Laptop/)).toBeNull();
   expect(document.body.textContent).not.toContain("SYNTHETIC_D270_DIAGNOSTIC");
   await act(async()=>{await vi.advanceTimersByTimeAsync(29_999);});
   expect(requests).toBe(2);
   await act(async()=>{await vi.advanceTimersByTimeAsync(1);});
   expect(requests).toBe(3);
   expect(screen.getByText(copy.empty)).toBeTruthy();
   expect(screen.getByText(copy.noApprovals)).toBeTruthy();
   expect(screen.queryByRole("alert")).toBeNull();
   expect(screen.queryByRole("link")).toBeNull();
   expect(screen.queryByRole("button",{name:/approve|დამტკიც|execute|run command/i})).toBeNull();
 });
});
