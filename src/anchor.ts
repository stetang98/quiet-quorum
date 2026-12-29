export type Chain = 97 | 5611;
export type Anchor = {
  chain: Chain;
  block: string;
  hash: string;
  timestamp: number;
  method: string;
};
export type Rpc = (method: string, params: unknown[]) => Promise<unknown>;

function methodFor(chain: Chain) {
  // BSC returns the higher of the fast-finalized height and the probabilistic
  // height selected by -2. Neither RPC response proves consensus to the client.
  if (chain === 97)
    return "eth_getFinalizedHeader(-2) · fast finality or ≥2/3 validator threshold";
  if (chain === 5611) return 'eth_getBlockByNumber("finalized", false)';
  throw Error("Unsupported testnet for block anchoring.");
}

function quantity(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^0x[1-9a-fA-F][0-9a-fA-F]{0,15}$/.test(value)
  )
    throw Error("Expected a positive block quantity in hexadecimal.");
  return BigInt(value);
}

function blockData(block: string, hash: unknown, timestamp: number) {
  // Both clients accept explicit block numbers through signed int64.
  if (
    typeof block !== "string" ||
    !/^[1-9][0-9]{0,18}$/.test(block) ||
    BigInt(block) > (1n << 63n) - 1n
  )
    throw Error("Invalid block height.");
  if (
    typeof hash !== "string" ||
    !/^0x[0-9a-fA-F]{64}$/.test(hash) ||
    /^0x0{64}$/.test(hash)
  )
    throw Error("Invalid block hash.");
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0)
    throw Error("Invalid block timestamp.");
  return { block, hash: hash.toLowerCase(), timestamp };
}

async function readBlock(rpc: Rpc, method: string, params: unknown[]) {
  if (typeof rpc !== "function") throw Error("Expected an RPC function.");
  const result = await rpc(method, params);
  if (!result || typeof result !== "object" || Array.isArray(result))
    throw Error("RPC returned no valid block.");
  const { number, hash, timestamp } = result as Record<string, unknown>;
  return blockData(
    quantity(number).toString(),
    hash,
    Number(quantity(timestamp)),
  );
}

export async function anchor(chain: Chain, rpc: Rpc): Promise<Anchor> {
  const method = methodFor(chain);
  const data =
    chain === 97
      ? await readBlock(rpc, "eth_getFinalizedHeader", [-2])
      : await readBlock(rpc, "eth_getBlockByNumber", ["finalized", false]);
  return { chain, ...data, method };
}

export async function confirm(a: Anchor, rpc: Rpc): Promise<void> {
  if (
    !a ||
    typeof a !== "object" ||
    Array.isArray(a) ||
    a.method !== methodFor(a.chain)
  )
    throw Error("Invalid block anchor.");
  const { block, hash, timestamp } = blockData(a.block, a.hash, a.timestamp);
  const current = await readBlock(rpc, "eth_getBlockByNumber", [
    `0x${BigInt(block).toString(16)}`,
    false,
  ]);
  if (
    current.block !== block ||
    current.hash !== hash ||
    current.timestamp !== timestamp
  )
    throw Error("Pinned block changed. Start a fresh review.");
}
