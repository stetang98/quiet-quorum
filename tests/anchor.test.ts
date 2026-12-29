import assert from "node:assert/strict";
import { test } from "node:test";
import {
  anchor,
  confirm,
  type Anchor,
  type Chain,
  type Rpc,
} from "../src/anchor";

const hash = "0x" + "ab".repeat(32);
const header = { number: "0x2a", hash, timestamp: "0x6553f100" };
const chains: Chain[] = [97, 5611];

for (const chain of chains) {
  test(`chain ${chain} selects the requested header and confirms its exact height`, async () => {
    const calls: unknown[][] = [];
    const rpc: Rpc = async (method, params) => {
      calls.push([method, params]);
      return calls.length === 1
        ? { ...header, hash: "0x" + "Ab".repeat(32) }
        : { ...header, transactions: [] };
    };
    const pinned = await anchor(chain, rpc);
    assert.deepEqual(pinned, {
      chain,
      block: "42",
      hash,
      timestamp: 1_700_000_000,
      method:
        chain === 97
          ? "eth_getFinalizedHeader(-2) · fast finality or ≥2/3 validator threshold"
          : 'eth_getBlockByNumber("finalized", false)',
    });
    assert.equal(await confirm(pinned, rpc), undefined);
    assert.deepEqual(calls, [
      chain === 97
        ? ["eth_getFinalizedHeader", [-2]]
        : ["eth_getBlockByNumber", ["finalized", false]],
      ["eth_getBlockByNumber", ["0x2a", false]],
    ]);
  });

  test(`chain ${chain} never falls back on unsupported or missing results`, async (t) => {
    const pinned = await anchor(chain, async () => header);
    const error = new Error("Unsupported method or tag");
    const unsupported = t.mock.fn(async () => {
      throw error;
    });
    await assert.rejects(anchor(chain, unsupported), error);
    await assert.rejects(confirm(pinned, unsupported), error);
    assert.equal(unsupported.mock.callCount(), 2);

    const missing = t.mock.fn(async () => null);
    await assert.rejects(anchor(chain, missing));
    await assert.rejects(confirm(pinned, missing));
    assert.equal(missing.mock.callCount(), 2);
  });
}

test("heights beyond Number precision survive decimal and hex round trips", async () => {
  const large = { ...header, number: "0x20000000000001" };
  const pinned = await anchor(97, async () => large);
  assert.equal(pinned.block, "9007199254740993");
  await confirm(pinned, async (_, params) => {
    assert.deepEqual(params, [large.number, false]);
    return large;
  });
});

test("neither read accepts malformed headers, quantities or hashes", async () => {
  const pinned = await anchor(5611, async () => header);
  const invalidQuantities = [
    undefined,
    null,
    42,
    ["0x2a"],
    "",
    "42",
    "0x",
    "0x0",
    "0x02a",
    "-0x1",
    "0xzz",
    "0x2a ",
    "0x8000000000000000",
  ];
  for (const invalid of [
    undefined,
    false,
    "block",
    [header],
    {},
    { result: header },
    ...invalidQuantities.flatMap((value) => [
      { ...header, number: value },
      { ...header, timestamp: value },
    ]),
    { ...header, timestamp: "0x20000000000000" },
    ...[
      undefined,
      null,
      [hash],
      hash.slice(2),
      hash.slice(0, -1),
      hash + "0",
      "0x" + "g".repeat(64),
      "0x" + "0".repeat(64),
    ].map((hash) => ({ ...header, hash })),
  ]) {
    const rpc = async () => invalid;
    await assert.rejects(anchor(5611, rpc), /block/i);
    await assert.rejects(confirm(pinned, rpc), /block/i);
  }
});

test("confirm rejects an independent change in height, hash or timestamp", async () => {
  const pinned = await anchor(97, async () => header);
  for (const changed of [
    { number: "0x2b" },
    { hash: "0x" + "cd".repeat(32) },
    { timestamp: "0x6553f101" },
  ]) {
    await assert.rejects(
      confirm(pinned, async () => ({ ...header, ...changed })),
      /pinned block changed/i,
    );
  }
});

test("unsupported chains and invalid pins fail before any RPC", async (t) => {
  const rpc = t.mock.fn(async () => header);
  for (const chain of [0, 1, "97", "5611", undefined])
    await assert.rejects(anchor(chain as Chain, rpc));
  const pinned = await anchor(97, async () => header);
  for (const invalid of [
    null,
    {},
    { ...pinned, chain: 1 },
    { ...pinned, chain: 5611 },
    { ...pinned, method: "latest" },
    { ...pinned, hash: "0x1234" },
    ...[42, "0", "-1", "042", "0x2a", "42 ", "9223372036854775808"].map(
      (block) => ({ ...pinned, block }),
    ),
    ...[0, -1, 1.5, NaN, Infinity, 2 ** 53, "1700000000"].map((timestamp) => ({
      ...pinned,
      timestamp,
    })),
  ])
    await assert.rejects(confirm(invalid as Anchor, rpc));
  assert.equal(rpc.mock.callCount(), 0);
});
