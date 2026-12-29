import assert from "node:assert/strict";
import test from "node:test";
import { benchmark, measureSession, outputPath } from "../scripts/sessions";
import type { measure, Transport } from "../src/route";
import { demoAddress, flows, multicall, sample, singleton } from "../src/safe";

const echo =
  (last: number): Transport =>
  async () =>
    new Response([192, 0, 2, last].join("."));
const direct = echo(1);
const via: Transport = async () => {
  throw Error("Offline test");
};
const sdk = {
  mixFetch: echo(2),
  disconnectMixTunnel: async () => {},
};

function review(flowMs: number[]): Awaited<ReturnType<typeof measure>> {
  return {
    snapshot: {
      block: "1",
      timestamp: 1,
      version: "1.4.1",
      address: demoAddress,
      deployed: false,
      owners: sample.owners,
      required: sample.required,
      nonce: "0",
      firstModule: null,
      implementation: singleton,
    },
    frames: flowMs.map((ms, i) => ({
      ms,
      reply: "sensitive reply",
      request: {
        id: i + 1,
        method: "eth_call",
        jsonrpc: "2.0",
        params: [{ to: multicall, data: "0x" }, "latest"],
      },
    })),
  };
}

test("records only on explicit opt-in and rejects extra inputs", () => {
  assert.equal(outputPath([]), ".tmp/sessions.json");
  assert.equal(outputPath(["--record"]), "evidence/sessions.json");
  for (const args of [["--show-ip"], ["--record", "address"], ["--child"]])
    assert.throws(() => outputPath(args));
});

test("runs three starts in sequence and pools complete pairs, excluding a failed half", async () => {
  const events: string[] = [];
  const rows = [
    [999, 999, 999], // excluded when Nym fails
    [1, 50, 3],
    [2, 50, 3],
    [4, 1, 3],
    [3, 50, 3],
    [8, 1, 3],
    [9, 1, 3],
    [5, 50, 3],
    [6, 50, 3],
    [7, 1, 3],
  ];
  let fail = true;
  const report = await benchmark(() =>
    measureSession(
      {
        ...sdk,
        disconnectMixTunnel: async () => {
          events.push("close");
        },
      },
      async () => {
        events.push("open");
        return via;
      },
      direct,
      async (query, transport, progress) => {
        assert.equal(query, sample);
        if (transport === direct) return review(rows.shift()!);
        assert.equal(transport, via);
        if (fail) {
          fail = false;
          progress?.(2);
          throw Error("sensitive detail");
        }
        return review([11, 12, 13]);
      },
    ),
  );
  assert.deepEqual(events, ["open", "close", "open", "close", "open", "close"]);
  const { summary, sessions } = report;
  assert.equal(summary.starts, 3);
  assert.equal(summary.tunnelsReady, 3);
  assert.equal(summary.changedEchoes, 3);
  assert.equal(summary.completedSessions, 3);
  assert.equal(summary.matchedPairs, 9);
  assert.equal(summary.pooledPairs, 9);
  assert.equal(summary.failedPairs, 1);
  assert.equal(sessions[0].attempts[0].failure?.flow, flows[1]);
  assert.deepEqual(
    sessions.map((s) => s.medians?.direct.flowMs[0]),
    [2, 8, 6],
  );
  assert.deepEqual(summary.pooledMedians, {
    direct: { totalMs: 54, flowMs: [5, 50, 3] },
    nym: { totalMs: 36, flowMs: [11, 12, 13] },
  });
  assert.doesNotMatch(
    JSON.stringify(report),
    /sensitive|owners|snapshot|0x|\b(?:\d+\.){3}\d+\b/,
  );
});

test("keeps failed starts, sanitizes errors and never runs RPCs without a changed echo", async () => {
  let start = 0,
    cleanups = 0,
    reads = 0;
  const fail = async (): Promise<never> => {
    throw Error("sensitive detail");
  };
  const report = await benchmark(async () => {
    start++;
    if (start === 1) return fail();
    return measureSession(
      {
        mixFetch: direct,
        disconnectMixTunnel: async () => {
          cleanups++;
          await fail();
        },
      },
      start === 2 ? fail : async () => via,
      direct,
      async () => {
        reads++;
        return fail();
      },
    );
  });
  assert.deepEqual(
    report.sessions.map((s) => s.failure),
    ["process failed", "tunnel setup failed", "unchanged IPv4 echo"],
  );
  assert.equal(cleanups, 2);
  assert.equal(reads, 0);
  assert.equal(report.sessions[2].cleanupFailed, true);
  assert.equal(report.summary.completedSessions, 0);
  assert.equal(report.summary.tunnelsReady, 1);
  assert.equal(report.summary.changedEchoes, 0);
  assert.equal(report.summary.pooledMedians, null);
  assert.doesNotMatch(JSON.stringify(report), /sensitive/);
});

test("counts partial attempts but excludes incomplete sessions from pooled timings", async () => {
  let start = 0;
  const report = await benchmark(async () => {
    start++;
    let calls = 0;
    const result = await measureSession(
      start === 3 ? { ...sdk, mixFetch: via } : sdk,
      async () => via,
      direct,
      async () => {
        if (start === 1) return review([1, 2, 3]);
        if (++calls <= 2) return review([100, 200, 300]);
        throw Error("sensitive detail");
      },
    );
    result.setupMs = [55, 10, 40][start - 1];
    return result;
  });
  assert.equal(report.sessions[1].failure, "insufficient pairs");
  assert.equal(report.sessions[2].failure, "echo failed");
  assert.equal(report.summary.medianSetupMs, 40);
  assert.equal(report.summary.completedSessions, 1);
  assert.equal(report.summary.matchedPairs, 4);
  assert.equal(report.summary.failedPairs, 4);
  assert.equal(report.summary.pooledPairs, 3);
  assert.equal(report.summary.pooledMedians?.direct.totalMs, 6);
});

test("a business mismatch excludes the session even when both timings were captured", async () => {
  const report = await benchmark(() =>
    measureSession(
      sdk,
      async () => via,
      direct,
      async (_, transport) => {
        const result = review([1, 2, 3]);
        if (transport === via) result.snapshot.nonce = "1";
        return result;
      },
    ),
  );
  assert.equal(report.sessions[0].failure, "different business result");
  assert.equal(report.sessions[0].businessResultsMatch, false);
  assert.equal(report.summary.failedPairs, 3);
  assert.equal(report.summary.pooledMedians, null);
});
