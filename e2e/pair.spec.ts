import { test, expect } from "@playwright/test";
for (const width of [320, 390, 1366]) {
  test(
    "Dual testnet replay, editor and redacted route file at " + width,
    async ({ page }) => {
      const hosts = new Set<string>();
      page.on("request", (r) => hosts.add(new URL(r.url()).hostname));
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await page.locator("#pair").click();
      await expect(page.locator("h1")).toHaveText(
        "Same threshold, different owners.",
      );
      await expect(page.locator(".matrix .mismatch")).toHaveCount(2);
      await expect(page.locator("details summary").first()).toContainText(
        "BSC",
      );
      await page.locator("#facts summary").last().click();
      await expect(page.locator("#facts")).toContainText(
        "eth_getBlockByNumber",
      );
      expect(
        await page.evaluate(() => document.body.scrollWidth),
      ).toBeLessThanOrEqual(width);
      const download = page.waitForEvent("download");
      await page.locator("#routeFile").click();
      const file = await download;
      let text = "";
      for await (const chunk of await file.createReadStream()) text += chunk;
      expect(text).not.toMatch(
        /owners|address|brief|calldata|0x[0-9a-f]{40}\b/i,
      );
      const report = JSON.parse(text);
      expect(report.chains.map((x: { chain: number }) => x.chain)).toEqual([
        97, 5611,
      ]);
      expect(report.echo).toBeNull();
      await page.locator("#edit").click();
      await expect(page.locator("#chain")).toHaveValue("both");
      await page.locator("#owners2").fill("invalid");
      await page.locator("button[type=submit]").click();
      await expect(page.locator("#invalid")).not.toBeEmpty();
      await page.locator("#mode").selectOption("existing");
      await expect(page.locator("#address2")).toBeVisible();
      await page.locator("#chain").selectOption("5611");
      await expect(page.locator("#loadDemo")).toBeHidden();
      await page.locator("#setup [data-close]").click();
      await page.locator("#reset").click();
      await expect(page.locator("h1")).toHaveText("One signature is enough.");
      expect([...hosts]).toEqual(["127.0.0.1"]);
    },
  );
}
test("A failed pair has no partial result or direct retry", async ({
  page,
}) => {
  const hosts: string[] = [];
  page.on("request", (r) => hosts.push(new URL(r.url()).hostname));
  await page.goto("/");
  await page.locator("#pair").click();
  await page.route("**/*.js", (r) => r.abort());
  await page.locator("#live").click();
  await expect(page.locator("h1")).toHaveText("No live verdict.");
  await expect(page.locator("#save")).toHaveCount(0);
  await expect(page.locator("#routeFile")).toHaveCount(0);
  await page.locator("#edit").click();
  await expect(page.locator("#chain")).toHaveValue("both");
  expect(hosts.every((h) => h === "127.0.0.1")).toBeTruthy();
});

test("Keep each testnet's own inputs when switching between single and paired forms", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#pair").click();
  await page.locator("#edit").click();
  await page.locator("#salt2").fill("94");
  await page.locator("#required2").fill("1");
  await page.locator("#chain").selectOption("5611");
  await expect(page.locator("#owners2")).toBeVisible();
  await expect(page.locator("#owners2")).toHaveValue(/5368$/);
  await expect(page.locator("#owners")).toBeDisabled();
  await page.locator("#chain").selectOption("97");
  await expect(page.locator("#owners")).toHaveValue(/A9eE$/);
  await expect(page.locator("#required")).toHaveValue("2");
  await expect(page.locator("#salt")).toHaveValue("73517");
  await page.locator("#mode").selectOption("existing");
  await page.locator("#loadDemo").click();
  await page.locator("#chain").selectOption("5611");
  await expect(page.locator("#address2")).toHaveValue("");
  await expect(page.locator("#address")).toBeDisabled();
  await page.locator("#mode").selectOption("plan");
  await expect(page.locator("#required2")).toHaveValue("1");
  await expect(page.locator("#salt2")).toHaveValue("94");
  await expect(page.locator("#owners2")).toHaveValue(/5368$/);
});

test("Stop an unfinished setup without allowing its late result to replace the restored example", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#pair").click();
  let resume!: () => void;
  const hold = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/*.js", async (r) => {
    await hold;
    await r.abort();
  });
  await page.locator("#live").click();
  await page.locator("#stopReview").click();
  await expect(page.locator("#status")).toContainText("Review stopped");
  await page.locator("#reset").click();
  resume();
  await expect(page.locator("h1")).toHaveText("One signature is enough.");
});

test("Use the same half-up rounding for benchmark medians as the film", async ({
  page,
}) => {
  await page.goto("/");
  const last = page.locator("#benchmark tr").last();
  await expect(last.locator("th").nth(1)).toHaveText("2.16 s");
  await expect(last.locator("th").last()).toHaveText("10.40 s");
});
