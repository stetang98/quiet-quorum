# Quiet Quorum

**Two treasuries both require two signatures out of three. Only one lists the right people.**

[Try Quiet Quorum](https://stetang98.github.io/quiet-quorum/) · [66-second demo](https://stetang98.github.io/quiet-quorum/demo.mp4) · [Nym routing report](docs/routing.md) · [Dual-chain evidence](evidence/pair.json)

Before the first payroll after a key rotation, a signer needs to know whether an old key can still co-sign. Quiet Quorum compares a trusted local roster with Safe setups or deployed wallets on **BSC Testnet and opBNB Testnet**. Every live app RPC read travels through Nym. The provider sees the lookup and an exit IP. The agreed brief stays in the browser.

## Two ways to catch a mistake

1. Open the app. A saved rehearsal accepts **one** signature where the team expected two. All three addresses match.
2. Select **Compare two chains**. Both proposals say **2 of 3**. The BSC owner ending in `A9eE` is absent on opBNB, where an unexpected owner ends in `5368`. Check the full addresses in the table. These are fictional proposals with recorded testnet calls. Both examples replay locally after page load.
3. Click **Compare via Nym** for a fresh pair. Open both block details. **Save result** includes requests and replies, with headers reduced to the three checked fields. **Save route report** omits wallet addresses and calldata. Allow a minute or more for a cold tunnel. If one network fails, there is no paired verdict.
4. To try a real account, select **Review another setup → BSC Testnet → Deployed Safe → Fill public EquiliBot example**. This [third-party test case](https://github.com/UjjwalCodes01/Equilibot/blob/7b3ebe796da1dc08710df6783de4c0c3bbc9c382/README.md#L130-L142) had one matching owner and an enabled module. Its threshold alone cannot describe every way the Safe can execute. No affiliation.
5. **Route report → Check my route** optionally compares your direct and tunneled IPs with ipify. The report shows whether they differ and checks the routed address against Nym’s exit directory locally. Neither address is exported.

[Research and alternatives](docs/need.md) · [Why this matters for key rotations](docs/cross-chain.md) · [Hosted checks](docs/routing.md#hosted-verification) · [Browser script](scripts/browser-proof.ts) · [Policy tests](tests/brief.test.ts) · [Replay tests](tests/review.test.ts)

## How it works

The browser loads Nym’s `@nymproject/mix-fetch` only on demand. The [review engine](src/review.ts) requests a [BSC finality header](https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/bsc-api-list/) or [opBNB finalized L2 block](https://docs.bnbchain.org/bnb-opbnb/faq/protocol-faqs/). It pins three Multicall3 calls to that height and verifies chain ID, block height, timestamp, proxy creation-code digest and implementation version. It then asks for that block again and requires the hash and timestamp to match. Each network uses a single provider. Block times may differ. A recent rotation may still be pending.

For rehearsal, the app builds a [Safe 1.4.1](https://docs.safe.global/reference-smart-account/deployment/SafeProxyFactory) setup with the compatibility handler, zero optional setup target, no payment and the user's salt. It computes the expected CREATE2 address. Inside one `eth_call` it calls the real factory, compares the returned address, and reads the new proxy's implementation, version, owners, threshold, nonce and first module page. The temporary state disappears at the end of the RPC simulation. For deployed wallets it skips creation and reads the supplied address. Set comparison ignores ordering and reports both missing and unexpected owners.

The [official Safe package](https://www.npmjs.com/package/@safe-global/safe-contracts/v/1.4.1) supplied the creation code reference from `build/artifacts/contracts/proxies/SafeProxy.sol/SafeProxy.json`. The [registry test](tests/brief.test.ts) checks chain 97 and 5611 deployment constants against `@safe-global/safe-deployments`.

## Reproduce

Use Node 24, npm and installed Google Chrome. From a fresh checkout run

```sh
npm ci
npm test
npm run build
npm run e2e
npm run preview -- --host 127.0.0.1 --port 47886 --strictPort
```

With that preview running, use a second terminal for `npm run proof`. It uses one Nym tunnel, checks both CSP blocks, recovers from an invalid Safe, runs both chains and explicitly opts into the ipify comparison. Screenshots and a summary appear under `.tmp/local`. `npm run proof -- --public` checks GitHub Pages. The CLI benchmarks below explicitly compare **direct** and routed requests using only the built-in public test data. The web app offers no direct mode.

```sh
npm run benchmark
npm run medians
npx tsx scripts/sessions.ts
```

For the two fictional proposals, `npm run pair` uses Nym only and writes a fresh `.tmp/pair.json`. The separate `npm run sessions` command deliberately replaces `evidence/sessions.json` on success. Read [the measurement protocol](docs/routing.md) before running. The reference files in [evidence](evidence) are snapshots. They do not independently establish inclusion, endpoint honesty or a particular network path. Run the probes to check current behavior.

## Trust and limits

- Use only public test data. The provider learns addresses, proposal data, timing and repeated reads. The host sees page visits. An observer may correlate traffic. The expected roster never enters the RPC request as a comparison list, but proposed owners might be identical.
- A match means only that the reported owners and threshold agree. Guard permissions, modules beyond the first entry, signers' identities and the actual transaction require separate review. Nonstandard proxies can report arbitrary values. No transaction signing, contract auditing, fund transfers or mainnet support.
- The signed authority of an existing account can change after a read. A client timeout can leave an in-flight tunnel request running. Reload to clear a failed session.
- No paid pilot has run. The working hypothesis is that some DAO reviewers will accept extra time to reduce metadata exposure. The twelve synthetic regression cases do not measure adoption.

Built for the [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon), Nym track. AI tools assisted with research, implementation and testing. MIT for original code. Nym SDK packages use Apache-2.0. Bundled Manrope and IBM Plex Mono use the SIL Open Font License. [Third-party notices](public/licenses).
