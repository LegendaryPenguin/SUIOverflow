/// Tessera — sealed-bid auctions on Sui + Walrus.
///
/// A sealed-bid auction where nobody — not even the auctioneer — can peek at,
/// edit, insert, drop, or backdate a bid. Bidders COMMIT `blake2b256(amount ||
/// salt || bidder)` on-chain during the bidding window (the amount stays secret).
/// After the commit deadline they REVEAL `(amount, salt)`; the contract recomputes
/// the hash and rejects anything that doesn't match the sealed commitment. Phase
/// boundaries are enforced by the Sui Clock, so the seller cannot extend the
/// window to favour a late bidder. The highest valid revealed bid wins, on-chain.
module tessera::auction;

use std::string::{Self, String};
use sui::clock::Clock;
use sui::hash;
use sui::address;
use sui::event;

// === Errors ===
const ENotBidder: u64 = 0;
const EBiddingClosed: u64 = 1;
const ENotRevealPhase: u64 = 2;
const ERevealClosed: u64 = 3;
const EBadReveal: u64 = 4;
const EAlreadyRevealed: u64 = 5;
const ENotFinalizable: u64 = 6;
const EAlreadyFinalized: u64 = 7;
const EIndexOOB: u64 = 8;
const EBadDeadlines: u64 = 9;

public struct SealedBid has store {
    bidder: address,
    /// blake2b256( u64_le(amount) || salt || bidder_address_bytes )
    commitment: vector<u8>,
    /// Walrus blob id for the sealed envelope / proposal (no plaintext amount).
    bid_blob_id: vector<u8>,
    revealed_amount: Option<u64>,
}

public struct Auction has key {
    id: UID,
    seller: address,
    item: String,
    /// Walrus blob id of the listing (title, description, specs, media).
    listing_blob_id: vector<u8>,
    commit_deadline_ms: u64,
    reveal_deadline_ms: u64,
    bids: vector<SealedBid>,
    finalized: bool,
    highest_bid: u64,
    winner: Option<address>,
}

// === Events ===
public struct AuctionCreated has copy, drop { id: ID, seller: address, commit_deadline_ms: u64, reveal_deadline_ms: u64 }
public struct BidCommitted has copy, drop { id: ID, bidder: address, index: u64 }
public struct BidRevealed has copy, drop { id: ID, bidder: address, index: u64, amount: u64 }
public struct AuctionFinalized has copy, drop { id: ID, winner: Option<address>, highest_bid: u64 }

fun u64_le(amount: u64): vector<u8> {
    let mut v = vector::empty<u8>();
    let mut x = amount;
    let mut i = 0;
    while (i < 8) {
        v.push_back(((x & 0xff) as u8));
        x = x >> 8;
        i = i + 1;
    };
    v
}

/// commitment = blake2b256( u64_le(amount) || salt || bidder_bytes )
fun commitment_hash(amount: u64, salt: &vector<u8>, bidder: address): vector<u8> {
    let mut msg = u64_le(amount);
    let mut i = 0;
    let n = salt.length();
    while (i < n) { msg.push_back(*salt.borrow(i)); i = i + 1; };
    let ab = address::to_bytes(bidder);
    let mut j = 0;
    let m = ab.length();
    while (j < m) { msg.push_back(*ab.borrow(j)); j = j + 1; };
    hash::blake2b256(&msg)
}

public fun create_auction(
    item: vector<u8>,
    listing_blob_id: vector<u8>,
    commit_deadline_ms: u64,
    reveal_deadline_ms: u64,
    ctx: &mut TxContext,
): ID {
    assert!(reveal_deadline_ms > commit_deadline_ms, EBadDeadlines);
    let id = object::new(ctx);
    let aid = id.to_inner();
    let a = Auction {
        id,
        seller: ctx.sender(),
        item: string::utf8(item),
        listing_blob_id,
        commit_deadline_ms,
        reveal_deadline_ms,
        bids: vector::empty(),
        finalized: false,
        highest_bid: 0,
        winner: option::none(),
    };
    event::emit(AuctionCreated { id: aid, seller: a.seller, commit_deadline_ms, reveal_deadline_ms });
    transfer::share_object(a);
    aid
}

