# Tessera frontend

Pixel-art auction-house UI for the Tessera sealed-bid auction (see ../README.md).

```bash
# needs a local Sui network running with a faucet:
#   sui start --with-faucet --force-regenesis
# and the package published (package id in src/lib/config.ts)
npm install
npm run dev   # http://localhost:5173
```

The demo is self-contained: it funds throwaway bidder keys on the local network,
creates a fresh sealed-bid auction, seals rival bids, and runs the full
commit → reveal → finalize cycle. No wallet extension required.

Scripts:
- `npx tsx scripts/e2e-auction.ts` — end-to-end on-chain gate
- `node scripts/auction-ui-test.mjs` — headless full-cycle UI test
