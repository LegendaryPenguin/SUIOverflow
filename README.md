# Tessera — Sealed-Bid Auctions Nobody Can Rig

**Sui Overflow 2026 · Walrus track**

> Everyone bids in secret. The auctioneer can't peek, can't change a bid, and can't sneak one in late — because the **blockchain** enforces it, not a person you have to trust.

### 🌐 Live on Sui devnet (public, verifiable)
- **Package:** [`0x0238…737c`](https://suiscan.xyz/devnet/object/0x0238acdca9e63ee2f64e568ad89cd7b450235da50ab39c0124a9d7892ede737c)
- **A completed auction** (sealed → revealed 62/88 → 88 wins → finalized): [`0xb1ee…ff93`](https://suiscan.xyz/devnet/object/0xb1eef1c284ad47fcf4ba6e5068f45c2d5c4519a3d44978cd4ecbd324f23eff93)

## The problem (real, and needs a blockchain)

Sealed-bid auctions — procurement, spectrum sales, M&A, art, RFPs — run on *trusting the auctioneer*: not to peek at bids, not to insert a late winning bid, not to let a favourite edit after seeing others, not to drop a bid. This is real, documented, billion-dollar fraud (bid rigging, shill bidding, "last look").

You can't fix it with "the auctioneer publishes results on their website" — **the auctioneer is the adversary**, and there's no trusted third party to fall back on. That's exactly when a public, immutable, time-locked commitment that *nobody controls* is the right tool: the data (bids) is private and off-chain, and the timing/non-equivocation is the whole game.

## How it works

A commit–reveal auction enforced by Sui's on-chain Clock:

1. **Commit (sealed):** each bidder posts `blake2b256(amount ‖ salt ‖ bidder)` on-chain. The amount is invisible — even to the seller — and the commitment is timestamped and immutable.
2. **Bidding closes:** the **Sui Clock** closes the commit window. No one — not even the seller — can extend it or slip in a late bid.
3. **Reveal:** bidders reveal `(amount, salt)`. The Move contract recomputes the hash and **rejects anything that doesn't match the sealed commitment** — so a bid can't be changed after the fact. The highest valid bid wins, tracked on-chain.
4. **Finalize:** after the reveal window, the result is locked on-chain forever.

**Guarantees, enforced by code not trust:**
- ✅ Bids are secret until reveal (only a hash is on-chain).
- ✅ A committed bid can't be altered (`EBadReveal` on mismatch).
- ✅ No late bids — the Clock closes bidding (`EBiddingClosed`).
- ✅ You can't reveal someone else's bid (commitment is bound to the bidder address).
- ✅ Highest valid bid wins, determined on-chain.

## Where Sui + Walrus each earn their place

- **Sui Move** runs the commit/reveal verification and winner logic *on-chain*, and the **Clock** enforces the deadlines trustlessly — the seller cannot favour anyone by extending the window.
- **Walrus** stores the auction listing (and can hold sealed bid envelopes / large proposal documents) off-chain and durably, while Sui holds the binding commitments, deadlines, and result.

## Repository layout

- `tessera/` — Move package
  - `sources/auction.move` — sealed-bid commit/reveal auction (Clock-enforced phases, on-chain hash verification, highest-bid winner)
  - `tests/auction_tests.move` — 5 tests: full flow picks highest, altered bid aborts, late bid aborts, early reveal aborts, foreign reveal aborts
- `app/` — Vite + React + TypeScript frontend
  - `src/lib/bidhash.ts` — bid commitment hashing (mirrors the Move hashing exactly)
  - `src/lib/auctionClient.ts` — chain client (create / commit / reveal / finalize / read)
  - `src/lib/walrus.ts` — Walrus HTTP store/read
  - `src/useAuction.ts` — self-contained demo runtime (funds bidders, creates the auction, rival commits, your commit, Clock countdowns, reveals, cheat attempts, finalize)
  - `src/App.tsx` — the auction-house UI (pixel-art style)
  - `scripts/e2e-auction.ts` — end-to-end chain gate · `scripts/auction-ui-test.mjs` — headless full-cycle UI test

## Running it

Prerequisites: Sui CLI + Node 20+.

```bash
# 1. Local Sui network with faucet (separate terminal)
sui start --with-faucet --force-regenesis

# 2. Build + test + deploy the Move package
cd tessera
sui move test            # 5/5 passing
sui client publish       # put the package id in app/src/lib/config.ts

# 3. Frontend (self-contained demo — funds bidders + creates a fresh auction on load)
cd ../app && npm install && npm run dev   # http://localhost:5173
```

No wallet extension needed: the demo generates and funds throwaway bidder keys on a local Sui network and stores the listing on public Walrus testnet (no funding required). For a public deploy, point `app/src/lib/config.ts` at `TESTNET` and publish the package to testnet.

## Verification

- `sui move test` — 5/5 Move tests pass (incl. altered-bid / late-bid / foreign-reveal aborts).
- `npx tsx scripts/e2e-auction.ts` — sealed bids, **late bid rejected (Clock)**, reveals verified on-chain, highest wins, finalize.
- `node scripts/auction-ui-test.mjs` — drives the real UI: seal → reveal rivals → **cheat rejected on-chain** → reveal honest bid → result.

## UX

Built to be understandable and exciting for anyone (informed by a 40-persona + expert design workshop): a single trustworthy-auction-house metaphor, a live countdown, sealed-vs-revealed bid board, an on-chain "referee" that narrates every result, explicit *cheat* buttons so you can watch the chain reject fraud, jargon kept behind a "technical details" toggle, and accessibility (aria-live, keyboard, reduced-motion, color-independent verdicts).
