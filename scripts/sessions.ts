// npx tsx scripts/sessions.ts [--record]
// Only the fixed public Testnet sample in collectPairs is sent down both paths.
import { fork } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { connect, measure, timeout, type Transport } from "../src/route";
import { flows } from "../src/safe";
import { collectPairs, echoChanged } from "./medians";

const starts = 3;
type Pairs = Awaited<ReturnType<typeof collectPairs>>;
type Session = Pairs & {
  setupMs: number | null;
  ipChanged: boolean | null;
  failure?:
    | "process failed"
    | "tunnel setup failed"
    | "echo failed"
    | "unchanged IPv4 echo"
    | "different business result"
    | "insufficient pairs";
  cleanupFailed?: boolean;
};

function emptySession(): Session {
  return {
    setupMs: null,
    ipChanged: null,
    attempts: [],
    matchedPairs: 0,
    failedPairs: 0,
    businessResultsMatch: null,
    medians: null,
  };
}

export async function measureSession(
  sdk: { mixFetch: Transport; disconnectMixTunnel: () => Promise<void> },
  open = connect,
  direct: Transport = fetch,
  read = measure,
) {
  const session = emptySession();
  const start = performance.now();
  try {
    const nym = await open();
    session.setupMs = Math.round(performance.now() - start);
    // The RPC transport is restricted to BSC. The echo uses the same SDK tunnel.
    session.ipChanged = await echoChanged(direct, sdk.mixFetch);
    if (!session.ipChanged) {
      session.failure = "unchanged IPv4 echo";
    } else {
      const pairs = await collectPairs({ direct, nym }, read);
      Object.assign(session, pairs);
      if (!pairs.medians)
        session.failure =
          pairs.businessResultsMatch === false
            ? "different business result"
            : "insufficient pairs";
    }
  } catch {
    session.failure =
      session.setupMs === null
        ? "tunnel setup failed"
        : session.ipChanged === null
          ? "echo failed"
          : "process failed";
  } finally {
    try {
      await timeout(sdk.disconnectMixTunnel(), 10000);
    } catch {
      session.cleanupFailed = true;
    }
  }
  return session;
}

function freshProcess(): Promise<Session> {
  return new Promise((resolve, reject) => {
    // Discard both SDK log streams. Only our structured result crosses IPC.
    const child = fork(new URL(import.meta.url), ["--child"], {
      execArgv: ["--import", "tsx"],
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      timeout: 30 * 60_000,
    });
    let result: Session | undefined;
    child.on("message", (message: { session?: Session }) => {
      if (message.session) result = message.session;
    });
    child.once("error", reject);
    // Start the next tunnel only after the previous process has exited.
    child.once("close", (code) => {
      if (code === 0 && result) resolve(result);
      else reject(Error("Missing session result"));
    });
  });
}

function median(values: number[]) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

export async function benchmark(run = freshProcess) {
  const sessions = [];
  for (let i = 0; i < starts; i++) {
    const startedAt = new Date().toISOString();
    const start = performance.now();
    let session: Session;
    try {
      session = await run();
    } catch {
      session = { ...emptySession(), failure: "process failed" };
    }
    sessions.push({
      startedAt,
      elapsedMs: Math.round(performance.now() - start),
      ...session,
    });
  }

  const setups = sessions.flatMap((s) =>
    s.setupMs === null ? [] : [s.setupMs],
  );
  const completed = sessions.filter((s) => s.medians !== null);
  const pooled = completed.flatMap((s) =>
    s.attempts.filter((a) => !a.failure && a.direct && a.nym),
  );
  function summarize(path: "direct" | "nym") {
    const times = pooled.map((a) => a[path]!);
    return {
      totalMs: median(times.map((t) => t.totalMs)),
      flowMs: flows.map((_, i) => median(times.map((t) => t.flowMs[i]))),
    };
  }
  return {
    chainId: 97,
    sample: "src/safe.ts#sample",
    flows,
    method:
      "Three sequential Node processes, one fresh SDK tunnel per process. Each targets three matched pairs in at most five alternating attempts after an ipify IPv4 change.",
    timing:
      "Pooled medians use matched pairs from complete sessions only. Each total sums three RPC frames before taking the median. Setup covers connect() on successful starts. Elapsed time includes process start, setup, echo, attempts and cleanup.",
    limitations:
      "One device and RPC provider. Paths can repeat across starts. Echo only checks its own request. Business fields are compared within each session. Order, caching and first use can affect timing.",
    summary: {
      starts: sessions.length,
      tunnelsReady: setups.length,
      changedEchoes: sessions.filter((s) => s.ipChanged).length,
      completedSessions: completed.length,
      matchedPairs: sessions.reduce((n, s) => n + s.matchedPairs, 0),
      failedPairs: sessions.reduce((n, s) => n + s.failedPairs, 0),
      medianSetupMs: median(setups),
      pooledPairs: pooled.length,
      pooledMedians: pooled.length
        ? { direct: summarize("direct"), nym: summarize("nym") }
        : null,
    },
    sessions,
  };
}

export function outputPath(args: string[]) {
  if (!args.length) return ".tmp/sessions.json";
  if (args.length === 1 && args[0] === "--record")
    return "evidence/sessions.json";
  throw Error("Use only the built-in public sample and optional --record.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  if (process.send && args.length === 1 && args[0] === "--child") {
    const session = await measureSession(await import("@nymproject/mix-fetch"));
    // The SDK may keep timers alive. Wait for the IPC write before exiting.
    process.send({ session }, (error: Error | null) =>
      process.exit(error ? 1 : 0),
    );
  } else {
    let path: string;
    try {
      path = outputPath(args);
    } catch {
      process.stderr.write("Usage: tsx scripts/sessions.ts [--record]\n");
      process.exit(2);
    }
    try {
      const report = await benchmark();
      const file = new URL("../" + path, import.meta.url);
      await mkdir(new URL(".", file), { recursive: true });
      await writeFile(file, JSON.stringify(report, null, 2) + "\n");
      process.stdout.write(JSON.stringify({ path, ...report.summary }) + "\n");
      if (report.summary.completedSessions !== starts) process.exitCode = 1;
    } catch {
      process.stderr.write("Could not complete or save the benchmark.\n");
      process.exitCode = 1;
    }
  }
}
