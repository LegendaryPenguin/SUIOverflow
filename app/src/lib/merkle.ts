// Salted Merkle commitment — MUST mirror tessera::commitment in Move exactly.
//   leaf  = blake2b256( 0x00 || salt || record )
//   node  = blake2b256( 0x01 || left || right )
// Odd nodes at a level are "promoted" (carried up unchanged), and proof steps are
// only emitted where a sibling actually exists — matching the on-chain compute_root,
// which simply folds each supplied sibling into the running hash.
import { blake2b } from '@noble/hashes/blake2.js';

export const LEAF_TAG = 0x00;
export const NODE_TAG = 0x01;

function b2(data: Uint8Array): Uint8Array {
  return blake2b(data, { dkLen: 32 });
}

function concat(...arrs: Uint8Array[]): Uint8Array {
  const len = arrs.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const a of arrs) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

export function hashLeaf(salt: Uint8Array, record: Uint8Array): Uint8Array {
  return b2(concat(Uint8Array.of(LEAF_TAG), salt, record));
}

export function hashNode(left: Uint8Array, right: Uint8Array): Uint8Array {
  return b2(concat(Uint8Array.of(NODE_TAG), left, right));
}

export interface ProofStep {
  sibling: Uint8Array;
  /** true if the sibling sits on the LEFT of the current node. */
  siblingIsLeft: boolean;
}

export interface Tree {
  root: Uint8Array;
  leaves: Uint8Array[];
  levels: Uint8Array[][]; // levels[0] = leaves; last level = [root]
}

export function buildTree(leaves: Uint8Array[]): Tree {
  if (leaves.length === 0) throw new Error('cannot build a Merkle tree over zero leaves');
  const levels: Uint8Array[][] = [leaves];
  let cur = leaves;
  while (cur.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < cur.length; i += 2) {
      if (i + 1 < cur.length) next.push(hashNode(cur[i], cur[i + 1]));
      else next.push(cur[i]); // promote lone node
    }
    levels.push(next);
    cur = next;
  }
  return { root: cur[0], leaves, levels };
}

export function makeProof(tree: Tree, index: number): ProofStep[] {
  if (index < 0 || index >= tree.leaves.length) throw new Error('leaf index out of range');
  const proof: ProofStep[] = [];
  let idx = index;
  for (let lvl = 0; lvl < tree.levels.length - 1; lvl++) {
    const level = tree.levels[lvl];
    const isRightNode = idx % 2 === 1;
    const sibIdx = isRightNode ? idx - 1 : idx + 1;
    if (sibIdx < level.length) {
      // if our node is on the right, the sibling is on the left
      proof.push({ sibling: level[sibIdx], siblingIsLeft: isRightNode });
    }
    idx = Math.floor(idx / 2);
  }
  return proof;
}

/** Recompute the root from a leaf + proof — the exact logic the Move verifier runs. */
export function computeRoot(salt: Uint8Array, record: Uint8Array, proof: ProofStep[]): Uint8Array {
  let node = hashLeaf(salt, record);
  for (const step of proof) {
    node = step.siblingIsLeft ? hashNode(step.sibling, node) : hashNode(node, step.sibling);
  }
  return node;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function toHex(bytes: Uint8Array): string {
  return '0x' + Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function fromHex(hex: string): Uint8Array {
  const h = hex.startsWith('0x') ? hex.slice(2) : hex;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}
