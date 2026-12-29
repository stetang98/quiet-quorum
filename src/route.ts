import { inspect, network, opNetwork, type Request, type Query } from "./safe";
export type Transport = (url: string, init: RequestInit) => Promise<Response>;
export type Frame = {
  request: Request;
  reply: unknown;
  attempts?: number;
  ms: number;
};
export type Progress = (stage: number) => void;
export function timeout<T>(operation: Promise<T>, ms: number): Promise<T> {
  let handle: ReturnType<typeof setTimeout>;
  return Promise.race([
    operation,
    new Promise<never>((_, reject) => {
      handle = setTimeout(
        () => reject(Error("Time limit reached. No direct fallback.")),
        ms,
      );
    }),
  ]).finally(() => clearTimeout(handle));
}
export async function measure(
  query: Query,
  transport: Transport,
  progress: Progress = () => {},
) {
  const frames: Frame[] = [];
  const snapshot = await inspect(query, async (request) => {
    progress(request.id);
    const start = performance.now();
    const reply = await timeout(
      (async () => {
        const res = await transport(network, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "no-referrer",
          cache: "no-store",
        });
        if (res.status !== 200 || res.redirected)
          throw Error("RPC unavailable. No direct fallback.");
        const text = await res.text();
        if (text.length > 132000) throw Error("RPC reply is too large.");
        return JSON.parse(text);
      })(),
      45000,
    );
    frames.push({ request, reply, ms: Math.round(performance.now() - start) });
    return reply;
  });
  return { snapshot, frames };
}
export async function replay(query: Query, frames: Frame[]) {
  if (!Array.isArray(frames) || frames.length !== 3)
    throw Error("Expected three BSC reads.");
  return inspect(query, async (request) => {
    const frame = frames[request.id - 1];
    if (JSON.stringify(frame.request) !== JSON.stringify(request))
      throw Error("Rehearsal requests differ.");
    return frame.reply;
  });
}
export async function connect() {
  const { setupMixTunnel, getTunnelState, mixFetch } =
    await import("@nymproject/mix-fetch");
  await timeout(
    setupMixTunnel({
      forceTls: true,
      maxRedirects: 0,
      connectTimeoutMs: 90000,
    }),
    105000,
  );
  const via: Transport = async (url, init) => {
    if (
      (url !== network && url !== opNetwork) ||
      init.method !== "POST" ||
      init.redirect !== "error" ||
      (await getTunnelState()).state !== "ready"
    )
      throw Error("Mixnet route unavailable.");
    return mixFetch(url, init);
  };
  return via;
}
