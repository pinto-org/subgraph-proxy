# Pintostalk replay verification

Run these checks from `proxy-api` with Node 22 and the repository dependencies installed. They issue read-only GraphQL and Base RPC requests. They cannot activate a client or modify the proxy configuration.

## Before routing traffic

1. Check the isolated Base index in Pinto Farm. The [reviewed 1.13.4 package](https://github.com/pinto-org/subgraphs/pull/49) starts from launch at block 22,622,961, with no graft. Confirm the hosted manifest, CID, history retention, indexing status and dependencies. Keep the existing index and reward reference available.
2. Follow the [release checks](https://github.com/pinto-org/subgraphs/blob/a65b6a0f1a4a04527194e3bafa5d475a907ee5e0/docs/pintostalk-replay.md) for the initial Sunrise, all intervening Seasons and the 16 Base receipts. Use the validator with [same-block burn handling](https://github.com/pinto-org/subgraphs/pull/50) and save the results for review. The short check samples two Sunrises. Include the full comparison below before accepting the release.
3. Set `BASE_RPC_URL` to an HTTPS Base archive endpoint supporting historical contract calls and one-block event queries and `PINTO_REPLAY_URL` to the direct Ormi public query URL ending in `/subgraphs/pintostalk-release/1.13.4/gn`. Run the direct check.

```sh
node scripts/check-pintostalk.js direct --all-caps
```

The expected CID is `QmSsyYxM9nJi5wsQM21Ej6AWGpb4oLY1dhxNgF5GSrLnwC`. Both samples must advance within 50 blocks of a moving Base head. The check also verifies recent Sunrise data, Farmer and policy queries, Stalk, three reward checkpoints and two historical comparisons with PINTO 1.4.1 and Base. At Season 13,974 and the latest Sunrise it checks supply, Temperature, the Pod Rate derived from the preceding close, the price contract in effect and opening market cap. A new Sunrise during verification requires a fresh run.

With `--all-caps`, the script checks every market cap from 13,974 through the sampled Sunrise. It requests 250 Seasons per page and up to 25 historical PINTO snapshots per request. Use an archive provider with adequate included capacity. If the incentive alone does not explain the supply change or the cap differs from the block-end value, it reconciles the ordered mint, incentive and transfer logs with both Base supply readings. For example, [Season 18,395](https://basescan.org/tx/0xf3b1c56eb0f175fc6c888212399dfcfc3499a7df33bcc624e2f838b48d1d4e34#eventlog) burned 3,112 raw units in the same transaction after the cap was recorded. Omit the flag for a quick preflight.

The [fixture](../test/fixtures/pintostalk-rewards.js) normalizes 65 source rows to 64 accounts. Eight self-tips restore 13.93 PINTO on the publisher side. The next eight tips move 48 PINTO and add a 65th account. Reproduce the sorted account and counter digests with `node test/fixtures/pintostalk-rewards.js`. All Farmer links must resolve. A replay can create Farmers before the old repair block.

## After a separately reviewed routing change

Automatic activation stays disabled. Only pin the verified Pintostalk endpoint through the existing release workflow after all direct checks pass. Preserve the fallback. Verify that production restarted with the persistent configuration. Run the short check after restart. Wait at least five minutes for the application cache to refresh, then run the full comparison.

```sh
node scripts/check-pintostalk.js public
# After the cache window
node scripts/check-pintostalk.js public --all-caps
```

Public mode checks `/pintostalk`, `/pinto` and `/cache` on graph.pinto.money. Compare the deployment, heights and latest Season with the direct index. Repeat the release checks against the public route. Investigate any failure before accepting the cutover.
