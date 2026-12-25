// @vitest-environment jsdom
import { fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { EN, KA, LANGUAGE_STORAGE_KEY, preferredLocale, localeFromLanguage } from "./i18n.js";

describe("D-061 Hello KA/EN localization", () => {
  it("has equivalent typed nonempty keys and safe fallback", () => {
    expect(Object.keys(KA).sort()).toEqual(Object.keys(EN).sort());
    expect(Object.values(KA).every((text) => text.trim().length > 0)).toBe(true);
    expect(localeFromLanguage("ka-GE")).toBe("ka");
    expect(localeFromLanguage("en-US")).toBe("en");
    expect(localeFromLanguage("unsupported")).toBe("en");
  });
  it("shows Georgian accessible labels with typed RPC only", async () => {
    const old = document.documentElement.lang;
    document.documentElement.lang = "ka-GE";
    const app = await loadPluginApp(() => import("./app.js"));
    const slot = renderSlot(app.navPanels[0]!, { subPath: "" }, {
      context: { projectId: "proj_demo", threadId: null },
      rpc: {
        compatibility: () => ({ supported: true, currentVersion: "0.49.0", allowedRange: "0.49.0 || 0.52.0" }),
        ping: () => ({ ok: true, ts: "2026-11-12T12:00:00Z", secretConfigured: true }),
      },
    });
    try {
      expect(slot.getByLabelText("სულიკო ჰელოს პანელი")).toBeTruthy();
      fireEvent.click(await slot.findByRole("button", { name: "სერვერის შემოწმება" }));
      await slot.findByText(/დაკავშირებულია: 2026-11-12/);
      expect(slot.getByText(/სატესტო საიდუმლოს კონფიგურაცია: დიახ/)).toBeTruthy();
      expect(slot.inspection.rpcCalls.map((call) => call.method)).toEqual(["compatibility", "ping"]);
    } finally {
      slot.lifecycle.unmount();
      document.documentElement.lang = old;
    }
  });
  it("shows the untested-BB warning in Georgian with both versions", async () => {
    const old = document.documentElement.lang;
    document.documentElement.lang = "ka";
    const app = await loadPluginApp(() => import("./app.js"));
    const slot = renderSlot(app.navPanels[0]!, { subPath: "" }, {
      context: { projectId: "proj_demo", threadId: null },
      rpc: {
        compatibility: () => ({ supported: false, currentVersion: "0.52.0-rc.1", allowedRange: "0.49.0 || 0.52.0" }),
      },
    });
    try {
      expect((await slot.findByRole("alert")).textContent).toBe(
        "გაფრთხილება: სულიკო ჰელო გამორთულია. გაშვებული BB: 0.52.0-rc.1 (შეუმოწმებელი). " +
        "შემოწმებული ვერსიები: 0.49.0, 0.52.0. თავად BB-ს სულიკო არ ბლოკავს. " +
        "შემდეგი ნაბიჯი: ნახეთ გვერდი „პრობლემების მოგვარება“ Suliko-ს დოკუმენტაციაში.");
    } finally {
      slot.lifecycle.unmount();
      document.documentElement.lang = old;
    }
  });
});

describe("Georgian follows the browser or OS, and the viewer can switch", () => {
  const open = async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    return renderSlot(app.navPanels[0]!, { subPath: "" }, { context: { projectId: "proj_demo", threadId: null }, rpc: { compatibility: () => ({ supported: true, currentVersion: "0.49.0", allowedRange: "0.49.0 || 0.52.0" }) } });
  };
  // As in BB: the page always says "en"; only the browser knows the viewer's language.
  const inBrowser = async (languages: string[], run: () => Promise<void>) => {
    const spy = vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);
    document.documentElement.lang = "en";
    window.localStorage.clear();
    try { await run(); } finally { spy.mockRestore(); window.localStorage.clear(); document.documentElement.lang = ""; }
  };
  it("decides: own choice first, then the first supported language in the list, else English", () => {
    expect(preferredLocale(null, ["en", "en-US", "ka-GE"])).toBe("en");
    expect(preferredLocale(null, ["ka-GE", "en-US"])).toBe("ka");
    expect(preferredLocale(null, ["fr", "ka-GE", "en"])).toBe("ka");
    expect(preferredLocale(null, ["fr", "en", "ka"])).toBe("en");
    expect(preferredLocale(null, ["en", "en-US", "kaa"])).toBe("en");
    expect(preferredLocale(null, [])).toBe("en");
    expect(preferredLocale("en", ["ka"])).toBe("en");
    expect(preferredLocale("ka", ["en"])).toBe("ka");
    expect(preferredLocale("<script>", ["en"])).toBe("en");
  });
  it("shows Georgian for a Georgian browser although the page says English", () => inBrowser(["ka-GE", "en-US"], async () => {
    const slot = await open();
    try {
      expect(slot.getByRole("region", { name: "სულიკო ჰელოს პანელი" }).getAttribute("lang")).toBe("ka");
      expect(slot.getByRole("button", { name: "ქართული" }).getAttribute("aria-pressed")).toBe("true");
    } finally { slot.lifecycle.unmount(); }
  }));
  it("shows English when the browser lists English before Georgian", () => inBrowser(["en-US", "ka-GE"], async () => {
    const slot = await open();
    try {
      expect(slot.getByRole("button", { name: "English" }).getAttribute("aria-pressed")).toBe("true");
    } finally { slot.lifecycle.unmount(); }
  }));
  it("keeps a space between the two language names, outside the buttons", () => inBrowser(["en-US"], async () => {
    const slot = await open();
    try {
      expect(slot.getByRole("group", { name: "Language / ენა" }).textContent?.trim()).toBe("ქართული ✓ English");
      expect(slot.getByRole("button", { name: "ქართული" }).textContent).toBe("ქართული");
    } finally { slot.lifecycle.unmount(); }
  }));
  it("switches with named buttons and keeps the choice for the next visit", () => inBrowser(["en-US"], async () => {
    let slot = await open();
    try {
      expect(slot.getByRole("group", { name: "Language / ენა" })).toBeTruthy();
      const georgian = slot.getByRole("button", { name: "ქართული" });
      expect(georgian.getAttribute("lang")).toBe("ka");
      expect(georgian.getAttribute("aria-pressed")).toBe("false");
      // A native button: Tab reaches it, Enter and Space click it.
      expect(georgian.tagName).toBe("BUTTON");
      expect(georgian.getAttribute("tabindex")).toBeNull();
      georgian.focus();
      fireEvent.click(georgian);
      expect(slot.getByRole("region", { name: "სულიკო ჰელოს პანელი" })).toBeTruthy();
      expect(document.activeElement).toBe(georgian);
      expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("ka");
      slot.lifecycle.unmount();
      slot = await open();
      expect(slot.getByRole("region", { name: "სულიკო ჰელოს პანელი" })).toBeTruthy();
      fireEvent.click(slot.getByRole("button", { name: "English" }));
      expect(slot.getByRole("region", { name: "Suliko Hello panel" })).toBeTruthy();
      expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
    } finally { slot.lifecycle.unmount(); }
  }));
  it("still works when storage is blocked", () => inBrowser(["en-US"], async () => {
    const blocked = () => { throw new Error("SYNTHETIC_STORAGE_BLOCKED"); };
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    const slot = await open();
    try {
      fireEvent.click(slot.getByRole("button", { name: "ქართული" }));
      expect(slot.getByRole("region", { name: "სულიკო ჰელოს პანელი" })).toBeTruthy();
    } finally { slot.lifecycle.unmount(); get.mockRestore(); set.mockRestore(); }
  }));
});
