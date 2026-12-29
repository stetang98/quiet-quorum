const echoUrl = "https://api.ipify.org/?format=json";
const exitsUrl =
  "https://validator.nymtech.net/api/v2/unstable/nym-nodes/skimmed/exit-gateways?per_page=1000";

function publicIPv4(ip: unknown): ip is string {
  if (typeof ip !== "string" || ip.length > 15) return false;
  const parts = ip.split(".");
  if (
    parts.length !== 4 ||
    parts.some((part) => !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255)
  )
    return false;

  // Exclude local, shared, documentation, benchmarking and reserved space.
  // https://www.iana.org/assignments/iana-ipv4-special-registry/
  const [a, b, c, d] = parts.map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0 && d !== 9 && d !== 10) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

async function readJson(send: typeof fetch, url: string, timeoutMs: number) {
  const response = await send(url, {
    method: "GET",
    mode: "cors",
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (
    response.status !== 200 ||
    response.redirected ||
    (response.url && response.url !== url)
  )
    throw Error("Unexpected response.");
  return response.json();
}

async function echo(send: typeof fetch) {
  const start = performance.now();
  const ip: unknown = (await readJson(send, echoUrl, 45_000))?.ip;
  if (!publicIPv4(ip)) throw Error("Invalid IPv4 echo.");
  return { ip, ms: Math.round(performance.now() - start) };
}

/** Call only after opt-in, with the existing tunnel's mixFetch as routed. */
export async function compareEgress(
  direct: typeof fetch,
  routed: typeof fetch,
): Promise<{
  changed: boolean;
  directMs: number;
  mixMs: number;
  source: string;
  checkedAt: string;
  exit: string;
}> {
  try {
    const baseline = await echo(direct);
    const mix = await echo(routed);
    const changed = baseline.ip !== mix.ip;
    return {
      changed,
      directMs: baseline.ms,
      mixMs: mix.ms,
      source: new URL(echoUrl).hostname,
      checkedAt: new Date().toISOString(),
      exit: changed ? mix.ip : "",
    };
  } catch {
    // Transport and JSON errors can contain the direct address.
    throw Error("IPv4 echo unavailable.");
  }
}

/**
 * Optional, separate directory request. Compare locally, never send the address.
 * A match only means a listed IPR exit advertises that IP. Null is inconclusive.
 * https://validator.nymtech.net/api/api-docs/openapi.json
 */
export async function matchNymExit(
  exit: string,
  directory: typeof fetch,
): Promise<boolean | null> {
  if (!publicIPv4(exit)) return null;
  try {
    const nodes = (await readJson(directory, exitsUrl, 10_000))?.nodes;
    const rows = nodes?.data;
    if (!Array.isArray(rows) || !rows.length) return null;
    let complete = nodes.pagination?.total === rows.length;
    for (const row of rows) {
      if (
        row?.role === "EntryGateway" ||
        row?.role === "Standby" ||
        row?.role === "Inactive" ||
        row?.role?.Mixnode
      )
        continue;
      if (
        row?.role !== "ExitGateway" ||
        typeof row.supported_roles?.exit_ipr !== "boolean" ||
        !Array.isArray(row.ip_addresses) ||
        !row.ip_addresses.length
      ) {
        complete = false;
        continue;
      }
      if (row.supported_roles.exit_ipr && row.ip_addresses.includes(exit))
        return true;
    }
    return complete ? false : null;
  } catch {
    return null;
  }
}
