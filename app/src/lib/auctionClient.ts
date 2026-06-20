// Chain client for tessera::auction.
import { SuiClient } from '@mysten/sui/client';
import { Transaction } from '@mysten/sui/transactions';
import { bcs } from '@mysten/sui/bcs';
import { SUI_CLOCK_OBJECT_ID } from '@mysten/sui/utils';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';

const enc = new TextEncoder();
const VEC_U8 = bcs.vector(bcs.u8());
const bytes = (b: Uint8Array) => Array.from(b);
const strBytes = (s: string) => Array.from(enc.encode(s));

export interface AuctionView {
  id: string;
  seller: string;
  item: string;
  commitDeadlineMs: number;
  revealDeadlineMs: number;
  finalized: boolean;
  highestBid: number;
  winner: string | null;
  bids: { bidder: string; commitment: string; revealed: number | null }[];
}

export async function fundAddress(faucetBase: string, recipient: string): Promise<void> {
  const r = await fetch(`${faucetBase}/gas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ FixedAmountRequest: { recipient } }),
  });
  if (!r.ok) throw new Error(`faucet failed: ${r.status}`);
}

export async function createAuction(
  client: SuiClient,
  signer: Ed25519Keypair,
  a: { packageId: string; item: string; listingBlobId: string; commitDeadlineMs: number; revealDeadlineMs: number },
): Promise<string> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${a.packageId}::auction::create_auction_entry`,
    arguments: [
      tx.pure(VEC_U8.serialize(strBytes(a.item))),
      tx.pure(VEC_U8.serialize(strBytes(a.listingBlobId))),
      tx.pure.u64(a.commitDeadlineMs),
      tx.pure.u64(a.revealDeadlineMs),
    ],
  });
  const res = await client.signAndExecuteTransaction({ signer, transaction: tx, options: { showObjectChanges: true, showEffects: true } });
  if (res.effects?.status.status !== 'success') throw new Error(`createAuction failed: ${JSON.stringify(res.effects?.status)}`);
  await client.waitForTransaction({ digest: res.digest });
  const created = res.objectChanges?.find((c: any) => c.type === 'created' && String(c.objectType).endsWith('::auction::Auction')) as any;
  if (!created) throw new Error('Auction object not created');
  return created.objectId;
}

export async function commitBid(
  client: SuiClient,
  signer: Ed25519Keypair,
  a: { packageId: string; auctionId: string; commitment: Uint8Array; bidBlobId: string },
): Promise<string> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${a.packageId}::auction::commit_bid_entry`,
    arguments: [
      tx.object(a.auctionId),
      tx.pure(VEC_U8.serialize(bytes(a.commitment))),
      tx.pure(VEC_U8.serialize(strBytes(a.bidBlobId))),
      tx.object(SUI_CLOCK_OBJECT_ID),
    ],
  });
  const res = await client.signAndExecuteTransaction({ signer, transaction: tx, options: { showEffects: true } });
  if (res.effects?.status.status !== 'success') throw new Error(`commit failed: ${JSON.stringify(res.effects?.status)}`);
  await client.waitForTransaction({ digest: res.digest });
  return res.digest;
}

export async function revealBid(
  client: SuiClient,
  signer: Ed25519Keypair,
  a: { packageId: string; auctionId: string; index: number; amount: number; salt: Uint8Array },
): Promise<string> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${a.packageId}::auction::reveal_bid_entry`,
    arguments: [
      tx.object(a.auctionId),
      tx.pure.u64(a.index),
      tx.pure.u64(a.amount),
      tx.pure(VEC_U8.serialize(bytes(a.salt))),
      tx.object(SUI_CLOCK_OBJECT_ID),
    ],
  });
  const res = await client.signAndExecuteTransaction({ signer, transaction: tx, options: { showEffects: true } });
  if (res.effects?.status.status !== 'success') throw new Error(`reveal failed: ${JSON.stringify(res.effects?.status)}`);
  await client.waitForTransaction({ digest: res.digest });
  return res.digest;
}

export async function finalize(client: SuiClient, signer: Ed25519Keypair, a: { packageId: string; auctionId: string }): Promise<string> {
  const tx = new Transaction();
  tx.moveCall({ target: `${a.packageId}::auction::finalize_entry`, arguments: [tx.object(a.auctionId), tx.object(SUI_CLOCK_OBJECT_ID)] });
  const res = await client.signAndExecuteTransaction({ signer, transaction: tx, options: { showEffects: true } });
  if (res.effects?.status.status !== 'success') throw new Error(`finalize failed: ${JSON.stringify(res.effects?.status)}`);
  await client.waitForTransaction({ digest: res.digest });
  return res.digest;
}

export async function getAuction(client: SuiClient, id: string): Promise<AuctionView> {
  const obj = await client.getObject({ id, options: { showContent: true } });
  const f = (obj.data?.content as any)?.fields;
  if (!f) throw new Error('auction not found');
  const hex = (v: any) => '0x' + Array.from(v as number[]).map((b) => b.toString(16).padStart(2, '0')).join('');
  const dec = new TextDecoder();
  const bidsRaw = (f.bids as any[]) ?? [];
  const bids = bidsRaw.map((b) => {
    const bf = b.fields ?? b;
    const rev = bf.revealed_amount;
    const revealed = rev === null || rev === undefined ? null : (typeof rev === 'object' ? (rev.fields?.vec?.[0] ?? null) : rev);
    return {
      bidder: bf.bidder as string,
      commitment: hex(bf.commitment),
      revealed: revealed === null || revealed === undefined ? null : Number(revealed),
    };
  });
  const winnerRaw = f.winner;
  const winner = winnerRaw && (Array.isArray(winnerRaw?.fields?.vec) ? winnerRaw.fields.vec[0] : (typeof winnerRaw === 'string' ? winnerRaw : null));
  return {
    id,
    seller: f.seller,
    item: typeof f.item === 'string' ? f.item : dec.decode(new Uint8Array(f.item ?? [])),
    commitDeadlineMs: Number(f.commit_deadline_ms),
    revealDeadlineMs: Number(f.reveal_deadline_ms),
    finalized: !!f.finalized,
    highestBid: Number(f.highest_bid),
    winner: winner || null,
    bids,
  };
}

export function parseAbortCode(e: unknown): number | null {
  const msg = e instanceof Error ? e.message : String(e);
  const m = msg.match(/MoveAbort\([^)]*\)?,\s*(\d+)\)/) || msg.match(/,\s*(\d+)\)\s*in command/);
  return m ? Number(m[1]) : null;
}

export { Ed25519Keypair };
