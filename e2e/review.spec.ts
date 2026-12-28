import { test, expect } from "@playwright/test";
import { network } from "../src/safe";

for (const width of [320, 390, 1366])
  test("Saved review stays local and fits " + width, async ({ page }) => {
    const origins: string[] = [];
    page.on("request", (r) => origins.push(new URL(r.url()).hostname));
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.locator("h1")).toHaveText("One signature is enough.");
    await expect(page.locator(".ribbon")).toContainText("Recorded rehearsal");
    await expect(page.locator(".tag")).toHaveCount(3);
    await page.locator("#testguard").click();
    await expect(page.locator("#guard")).toContainText("blocked by the app");
    await page.locator("#facts summary").click();
    await expect(page.locator("#facts")).toContainText(
      "0xB7AE5059E23C384B9Eb14e6438D4C4416c19d474",
    );
    await page.locator("#edit").click();
    await page.locator("#mode").selectOption("existing");
    await page.locator("#loadDemo").click();
    await expect(page.locator("#expected")).toHaveValue("1");
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(
      await page
        .locator("#setup")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    ).toBeTruthy();
    expect(origins.every((o) => o === "127.0.0.1")).toBeTruthy();
  });
test("Refuse duplicate owners before any outbound call", async ({ page }) => {
  await page.goto("/");
  await page.locator("#edit").click();
  const addr = (await page.locator("#owners").inputValue()).split("\n")[0];
  await page.locator("#owners").fill(addr + "\n" + addr);
  await page.locator("button[type=submit]").click();
  await expect(page.locator("#invalid")).toContainText("only once");
  await expect(page.locator("#setup")).toBeVisible();
});
test("Export excludes expected policy and includes all saved frames", async ({
  page,
}) => {
  await page.goto("/");
  const event = page.waitForEvent("download");
  await page.locator("#save").click();
  const dl = await event;
  const stream = await dl.createReadStream();
  let raw = "";
  for await (const part of stream) raw += part;
  const file = JSON.parse(raw);
  expect(Object.keys(file).sort()).toEqual([
    "chain",
    "frames",
    "query",
    "snapshot",
    "source",
  ]);
  expect(file.frames).toHaveLength(3);
  expect(file.source).toBe("recorded example");
  expect(file.snapshot.required).toBe(1);
});
test("Real browser policy rejects a direct RPC request despite native fetch", async ({
  page,
}) => {
  await page.addInitScript("window.orig = window.fetch.bind(window)");
  await page.goto("/");
  const blocked = await page.evaluate(async (rpc) => {
    const seen = new Promise<boolean>((resolve) => {
      document.addEventListener(
        "securitypolicyviolation",
        (e) =>
          resolve(
            e.effectiveDirective === "connect-src" &&
              e.disposition === "enforce" &&
              e.blockedURI.startsWith(new URL(rpc).origin),
          ),
        { once: true },
      );
    });
    try {
      await (window as unknown as { orig: typeof fetch }).orig(rpc, {
        method: "HEAD",
        credentials: "omit",
      });
      return false;
    } catch {
      return seen;
    }
  }, network);
  expect(blocked).toBe(true);
});
test("Missing lazy SDK clears old verdict, no fallback, example recoverable", async ({
  page,
}) => {
  const hosts: string[] = [];
  page.on("request", (r) => hosts.push(new URL(r.url()).hostname));
  await page.goto("/");
  await expect(page.locator("#save")).toBeVisible();
  await page.route("**/*.js", (route) => route.abort());
  await page.locator("#live").click();
  await expect(page.locator("h1")).toHaveText("No live verdict.");
  await expect(page.locator("#save")).toHaveCount(0);
  await expect(page.locator("#status")).toContainText("No direct fallback");
  expect(hosts.every((h) => h === "127.0.0.1")).toBeTruthy();
  await page.locator("#reset").click();
  await expect(page.locator("h1")).toHaveText("One signature is enough.");
});
