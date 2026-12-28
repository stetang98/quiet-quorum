import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { after, mock, test } from "node:test";
import {
  decodeAbiParameters,
  encodeAbiParameters,
  parseAbiParameters,
  slice,
  toHex,
  zeroAddress,
  type Hex,
} from "viem";
import {
  address,
  compare,
  example,
  inspect,
  multicall,
  network,
  parseResult,
  plan,
  roster,
  sample,
  singleton,
  type Request,
} from "../src/safe";
import { measure, replay, type Frame } from "../src/route";

const directFetch = mock.method(globalThis, "fetch", async () => {
  throw new Error("Unexpected direct fetch");
});
after(() => {
  directFetch.mock.restore();
  assert.equal(directFetch.mock.callCount(), 0);
});

const [alice, bob, carol] = example;
const replacement = address("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed");

test("owners are checksummed, unique after normalization and non-reserved", () => {
  assert.deepEqual(roster([alice.toLowerCase()], 1), {
    owners: [alice],
    required: 1,
  });
  assert.throws(() => roster([alice, alice.toLowerCase()], 2));
  const badChecksum = replacement.replace("A", "a");
  for (const invalid of [
    zeroAddress,
    toHex(1, { size: 20 }),
    "0x1234",
    badChecksum,
  ]) {
    assert.throws(() => roster([alice, invalid], 1), invalid);
  }
});

test("a roster needs 1–32 owners and an integer threshold in range", () => {
  const owners = Array.from({ length: 32 }, (_, i) =>
    toHex(i + 2, { size: 20 }),
  );
  assert.equal(roster(owners, 32).required, 32);
  assert.throws(() => roster([...owners, alice], 1));
  assert.throws(() => roster([], 1));
  for (const n of [-1, 0, 1.5, NaN, Infinity, 4]) {
    assert.throws(() => roster([alice, bob, carol], n), String(n));
  }
});

test("salt is canonical decimal and spans the full uint256 range", () => {
  const limit = 1n << 256n;
  for (const salt of ["0", (limit - 1n).toString()]) {
    assert.equal(plan([alice], 1, salt).salt, salt);
  }
  for (const salt of [
    "",
    "-1",
    "+1",
    "01",
    " 1",
    "1.2",
    "0x10",
    "1e2",
    limit.toString(),
  ]) {
    assert.throws(() => plan([alice], 1, salt), JSON.stringify(salt));
  }
});

test("invalid plans and Safe addresses fail before sending a request", async (t) => {
  const send = t.mock.fn(async () => null);
  await assert.rejects(inspect({ ...sample, owners: [alice, alice] }, send));
  await assert.rejects(inspect({ ...sample, required: 0 }, send));
  await assert.rejects(inspect({ ...sample, salt: "-1" }, send));
  await assert.rejects(
    inspect({ kind: "existing", address: zeroAddress }, send),
  );
  assert.equal(send.mock.callCount(), 0);
});

test("local comparison ignores order but detects a signer swap at the same quorum", () => {
  const brief = roster([alice, bob, carol], 2);
  assert.deepEqual(
    compare(brief, roster([carol, alice.toLowerCase(), bob], 2)),
    {
      added: [],
      missing: [],
      delta: 0,
      match: true,
    },
  );
  assert.deepEqual(compare(brief, roster([replacement, carol, alice], 2)), {
    added: [replacement],
    missing: [bob],
    delta: 0,
    match: false,
  });
});

test("threshold deltas are signed relative to the local brief", () => {
  const brief = roster(example, 2);
  for (const required of [1, 3]) {
    assert.deepEqual(compare(brief, roster(example, required)), {
      added: [],
      missing: [],
      delta: required - 2,
      match: false,
    });
  }
});

test("RPC replies require a matching JSON-RPC ID, success and bounded whole bytes", () => {
  const valid = { jsonrpc: "2.0", id: 1, result: "0x01Aa" };
  assert.equal(parseResult(1, valid), valid.result);
  for (const reply of [
    null,
    {},
    { ...valid, id: 2 },
    { ...valid, id: "1" },
    { ...valid, jsonrpc: "1.0" },
    { ...valid, error: { code: -32000 } },
  ]) {
    assert.throws(() => parseResult(1, reply));
  }
  for (const result of [
    undefined,
    null,
    7,
    "",
    "0x",
    "0x0",
    "0xgg",
    "00",
    "0x" + "ab".repeat(65537),
  ]) {
    assert.throws(() => parseResult(1, { ...valid, result }));
  }
});

