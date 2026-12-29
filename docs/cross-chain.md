# Can a retired key still co-sign payroll?

Suppose a treasury replaces one of three keys and keeps its **2 of 3** rule on both networks. Before the first payroll after the rotation, a signer needs to check that each Safe lists the replacement and excludes the retired key. The old key could still count toward approval on one chain even if both screens show the same address and **2 of 3**.

## How the rosters diverge

[Safe’s counterfactual deployment guide](https://help.safe.global/articles/9317165368-deploying-a-multi-chain-safe) explains how to reserve the same address across compatible networks. Adding a network later reuses the **initial** owners, threshold and modules. If the treasury rotated a key before adding that network, the new deployment can start with the retired key. Later [owner and threshold changes](https://help.safe.global/articles/9629761095) take effect on the chain where the transaction executes.

[Curve’s November 13, 2026 deployment manifest](https://github.com/curvefi/emergency-msig-crosschain/blob/e55cedfae2c2ccf2c2f6f7f81f2c207744e762ac/data/curve-multisig.json) marks BNB Smart Chain (BSC) as `synced` and Etherlink as `outdated_owners` at the same Safe address. Etherlink still required five of nine signatures, but two owners differed from Curve’s Ethereum baseline. Across 30 entries, Curve marked 10 as having outdated owners and one as unreachable. The snapshot leaves the cause and current state unknown.

## What to compare

[Safe’s Security Hub](https://help.safe.global/articles/6128275759-security-hub) checks signer consistency across networks and shows configuration history. [Curve’s scripts](https://github.com/curvefi/emergency-msig-crosschain) validate its deployments against the Emergency DAO’s policy. Quiet Quorum lets a signer enter an independently approved roster and threshold locally in the browser, without connecting a wallet. That separate reference matters because **both chains could agree on the old roster**.

Use public test data only. A deployment rehearsal shows the initial setup. To check a rotation, compare each deployed Safe’s full owner addresses and threshold with the approved policy. Pause if either field differs or either read fails. Even a match leaves the payment details and [module permissions](https://docs.safefoundation.org/smart-account/modules) to review.

Quiet Quorum routes live reads through [Nym](https://nym.com/blog/bnb-chain-privacy-nym) to reduce exposure of the signer’s IP address. RPC providers still see the queries and their timing.

## What the two blocks mean

[Safe’s 1.4.1 factory registry](https://raw.githubusercontent.com/safe-global/safe-deployments/main/src/assets/v1.4.1/safe_proxy_factory.json) lists both testnets. Each has its own block history.

- **[BSC Testnet](https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/bsc-api-list/) (97).** `eth_getFinalizedHeader(-2)` returns the higher of two heights. One comes from fast finality. The other uses confirmations from at least two thirds of validators. That probabilistic estimate can be ahead of fast finality and still carries some risk of reversal.
- **[opBNB Testnet](https://docs.bnbchain.org/bnb-opbnb/faq/protocol-faqs/) (5611).** `eth_getBlockByNumber("finalized", false)` selects an L2 block committed to BSC whose corresponding BSC block has finalized. It can lag the sequencer’s latest block.

[Rechecking each block’s hash and timestamp](../src/anchor.ts) can detect a changed header. The two observations can cover different times, and both depend on honest RPC responses. If a snapshot predates the rotation, check again after it catches up.
