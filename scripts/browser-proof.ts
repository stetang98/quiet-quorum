import { chromium } from "@playwright/test";
import { writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { reconstruct, routeSummary, type Review } from "../src/review";
import { network, opNetwork, example } from "../src/safe";

const base = process.argv.includes("--public")
  ? "https://stetang98.github.io/quiet-quorum/"
  : "http://127.0.0.1:47886/";
const dir = process.argv.includes("--public") ? ".tmp/public" : ".tmp/local";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 820 },
    deviceScaleFactor: 1.5,
  });
  const targets = new Set<string>(),
    hosts = new Set<string>();
  const clips = async (name: string) => {
    await page.screenshot({ path: dir + "/" + name + ".png" });
  };
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol === "https:" && url.origin !== new URL(base).origin)
      targets.add(url.origin);
  });
  page.on("websocket", (ws) => hosts.add(new URL(ws.url()).protocol));
  page.on("console", (msg) => {
    if (/Websocket to "wss:/.test(msg.text())) hosts.add("wss:");
  });
  // Save the original browser function before the separate in-app guard installs.
  // A bodyless probe exercises the browser policy itself. No wallet data is used.
  await page.addInitScript(
    "window.originalFetchForTest = window.fetch.bind(window)",
  );
  const checkPolicy = (target: string) =>
    page.evaluate(async (rpc: string) => {
      const native = (
        window as unknown as { originalFetchForTest: typeof fetch }
      ).originalFetchForTest;
      const violation = new Promise<boolean>((resolve) => {
        const limit = setTimeout(() => resolve(false), 2000);
        window.addEventListener("securitypolicyviolation", (e) => {
          if (
            e.effectiveDirective === "connect-src" &&
            e.disposition === "enforce" &&
            e.blockedURI.startsWith(new URL(rpc).origin)
          ) {
            clearTimeout(limit);
            resolve(true);
          }
        });
      });
      try {
        await native(rpc, {
          method: "HEAD",
          credentials: "omit",
          redirect: "error",
        });
        return false;
      } catch {
        return violation;
      }
    }, target);
  await page.goto(base, { waitUntil: "load", timeout: 75000 });
  await page.getByText("One signature is enough.").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await clips("a-home");
  const guard = await page.locator("#guard").innerText();
  assert.match(guard, /blocked by the app/);
  const csp = (await checkPolicy(network)) && (await checkPolicy(opNetwork));
  assert.equal(csp, true);
  targets.clear();
  const download = async (id: string) => {
    const download = page.waitForEvent("download");
    await page.locator("#" + id).click();
    const stream = await (await download).createReadStream();
    let raw = "";
    for await (const part of stream) raw += part;
    return JSON.parse(raw);
  };
  const wait = async () => {
    await page
      .locator(".ribbon, .waiting .pill")
      .first()
      .waitFor({ timeout: 350000 });
    return await page.locator("h1").innerText();
  };
  const results = [];
  await page.locator("#pair").click();
  assert.equal(await wait(), "Same threshold, different owners.");
  await clips("pair-saved");
  await page.locator("#reset").click();
  let recovered = false;

  for (const mode of ["plan", "existing"]) {
    await page.locator("#edit").click();
    if (mode === "plan") {
      await page.locator("#required").fill("2");
      await clips("b-plan");
    } else {
      await page.locator("#mode").selectOption("existing");
      await page.locator("#loadDemo").click();
      await page.locator("#address").fill(example[0]);
      await page.locator('#settings [type="submit"]').click();
      assert.equal(await wait(), "No live verdict.");
      assert.match(
        await page.locator("#status").innerText(),
        /Signer policy failed/,
      );
      assert.equal(await page.locator("#save").count(), 0);
      await page.locator("#edit").click();
      await page.locator("#loadDemo").click();
      await clips("e-existing");
    }
    const start = Date.now();
    await page.locator('#settings [type="submit"]').click();
    await page.waitForTimeout(700);
    await clips(mode === "plan" ? "c-live" : "f-live");
    await page
      .locator(".ribbon, .waiting .pill")
      .first()
      .waitFor({ timeout: 275000 });
    const elapsedMs = Date.now() - start;
    const verdict = await page.locator("h1").innerText();
    if ((await page.locator(".ribbon").count()) === 0)
      throw Error(verdict + " " + (await page.locator("#status").innerText()));
    const ribbon = await page.locator(".ribbon").innerText();
    assert.ok(ribbon.includes("via Nym"));
    if (mode === "plan") assert.equal(verdict, "The owner policy matches.");
    await clips(mode === "plan" ? "d-match" : "g-observed");
    await page.locator("#facts summary").click();
    const block = (
      await page.locator(".ribbon span").last().innerText()
    ).replace(/[^0-9]/g, "");
    const calls = await page.locator("dd").allInnerTexts();
    if (mode === "existing") {
      assert.equal(verdict, "Owner match. Check modules.");
      recovered = true;
    }
    const result = await download("save");
    const record = {
      route: routeSummary(await reconstruct(result.records[0])),
      mode,
      elapsedMs,
      block,
      verdict,
      reads: calls.filter((x) => x.includes("eth_call")),
    };
    results.push(record);
    console.log(record);
    await page.locator("#facts").scrollIntoViewIfNeeded();
    await clips(mode === "plan" ? "d-detail" : "g-detail");
  }
  await page.locator("#pair").click();
  await page.getByText("Same threshold, different owners.").waitFor();
  const started = Date.now();
  await page.locator("#live").click();
  const title = await wait();
  if (title !== "Same threshold, different owners.")
    throw Error(await page.locator("#status").innerText());
  assert.match(await page.locator(".ribbon").innerText(), /via Nym/);
  await clips("pair-live");
  const pair = await download("save");
  const records = await Promise.all(
    (pair.records as Review[]).map(reconstruct),
  );
  assert.deepEqual(
    records.map((r) => r.chain),
    [97, 5611],
  );
  results.push({
    mode: "pair",
    elapsedMs: Date.now() - started,
    verdict: title,
    routes: records.map(routeSummary),
  });
  await page.locator("#facts").scrollIntoViewIfNeeded();
  await clips("pair-owners");
  await page.evaluate(() => document.querySelector("#route")!.scrollIntoView());
  await clips("h-route");
  assert.ok([...targets].every((s) => s === "https://validator.nymtech.net"));
  const normal = [...targets];
  await page.locator("#echo").click();
  await page.waitForFunction(
    () => !(document.querySelector("#echo") as HTMLButtonElement).disabled,
    null,
    { timeout: 120000 },
  );
  await page.evaluate(() => document.querySelector("#route")!.scrollIntoView());
  await clips("echo");
  const summary = await download("routeFile");
  const text = JSON.stringify(summary);
  assert.doesNotMatch(
    text,
    /\b\d{1,3}(?:\.\d{1,3}){3}\b|0x[0-9a-f]{40}\b|owners|calldata|brief/i,
  );
  assert.deepEqual(summary.chains, records.map(routeSummary));
  assert.ok(
    [...targets].every((s) =>
      ["https://validator.nymtech.net", "https://api.ipify.org"].includes(s),
    ),
  );
  const report = {
    echo: summary.echo,
    afterOptionalEcho: [...targets],
    cspHosts: [network, opNetwork],
    correctedAddressAfterFailedRead: recovered,
    time: new Date().toISOString(),
    page: base,
    chromium: browser.version(),
    guard,
    cspEnforced: csp,
    httpsDirectOtherThanHost: normal,
    gatewayProtocols: [...hosts],
    results,
  };
  await writeFile(
    dir + "/browser.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(report);
  assert.equal(summary.echo?.changed, true);
} finally {
  await browser.close();
}
