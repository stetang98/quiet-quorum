import test from "node:test";
import assert from "node:assert/strict";
import fixture from "../evidence/pair.json";
import {
  reconstruct,
  review,
  routeSummary,
  pair,
  type Review,
} from "../src/review";
import { compare, endpoints } from "../src/safe";
import { createSession } from "../src/session";
import type { Transport } from "../src/route";
const [bsc, op] = fixture.records as Review[];
for (const [i, record] of [bsc, op].entries()) {
  test("Rebuild pinned rehearsal on " + record.chain, async () => {
    const actual = await reconstruct(record);
    assert.deepEqual(actual.query, pair[i]);
    const order = [record.headers[0], ...record.frames, record.headers[1]];
    const result = await review(
      record.chain,
      record.query,
      async (url, init) => {
        const step = order.shift()!;
        assert.equal(url, endpoints[record.chain]);
        assert.deepEqual(JSON.parse(String(init.body)), step.request);
        assert.equal(init.redirect, "error");
        assert.equal(init.credentials, "omit");
        return Response.json(step.reply);
      },
    );
    assert.equal(order.length, 0);
    assert.deepEqual(actual.snapshot, result.snapshot);
    assert.deepEqual(actual.pin, result.pin);
    assert.ok(
      result.frames.every(
        (f) => BigInt(f.request.params[1]).toString() === record.pin.block,
      ),
    );
    assert.doesNotMatch(
      JSON.stringify(routeSummary(result)),
      /owners|nonce|address|params|0x[0-9a-f]{40}\b/i,
    );
  });
  test("Reject changed block on " + record.chain, async () => {
    const changed = structuredClone(record);
    (changed.headers[1].reply as { result: { hash: string } }).result.hash =
      "0x" + "ad".repeat(32);
    await assert.rejects(reconstruct(changed), /Pinned block changed/);
  });
  test(
    "Reject a relabeled chain or stale snapshot on " + record.chain,
    async () => {
      const changed = structuredClone(record);
      changed.snapshot.required = 1;
      await assert.rejects(reconstruct(changed), /result differs/);
      await assert.rejects(
        reconstruct({ ...record, chain: i === 0 ? 5611 : 97 }),
      );
      await assert.rejects(
        reconstruct({ ...record, frames: record.frames.slice(1) }),
      );
    },
  );
}
test("Matching threshold still has a signer discrepancy", async () => {
  const [a, b] = await Promise.all([reconstruct(bsc), reconstruct(op)]);
  const d = compare(a.snapshot, b.snapshot);
  assert.equal(d.delta, 0);
  assert.equal(d.match, false);
  assert.deepEqual(d.missing, [pair[0].owners[2]]);
  assert.deepEqual(d.added, [pair[1].owners[2]]);
});
test("One setup survives failed reads and concurrent callers", async () => {
  let opens = 0,
    calls = 0;
  const via: Transport = async (url, init) => {
    calls++;
    assert.equal(url, endpoints[97]);
    if (calls <= 2) return new Response(null, { status: 503 });
    const { id } = JSON.parse(String(init.body));
    return Response.json(
      [...bsc.frames, ...bsc.headers].find((f) => f.request.id === id)!.reply,
    );
  };
  const session = createSession(async () => {
    opens++;
    return via;
  });
  const [a, b] = await Promise.all([session(), session()]);
  assert.equal(a, b);
  await assert.rejects(review(97, pair[0], a), /unavailable/);
  assert.equal(calls, 2);
  assert.deepEqual(
    (await review(97, pair[0], await session())).snapshot,
    bsc.snapshot,
  );
  assert.equal(opens, 1);
});
test("A transient network failure retries on the same transport only", async () => {
  let calls = 0;
  const r = await review(5611, pair[1], async (url, init) => {
    assert.equal(url, endpoints[5611]);
    if (++calls === 1) throw Error("busy");
    const { id } = JSON.parse(String(init.body));
    return Response.json(
      [...op.frames, ...op.headers].find((f) => f.request.id === id)!.reply,
    );
  });
  assert.equal(calls, 6);
  assert.equal(r.headers[0].attempts, 2);
});
test("A rejected setup can be retried", async () => {
  let calls = 0;
  const session = createSession(async () => {
    if (++calls === 1) throw Error("offline");
    return fetch;
  });
  await assert.rejects(session(), /offline/);
  assert.equal(await session(), fetch);
  assert.equal(calls, 2);
});
test("No retry for a JSON-RPC error", async () => {
  let calls = 0;
  await assert.rejects(
    review(97, pair[0], async () => {
      calls++;
      return Response.json({ id: 4, jsonrpc: "2.0", error: { code: -1 } });
    }),
    /header/,
  );
  assert.equal(calls, 1);
});

test("A cancelled review schedules no second attempt or later block read", async () => {
  const control = new AbortController();
  let count = 0;
  await assert.rejects(
    review(
      97,
      pair[0],
      async () => {
        count++;
        control.abort();
        throw Error("cancelled");
      },
      () => {},
      control.signal,
    ),
    { name: "AbortError" },
  );
  assert.equal(count, 1);
});

test("A temporarily missing header retries at the original height", async () => {
  const pins: string[] = [];
  const r = await review(5611, pair[1], async (_, init) => {
    const { id, params } = JSON.parse(String(init.body));
    if (id === 2) {
      pins.push(params[1]);
      if (pins.length === 1)
        return Response.json({
          id,
          jsonrpc: "2.0",
          error: { code: -32000, message: "header not found" },
        });
    }
    return Response.json(
      [...op.frames, ...op.headers].find((f) => f.request.id === id)!.reply,
    );
  });
  assert.equal(r.frames[1].attempts, 2);
  assert.equal(pins.length, 2);
  assert.equal(pins[0], pins[1]);
  assert.equal(BigInt(pins[0]).toString(), op.pin.block);
});
