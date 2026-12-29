import assert from "node:assert/strict";
import { test } from "node:test";
import { compareEgress, matchNymExit } from "../src/echo";

// Synthetic public addresses used only inside the stub responses.
const baseline = [1, 1, 1, 1].join(".");
const exit = [8, 8, 8, 8].join(".");
const url = "https://api.ipify.org/?format=json";

function reply(ip: unknown, status = 200): typeof fetch {
  return async () => Response.json({ ip }, { status });
}

function checkRequest(
  expectedUrl: string,
  [input, init]: Parameters<typeof fetch>,
) {
  assert.equal(input, expectedUrl);
  const { signal, ...options } = init ?? {};
  assert.ok(signal instanceof AbortSignal);
  assert.deepEqual(options, {
    method: "GET",
    mode: "cors",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-store",
  });
}

test("one credential-free GET per path, separate timings, only the changed exit returned", async (t) => {
  let clock = 0;
  t.mock.method(performance, "now", () => clock);
  const calls: Parameters<typeof fetch>[] = [];
  const stub =
    (ip: string, ms: number): typeof fetch =>
    async (...args) => {
      calls.push(args);
      clock += ms;
      return Response.json({ ip, extra: baseline });
    };
  const result = await compareEgress(stub(baseline, 12), stub(exit, 56));
  assert.equal(calls.length, 2);
  for (const call of calls) checkRequest(url, call);
  assert.deepEqual(result, {
    changed: true,
    directMs: 12,
    mixMs: 56,
    checkedAt: new Date(result.checkedAt).toISOString(),
    source: "api.ipify.org",
    exit,
  });
  assert.ok(!JSON.stringify(result).includes(baseline));
});

test("an unchanged route returns no address", async () => {
  const result = await compareEgress(reply(baseline), reply(baseline));
  assert.equal(result.changed, false);
  assert.equal(result.exit, "");
  assert.ok(!JSON.stringify(result).includes(baseline));
});

async function rejectsOnEitherPath(bad: typeof fetch) {
  const sanitized = (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.equal(error.message, "IPv4 echo unavailable.");
    assert.equal(error.cause, undefined);
    assert.ok(!error.stack?.includes(baseline));
    return true;
  };
  await assert.rejects(compareEgress(bad, reply(exit)), sanitized);
  await assert.rejects(compareEgress(reply(baseline), bad), sanitized);
}

test("both replies must contain canonical dotted-decimal IPv4 strings", async () => {
  for (const ip of [
    undefined,
    null,
    42,
    [baseline],
    {},
    "",
    "::1",
    "::ffff:" + baseline,
    "1.2.3",
    "1.2.3.4.5",
    "1.2.3.256",
    "01.2.3.4",
    "1e0.2.3.4",
    "1.2.-3.4",
    baseline + "\n",
    " " + baseline,
    baseline + ":443",
  ])
    await rejectsOnEitherPath(reply(ip));
});

test("private, shared, reserved, and non-unicast addresses cannot produce an exit", async () => {
  for (const ip of [
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "100.127.255.255",
    "127.0.0.1",
    "169.254.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.2",
    "192.0.0.1",
    "192.0.2.1",
    "192.88.99.1",
    "198.18.0.1",
    "198.19.255.255",
    "198.51.100.1",
    "203.0.113.1",
    "224.0.0.1",
    "240.0.0.1",
    "255.255.255.255",
  ])
    await rejectsOnEitherPath(reply(ip));
});

test("rejects non-200, redirects, and unexpected final URLs even with a valid body", async () => {
  for (const status of [201, 206, 302, 429, 500])
    await rejectsOnEitherPath(reply(exit, status));
  for (const [key, value] of Object.entries({
    redirected: true,
    url: url + "&unexpected",
  }))
    await rejectsOnEitherPath(async () =>
      Object.defineProperty(Response.json({ ip: exit }), key, { value }),
    );
});

test("network errors and malformed JSON are redacted, with no retries or fallback", async () => {
  await rejectsOnEitherPath(async () => new Response("invalid " + baseline));
  const calls: string[] = [];
  const fail: typeof fetch = async () => {
    calls.push("error");
    throw Error("transport details " + baseline);
  };
  const ok: typeof fetch = async () => {
    calls.push("ok");
    return Response.json({ ip: baseline });
  };
  await rejectsOnEitherPath(fail);
  calls.length = 0;
  await assert.rejects(compareEgress(fail, ok));
  assert.deepEqual(calls, ["error"]);
  calls.length = 0;
  await assert.rejects(compareEgress(ok, fail));
  assert.deepEqual(calls, ["ok", "error"]);
});

const gateway = {
  role: "ExitGateway",
  supported_roles: { exit_ipr: true },
  ip_addresses: ["::1", exit],
};

function directory(data: unknown[], total = data.length): typeof fetch {
  return async () => Response.json({ nodes: { data, pagination: { total } } });
}

test("optional lookup sends no IP and matches an exact listed IPR exit", async () => {
  const calls: Parameters<typeof fetch>[] = [];
  const result = await matchNymExit(exit, async (...args) => {
    calls.push(args);
    return directory([gateway])(...args);
  });
  assert.equal(result, true);
  assert.equal(calls.length, 1);
  checkRequest(
    "https://validator.nymtech.net/api/v2/unstable/nym-nodes/skimmed/exit-gateways?per_page=1000",
    calls[0],
  );
  assert.equal(
    await matchNymExit(
      exit,
      directory([
        { ...gateway, role: "EntryGateway" },
        { ...gateway, supported_roles: { exit_ipr: false } },
        { ...gateway, ip_addresses: [exit + "0"] },
      ]),
    ),
    false,
  );
});

test("optional lookup skips empty exits and distinguishes incomplete evidence from a miss", async () => {
  let requests = 0;
  const fail: typeof fetch = async () => {
    requests++;
    throw Error(baseline);
  };
  assert.equal(await matchNymExit("", fail), null);
  assert.equal(requests, 0);
  assert.equal(await matchNymExit(exit, fail), null);
  assert.equal(requests, 1);
  assert.equal(await matchNymExit(exit, reply(exit, 503)), null);
  assert.equal(await matchNymExit(exit, directory([null])), null);
  assert.equal(
    await matchNymExit(exit, directory([{ ...gateway, role: "unknown" }])),
    null,
  );
  assert.equal(
    await matchNymExit(exit, directory([{ ...gateway, ip_addresses: [] }])),
    null,
  );
  assert.equal(await matchNymExit(baseline, directory([gateway], 2)), null);
});
