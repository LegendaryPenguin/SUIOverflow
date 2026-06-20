// Minimal Walrus HTTP client (testnet public publisher/aggregator).
// The publisher sponsors storage, so no WAL/SUI of our own is required.

export interface StoredBlob {
  blobId: string;
  alreadyCertified: boolean;
}

export async function storeBlob(
  publisher: string,
  data: Uint8Array | string,
  epochs = 5,
): Promise<StoredBlob> {
  const res = await fetch(`${publisher}/v1/blobs?epochs=${epochs}`, {
    method: 'PUT',
    body: data,
  });
  if (!res.ok) throw new Error(`Walrus store failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  if (json.newlyCreated?.blobObject?.blobId) {
    return { blobId: json.newlyCreated.blobObject.blobId, alreadyCertified: false };
  }
  if (json.alreadyCertified?.blobId) {
    return { blobId: json.alreadyCertified.blobId, alreadyCertified: true };
  }
  throw new Error(`Unexpected Walrus response: ${JSON.stringify(json).slice(0, 200)}`);
}

export async function readBlob(aggregator: string, blobId: string): Promise<Uint8Array> {
  const res = await fetch(`${aggregator}/v1/blobs/${blobId}`);
  if (!res.ok) throw new Error(`Walrus read failed: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export function walrusBlobUrl(aggregator: string, blobId: string): string {
  return `${aggregator}/v1/blobs/${blobId}`;
}
