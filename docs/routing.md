# Quiet Quorum · Nym routing report

[Open the app](https://stetang98.github.io/quiet-quorum/) · [Paired testnet calls](../evidence/pair.json) · [Nine timing pairs](../evidence/sessions.json) · [Hosted browser run](../evidence/public-browser.json)

**A reviewer wants to check two signing policies without sending their own IP to either RPC or sharing the team's checklist.** The browser runs every live chain read through [mix-fetch 3.1.2](https://nym.com/docs/developers/mix-fetch) and mix-tunnel 0.3.7. No browser option sends those reads directly. Both fictional examples can be decoded locally from the downloaded bundle.

## Outbound inventory

| Destination and trigger                                                                                                       | Route                                | Information available                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| stetang98.github.io on page load, first live check and video playback                                                         | Direct HTTPS                         | HTML, fonts, scripts, worker code, icon and video. The host sees the connection. The app puts no wallet data in the URL.                                                                          |
| validator.nymtech.net on setup and optional exit comparison                                                                   | Direct HTTPS                         | SDK topology discovery and a public exit listing. The directory sees the connection. The comparison downloads a listing and matches locally without a wallet or IP search parameter.              |
| Nym entry gateway chosen by the SDK                                                                                           | Direct WSS                           | Entry sees the source address and encrypted tunnel traffic. Host selection varies. The SDK can keep gateway identity in browser storage.                                                          |
| DNS for protected destinations                                                                                                | SDK tunnel                           | The SDK resolves the destination in the tunnel, with its own cache. DNS for initial page, direct diagnostics and bootstrap follows the host environment. We made no packet-level DNS measurement. |
| [BSC Testnet](https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/json-rpc-endpoint/) 97 · bsc-testnet.bnbchain.org | Nym to HTTPS                         | Five JSON-RPC requests for a BSC review. The endpoint sees timing, the exit address and the proposed setup or public Safe address.                                                                |
| [opBNB Testnet](https://docs.bnbchain.org/bnb-opbnb/get-started/network-info/) 5611 · opbnb-testnet.publicnode.com            | Nym to HTTPS                         | Five equivalent requests for an opBNB review with a different finality selector. A paired check reads BSC first.                                                                                  |
| api.ipify.org on **Check my route** only                                                                                      | One direct HTTPS GET and one via Nym | The echo service can associate the two observations by time. Both calls use the same IPv4-only JSON URL. Neither sends chain data or requires a wallet.                                           |
| GitHub source and method links                                                                                                | Direct navigation on click           | Referrer suppressed. No address parameters.                                                                                                                                                       |
| Expected policy, comparison, saved examples and downloads                                                                     | Local                                | Result JSON contains query inputs and responses, with reduced header fields. Treat it as sensitive. Route JSON omits addresses, calldata and IPs. No telemetry.                                   |
| Separate Node benchmark commands                                                                                              | Direct and Nym                       | Fixed public BSC inputs and an opt-in IP check. These CLI baselines do not run inside a page visit.                                                                                               |

A proposed roster can contain the same addresses as the private checklist. Both RPC providers can observe the calls, and colluding observers might correlate timing. No signing, transaction broadcast or on-chain privacy claim.

## What the endpoints answered

In a [two-chain recording](../evidence/pair.json), both rehearsals required two signatures, but the third owner differed. The [reader](../src/review.ts) requests `eth_getFinalizedHeader(-2)` on BSC and `eth_getBlockByNumber("finalized", false)` on opBNB. [Selection semantics differ](cross-chain.md). The two heights are independent.

At each height, three explicit `eth_call` requests run [Multicall3](../src/safe.ts). The first checks the network and timestamp. The second checks the factory and Safe implementation. The third reads a deployed Safe or simulates setup and reads back the owner policy. A final `eth_getBlockByNumber` at the original height must agree on hash, height and timestamp. A failed check clears the live verdict for the whole comparison. Consistent replies cannot establish independent consensus, physical key control or recency since a rotation.

**Reproduce offline.** Run `npx tsx --test tests/review.test.ts`. The test regenerates requests and decodes both recordings. Mutating the final hash or the claimed result fails the check. `npm run pair` collects a separate Nym-only capture under `.tmp/pair.json`.

## Egress and direct-read checks

1. Choose **Check my route** to opt in. The [probe](../src/session.ts) uses the active SDK session, validates both IPv4 replies from [ipify](https://api.ipify.org/?format=json) and compares them before redaction. Both the direct and routed IPs are withheld. If different, the app checks for an advertised IPR exit using [Nym’s directory](https://validator.nymtech.net/api/api-docs/openapi.json). Missing or incomplete directory data is inconclusive. A listed address supports attribution for the echo only. We have no RPC server logs.
2. [The startup guard](../src/guard.ts) checks page fetch and XHR for both hosts, then repeats before reviews. [The transport](../src/route.ts) requires a ready tunnel, a fixed endpoint, POST and disabled redirects. An unsuccessful HTTP exchange or explicit transient availability response can trigger one retry on the same private route with the same request and block. An RPC error or policy mismatch never triggers a direct request.
3. The [browser check](../scripts/browser-proof.ts) retains native fetch before the guard loads. It attempts a bodyless direct HEAD to both RPC hosts, requires enforced `connect-src` violations, and checks normal external HTTPS origins before the optional echo. [CSP](../index.html) permits the host, Nym directory, opt-in ipify and WSS. WSS remains broad for dynamic gateway selection. Browser extensions, modified page code and OS-level observation are outside this check. See [Nym’s browser guide](https://nym.com/docs/developers/browser-routing).
4. [Browser tests](../e2e/pair.spec.ts) exercise unavailable SDK, cancellation, redaction and per-chain input selection. A rejected Safe read leaves the ready tunnel available for the corrected address. Stop review suppresses its result and further steps. An in-flight request may finish. Reload for a dead session.

## Filmed run

The [browser trace](../evidence/browser.json) covers Chrome 159 and the production build on localhost on 29 December 2026. The initial corrected proposal took 67.974 s including setup. An intentional read of a non-Safe produced no verdict. Replacing it with the [EquiliBot example](https://github.com/UjjwalCodes01/Equilibot/blob/7b3ebe796da1dc08710df6783de4c0c3bbc9c382/README.md#L130-L142) worked in the same tab in 7.876 s. The paired rehearsal took 24.655 s at BSC 151,231,694 and opBNB 238,825,631. The hash and timing for each read appear in the trace. No direct RPC appeared. The optional echo observed different IPs. Its exit was **not matched** in the listing for this run. The [video](https://stetang98.github.io/quiet-quorum/demo.mp4) uses edited screen captures with wait times shortened and Sound-generated English narration.

## Hosted verification

On 29 December 2026 we tested [the deployed bundle](https://github.com/stetang98/quiet-quorum/tree/60f3ba209c5162623522d3c06efcf3ee94dd3fcf) from [source 0e34c02](https://github.com/stetang98/quiet-quorum/tree/0e34c024e0b14a6429978c631f6c5d01fc4c0d8d). The [desktop trace](../evidence/public-browser.json) recorded both enforced CSP blocks. During the normal reviews Chrome's page requests showed only the Nym directory as external HTTPS. ipify appeared after the optional test.

| Chrome 159 on GitHub Pages           | Testnet blocks                        | Wall time | Result                                          |
| ------------------------------------ | ------------------------------------- | --------: | ----------------------------------------------- |
| First rehearsal, cold                | BSC 151,232,631                       |  40.173 s | Two signatures and all owners matched           |
| Corrected deployed address, same tab | BSC 151,232,665                       |   8.696 s | Owner matched, enabled module detected          |
| Paired rehearsal, warm               | BSC 151,232,685 and opBNB 238,827,503 |  32.338 s | Both needed two signatures. One owner differed. |

The [separate 390 × 844 mobile emulation](../evidence/mobile-browser.json) reached the same paired verdict on BSC 151,232,692 and opBNB 238,827,503. The hosted desktop and mobile IPs changed in their respective echo comparisons. Neither routed address matched the public list in those checks. The files retain the comparison and timings without the addresses. These runs demonstrate application behavior and changed echo egress. They cannot independently identify the source IP seen by either RPC.

## Paired latency

On 29 December 2026 the [measurement script](../scripts/sessions.ts) started three independent Node processes on one machine and created three tunnels. All three validated echoes changed. All nine alternating pairs matched on business data with zero failed pairs in this run. Different heights and timestamps are expected. The [raw summary](../evidence/sessions.json) includes every attempt and setup cost.

| Median milliseconds across nine pairs               | Direct |    Nym |
| --------------------------------------------------- | -----: | -----: |
| Chain ID, block and timestamp                       |  1,396 |  1,227 |
| Proxy creation code, singleton version and chain ID |    296 |  2,836 |
| Simulated creation and policy readback              |    462 |  2,772 |
| Total for the three reads                           |  2,155 | 10,396 |

The total is the median of per-run sums. Median cold setup was **16,772 ms** extra. Echo and setup are excluded. This benchmark isolates the same three BSC contract flows as the [initial three pairs](../evidence/latency.json) and [original raw capture](../evidence/rehearsal.json). It excludes both header calls and all opBNB time. First-use effects, caching and shared routes matter. These small samples cannot predict a user's wait.

Development runs also encountered intermittent tunnel timeouts and an unavailable opBNB endpoint at opbnb-testnet-rpc.bnbchain.org. The current app uses the PublicNode endpoint listed above. One hosted run also stopped at the opBNB factory check without returning a combined verdict. Its exact failure cause was not recorded. The paired benchmark is separate from browser reliability testing. Recorded examples remain usable when a live request fails.

## Reproduce online

From a [clean checkout](../README.md#reproduce), `npx tsx scripts/sessions.ts` writes `.tmp/sessions.json`. `npm run medians` reproduces the single-tunnel method. Both use direct requests for comparison. `npm run proof` runs the live browser path at localhost port 47886, including a deliberately invalid address, its correction, the pair and an opt-in echo. `npm run proof -- --public` targets GitHub Pages. For the matrix, compare the two third-owner rows and the two hashes in the downloaded files. All observations depend on the public services being up.
