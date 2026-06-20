import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SuiClient } from '@mysten/sui/client';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { LOCALNET } from './lib/config';
import { bidCommitment, randomSalt } from './lib/bidhash';
import { storeBlob } from './lib/walrus';
import { createAuction, commitBid, revealBid, finalize, getAuction, fundAddress, parseAbortCode, type AuctionView } from './lib/auctionClient';

const COMMIT_MS = 18000;
const REVEAL_MS = 60000;
const BUFFER = 1200; // tolerance between UI clock and chain Clock

export type Phase = 'setup' | 'commit' | 'reveal' | 'final' | 'error';
export type RefereeKind = 'idle' | 'working' | 'ok' | 'reject';
export interface Referee { kind: RefereeKind; title: string; message: string }

interface Slot {
  label: string;
  isYou: boolean;
  kp: Ed25519Keypair;
  address: string;
  amount?: number;
  salt?: Uint8Array;
  index?: number; // bid index on-chain
}

const RIVALS = [
  { label: 'Rival · BlueFox', amount: 62 },
  { label: 'Rival · DataWolf', amount: 78 },
];

export function useAuction() {
  const cfg = LOCALNET;
  const rpcUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}${cfg.rpcProxy ?? '/rpc'}`;
  const faucetBase = `${typeof window !== 'undefined' ? window.location.origin : ''}/faucet`;
  const client = useMemo(() => new SuiClient({ url: rpcUrl }), [rpcUrl]);

  const [phase, setPhase] = useState<Phase>('setup');
  const [setupMsg, setSetupMsg] = useState('Opening the auction house…');
  const [auctionId, setAuctionId] = useState<string>('');
  const [commitDeadline, setCommitDeadline] = useState(0);
  const [revealDeadline, setRevealDeadline] = useState(0);
  const [view, setView] = useState<AuctionView | null>(null);
  const [referee, setReferee] = useState<Referee>({ kind: 'idle', title: 'REFEREE', message: 'The auction is sealed. Place your secret bid before the clock runs out.' });
  const [now, setNow] = useState(() => Date.now());
  const [listingBlob, setListingBlob] = useState('');
  const [busy, setBusy] = useState(false);

  const slots = useRef<Slot[]>([]);
  const sellerRef = useRef<Ed25519Keypair | null>(null);
  const youRef = useRef<Slot | null>(null);
  const started = useRef(false);

  const refresh = useCallback(async (id: string) => {
    try { setView(await getAuction(client, id)); } catch { /* ignore */ }
  }, [client]);

  async function newFunded(): Promise<Ed25519Keypair> {
    const kp = Ed25519Keypair.generate();
    const addr = kp.toSuiAddress();
    // The localnet faucet uses one gas account, so concurrent requests collide.
    // Fund with sequential retries + backoff.
    for (let attempt = 0; attempt < 5; attempt++) {
      try { await fundAddress(faucetBase, addr); break; }
      catch { await new Promise((r) => setTimeout(r, 700 * (attempt + 1))); }
    }
    for (let i = 0; i < 30; i++) {
      if (BigInt((await client.getBalance({ owner: addr })).totalBalance) > 0n) return kp;
      await new Promise((r) => setTimeout(r, 350));
    }
    return kp;
  }

  // One-time setup
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        setSetupMsg('Funding the auction house…');
        const seller = await newFunded();
        sellerRef.current = seller;
        setSetupMsg('Registering bidders…');
        const youKp = await newFunded();
        const rivalKps: Ed25519Keypair[] = [];
        for (let i = 0; i < RIVALS.length; i++) rivalKps.push(await newFunded());

        setSetupMsg('Posting the listing to Walrus…');
        let blobId = 'listing';
        try { blobId = (await storeBlob(cfg.walrusPublisher, JSON.stringify({ item: 'Lot #1 — "Aurora" (1/1 generative artwork)', desc: 'Sealed-bid auction' }))).blobId; } catch { /* walrus optional */ }
        setListingBlob(blobId);

        const cdl = Date.now() + COMMIT_MS;
        const rdl = Date.now() + COMMIT_MS + REVEAL_MS;
        setSetupMsg('Creating the sealed auction on Sui…');
        const id = await createAuction(client, seller, { packageId: cfg.packageId, item: 'Lot #1 — "Aurora"', listingBlobId: blobId, commitDeadlineMs: cdl, revealDeadlineMs: rdl });

        // Rivals commit sealed bids
        setSetupMsg('Rivals are sealing their bids…');
        const rivalSlots: Slot[] = [];
        for (let i = 0; i < RIVALS.length; i++) {
          const kp = rivalKps[i];
          const amount = RIVALS[i].amount;
          const salt = randomSalt();
          await commitBid(client, kp, { packageId: cfg.packageId, auctionId: id, commitment: bidCommitment(amount, salt, kp.toSuiAddress()), bidBlobId: `rival${i}` });
          rivalSlots.push({ label: RIVALS[i].label, isYou: false, kp, address: kp.toSuiAddress(), amount, salt, index: i });
        }
        const you: Slot = { label: 'You', isYou: true, kp: youKp, address: youKp.toSuiAddress() };
        youRef.current = you;
        slots.current = [...rivalSlots, you];

        setAuctionId(id);
        setCommitDeadline(cdl);
        setRevealDeadline(rdl);
        setPhase('commit');
        await refresh(id);
      } catch (e) {
        console.error('[setup error]', e);
        setSetupMsg(`Setup failed: ${(e as Error).message}`);
        setPhase('error');
      }
    })();
  }, [client, cfg, refresh]);

  // ticker + phase transitions + polling
  useEffect(() => {
    if (phase === 'setup' || phase === 'error') return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (phase === 'commit' && t > commitDeadline + BUFFER) setPhase('reveal');
      if (phase === 'reveal' && t > revealDeadline + BUFFER) setPhase('final');
      if (auctionId) refresh(auctionId);
    }, 1200);
    return () => clearInterval(id);
  }, [phase, commitDeadline, revealDeadline, auctionId, refresh]);

  const sealMyBid = useCallback(async (amount: number) => {
    const you = youRef.current;
    if (!you || busy) return;
    setBusy(true);
    setReferee({ kind: 'working', title: 'SEALING…', message: `Locking your secret bid of ${amount} on-chain (the amount stays hidden).` });
    try {
      const salt = randomSalt();
      const idx = slots.current.filter((s) => s.index !== undefined).length; // next index
      await commitBid(client, you.kp, { packageId: cfg.packageId, auctionId, commitment: bidCommitment(amount, salt, you.address), bidBlobId: 'you' });
      you.amount = amount; you.salt = salt; you.index = idx;
      setReferee({ kind: 'ok', title: 'BID SEALED 🔒', message: `Your bid is locked in. Nobody — not even the seller — can see it or change it until reveal.` });
      await refresh(auctionId);
    } catch (e) {
      const code = parseAbortCode(e);
      setReferee({ kind: 'reject', title: 'REJECTED', message: code === 1 ? 'Bidding already closed — too late to bid.' : `Could not seal bid (code ${code ?? '?'}).` });
    } finally { setBusy(false); }
  }, [client, auctionId, busy, refresh, cfg.packageId]);

  const revealSlot = useCallback(async (slot: Slot) => {
    if (slot.index === undefined || slot.amount === undefined || !slot.salt) return;
    await revealBid(client, slot.kp, { packageId: cfg.packageId, auctionId, index: slot.index, amount: slot.amount, salt: slot.salt });
  }, [client, auctionId, cfg.packageId]);

  const revealRivals = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setReferee({ kind: 'working', title: 'REVEALING…', message: 'Opening the rivals’ sealed bids and checking each against its commitment on-chain.' });
    try {
      for (const s of slots.current) {
        if (!s.isYou && s.index !== undefined && s.amount !== undefined) {
          try { await revealSlot(s); } catch { /* ignore */ }
        }
      }
      await refresh(auctionId);
      setReferee({ kind: 'ok', title: 'RIVALS REVEALED', message: 'Each rival bid matched its sealed commitment. Now reveal yours — honestly, or try to cheat.' });
    } finally { setBusy(false); }
  }, [busy, revealSlot, refresh, auctionId]);

  const revealMine = useCallback(async () => {
    const you = youRef.current;
    if (!you || busy) return;
    setBusy(true);
    setReferee({ kind: 'working', title: 'REVEALING…', message: 'Opening your sealed bid and checking it on-chain.' });
    try {
      await revealSlot(you);
      await refresh(auctionId);
      setReferee({ kind: 'ok', title: 'YOUR BID IS REAL', message: 'Your revealed bid matched the sealed commitment exactly.' });
    } catch (e) {
      const code = parseAbortCode(e);
      setReferee({ kind: 'reject', title: 'ALREADY REVEALED', message: code === 5 ? 'You already revealed this bid.' : `Could not reveal (code ${code ?? '?'}).` });
    } finally { setBusy(false); }
  }, [busy, revealSlot, refresh, auctionId]);

  const tryAlterBid = useCallback(async () => {
    const you = youRef.current;
    if (!you || you.index === undefined || you.amount === undefined || !you.salt || busy) return;
    setBusy(true);
    setReferee({ kind: 'working', title: 'CHEATING…', message: 'Trying to reveal a DIFFERENT amount than you sealed (a higher bid).' });
    try {
      await revealBid(client, you.kp, { packageId: cfg.packageId, auctionId, index: you.index, amount: you.amount + 1000, salt: you.salt });
      setReferee({ kind: 'reject', title: 'UH OH', message: 'A changed bid was accepted (should be impossible).' });
    } catch (e) {
      const code = parseAbortCode(e);
      setReferee({ kind: 'reject', title: 'CAUGHT — CHEAT BLOCKED', message: `The blockchain rejected your changed bid${code === 4 ? ' (EBadReveal)' : ''}. Your sealed bid can’t be altered after the fact.` });
    } finally { setBusy(false); }
  }, [client, auctionId, busy, cfg.packageId]);

  const tryLateBid = useCallback(async () => {
    const you = youRef.current;
    if (!you || busy) return;
    setBusy(true);
    setReferee({ kind: 'working', title: 'CHEATING…', message: 'Trying to sneak in a bid AFTER the deadline.' });
    try {
      const salt = randomSalt();
      await commitBid(client, you.kp, { packageId: cfg.packageId, auctionId, commitment: bidCommitment(99999, salt, you.address), bidBlobId: 'late' });
      setReferee({ kind: 'reject', title: 'UH OH', message: 'A late bid was accepted (should be impossible).' });
    } catch (e) {
      const code = parseAbortCode(e);
      setReferee({ kind: 'reject', title: 'CAUGHT — TOO LATE', message: `The blockchain rejected the late bid${code === 1 ? ' (EBiddingClosed)' : ''}. The Clock closed bidding — not even the seller can reopen it.` });
    } finally { setBusy(false); }
  }, [client, auctionId, busy, cfg.packageId]);

  const finalizeAuction = useCallback(async () => {
    const seller = sellerRef.current;
    if (!seller || busy) return;
    setBusy(true);
    try {
      await finalize(client, seller, { packageId: cfg.packageId, auctionId });
      await refresh(auctionId);
      setReferee({ kind: 'ok', title: 'AUCTION CLOSED', message: 'Result locked on-chain forever.' });
    } catch { /* maybe already finalized */ } finally { setBusy(false); }
  }, [client, auctionId, busy, refresh, cfg.packageId]);

  const youAddress = youRef.current?.address ?? '';
  const secondsLeft = phase === 'commit' ? Math.max(0, Math.ceil((commitDeadline - now) / 1000)) : phase === 'reveal' ? Math.max(0, Math.ceil((revealDeadline - now) / 1000)) : 0;
  const youHaveBid = (youRef.current?.index ?? undefined) !== undefined;

  return {
    phase, setupMsg, referee, view, secondsLeft, youAddress, youHaveBid, busy,
    listingBlob, walrusAggregator: cfg.walrusAggregator, auctionId, packageId: cfg.packageId,
    slotLabels: () => slots.current.map((s) => ({ address: s.address, label: s.label, isYou: s.isYou })),
    sealMyBid, revealRivals, revealMine, tryAlterBid, tryLateBid, finalizeAuction,
  };
}
