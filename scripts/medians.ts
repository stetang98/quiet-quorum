import { mkdir, writeFile } from "node:fs/promises";
import { isIPv4 } from "node:net";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { connect, measure, timeout, type Transport } from "../src/route";
import { flows, sample, type Snapshot } from "../src/safe";

const targetPairs = 3;
const maxAttempts = 5;
const paths = ["direct", "nym"] as const;
type Path = (typeof paths)[number];
type Timing = { totalMs: number; flowMs: number[] };
type Attempt = {
  order: Path[];
  direct?: Timing;
  nym?: Timing;
  failure?: {
    path: Path;
    flow?: string;
    reason: "read or validation failed" | "different business result";
  };
};

// Both probes use the same IPv4-only service. Keep addresses local to this check.
export async function echoChanged(direct: Transport, nym: Transport) {
  async function echo(send: Transport) {
    const response = await send("https://api.ipify.org/", {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (response.status !== 200 || response.redirected)
      throw Error("Echo unavailable");
    const value = (await response.text()).trim();
    if (!isIPv4(value)) throw Error("Invalid IPv4 echo");
    return value;
  }
  return (
    (await timeout(echo(direct), 45000)) !== (await timeout(echo(nym), 45000))
  );
}

function business({ block, timestamp, ...result }: Snapshot) {
  return result;
}

function summarize(times: Timing[]) {
  // Only called with all three matched pairs. Take the median of each run's sum
  // separately from the three individual flow medians.
  const median = (values: number[]) =>
    values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  return {
    totalMs: median(times.map((t) => t.totalMs)),
    flowMs: flows.map((_, i) => median(times.map((t) => t.flowMs[i]))),
  };
}

export async function collectPairs(
  transports: Record<Path, Transport>,
  read = measure,
) {
  const attempts: Attempt[] = [];
  const matched: Record<Path, Timing[]> = { direct: [], nym: [] };
  let reference: ReturnType<typeof business> | undefined;
  let mismatch = false;

  // Replace a failed pair in full. Never retry a differing business result.
  while (
    matched.direct.length < targetPairs &&
    attempts.length < maxAttempts &&
    !mismatch
  ) {
    const order: Path[] =
      attempts.length % 2 ? ["nym", "direct"] : ["direct", "nym"];
    const attempt: Attempt = { order };
    attempts.push(attempt);
    for (const path of order) {
      let stage = 0;
      try {
        const { snapshot, frames } = await read(
          sample,
          transports[path],
          (id) => {
            stage = id;
          },
        );
        if (
          frames.length !== flows.length ||
          frames.some((f, i) => f.request.id !== i + 1)
        ) {
          throw Error("Incomplete review");
        }
        const flowMs = frames.map((frame) => frame.ms);
        attempt[path] = { totalMs: flowMs.reduce((a, b) => a + b, 0), flowMs };
        const result = business(snapshot);
        reference ??= result;
        if (!isDeepStrictEqual(reference, result)) {
          mismatch = true;
          attempt.failure = { path, reason: "different business result" };
          break;
        }
      } catch {
        attempt.failure = {
          path,
          flow: flows[stage - 1],
          reason: "read or validation failed",
        };
        break;
      }
    }
    if (!attempt.failure && attempt.direct && attempt.nym) {
      matched.direct.push(attempt.direct);
      matched.nym.push(attempt.nym);
    }
  }

  const matchedPairs = matched.direct.length;
  return {
    attempts,
    matchedPairs,
    failedPairs: attempts.length - matchedPairs,
    businessResultsMatch: mismatch ? false : matchedPairs > 0 ? true : null,
    medians:
      matchedPairs === targetPairs
        ? { direct: summarize(matched.direct), nym: summarize(matched.nym) }
        : null,
  };
}

async function run() {
  const metadata = {
    capturedAt: new Date().toISOString(),
    chainId: 97,
    sample: "src/safe.ts#sample",
    flows,
    targetPairs,
    maxAttempts,
    echo: "ipify IPv4",
    timing:
      "totalMs sums the three RPC frame times in flow order. Setup and echo are excluded.",
  };
  const { mixFetch, disconnectMixTunnel } =
    await import("@nymproject/mix-fetch");
  const start = performance.now();
  let setupMs: number | undefined;
  try {
    const nym = await connect();
    setupMs = Math.round(performance.now() - start);
    // connect() restricts its transport to RPC. mixFetch shares that same tunnel.
    const ipChanged = await echoChanged(fetch, mixFetch);
    if (!ipChanged)
      return {
        ...metadata,
        setupMs,
        ipChanged,
        failure: "unchanged IPv4 echo",
      };
    return {
      ...metadata,
      setupMs,
      ipChanged,
      ...(await collectPairs({ direct: fetch, nym })),
    };
  } catch {
    return {
      ...metadata,
      setupMs,
      failure: setupMs === undefined ? "tunnel setup failed" : "echo failed",
    };
  } finally {
    await timeout(disconnectMixTunnel(), 10000).catch(() => {
      process.stderr.write("Tunnel cleanup failed. Exiting the process.\n");
    });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.length !== 2) {
    process.stderr.write(
      "This benchmark only accepts the built-in public sample.\n",
    );
    process.exit(2);
  }
  // The Node tunnel logs gateway details via console and leaves timers active.
  console.log =
    console.warn =
    console.error =
    console.info =
    console.debug =
      () => {};
  try {
    const report = await run();
    await mkdir(new URL("../.tmp/", import.meta.url), { recursive: true });
    await writeFile(
      new URL("../.tmp/latency.json", import.meta.url),
      JSON.stringify(report, null, 2) + "\n",
    );
    if (!("medians" in report) || !report.medians) {
      process.stderr.write("Incomplete measurement. See .tmp/latency.json.\n");
      process.exit(1);
    }
    process.stdout.write(
      JSON.stringify({ ...report, attempts: undefined }) + "\n",
    );
    process.exit(0);
  } catch {
    process.stderr.write("Could not complete or save the benchmark.\n");
    process.exit(1);
  }
}
