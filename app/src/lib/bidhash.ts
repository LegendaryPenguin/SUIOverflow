// Sealed-bid commitment hashing — MUST mirror tessera::auction::commitment_hash.
//   commitment = blake2b256( u64_le(amount) || salt || bidder_address_bytes )
import { blake2b } from '@noble/hashes/blake2.js';
import { fromHex } from './merkle';

export function u64le(amount: number | bigint): Uint8Array {
  const b = new Uint8Array(8);
  let x = BigInt(amount);
  for (let i = 0; i < 8; i++) {
    b[i] = Number(x & 0xffn);
    x >>= 8n;
  }
  return b;
}

export function bidCommitment(amount: number, salt: Uint8Array, bidder: string): Uint8Array {
  const addr = fromHex(bidder); // Sui address = 32 bytes
  const msg = new Uint8Array(8 + salt.length + addr.length);
  msg.set(u64le(amount), 0);
  msg.set(salt, 8);
  msg.set(addr, 8 + salt.length);
  return blake2b(msg, { dkLen: 32 });
}

export function randomSalt(n = 16): Uint8Array {
  const s = new Uint8Array(n);
  crypto.getRandomValues(s);
  return s;
}
