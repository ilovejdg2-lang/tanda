#!/usr/bin/env bash
# Create demo USDC trustlines, request testnet USDC, then approve + contribute
# so the transparency page has real movements.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

NETWORK="${NETWORK:-testnet}"
USDC_ISSUER="${USDC_ISSUER:-GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5}"
CONTRACT_ID="${CONTRACT_ID:-$(tr -d '[:space:]' < scripts/.contract-id)}"
TOKEN_ID="${TOKEN_ID:-$(tr -d '[:space:]' < scripts/.token-id)}"
CONTRIBUTION="${CONTRIBUTION:-1000000}"
ALLOWANCE="${ALLOWANCE:-10000000}"

if [[ ! -d scripts/node_modules/@stellar/stellar-sdk && ! -d frontend/node_modules/@stellar/stellar-sdk ]]; then
  echo "Installing @stellar/stellar-sdk for trustline setup..."
  npm install --prefix scripts @stellar/stellar-sdk@14
fi

NODE_PATH_DIR="scripts/node_modules"
if [[ -d frontend/node_modules/@stellar/stellar-sdk ]]; then
  NODE_PATH_DIR="frontend/node_modules"
fi

ensure_identity() {
  local name="$1"
  if ! stellar keys address "$name" >/dev/null 2>&1; then
    stellar keys generate "$name" --network "$NETWORK" --fund
  else
    stellar keys fund "$name" --network "$NETWORK" || true
  fi
}

ensure_identity tanda-demo-1
ensure_identity tanda-demo-2
ensure_identity tanda-demo-3

echo "Opening USDC trustlines..."
for name in tanda-demo-1 tanda-demo-2 tanda-demo-3; do
  NODE_PATH="$NODE_PATH_DIR" node scripts/trustline.mjs "$name"
done

echo "USDC must already be on each demo account."
echo "If a balance is zero, request 20 USDC at https://faucet.circle.com for Stellar Testnet:"
for name in tanda-demo-1 tanda-demo-2 tanda-demo-3; do
  echo "  $(stellar keys address "$name")"
done

LEDGER="$(curl -sS -X POST "https://soroban-testnet.stellar.org" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}' | sed -n 's/.*"sequence":[[:space:]]*\([0-9][0-9]*\).*/\1/p' | head -n 1)"

if [[ -z "$LEDGER" ]]; then
  echo "Could not read latest ledger sequence." >&2
  exit 1
fi

EXPIRATION=$((LEDGER + 100000))
echo "Latest ledger $LEDGER, allowance expiration $EXPIRATION"

HASH_FILE="scripts/seed-hashes.txt"
: > "$HASH_FILE"

invoke_and_record() {
  local label="$1"
  shift
  local output
  output="$("$@" 2>&1)" || {
    echo "$output" >&2
    return 1
  }
  echo "$output"
  local hash
  hash="$(printf '%s\n' "$output" | sed -n 's#.*explorer/testnet/tx/\([0-9a-f]\{64\}\).*#\1#p' | tail -n 1)"
  if [[ -n "$hash" ]]; then
    printf '%s %s\n' "$label" "$hash" >> "$HASH_FILE"
  fi
}

MEMBERS=(tanda-demo-1 tanda-demo-2 tanda-demo-3)

for name in "${MEMBERS[@]}"; do
  address="$(stellar keys address "$name")"
  echo "Approving allowance for $name"
  invoke_and_record "approve-$name" stellar contract invoke \
    --id "$TOKEN_ID" \
    --source-account "$name" \
    --network "$NETWORK" \
    -- \
    approve \
    --from "$address" \
    --spender "$CONTRACT_ID" \
    --amount "$ALLOWANCE" \
    --live_until_ledger "$EXPIRATION"

  echo "Contributing from $name"
  invoke_and_record "contribute-$name" stellar contract invoke \
    --id "$CONTRACT_ID" \
    --source-account "$name" \
    --network "$NETWORK" \
    -- \
    contribute \
    --member "$address"
done

echo "Paying out the completed round"
invoke_and_record "payout" stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account deployer \
  --network "$NETWORK" \
  -- \
  payout

echo "Leaving one contribution in the next round so the pot stays visible"
first="$(stellar keys address tanda-demo-1)"
invoke_and_record "contribute-next-tanda-demo-1" stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account tanda-demo-1 \
  --network "$NETWORK" \
  -- \
  contribute \
  --member "$first"

echo "Seed complete. Hashes:"
cat "$HASH_FILE"

stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account deployer \
  --network "$NETWORK" \
  --send=no \
  -- pot_balance

stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account deployer \
  --network "$NETWORK" \
  --send=no \
  -- get_round
