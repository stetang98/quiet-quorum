import { writeFile, mkdir } from "node:fs/promises";
import { connect } from "../src/route";
import { pair, review, reconstruct } from "../src/review";

console.log =
  console.debug =
  console.info =
  console.warn =
  console.error =
    () => {};
let stage = "connecting";
try {
  const via = await connect();
  const records = [];
  for (const [i, id] of ([97, 5611] as const).entries()) {
    const result = await review(id, pair[i], via, (n) => {
      stage = id + " step " + n;
      process.stdout.write(stage + "\n");
    });
    await reconstruct(result);
    records.push(result);
  }
  await mkdir(".tmp", { recursive: true });
  await writeFile(
    ".tmp/pair.json",
    JSON.stringify({ capturedAt: new Date().toISOString(), records }, null, 2) +
      "\n",
  );
  process.stdout.write("Two testnet reviews saved to .tmp/pair.json\n");
  process.exit(0);
} catch (e) {
  process.stderr.write(
    "Failed at " +
      stage +
      " " +
      (e instanceof Error &&
      [
        "Time limit reached. No direct fallback.",
        "RPC unavailable.",
        "Mixnet route unavailable.",
        "No valid header from the selected testnet.",
      ].includes(e.message)
        ? e.message
        : "transport or validation failed") +
      "\n",
  );
  process.exit(1);
}
