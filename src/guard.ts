import { network } from "./safe";
export function installGuard() {
  const protect = (url: string) => {
    if (new URL(url, location.href).hostname === new URL(network).hostname)
      throw new Error("Direct RPC blocked by Quiet Quorum.");
  };
  const native = window.fetch.bind(window);
  const open = XMLHttpRequest.prototype.open;
  window.fetch = (input, init) => {
    try {
      protect(input instanceof Request ? input.url : String(input));
    } catch (err) {
      return Promise.reject(err);
    }
    return native(input, init);
  };
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    ...args: Parameters<typeof open>
  ) {
    protect(String(args[1]));
    return open.apply(this, args);
  } as typeof open;
  return async () => {
    let fetchBlocked = false,
      xhrBlocked = false;
    try {
      await window.fetch(network, {
        method: "HEAD",
        redirect: "error",
        credentials: "omit",
      });
    } catch (e) {
      fetchBlocked =
        e instanceof Error && e.message.startsWith("Direct RPC blocked");
    }
    try {
      new XMLHttpRequest().open("HEAD", network);
    } catch (e) {
      xhrBlocked =
        e instanceof Error && e.message.startsWith("Direct RPC blocked");
    }
    return fetchBlocked && xhrBlocked;
  };
}
