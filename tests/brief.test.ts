import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getProxyFactoryDeployment,
  getSafeSingletonDeployment,
  getCompatibilityFallbackHandlerDeployment,
} from "@safe-global/safe-deployments";
import {
  compare,
  roster,
  handler,
  singleton,
  factory,
  sample,
  inspect,
  example,
} from "../src/safe";
import { replay, type Frame } from "../src/route";
import disk from "../evidence/rehearsal.json";

for (const network of ["97", "5611"])
  test(
    "Chain " + network + " constants match the Safe 1.4.1 deployment registry",
    () => {
      const versions = { version: "1.4.1", network };
      for (const [resolve, expected] of [
        [getProxyFactoryDeployment, factory],
        [getSafeSingletonDeployment, singleton],
        [getCompatibilityFallbackHandlerDeployment, handler],
      ] as const) {
        assert.equal(resolve(versions)?.networkAddresses[network], expected);
      }
    },
  );
test("Saved via-Nym and direct frames reconstruct the same setup at their respective heights", async () => {
  const [a, b] = await Promise.all(
    [disk.direct, disk.mix].map((frames) => replay(sample, frames as Frame[])),
  );
  const { timestamp: x, block: i, ...left } = a;
  const { timestamp: y, block: j, ...right } = b;
  assert.equal(i, disk.report.directBlock);
  assert.equal(j, disk.report.mixBlock);
  assert.ok(x > 0 && y > 0);
  assert.deepEqual(left, right);
  assert.equal(b.required, 1);
  assert.equal(compare(roster(example, 2), b).delta, -1);
});
for (let i = 0; i < 3; i++) {
  const expected = roster(example, i + 1);
  const rotated = example.slice(i + 1).concat(example.slice(0, i + 1));
  test("case " + i + " · same roster in another order", () =>
    assert.ok(compare(expected, roster(rotated, i + 1)).match),
  );
  test("case " + i + " · one unexpected owner at equal threshold", () => {
    const result = compare(
      expected,
      roster(rotated.slice(1).concat([handler]), i + 1),
    );
    assert.equal(result.match, false);
    assert.deepEqual(result.missing, [rotated[0]]);
    assert.deepEqual(result.added, [handler]);
  });
  test("case " + i + " · same signers, changed threshold", () =>
    assert.equal(
      compare(expected, roster(rotated, ((i + 1) % 3) + 1)).match,
      false,
    ),
  );
  test("case " + i + " · no verdict on missing response", async () => {
    await assert.rejects(
      inspect(sample, async (request) =>
        request.id === i + 1 ? undefined : disk.mix[request.id - 1].reply,
      ),
    );
  });
}
