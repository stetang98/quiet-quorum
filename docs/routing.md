# Quiet Quorum · Nym routing report

[Review](https://stetang98.github.io/quiet-quorum/) · [Recorded responses](../evidence/rehearsal.json) · [Paired samples](../evidence/latency.json) · [Browser check](../evidence/browser.json)

## What leaves the browser

| Flow | Path | Reason and visible information |
|---|---|---|
| Page, fonts, icon, scripts and optional pitch | Direct HTTPS to the page origin | Bootstrap and same-origin static media. The host sees the visit. No address, policy, query string or analytics payload is added. Fonts and the SDK are bundled. |
| Directory lookup | Direct HTTPS to validator.nymtech.net | Nym topology and gateway discovery precede the tunnel. The directory sees the client's connection. |
| Gateway | Direct WSS to the Nym gateway chosen by the SDK | Encrypted transport into the network. The entry sees the source IP. Gateway hosts rotate. The browser permits WSS for this reason. |
| Block, factory and policy requests | Nym mixnet to https://bsc-testnet.bnbchain.org/ | Three HTTPS POSTs through mix-fetch 3.1.2 and mix-tunnel 0.3.7. The RPC sees an exit IP and the payload. TLS inside the tunnel terminates at the RPC endpoint. |
| Local brief, replay, comparison and JSON download | Local only | No upload. A saved report contains the proposal or wallet and returned data. Treat it as sensitive. |
| Source and method links | User-initiated direct navigation to GitHub | The browser suppresses referrers. No wallet data is inserted in a link. |
| Separate CLI benchmarks | Both direct and Nym | The same public rehearsal is sent on both paths. api.ipify.org compares IPv4 egress. This is opt-in diagnostic traffic outside the app. |

[Transport code](../src/route.ts) · [Nym browser guidance](https://nym.com/docs/developers/browser-routing) · [SDK](https://nym.com/docs/developers/mix-fetch)

## What we observed

On 28 December 2026 the [three-pair experiment](../scripts/medians.ts) returned identical business fields in every pair. An earlier [single capture](../scripts/benchmark.ts) records the raw requests and replies. The current block and timestamp naturally differed across paths. A pair uses the same synthetic signers, threshold and salt. Each review pins its own block. The order alternates direct first, Nym first, direct first. No failed pairs in these three attempts.

| Real flow, median milliseconds | Direct | Nym |
|---|---:|---:|
| Multicall3 chain ID, block and timestamp | 1,530 | 911 |
| Factory proxy code, singleton version and chain ID | 304 | 1,735 |
| Simulated creation plus policy readback | 465 | 1,971 |
| Total per full review | 2,287 | 4,990 |

The last row is the median of sums. Nym setup took 14,286 ms once, excluded along with echo time. First-use effects, path order and caching matter. The first Nym block request took 6,708 ms. These are small, single-device, single-tunnel observations. No general speed or anonymity claim follows.

**Egress.** We compared both validated IPv4 strings in memory at the same echo service. They differed in both experiments. Published records contain the Boolean only. For a private side-by-side inspection, run `npm run benchmark -- --show-ip` locally and keep terminal output private. The echo establishes a changed source for its own request. The shared SDK, application transport and independent browser checks connect this observation to the RPC flow. We have no access to RPC server logs.

## Public browser reproduction

A [second run against the hosted site](../evidence/public-browser.json) exercised Chrome’s direct-RPC block, then a 2-of-3 proposal at block 151,137,790 and the public demo wallet at block 151,137,802. End-to-end wall times from pressing Check were 33.407 s with setup and 4.670 s with the same warm tunnel. The second read reported an enabled module. The film shows an earlier local production build reading Testnet. These two browser runs are separate from the paired Node CLI benchmark.

## Detecting accidental direct reads

1. [The startup guard](../src/guard.ts) intercepts window fetch and XMLHttpRequest for the RPC host. The app checks both before live reads. The client accepts only the preset HTTPS endpoint and POST with redirects disabled. It has no direct fallback.
2. [The page policy](../index.html) limits HTTP connections to the site and Nym directory, allows WSS gateways and restricts worker, script, image and frame sources. In Chrome the [browser proof](../scripts/browser-proof.ts) retained the native fetch before installing the guard and attempted a bodyless HEAD to the RPC origin. Chrome emitted an enforced `connect-src` violation. Both subsequent live reads succeeded under the same CSP. The only other direct HTTPS origin observed during those reads was the Nym directory. The SDK reported a WSS gateway.
3. [The offline browser tests](../e2e/review.spec.ts) deny the lazy SDK load and assert that the preceding result is cleared, no direct request takes its place and the recorded example can be restored. The app never prompts for a wallet.
4. A browser guard cannot constrain arbitrary extensions or modified JavaScript. WSS remains a deliberate broad exception for SDK gateway choice. Node CLI comparisons do not inherit browser CSP. The SDK may use local storage for its gateway identity. Timing, application data and page-host access remain observable.

## Re-run

`npm run benchmark` writes a new `.tmp/rehearsal.json`. `npm run medians` writes `.tmp/latency.json` and fails if it cannot obtain three valid pairs in five attempts. `npm run proof` checks the production build served on port 47886. See the [README](../README.md) for setup. Use a fresh Chrome session. Leave the tab open while Nym connects. No user-supplied addresses are accepted by the command-line comparisons.
