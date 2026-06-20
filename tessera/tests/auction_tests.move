#[test_only]
module tessera::auction_tests;

use sui::test_scenario as ts;
use sui::clock;
use sui::hash;
use sui::address;
use tessera::auction::{Self, Auction};

const SELLER: address = @0x5E11E2;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;

const COMMIT_DL: u64 = 1000;
const REVEAL_DL: u64 = 2000;

// Mirror of the on-chain commitment hash.
fun commit_hash(amount: u64, salt: vector<u8>, bidder: address): vector<u8> {
    let mut msg = vector::empty<u8>();
    let mut x = amount;
    let mut i = 0;
    while (i < 8) { msg.push_back(((x & 0xff) as u8)); x = x >> 8; i = i + 1; };
    let mut k = 0;
    let n = salt.length();
    while (k < n) { msg.push_back(*salt.borrow(k)); k = k + 1; };
    let ab = address::to_bytes(bidder);
    let mut j = 0;
    let m = ab.length();
    while (j < m) { msg.push_back(*ab.borrow(j)); j = j + 1; };
    hash::blake2b256(&msg)
}

fun new_clock(sc: &mut ts::Scenario): clock::Clock {
    clock::create_for_testing(ts::ctx(sc))
}

fun create(sc: &mut ts::Scenario) {
    let _ = auction::create_auction(b"Rare painting", b"listing_blob", COMMIT_DL, REVEAL_DL, ts::ctx(sc));
}

#[test]
fun full_auction_flow_picks_highest() {
    let mut sc = ts::begin(SELLER);
    create(&mut sc);
    let mut c = new_clock(&mut sc);
    clock::set_for_testing(&mut c, 100);

    // Alice commits 50, Bob commits 80
    ts::next_tx(&mut sc, ALICE);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::commit_bid_entry(&mut a, commit_hash(50, b"saltA", ALICE), b"blobA", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };
    ts::next_tx(&mut sc, BOB);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::commit_bid_entry(&mut a, commit_hash(80, b"saltB", BOB), b"blobB", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };

    // Move into reveal phase
    clock::set_for_testing(&mut c, 1500);
    ts::next_tx(&mut sc, ALICE);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::reveal_bid_entry(&mut a, 0, 50, b"saltA", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };
    ts::next_tx(&mut sc, BOB);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::reveal_bid_entry(&mut a, 1, 80, b"saltB", &c, ts::ctx(&mut sc));
        assert!(auction::highest_bid(&a) == 80, 1);
        assert!(auction::winner(&a) == option::some(BOB), 2);
        ts::return_shared(a);
    };

    // Finalize after reveal window
    clock::set_for_testing(&mut c, 2500);
    ts::next_tx(&mut sc, SELLER);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::finalize_entry(&mut a, &c);
        assert!(auction::is_finalized(&a), 3);
        assert!(auction::winner(&a) == option::some(BOB), 4);
        ts::return_shared(a);
    };
    clock::destroy_for_testing(c);
    ts::end(sc);
}

// Changing the bid at reveal time must abort.
#[test, expected_failure]
fun altered_bid_aborts() {
    let mut sc = ts::begin(SELLER);
    create(&mut sc);
    let mut c = new_clock(&mut sc);
    clock::set_for_testing(&mut c, 100);
    ts::next_tx(&mut sc, ALICE);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::commit_bid_entry(&mut a, commit_hash(50, b"saltA", ALICE), b"blobA", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };
    clock::set_for_testing(&mut c, 1500);
    ts::next_tx(&mut sc, ALICE);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        // committed 50, now tries to reveal 999 — hash mismatch
        auction::reveal_bid_entry(&mut a, 0, 999, b"saltA", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };
    clock::destroy_for_testing(c);
    ts::end(sc);
}

// Bidding after the commit deadline must abort (Clock-enforced).
#[test, expected_failure]
fun late_bid_aborts() {
    let mut sc = ts::begin(SELLER);
    create(&mut sc);
    let mut c = new_clock(&mut sc);
    clock::set_for_testing(&mut c, 1500); // already past commit deadline
    ts::next_tx(&mut sc, ALICE);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::commit_bid_entry(&mut a, commit_hash(50, b"saltA", ALICE), b"blobA", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };
    clock::destroy_for_testing(c);
    ts::end(sc);
}

// Revealing before the commit deadline must abort.
#[test, expected_failure]
fun early_reveal_aborts() {
    let mut sc = ts::begin(SELLER);
    create(&mut sc);
    let mut c = new_clock(&mut sc);
    clock::set_for_testing(&mut c, 100);
    ts::next_tx(&mut sc, ALICE);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::commit_bid_entry(&mut a, commit_hash(50, b"saltA", ALICE), b"blobA", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };
    // still in commit phase (t=200) — reveal not allowed
    clock::set_for_testing(&mut c, 200);
    ts::next_tx(&mut sc, ALICE);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::reveal_bid_entry(&mut a, 0, 50, b"saltA", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };
    clock::destroy_for_testing(c);
    ts::end(sc);
}

// Someone else cannot reveal your bid (commitment is bound to the bidder address).
#[test, expected_failure]
fun foreign_reveal_aborts() {
    let mut sc = ts::begin(SELLER);
    create(&mut sc);
    let mut c = new_clock(&mut sc);
    clock::set_for_testing(&mut c, 100);
    ts::next_tx(&mut sc, ALICE);
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::commit_bid_entry(&mut a, commit_hash(50, b"saltA", ALICE), b"blobA", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };
    clock::set_for_testing(&mut c, 1500);
    ts::next_tx(&mut sc, BOB); // Bob tries to reveal Alice's bid
    {
        let mut a = ts::take_shared<Auction>(&sc);
        auction::reveal_bid_entry(&mut a, 0, 50, b"saltA", &c, ts::ctx(&mut sc));
        ts::return_shared(a);
    };
    clock::destroy_for_testing(c);
    ts::end(sc);
}
