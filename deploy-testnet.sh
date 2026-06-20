#!/usr/bin/env bash
# Publish the Tessera auction package to Sui testnet (for live explorer links).
# Requires testnet SUI: fund `sui client active-address` at https://faucet.sui.io
#
# Note: the interactive multi-bidder demo runs on a LOCAL Sui network (unlimited
# faucet, so it can fund throwaway bidders). Testnet deploy is for credibility —
# the contract live on a public network you can link to.
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"

sui client switch --env testnet >/dev/null
ADDR=$(sui client active-address)
BAL=$(sui client gas --json 2>/dev/null | python3 -c "import json,sys;print(sum(int(c['mistBalance']) for c in json.load(sys.stdin)))" 2>/dev/null || echo 0)
if [ "$BAL" = "0" ]; then
  echo "No testnet SUI for $ADDR."
  echo "Fund it at: https://faucet.sui.io/?address=$ADDR  (or: sui client faucet)"
  exit 1
fi
echo "Funded ($BAL MIST). Publishing to testnet…"

cd "$(dirname "$0")/tessera"
rm -f Published.toml   # let the CLI record a fresh testnet publication
sui client publish --json > /tmp/tessera_testnet.json
PKG=$(python3 -c "import json;d=json.load(open('/tmp/tessera_testnet.json'));print([c['packageId'] for c in d['objectChanges'] if c['type']=='published'][0])")
echo ""
echo "✅ Published to testnet"
echo "   package: $PKG"
echo "   explorer: https://suiscan.xyz/testnet/object/$PKG"
echo ""
echo "Next: set TESTNET.packageId in app/src/lib/config.ts to $PKG"
