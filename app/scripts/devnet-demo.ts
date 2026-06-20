// Create a COMPLETE public auction on Sui devnet (commit → reveal → finalize)
// as a linkable on-chain artifact. Funds bidders by transfer (no faucet needed).
// Run: SELLER_KEY=$(cat /tmp/seller_key.txt) npx tsx scripts/devnet-demo.ts
import { readFileSync } from 'node:fs';
import { SuiClient } from '@mysten/sui/client';
import { Transaction } from '@mysten/sui/transactions';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { bidCommitment, randomSalt } from '../src/lib/bidhash';
import { createAuction, commitBid, revealBid, finalize, getAuction } from '../src/lib/auctionClient';

const RPC = 'https://fullnode.devnet.sui.io:443';
const PKG = '0x0238acdca9e63ee2f64e568ad89cd7b450235da50ab39c0124a9d7892ede737c';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sk = (process.env.SELLER_KEY || readFileSync('/tmp/seller_key.txt', 'utf8')).trim();

async function fundFromSeller(client: SuiClient, seller: Ed25519Keypair, to: string, mist: number) {
  const tx = new Transaction();
  const [coin] = tx.splitCoins(tx.gas, [mist]);
  tx.transferObjects([coin], to);
  const r = await client.signAndExecuteTransaction({ signer: seller, transaction: tx, options: { showEffects: true } });
  await client.waitForTransaction({ digest: r.digest });
}

async function main() {
  const client = new SuiClient({ url: RPC });
  const seller = Ed25519Keypair.fromSecretKey(sk);
  console.log('seller:', seller.toSuiAddress());

  const alice = Ed25519Keypair.generate();
  const bob = Ed25519Keypair.generate();
  await fundFromSeller(client, seller, alice.toSuiAddress(), 500_000_000);
  await fundFromSeller(client, seller, bob.toSuiAddress(), 500_000_000);
  console.log('funded 2 bidders by transfer');

  const now = Date.now();
  const commitDeadline = now + 12000;
  const revealDeadline = now + 30000;
  const auctionId = await createAuction(client, seller, { packageId: PKG, item: 'Lot #1 — "Aurora"', listingBlobId: 'devnet-demo', commitDeadlineMs: commitDeadline, revealDeadlineMs: revealDeadline });
  console.log('AUCTION:', auctionId);

  const aSalt = randomSalt(), bSalt = randomSalt();
  await commitBid(client, alice, { packageId: PKG, auctionId, commitment: bidCommitment(62, aSalt, alice.toSuiAddress()), bidBlobId: 'A' });
  await commitBid(client, bob, { packageId: PKG, auctionId, commitment: bidCommitment(88, bSalt, bob.toSuiAddress()), bidBlobId: 'B' });
  console.log('2 sealed bids committed');

  await sleep(commitDeadline - Date.now() + 2000);
  await revealBid(client, alice, { packageId: PKG, auctionId, index: 0, amount: 62, salt: aSalt });
  await revealBid(client, bob, { packageId: PKG, auctionId, index: 1, amount: 88, salt: bSalt });
  const a = await getAuction(client, auctionId);
  console.log(`revealed; highest=${a.highestBid} winner=${a.winner?.slice(0, 12)}…`);

  await sleep(revealDeadline - Date.now() + 2000);
  await finalize(client, seller, { packageId: PKG, auctionId });
  console.log('finalized');

  console.log('\n✅ Public auction on devnet:');
  console.log(`   auction object: https://suiscan.xyz/devnet/object/${auctionId}`);
  console.log(`   package:        https://suiscan.xyz/devnet/object/${PKG}`);
}
main().catch((e) => { console.error('ERR', e); process.exit(1); });