test("a rejected transport stops the review without retries or a direct fallback", async (t) => {
  const transport = t.mock.fn(async () => {
    throw new Error("Mock route unavailable");
  });
  const stages: number[] = [];
  await assert.rejects(
    measure(sample, transport, (stage) => stages.push(stage)),
  );
  assert.equal(transport.mock.callCount(), 1);
  assert.equal(directFetch.mock.callCount(), 0);
  assert.deepEqual(stages, [1]);
});

const resultTypes = parseAbiParameters(
  "uint256 blockNumber, bytes[] returnData",
);
type Batch = { block: bigint; values: Hex[] };

function decodeBatch(frame: Frame): Batch {
  const reply = parseResult(frame.request.id, frame.reply);
  const [block, values] = decodeAbiParameters(resultTypes, reply);
  return { block, values: [...values] };
}

function editedReply(frame: Frame, edit: (batch: Batch) => void) {
  const batch = decodeBatch(frame);
  edit(batch);
  const result = encodeAbiParameters(resultTypes, [batch.block, batch.values]);
  return { id: frame.request.id, jsonrpc: "2.0", result };
}

const file = new URL("../evidence/rehearsal.json", import.meta.url);
if (!existsSync(file)) {
  test.skip("recorded rehearsal requires evidence/rehearsal.json");
} else {
  const {
    query,
    report,
    direct,
    mix,
  }: {
    query: typeof sample;
    report: { directBlock: string; mixBlock: string };
    direct: Frame[];
    mix: Frame[];
  } = JSON.parse(readFileSync(file, "utf8"));
  const swapped = [replacement, ...query.owners.slice(1)];

  test("direct and mixnet recordings reconstruct the same Safe at their pinned blocks", async () => {
    const a = await replay(query, direct);
    const b = await replay(query, mix);
    assert.equal(a.block, report.directBlock);
    assert.equal(b.block, report.mixBlock);
    const [created] = decodeAbiParameters(
      parseAbiParameters("address"),
      decodeBatch(direct[2]).values[0],
    );
    assert.equal(a.address, created);
    assert.equal(a.timestamp, Number(decodeBatch(direct[0]).values[1]));
    assert.equal(b.timestamp, Number(decodeBatch(mix[0]).values[1]));
    assert.deepEqual(a, { ...b, block: a.block, timestamp: a.timestamp });
    assert.deepEqual(a.owners, query.owners);
    assert.equal(a.required, query.required);
    assert.equal(a.implementation, singleton);
    assert.equal(a.version, "1.4.1");
    assert.equal(a.nonce, "0");
    assert.equal(a.firstModule, null);
    assert.equal(a.deployed, false);
  });

  test("measurement sends only the recorded testnet calls through the supplied transport", async () => {
    const stages: number[] = [];
    let count = 0;
    const { snapshot, frames } = await measure(
      query,
      async (url, init) => {
        const frame = mix[count++];
        assert.equal(url, network);
        assert.equal(init.method, "POST");
        assert.equal(init.credentials, "omit");
        assert.equal(init.redirect, "error");
        assert.equal(init.referrerPolicy, "no-referrer");
        assert.equal(init.cache, "no-store");
        assert.deepEqual(JSON.parse(String(init.body)), frame.request);
        assert.equal(frame.request.method, "eth_call");
        assert.equal(frame.request.params[0].to, multicall);
        assert.equal(
          frame.request.params[1],
          count === 1 ? "latest" : toHex(BigInt(report.mixBlock)),
        );
        return Response.json(frame.reply);
      },
      (stage) => stages.push(stage),
    );
    assert.equal(count, 3);
    assert.deepEqual(stages, [1, 2, 3]);
    assert.deepEqual(await replay(query, frames), snapshot);
  });

  test("HTTP errors and malformed or oversized bodies stop the first read", async (t) => {
    const valid = JSON.stringify(mix[0].reply);
    for (const response of [
      new Response(valid, { status: 503 }),
      new Response("invalid JSON"),
      new Response(valid.padEnd(132001)),
    ]) {
      const transport = t.mock.fn(async () => response);
      await assert.rejects(measure(query, transport));
      assert.equal(transport.mock.callCount(), 1);
    }
  });

  test("an existing Safe uses only the recorded view calls and compares locally", async () => {
    const rehearsed = await replay(query, mix);
    const policy = editedReply(mix[2], ({ values }) => {
      values.shift(); // Drop the simulated factory creation result.
    });
    const sent: Request[] = [];
    const observed = await inspect(
      { kind: "existing", address: rehearsed.address },
      async (request) => {
        sent.push(request);
        return request.id === 3 ? policy : mix[request.id - 1].reply;
      },
    );
    assert.deepEqual(observed, { ...rehearsed, deployed: true });
    const brief = roster(swapped, query.required);
    assert.deepEqual(compare(brief, observed), {
      added: [query.owners[0]],
      missing: [replacement],
      delta: 0,
      match: false,
    });
    assert.deepEqual(
      sent.slice(0, 2),
      mix.slice(0, 2).map((frame) => frame.request),
    );
    assert.equal(sent.length, 3);
    const calls = (request: Request) =>
      decodeAbiParameters(
        parseAbiParameters("(address target, bytes callData)[]"),
        slice(request.params[0].data, 4),
      )[0];
    assert.deepEqual(calls(sent[2]), calls(mix[2].request).slice(1));
  });

  test("replay rejects incomplete frames and requests bound to another contract", async () => {
    await assert.rejects(replay(query, mix.slice(0, 2)));
    const wrongTarget = structuredClone(mix);
    wrongTarget[1].request.params[0].to = replacement;
    await assert.rejects(replay(query, wrongTarget));
  });

  // Each edit preserves the ABI envelope. Check the failing stage so later
  // address prediction or request mismatches cannot hide a missed validation.
  const word = (n: number) => toHex(n, { size: 32 });
  const wrongAddress = encodeAbiParameters(parseAbiParameters("address"), [
    replacement,
  ]);
  const wrongVersion = encodeAbiParameters(parseAbiParameters("string"), [
    "1.3.0",
  ]);
  const wrongCode = encodeAbiParameters(parseAbiParameters("bytes"), [
    "0x6000",
  ]);
  const wrongOwners = encodeAbiParameters(parseAbiParameters("address[]"), [
    swapped,
  ]);
  const withModule = encodeAbiParameters(
    parseAbiParameters("address[], address"),
    [[replacement], toHex(1, { size: 20 })],
  );
  const mutations: [string, number, (batch: Batch) => void][] = [
    ["wrong network", 1, (b) => (b.values[0] = word(56))],
    ["zero block", 1, (b) => (b.block = 0n)],
    ["zero timestamp", 1, (b) => (b.values[1] = word(0))],
    ["mixed factory block", 2, (b) => b.block++],
    ["wrong proxy code", 2, (b) => (b.values[0] = wrongCode)],
    ["wrong singleton version", 2, (b) => (b.values[1] = wrongVersion)],
    ["wrong factory chain", 2, (b) => (b.values[2] = word(56))],
    ["mixed policy block", 3, (b) => b.block++],
    ["wrong predicted address", 3, (b) => (b.values[0] = wrongAddress)],
    ["wrong implementation", 3, (b) => (b.values[1] = wrongAddress)],
    ["wrong Safe version", 3, (b) => (b.values[2] = wrongVersion)],
    ["unexpected signer", 3, (b) => (b.values[3] = wrongOwners)],
    [
      "unexpected threshold",
      3,
      (b) => (b.values[4] = word(query.required === 1 ? 2 : 1)),
    ],
    ["nonzero initial nonce", 3, (b) => (b.values[5] = word(1))],
    ["unexpected module", 3, (b) => (b.values[6] = withModule)],
    ["extra aggregate result", 3, (b) => b.values.splice(1, 0, word(0))],
  ];
  for (const [name, stage, edit] of mutations) {
    test("rehearsal rejects " + name, async (t) => {
      const changed = editedReply(mix[stage - 1], edit);
      const send = t.mock.fn(async ({ id }: Request) =>
        id === stage ? changed : mix[id - 1].reply,
      );
      await assert.rejects(inspect(query, send));
      assert.equal(send.mock.callCount(), stage);
    });
  }
}
