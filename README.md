# Quiet Quorum

**Your DAO agreed to two signatures. The proposed Safe will accept one.**

[Open the review](https://stetang98.github.io/quiet-quorum/) · [Watch the 66-second pitch](https://stetang98.github.io/quiet-quorum/demo.mp4) · [Read the Nym routing report](docs/routing.md) · [See the evidence for the use case](docs/need.md)

A signer can spot the discrepancy before anyone deploys or signs. Compare an agreed owner list and threshold locally against a BNB Smart Chain Testnet Safe. Route every application RPC call through Nym, so the node sees the queried data and an exit address. The expected policy stays on the reviewer's device. No account, wallet, gas, seed phrase or backend.

## A one-minute review

1. **Open the page.** It decodes three saved RPC replies and re-creates the requests locally. In the fictional example all three addresses match, but a single signature can approve. The example uses a real contract simulation with synthetic addresses at block 151,136,077.
2. **Change the proposal.** Select **Review another setup**. Leave the local brief at two, set proposed signatures to two and choose **Check via Nym**. A first connection can take over a minute. Rehearsal uses a single read-only call for creation and inspection. Nothing is deployed.
3. **Look at an existing account.** Select **Deployed Safe** and **Fill public EquiliBot example**. At the time of recording, its one signer matched the illustrative brief and a module was enabled. Inspect any module separately. This is a public [third-party test fixture](https://github.com/UjjwalCodes01/Equilibot/blob/7b3ebe796da1dc08710df6783de4c0c3bbc9c382/README.md#L130-L142), with no partnership implied.
4. **Review the route.** See latency, egress and the direct-read guard in the report. Disconnect the network before a new lookup to test failure. No live verdict appears. The saved example can still be restored in the loaded tab.

[Public Chrome run](evidence/public-browser.json) · [Browser tests](e2e/review.spec.ts) · [Policy checks](tests/brief.test.ts)

## How it works

The browser lazily loads Nym's `@nymproject/mix-fetch`. Three HTTPS JSON-RPC requests to the [BNB Testnet endpoint](https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/json-rpc-endpoint/) call Multicall3. Each group returns its block number. The last two requests use the first block explicitly. The [review engine](src/safe.ts) validates chain 97, the Safe proxy creation-code digest and the singleton version.

For rehearsal, the app builds a [Safe 1.4.1](https://docs.safe.global/reference-smart-account/deployment/SafeProxyFactory) setup with the compatibility handler, zero optional setup target, no payment and the user's salt. It computes the expected CREATE2 address. Inside one `eth_call` it calls the real factory, compares the returned address, and reads the new proxy's implementation, version, owners, threshold, nonce and first module page. The temporary state disappears at the end of the RPC simulation. For deployed wallets it skips creation and reads the supplied address. Set comparison ignores ordering and reports both missing and unexpected owners.

The [official Safe package](https://www.npmjs.com/package/@safe-global/safe-contracts/v/1.4.1) supplied the creation code reference from `build/artifacts/contracts/proxies/SafeProxy.sol/SafeProxy.json`. The [registry test](tests/brief.test.ts) checks chain 97 deployment constants against `@safe-global/safe-deployments`.

## Reproduce

Use Node 24, npm and installed Google Chrome. From a fresh checkout run

```sh
npm ci
npm test
npm run build
npm run e2e
npm run preview -- --host 127.0.0.1 --port 47886 --strictPort
```

With that preview running, use a second terminal for `npm run proof`. It uses one real Nym tunnel for both read modes and saves screenshots and a summary under `.tmp/local`. `npm run proof -- --public` checks GitHub Pages. The CLI benchmarks below explicitly compare **direct** and routed requests using only the built-in public test data. The web app offers no direct mode.

```sh
npm run benchmark
npm run medians
```

Read [the measurement protocol](docs/routing.md) before running. The reference files in [evidence](evidence) are snapshots. They do not independently establish inclusion, endpoint honesty or a particular network path. Run the probes to check current behavior.

## Trust and limits

- Use only public test data. The provider learns addresses, proposal data, timing and repeated reads. The host sees page visits. An observer may correlate traffic. The expected roster never enters the RPC request as a comparison list, but proposed owners might be identical.
- A match means only that the reported owners and threshold agree. Guard permissions, modules beyond the first entry, signers' identities and the actual transaction require separate review. Nonstandard proxies can report arbitrary values. No transaction signing, contract auditing, fund transfers or mainnet support.
- The signed authority of an existing account can change after a read. One RPC provider supplies block data. A client timeout can leave an in-flight tunnel request running. Reload to clear a failed session.
- No paid pilot has run. The working hypothesis is that some DAO reviewers will accept extra time to reduce metadata exposure. The twelve synthetic regression cases do not measure adoption.

Built for the [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon), Nym track. AI tools assisted with research, implementation and testing. MIT for original code. Nym SDK packages use Apache-2.0. Bundled Manrope and IBM Plex Mono use the SIL Open Font License. [Third-party notices](public/licenses).
