import {
  concat,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  getContractAddress,
  isAddress,
  keccak256,
  pad,
  parseAbi,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";

export const network = "https://bsc-testnet.bnbchain.org/";
export const opNetwork = "https://opbnb-testnet.publicnode.com/";
export const endpoints = { 97: network, 5611: opNetwork } as const;
export const multicall: Address = "0xca11bde05977b3631167028862be2a173976ca11";
export const factory: Address = "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67";
export const singleton: Address = "0x41675C099F32341bf84BFc5382aF534df5C7461a";
export const handler: Address = "0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99";
const proxyHash =
  "0x1856e0ee08399d74e0ea0b03adca210aeade6f748969ac023cdcb4dd62dcaf5f";
const sentinel: Address = "0x0000000000000000000000000000000000000001";
export const example: Address[] = [
  "0x4b0261c868cDe985aAc47E8c595269b1360689B7",
  "0x03210abCab732D8FE3e4E7DDc1893123fBb88b2d",
  "0x6c37c18DD1F0672406a280370777C32487c9A9eE",
];
export const demoAddress: Address =
  "0x19223058050D2C91E6e42158f0760340Fb3D41C3";
type Plan = { kind: "plan"; owners: Address[]; required: number; salt: string };
export type Query = Plan | { kind: "existing"; address: Address };
export const sample: Plan = {
  kind: "plan",
  owners: example,
  required: 1,
  salt: "73517",
};
export const flows = ["Chain & block", "Safe factory", "Signer policy"];
export type Request = {
  id: number;
  method: "eth_call";
  params: [{ to: Address; data: Hex }, string];
  jsonrpc: "2.0";
};
export type Send = (request: Request) => Promise<unknown>;
export type Snapshot = {
  block: string;
  timestamp: number;
  version: string;
  address: Address;
  deployed: boolean;
  owners: Address[];
  required: number;
  nonce: string;
  firstModule: Address | null;
  implementation: Address;
};
const abi = parseAbi([
  "function aggregate((address target, bytes callData)[] calls) payable returns (uint256 blockNumber, bytes[] returnData)",
  "function getChainId() view returns (uint256)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
  "function proxyCreationCode() pure returns (bytes)",
  "function VERSION() view returns (string)",
  "function setup(address[] owners,uint256 threshold,address to,bytes data,address fallbackHandler,address paymentToken,uint256 payment,address paymentReceiver)",
  "function createProxyWithNonce(address singleton,bytes initializer,uint256 saltNonce) returns (address)",
  "function getThreshold() view returns (uint256)",
  "function getOwners() view returns (address[])",
  "function nonce() view returns (uint256)",
  "function getModulesPaginated(address start,uint256 pageSize) view returns (address[] array,address next)",
  "function masterCopy() view returns (address)",
]);
export function address(input: string) {
  if (
    typeof input !== "string" ||
    !isAddress(input) ||
    [zeroAddress, sentinel].includes(input as Address)
  )
    throw Error("Use a valid, non-reserved EVM address.");
  return getAddress(input);
}
export function roster(owners: readonly string[], required: number) {
  if (
    !Number.isInteger(required) ||
    !Array.isArray(owners) ||
    owners.length > 32 ||
    required < 1 ||
    required > owners.length
  )
    throw Error("Choose 1–32 signers and a threshold within that group.");
  const clean = owners.map(address);
  if (new Set(clean).size !== clean.length)
    throw Error("Each signer must appear only once.");
  return { owners: clean, required };
}
export function plan(owners: string[], required: number, salt: string): Plan {
  if (!/^(0|[1-9][0-9]{0,77})$/.test(salt) || BigInt(salt) >= 2n ** 256n)
    throw Error("Enter a decimal salt from 0 through 2²⁵⁶ − 1.");
  return { kind: "plan", ...roster(owners, required), salt };
}
export function compare(
  brief: ReturnType<typeof roster>,
  observed: ReturnType<typeof roster>,
) {
  const added = observed.owners.filter((x) => !brief.owners.includes(x));
  const missing = brief.owners.filter((x) => !observed.owners.includes(x));
  return {
    added,
    missing,
    delta: observed.required - brief.required,
    match:
      !added.length && !missing.length && observed.required === brief.required,
  };
}
export function parseResult(id: number, output: unknown): Hex {
  const r = output as {
    result: string;
    id: number;
    jsonrpc: string;
    error?: unknown;
  };
  if (
    !r ||
    r.jsonrpc !== "2.0" ||
    r.id !== id ||
    r.error !== undefined ||
    typeof r.result !== "string" ||
    r.result.length > 131074 ||
    !/^0x([a-fA-F0-9]{2})+$/.test(r.result)
  )
    throw Error(
      "RPC reply failed validation. Check the testnet Safe, salt and connection.",
    );
  return r.result as Hex;
}
type View =
  | "getChainId"
  | "getCurrentBlockTimestamp"
  | "proxyCreationCode"
  | "VERSION"
  | "getOwners"
  | "getThreshold"
  | "nonce"
  | "masterCopy";
const call = (target: Address, functionName: View) => ({
  target,
  callData: encodeFunctionData({ abi, functionName }),
});
export async function inspect(
  q: Query,
  send: Send,
  pin?: { chain: 97 | 5611; block: string; timestamp: number },
): Promise<Snapshot> {
  const expected = BigInt(pin?.chain ?? 97);
  const query =
    q.kind === "plan"
      ? plan(q.owners, q.required, q.salt)
      : { kind: "existing" as const, address: address(q.address) };
  async function batch(
    id: number,
    calls: { target: Address; callData: Hex }[],
    block?: bigint,
  ) {
    const data = encodeFunctionData({
      abi,
      functionName: "aggregate",
      args: [calls],
    });
    const raw = await send({
      id,
      jsonrpc: "2.0",
      method: "eth_call",
      params: [
        { to: multicall, data },
        block === undefined ? "latest" : toHex(block),
      ],
    });
    const [height, values] = decodeFunctionResult({
      abi,
      functionName: "aggregate",
      data: parseResult(id, raw),
    });
    if (
      values.length !== calls.length ||
      height < 1n ||
      (block !== undefined && height !== block)
    )
      throw Error("Mixed or invalid BSC blocks. Start a fresh review.");
    return { height, values };
  }
  const { height, values: head } = await batch(
    1,
    [
      call(multicall, "getChainId"),
      call(multicall, "getCurrentBlockTimestamp"),
    ],
    pin ? BigInt(pin.block) : undefined,
  );
  if (
    decodeFunctionResult({ abi, functionName: "getChainId", data: head[0] }) !==
    expected
  )
    throw Error("Wrong network. Check the selected BNB testnet.");
  const timestamp = Number(
    decodeFunctionResult({
      abi,
      functionName: "getCurrentBlockTimestamp",
      data: head[1],
    }),
  );
  if (
    !Number.isSafeInteger(timestamp) ||
    timestamp <= 0 ||
    timestamp > 8640000000000
  )
    throw Error("Bad block time.");
  if (pin && pin.timestamp !== timestamp)
    throw Error("Block header timestamp does not match the call.");
  const { values: meta } = await batch(
    2,
    [
      call(factory, "proxyCreationCode"),
      call(singleton, "VERSION"),
      call(factory, "getChainId"),
    ],
    height,
  );
  const code = decodeFunctionResult({
    abi,
    functionName: "proxyCreationCode",
    data: meta[0],
  });
  if (
    keccak256(code) !== proxyHash ||
    decodeFunctionResult({ abi, functionName: "VERSION", data: meta[1] }) !==
      "1.4.1" ||
    decodeFunctionResult({ abi, functionName: "getChainId", data: meta[2] }) !==
      expected
  )
    throw Error("Unexpected Safe factory, chain or implementation version.");
  let wallet: Address;
  const calls: { target: Address; callData: Hex }[] = [];
  if (query.kind === "plan") {
    const init = encodeFunctionData({
      abi,
      functionName: "setup",
      args: [
        query.owners,
        BigInt(query.required),
        zeroAddress,
        "0x",
        handler,
        zeroAddress,
        0n,
        zeroAddress,
      ],
    });
    const salt = keccak256(
      concat([keccak256(init), toHex(BigInt(query.salt), { size: 32 })]),
    );
    wallet = getContractAddress({
      opcode: "CREATE2",
      from: factory,
      bytecode: concat([code, pad(singleton, { size: 32 })]),
      salt,
    });
    calls.push({
      target: factory,
      callData: encodeFunctionData({
        abi,
        functionName: "createProxyWithNonce",
        args: [singleton, init, BigInt(query.salt)],
      }),
    });
  } else wallet = query.address;
  calls.push(
    call(wallet, "masterCopy"),
    call(wallet, "VERSION"),
    call(wallet, "getOwners"),
    call(wallet, "getThreshold"),
    call(wallet, "nonce"),
    {
      target: wallet,
      callData: encodeFunctionData({
        abi,
        functionName: "getModulesPaginated",
        args: [sentinel, 1n],
      }),
    },
  );
  const { values } = await batch(3, calls, height);
  if (
    query.kind === "plan" &&
    decodeFunctionResult({
      abi,
      functionName: "createProxyWithNonce",
      data: values[0],
    }) !== wallet
  )
    throw Error("Predicted and returned addresses differ.");
  const [m, v, o, t, n, p] = values.slice(-6);
  const implementation = address(
      decodeFunctionResult({ abi, functionName: "masterCopy", data: m }),
    ),
    version = decodeFunctionResult({ abi, functionName: "VERSION", data: v });
  const { owners, required } = roster(
    decodeFunctionResult({ abi, functionName: "getOwners", data: o }),
    Number(
      decodeFunctionResult({ abi, functionName: "getThreshold", data: t }),
    ),
  );
  const nonce = decodeFunctionResult({
    abi,
    functionName: "nonce",
    data: n,
  }).toString();
  const [mods, next] = decodeFunctionResult({
    abi,
    functionName: "getModulesPaginated",
    data: p,
  });
  if (mods.length > 1 || (!mods.length && next !== sentinel))
    throw Error("Unexpected module list.");
  const firstModule = mods.length ? address(mods[0]) : null;
  if (
    query.kind === "plan" &&
    (version !== "1.4.1" ||
      implementation !== singleton ||
      nonce !== "0" ||
      firstModule ||
      !compare(query, { owners, required }).match)
  )
    throw Error("Unexpected rehearsal state.");
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Unsupported version.");
  return {
    block: height.toString(),
    timestamp,
    version,
    address: wallet,
    deployed: query.kind === "existing",
    owners,
    required,
    nonce,
    firstModule,
    implementation,
  };
}
