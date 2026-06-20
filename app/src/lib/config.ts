export interface TesseraConfig {
  network: 'localnet' | 'testnet';
  rpcUrl: string;
  packageId: string;
  walrusPublisher: string;
  walrusAggregator: string;
}

// Public Walrus testnet endpoints store blobs without our own WAL/SUI (publisher sponsors).
const WALRUS_PUBLISHER = 'https://publisher.walrus-testnet.walrus.space';
const WALRUS_AGGREGATOR = 'https://aggregator.walrus-testnet.walrus.space';

export const LOCALNET: TesseraConfig = {
  network: 'localnet',
  rpcUrl: 'http://127.0.0.1:9000',
  packageId: '0x514cb75d72332ca0e8daf000bede7f56d98b2f93df817d61132c0ded95124b41',
  walrusPublisher: WALRUS_PUBLISHER,
  walrusAggregator: WALRUS_AGGREGATOR,
};

// Live public deployment on Sui devnet.
export const DEVNET: TesseraConfig = {
  network: 'testnet', // treated like a remote network by the app
  rpcUrl: 'https://fullnode.devnet.sui.io:443',
  packageId: '0x0238acdca9e63ee2f64e568ad89cd7b450235da50ab39c0124a9d7892ede737c',
  walrusPublisher: WALRUS_PUBLISHER,
  walrusAggregator: WALRUS_AGGREGATOR,
};

// Filled in once we deploy to testnet for the final submission.
export const TESTNET: TesseraConfig = {
  network: 'testnet',
  rpcUrl: 'https://fullnode.testnet.sui.io:443',
  packageId: '0x0',
  walrusPublisher: WALRUS_PUBLISHER,
  walrusAggregator: WALRUS_AGGREGATOR,
};

export function configFor(network: string): TesseraConfig {
  return network === 'testnet' ? TESTNET : LOCALNET;
}
