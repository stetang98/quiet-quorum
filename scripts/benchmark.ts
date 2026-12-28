import { isIP } from "node:net";
import { writeFile, mkdir } from "node:fs/promises";
import { mixFetch } from "@nymproject/mix-fetch";
import { sample, flows } from "../src/safe";
import { measure, connect, timeout, type Transport } from "../src/route";
import assert from "node:assert/strict";

async function ip(transport: Transport) {
  const endpoint = "https://api.ipify.org/?format=json";
  const response = await timeout(
    transport(endpoint, {
      method: "GET",
      redirect: "error",
      credentials: "omit",
    }),
    40000,
  );
  if (response.status !== 200) throw Error("Echo unavailable.");
  const { ip } = await response.json();
  if (isIP(ip) !== 4) throw Error("Expected IPv4.");
  return ip as string;
}
async function run() {
  if (!process.argv.includes("--public-example"))
    throw Error(
      "Pass --public-example to send only the fixed demo to BSC Testnet, and compare IPv4 addresses at api.ipify.org.",
    );
  const started = new Date().toISOString();
  const directIp = await ip(fetch);
  const direct = await measure(sample, fetch);
  const t = performance.now();
  const tunnel = await connect();
  const setupMs = Math.round(performance.now() - t);
  const exitIp = await ip(mixFetch);
  const mix = await measure(sample, tunnel);
  const { timestamp: ts, block: b, ...a } = direct.snapshot;
  const { timestamp: ts2, block: b2, ...c } = mix.snapshot;
  assert.deepEqual(a, c);
  if (process.argv.includes("--show-ip"))
    console.log("LOCAL ONLY. Never commit this output.", directIp, exitIp);
  assert.ok(directIp !== exitIp, "Source IP did not change");
  const measurements = flows.map((flow, i) => ({
    flow,
    direct: direct.frames[i].ms,
    mix: mix.frames[i].ms,
  }));
  const report = {
    started,
    finished: new Date().toISOString(),
    sdk: "@nymproject/mix-fetch@3.1.2",
    echo: "api.ipify.org",
    differentIPv4: directIp !== exitIp,
    setupMs,
    measurements,
    directBlock: b,
    mixBlock: b2,
    sameOutcome: true,
  };
  console.log(JSON.stringify(report));
  const dir = process.argv.includes("--record") ? "evidence" : ".tmp";
  await mkdir(dir, { recursive: true });
  await writeFile(
    dir + "/rehearsal.json",
    JSON.stringify(
      { report, query: sample, direct: direct.frames, mix: mix.frames },
      null,
      2,
    ) + "\n",
  );
}
run()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message ?? "Failed");
    process.exit(1);
  });
