// D283 TEST-ONLY fixture precondition for the unchanged QA-01 spec: BB 0.52.0
// shows a first-run setup with no "Skip setup" action, so walk the real
// no-credentials flow once per disposable server before the 7x2 journeys.
import { chromium, expect } from "@playwright/test";

for (const port of process.argv.slice(2)) {
  if (!/^\d{4,5}$/.test(port)) throw new Error("D283 onboarding needs loopback ports");
  const browser = await chromium.launch({ headless: true, executablePath: process.env.D283_CHROMIUM || undefined });
  try {
    const page = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
    await page.goto("http://127.0.0.1:" + port + "/", { waitUntil: "domcontentloaded" });
    const setup = page.getByRole("navigation", { name: "Setup steps", exact: true });
    await expect(setup).toBeVisible({ timeout: 60000 });
    for (const [title, button] of [["Connect a coding agent", "Continue"], ["Add your projects", "Continue"],
      ["Make bb yours", "Continue"], ["Use bb away from this computer", "Start using bb"]]) {
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible({ timeout: 45000 });
      await page.getByRole("button", { name: button, exact: true }).click({ timeout: 60000 });
    }
    await expect(setup).toBeHidden({ timeout: 30000 });
    console.log("D283_ONBOARDING port=" + port + " completed");
  } finally {
    await browser.close();
  }
}
