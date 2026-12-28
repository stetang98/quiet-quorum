import assert from "node:assert/strict";
import test from "node:test";
import { collectPairs, echoChanged } from "../scripts/medians";
import type { measure, Transport } from "../src/route";
import {
  demoAddress,
  flows,
  multicall,
  sample,
  singleton,
  type Snapshot,
} from "../src/safe";

const routes = {
  direct: async () => {
    throw Error("Offline test");
  },
  nym: async () => {
    throw Error("Offline test");
  },
};

function review(
  index: number,
  flowMs = [1, 2, 3],
  changes: Partial<Snapshot> = {},
): Awaited<ReturnType<typeof measure>> {
  return {
    snapshot: {
      block: String(index),
      timestamp: 100 + index,
      version: "1.4.1",
      address: demoAddress,
      deployed: false,
      owners: sample.owners,
      required: sample.required,
      nonce: "0",
      firstModule: null,
      implementation: singleton,
      ...changes,
    },
    frames: flowMs.map((ms, i) => ({
      ms,
      reply: "omitted",
      request: {
        id: i + 1,
        method: "eth_call",
        jsonrpc: "2.0",
        params: [{ to: multicall, data: "0x" }, "latest"],
      },
    })),
  };
}

test("alternates the same sample, ignoring block and time, and takes medians of actual totals", async () => {
  const order: string[] = [];
  const direct = [
    [9, 1, 2],
    [1, 12, 2],
    [1, 1, 2],
  ];
  const result = await collectPairs(routes, async (query, send) => {
    assert.equal(query, sample);
    const path = send === routes.direct ? "direct" : "nym";
    order.push(path);
    return review(
      order.length,
      path === "direct" ? direct.shift() : [11, 12, 13],
    );
  });
  assert.deepEqual(order, ["direct", "nym", "nym", "direct", "direct", "nym"]);
  assert.deepEqual(result.medians, {
    direct: { totalMs: 12, flowMs: [1, 1, 2] },
    nym: { totalMs: 36, flowMs: [11, 12, 13] },
  });
  assert.equal(result.businessResultsMatch, true);
  assert.equal(result.failedPairs, 0);
  assert.doesNotMatch(JSON.stringify(result), /omitted|owners|snapshot/);
});

test("a different business result, even across pairs, invalidates the whole run", async () => {
  let count = 0;
  const result = await collectPairs(routes, async () => {
    count++;
    return review(
      count,
      undefined,
      count === 3 ? { owners: [...sample.owners].reverse() } : {},
    );
  });
  assert.equal(count, 3);
  assert.equal(result.businessResultsMatch, false);
  assert.equal(result.medians, null);
});

test("keeps failed attempts, excludes both halves, and never saves a transport error", async () => {
  let count = 0;
  const result = await collectPairs(routes, async (_, _send, progress) => {
    count++;
    if (count === 2) {
      progress?.(2);
      throw Error("sensitive transport detail");
    }
    return review(count, count === 1 ? [999, 1, 1] : [count, 1, 1]);
  });
  assert.equal(result.attempts[0].failure?.flow, flows[1]);
  assert.equal(result.attempts[0].failure?.path, "nym");
  assert.equal(result.failedPairs, 1);
  assert.equal(result.matchedPairs, 3);
  assert.equal(result.medians?.direct.totalMs, 7);
  assert.doesNotMatch(JSON.stringify(result), /sensitive/);
});

test("stops after five incomplete attempts without reporting medians", async () => {
  const result = await collectPairs(routes, async () => review(1, [1, 2]));
  assert.equal(result.failedPairs, 5);
  assert.equal(result.businessResultsMatch, null);
  assert.equal(result.medians, null);
});

test("checks the same ipify service and rejects invalid or unsuccessful echoes", async () => {
  const stub =
    (text: string, status = 200): Transport =>
    async (url, init) => {
      assert.equal(url, "https://api.ipify.org/");
      assert.equal(init.redirect, "error");
      return new Response(text, { status });
    };
  const a = [192, 0, 2, 1].join(".");
  const b = [192, 0, 2, 2].join(".");
  assert.equal(await echoChanged(stub(a), stub(b)), true);
  assert.equal(await echoChanged(stub(a), stub(a + "\n")), false);
  await assert.rejects(echoChanged(stub(a), stub("invalid")), /Invalid IPv4/);
  await assert.rejects(echoChanged(stub(a, 503), stub(b)), /unavailable/);
});
