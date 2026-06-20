# Tessera — submission copy & demo script

## One-liner
Sealed-bid auctions nobody can rig — bids are secret, the auctioneer can't peek, change, drop, or backdate them, and the highest valid bid wins, all enforced on Sui.

## Elevator pitch (for the form)
Sealed-bid auctions (procurement, art, spectrum, M&A) run on trusting the auctioneer not to peek at bids, insert a late winner, or let a favourite edit after seeing others — real, billion-dollar fraud. You can't fix it with a website, because the auctioneer is the adversary and there's no trusted third party. Tessera runs the auction as a commit–reveal scheme on Sui: bidders commit `hash(amount, salt, bidder)` (the amount stays secret), Sui's Clock closes bidding so no one can extend it or bid late, and at reveal the Move contract rejects any bid that doesn't match its sealed commitment. Highest valid bid wins, on-chain. Listings and bid envelopes live on Walrus; the binding commitments, deadlines, and result live on Sui.

## Live on-chain (Sui devnet)
- Package: https://suiscan.xyz/devnet/object/0x0238acdca9e63ee2f64e568ad89cd7b450235da50ab39c0124a9d7892ede737c
- Completed auction (sealed → revealed 62/88 → 88 wins → finalized): https://suiscan.xyz/devnet/object/0xb1eef1c284ad47fcf4ba6e5068f45c2d5c4519a3d44978cd4ecbd324f23eff93

## Track
Walrus (verifiable off-chain data) — listings/envelopes on Walrus, commitments + result on Sui.

## Why it genuinely needs a blockchain
The bids are private and off-chain, and the party running the auction is the one you can't trust. A public, immutable, time-locked commitment that nobody controls is the only thing that removes the trusted middleman — and the on-chain Clock means even the seller can't extend the window.

## Tech
- Move module `tessera::auction`: commit/reveal state machine, `blake2b256(amount ‖ salt ‖ bidder)` commitments, Sui Clock-enforced deadlines, on-chain reveal verification, on-chain highest-bid winner.
- TypeScript bid hashing mirrors the Move hashing exactly.
- Walrus testnet for listings; React + framer-motion auction-house UI; no wallet needed (throwaway keys on a local Sui net).

## Status / verification
- Move: 5/5 unit tests pass (altered-bid, late-bid, early-reveal, foreign-reveal all abort; full flow picks highest).
- End-to-end on-chain (`scripts/e2e-auction.ts`): sealed bids, late-bid rejection, reveal verification, highest-wins, finalize.
- Full UI cycle (`scripts/auction-ui-test.mjs`): seal → reveal rivals → cheat rejected on-chain → honest reveal → result.

---

## 2-minute demo video script (beat by beat)

**0:00–0:15 — The hook.** "Sealed-bid auctions run on trusting the auctioneer not to peek, not to change a bid, not to sneak one in late. Tessera makes that trust unnecessary." Show the hero: *Sealed-bid auctions nobody can rig.* Lot #1 "Aurora", listing on Walrus.

**0:15–0:35 — Seal your bid.** It's the commit phase, countdown ticking. Type a bid (85) and hit **Seal my bid 🔒**. Point out the bid board: every bid — yours and the rivals' — shows 🔒 SEALED, amounts hidden. "Nobody can see these numbers. Not even the seller."

**0:35–0:50 — The clock is law.** Countdown hits zero; the phase flips to reveal. "Sui's on-chain clock just closed bidding. The seller can't extend it or accept a late bid — watch." Hit **Bid late ✗** → referee flashes **CAUGHT — TOO LATE (EBiddingClosed)**.

**0:50–1:20 — The money shot (no take-backs).** Click **Reveal rivals' bids** → 62 and 78 flip from sealed to revealed, each checked on-chain. Now the villain move: **Change my bid ✗** (try to reveal a higher number than you sealed) → referee slams **CAUGHT — CHEAT BLOCKED (EBadReveal)**. "The chain re-checks every bid against its seal. Change one digit and it's rejected."

**1:20–1:45 — Win honestly.** Click **Reveal MY real bid ✓** → your 85 un-blurs, takes the crown 🏆 as the leader. "Highest valid bid wins — decided on-chain, not by the auctioneer."

**1:45–2:00 — Locked forever.** The reveal clock ends; **Lock the result on-chain** → **AUCTION CLOSED**, result immutable. Open **Technical details** (auction object, package, Walrus listing). Close on the tagline.
