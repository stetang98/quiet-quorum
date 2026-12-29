import { anchor, confirm, type Chain } from "./anchor";
import { timeout, type Transport, type Frame } from "./route";
import {
  endpoints,
  example,
  plan,
  inspect,
  type Query,
  type Request,
} from "./safe";

export const pair = [
  plan(example, 2, "73517"),
  plan(
    [...example.slice(0, 2), "0xdc84b5d0bfda4316877d4aa054d8ba1e85f35368"],
    2,
    "73517",
  ),
] as const;
export const names = { 97: "BSC", 5611: "opBNB" } as const;
type Header = { id: number; jsonrpc: "2.0"; method: string; params: unknown[] };
type Exchange = {
  request: Header;
  reply: unknown;
  attempts?: number;
  ms: number;
};
type Get = (request: Header) => Promise<Exchange>;

// Only the three fields used by the review are retained from a block.
async function collect(chain: Chain, query: Query, get: Get) {
  const headers: Exchange[] = [];
  const frames: Frame[] = [];
  const header = async (method: string, params: unknown[]) => {
    const id = 4 + headers.length;
    const entry = await get({ id, jsonrpc: "2.0", method, params });
    const msg = entry.reply as Record<string, unknown>;
    if (
      !msg ||
      msg.id !== id ||
      msg.jsonrpc !== "2.0" ||
      "error" in msg ||
      !msg.result ||
      typeof msg.result !== "object"
    )
      throw Error("No valid header from the selected testnet.");
    const { number, hash, timestamp } = msg.result as Record<string, unknown>;
    const result = { number, hash, timestamp };
    headers.push({ ...entry, reply: { id, jsonrpc: "2.0", result } });
    return result;
  };
  const pin = await anchor(chain, header);
  const snapshot = await inspect(
    query,
    async (request: Request) => {
      const f = await get(request);
      frames.push({ ...f, request });
      return f.reply;
    },
    pin,
  );
  await confirm(pin, header);
  return { chain, query, pin, headers, frames, snapshot };
}
export type Review = Awaited<ReturnType<typeof collect>>;
export async function review(
  chain: Chain,
  query: Query,
  via: Transport,
  progress: (n: number, attempt: number) => void = () => {},
  signal?: AbortSignal,
) {
  let stage = 0;
  return collect(chain, query, async (request) => {
    signal?.throwIfAborted();
    progress(++stage, 1);
    const start = performance.now();
    const attempt = () =>
      timeout(
        (async () => {
          const res = await via(endpoints[chain], {
            method: "POST",
            signal: signal
              ? AbortSignal.any([signal, AbortSignal.timeout(44500)])
              : AbortSignal.timeout(44500),
            body: JSON.stringify(request),
            headers: { "Content-Type": "application/json" },
            credentials: "omit",
            redirect: "error",
            referrerPolicy: "no-referrer",
            cache: "no-store",
          });
          if (res.status !== 200 || res.redirected)
            throw Error("RPC unavailable.");
          const body = await res.text();
          if (body.length > (request.method === "eth_call" ? 132000 : 1500000))
            throw Error("Reply too large.");
          const response = JSON.parse(body);
          // Public pools may send successive calls to nodes at different heights.
          // Repeat only explicit availability errors, without advancing the pin.
          if (
            response?.jsonrpc === "2.0" &&
            response.id === request.id &&
            !("result" in response) &&
            response.error &&
            typeof response.error.message === "string" &&
            /^(?:header not found|unknown block|missing trie node|state is not available|rate limit exceeded|request timed out|too many requests|resource unavailable)\b/i.test(
              response.error.message,
            )
          ) {
            throw Error("RPC temporarily unavailable.");
          }
          return response;
        })(),
        45000,
      );
    // Retry a failed HTTP exchange once on the same private route. Never retry a verdict.
    let reply: unknown;
    let attempts = 1;
    try {
      reply = await attempt();
    } catch {
      signal?.throwIfAborted();
      attempts = 2;
      progress(stage, 2);
      reply = await attempt();
    }
    signal?.throwIfAborted();
    return {
      request,
      reply,
      attempts,
      ms: Math.round(performance.now() - start),
    };
  });
}
export async function reconstruct(record: Review) {
  if (record.headers.length !== 2 || record.frames.length !== 3)
    throw Error("Incomplete record.");
  const queue = [record.headers[0], ...record.frames, record.headers[1]];
  const actual = await collect(record.chain, record.query, async (request) => {
    const item = queue.shift();
    if (
      !item ||
      JSON.stringify(request) !== JSON.stringify(item.request) ||
      !Number.isSafeInteger(item.ms) ||
      item.ms < 0
    )
      throw Error("Review request differs.");
    return item;
  });
  if (
    JSON.stringify(record.snapshot) !== JSON.stringify(actual.snapshot) ||
    JSON.stringify(record.pin) !== JSON.stringify(actual.pin)
  )
    throw Error("Reported result differs.");
  return actual;
}
export const routeSummary = ({ chain, pin, headers, frames }: Review) => ({
  chain,
  endpoint: endpoints[chain],
  pin,
  steps: [headers[0], ...frames, headers[1]].map(
    ({ request, ms, attempts }) => ({
      id: request.id,
      method: request.method,
      ms,
      attempts,
    }),
  ),
});
