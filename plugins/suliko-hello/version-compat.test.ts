import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ALLOWED_BB_VERSION_RANGE, isCompatibleBbVersion, publicBbVersion, TESTED_BB_VERSIONS } from "./version-compat.js";

describe("BB runtime compatibility range", () => {
  it("accepts only the tested releases", () => {
    expect(TESTED_BB_VERSIONS).toEqual(["0.49.0", "0.52.0"]);
    for (const value of ["0.49.0", "0.49.0+verified", "0.52.0", "0.52.0+verified"]) {
      expect(isCompatibleBbVersion(value)).toBe(true);
    }
    for (const value of [
      "0.49.0-rc.1", "0.49.1", "0.50.0", "0.51.0", "0.48.9", "0.52.0-rc.1", "0.52.1", "0.53.0", "0.52.0+", "0.52.0+a b",
      "0.49.0 || 0.52.0", " 0.52.0", "", null, undefined,
    ]) {
      expect(isCompatibleBbVersion(value)).toBe(false);
    }
  });
  it("declares the same versions to BB", () => {
    const manifest = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { engines: { bb: string } };
    expect(manifest.engines.bb).toBe(ALLOWED_BB_VERSION_RANGE);
    expect(ALLOWED_BB_VERSION_RANGE).toBe("0.49.0 || 0.52.0");
  });
  it("never sends unbounded or untrusted BB version strings into status labels", () => {
    expect(publicBbVersion("0.49.0")).toBe("0.49.0");
    expect(publicBbVersion("0.49.0+official.build.3")).toBe("0.49.0");
    expect(publicBbVersion("0.49.1")).toBe("0.49.1");
    expect(publicBbVersion("0.52.0-rc.1")).toBe("0.52.0-rc.1");
    expect(publicBbVersion("0.53.0-beta.12+build.7")).toBe("0.53.0-beta.12");
    for (const value of [
      "0.52.0-rc.12345", "0.52.0-rc.1.sk", "0.52.0-sk.1",
      "0.49.0-sk-SYNTHETIC_TOKEN_1234567890", "0.49.0+sk-SYNTHETIC_TOKEN_1234567890",
      "0.49.0\\nSensitive: fake", " 0.49.0 ", "2.0.0|Injected", "0.49.0+" + "a".repeat(70),
      "1.2.3-rc1", "01.2.3", null, undefined, {},
    ]) {
      expect(publicBbVersion(value)).toBeNull();
    }
  });
});
