import { connect, timeout } from "./route";
import { compareEgress, matchNymExit } from "./echo";

// A policy error or an unavailable RPC does not invalidate a ready tunnel.
// The SDK has a single setup per page. A dead tunnel needs a page reload.
export function createSession(open = connect) {
  let pending: ReturnType<typeof connect> | undefined;
  return async () => {
    const current = (pending ??= open());
    try {
      return await current;
    } catch (e) {
      if (current === pending) pending = undefined;
      throw e;
    }
  };
}
export const session = createSession();
export async function probe() {
  await session();
  const { mixFetch, getTunnelState } = await import("@nymproject/mix-fetch");
  if ((await getTunnelState()).state !== "ready")
    throw Error("Tunnel unavailable");
  const { exit, ...safe } = await timeout(
    compareEgress(window.fetch, mixFetch),
    95000,
  );
  const directoryMatch = exit ? await matchNymExit(exit, window.fetch) : null;
  return { ...safe, directoryMatch };
}