public entry fun create_auction_entry(
    item: vector<u8>,
    listing_blob_id: vector<u8>,
    commit_deadline_ms: u64,
    reveal_deadline_ms: u64,
    ctx: &mut TxContext,
) {
    let _ = create_auction(item, listing_blob_id, commit_deadline_ms, reveal_deadline_ms, ctx);
}

/// Commit a sealed bid. The amount stays secret (only its hash is stored).
public fun commit_bid(
    a: &mut Auction,
    commitment: vector<u8>,
    bid_blob_id: vector<u8>,
    clock: &Clock,
    ctx: &TxContext,
): u64 {
    assert!(clock.timestamp_ms() < a.commit_deadline_ms, EBiddingClosed);
    let idx = a.bids.length();
    a.bids.push_back(SealedBid { bidder: ctx.sender(), commitment, bid_blob_id, revealed_amount: option::none() });
    event::emit(BidCommitted { id: a.id.to_inner(), bidder: ctx.sender(), index: idx });
    idx
}

public entry fun commit_bid_entry(a: &mut Auction, commitment: vector<u8>, bid_blob_id: vector<u8>, clock: &Clock, ctx: &TxContext) {
    let _ = commit_bid(a, commitment, bid_blob_id, clock, ctx);
}

/// Reveal a sealed bid. Aborts (EBadReveal) if the revealed amount/salt do not
/// reproduce the committed hash — so a bid cannot be changed after the fact.
public fun reveal_bid(
    a: &mut Auction,
    index: u64,
    amount: u64,
    salt: vector<u8>,
    clock: &Clock,
    ctx: &TxContext,
) {
    let now = clock.timestamp_ms();
    assert!(now >= a.commit_deadline_ms, ENotRevealPhase);
    assert!(now < a.reveal_deadline_ms, ERevealClosed);
    assert!(index < a.bids.length(), EIndexOOB);
    let sender = ctx.sender();

    {
        let bid = a.bids.borrow(index);
        assert!(bid.bidder == sender, ENotBidder);
        assert!(bid.revealed_amount.is_none(), EAlreadyRevealed);
        let h = commitment_hash(amount, &salt, sender);
        assert!(h == bid.commitment, EBadReveal);
    };
    {
        let bid = a.bids.borrow_mut(index);
        bid.revealed_amount = option::some(amount);
    };
    if (amount > a.highest_bid) {
        a.highest_bid = amount;
        a.winner = option::some(sender);
    };
    event::emit(BidRevealed { id: a.id.to_inner(), bidder: sender, index, amount });
}

public entry fun reveal_bid_entry(a: &mut Auction, index: u64, amount: u64, salt: vector<u8>, clock: &Clock, ctx: &TxContext) {
    reveal_bid(a, index, amount, salt, clock, ctx);
}

/// Lock the result after the reveal window closes.
public fun finalize(a: &mut Auction, clock: &Clock) {
    assert!(clock.timestamp_ms() >= a.reveal_deadline_ms, ENotFinalizable);
    assert!(!a.finalized, EAlreadyFinalized);
    a.finalized = true;
    event::emit(AuctionFinalized { id: a.id.to_inner(), winner: a.winner, highest_bid: a.highest_bid });
}

public entry fun finalize_entry(a: &mut Auction, clock: &Clock) { finalize(a, clock); }

// === Views ===
public fun seller(a: &Auction): address { a.seller }
public fun item(a: &Auction): String { a.item }
public fun commit_deadline_ms(a: &Auction): u64 { a.commit_deadline_ms }
public fun reveal_deadline_ms(a: &Auction): u64 { a.reveal_deadline_ms }
public fun num_bids(a: &Auction): u64 { a.bids.length() }
public fun is_finalized(a: &Auction): bool { a.finalized }
public fun highest_bid(a: &Auction): u64 { a.highest_bid }
public fun winner(a: &Auction): Option<address> { a.winner }
public fun bid_bidder(a: &Auction, i: u64): address { a.bids.borrow(i).bidder }
public fun bid_commitment(a: &Auction, i: u64): vector<u8> { a.bids.borrow(i).commitment }
public fun bid_revealed(a: &Auction, i: u64): Option<u64> { a.bids.borrow(i).revealed_amount }
