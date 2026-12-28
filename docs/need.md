# Quiet Quorum — Who can approve the next payment?

A treasury Safe can still show **3 of 5** after a planned key rotation, even if the outgoing key remains and its replacement is missing. Before signing payroll, would a treasurer wait longer to check the roster without exposing their IP address to the RPC provider?

## Evidence from multisig operations

[Curve’s Emergency DAO tooling](https://github.com/curvefi/emergency-msig-crosschain) compares owners and thresholds across chains against an Ethereum Safe and records mismatches separately from failed reads. Its [deployment manifest](https://raw.githubusercontent.com/curvefi/emergency-msig-crosschain/main/data/curve-multisig.json) lists a synchronized Safe on BNB Smart Chain (chain 56) in the November 13, 2026 snapshot. [Safe’s deployment registry](https://raw.githubusercontent.com/safe-global/safe-deployments/main/src/assets/v1.4.1/safe.json) also lists version 1.4.1 on chain 56.

[Optimism’s council multisig policy](https://gov.optimism.io/t/optimism-collective-multisig-security-policy-v1/9541) sets default thresholds and avoids associating individual members with signing keys despite public membership. These practices support checking authority and limiting attribution. Demand for combining them before signing remains untested.

## What a read reveals

A BNB Smart Chain [`eth_call`](https://www.quicknode.com/docs/bnb-smart-chain/eth_call) can reveal the Safe in the target field or inside batch calldata. On a direct connection, [the RPC provider can see that address alongside the caller’s IP](https://www.quicknode.com/blog/ethereum-privacy-by-default). A lookup shows interest in a treasury without proving the caller is a signer.

Retention varies. [WalletZero’s privacy policy](https://walletzero.io/legal/privacy) says its backend logs can link IPs to wallet addresses in request paths. [Consensys said in 2022](https://consensys.io/blog/consensys-data-retention-update) that Infura did not store wallet account addresses for MetaMask reads. [Safe’s policy](https://safe.global/privacy) lists IP, Safe and signer addresses for analytics and excludes IP storage for EU users in that context. Safe also says its backend forwards no user IPs to node providers.

## What the extra step buys

[Safe’s Security Hub](https://help.safe.global/articles/6128275759-security-hub) already shows configuration history. [Safenet](https://help.safe.global/en/articles/5038961301-what-safenet-checks-and-what-the-results-mean) checks proposed transactions starting with the first signature. Before anyone signs, Quiet Quorum reads [`getOwners()` and `getThreshold()`](https://raw.githubusercontent.com/safe-fndn/safe-smart-account/v1.4.1/contracts/base/OwnerManager.sol) at one block. A local report shows added and removed owners and both thresholds against the trusted brief that the reviewer enters. A match cannot validate the payment itself.

[Nym’s mixnet](https://nym.com/blog/bnb-chain-privacy-nym) adds delay to reduce exposure of the caller’s IP and obscure timing. The endpoint still sees the query. Reviewers must maintain the baseline themselves.

## Proposed pilot without outreach

The [twelve local regression cases](../tests/brief.test.ts) passed. Three each cover owner order, signer replacement, threshold changes and missing responses. This tests the comparison logic. We have no human pilot results.

In a self-guided demo, let walk-up reviewers try one case, then choose manual review, a direct RPC report or the same report through Nym for a second case. Rotate the options, show measured wait times and preselect nothing. Keep only opt-in aggregate counts on the demo device. Advance only if at least six of the first ten reviewers choose Nym and correctly identify the change. With fewer than ten, the result is inconclusive.
