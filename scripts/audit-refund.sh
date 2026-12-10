#!/usr/bin/env bash
# Deploy a short-lived tanda, contribute from two members, then refund after expiry.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

WASM=""
for candidate in \
  "contracts/tanda/target/wasm32v1-none/release/tanda.wasm" \
  "target/wasm32v1-none/release/tanda.wasm" \
  "${CARGO_TARGET_DIR:-.}/wasm32v1-none/release/tanda.wasm"
do
  if [[ -f "$candidate" ]]; then
    WASM="$candidate"
    break
  fi
done

if [[ -z "$WASM" ]]; then
  echo "Could not locate tanda.wasm" >&2
  exit 1
fi

TOKEN="$(tr -d '[:space:]' < scripts/.token-id)"
M1="$(stellar keys address tanda-demo-1)"
M2="$(stellar keys address tanda-demo-2)"
M3="$(stellar keys address tanda-demo-3)"

REFUND_ID="$(stellar contract deploy --wasm "$WASM" --source-account deployer --network testnet --alias tanda-refund | tail -n 1)"
echo "REFUND_CONTRACT=$REFUND_ID"

stellar contract invoke \
  --id "$REFUND_ID" \
  --source-account deployer \
  --network testnet \
  -- init \
  --token "$TOKEN" \
  --members "[\"$M1\", \"$M2\", \"$M3\"]" \
  --contribution 1000000 \
  --round_secs 25

LEDGER="$(curl -sS -X POST "https://soroban-testnet.stellar.org" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}' | sed -n 's/.*"sequence":[[:space:]]*\([0-9][0-9]*\).*/\1/p' | head -n 1)"
EXP=$((LEDGER + 100000))

for name in tanda-demo-1 tanda-demo-2; do
  addr="$(stellar keys address "$name")"
  stellar contract invoke \
    --id "$TOKEN" \
    --source-account "$name" \
    --network testnet \
    -- approve \
    --from "$addr" \
    --spender "$REFUND_ID" \
    --amount 10000000 \
    --live_until_ledger "$EXP"
  stellar contract invoke \
    --id "$REFUND_ID" \
    --source-account "$name" \
    --network testnet \
    -- contribute \
    --member "$addr"
done

echo "Waiting for the short round to expire..."
sleep 40

stellar contract invoke \
  --id "$REFUND_ID" \
  --source-account deployer \
  --network testnet \
  -- refund_round

echo "---- refund state ----"
stellar contract invoke --id "$REFUND_ID" --source-account deployer --network testnet --send=no -- get_round
stellar contract invoke --id "$REFUND_ID" --source-account deployer --network testnet --send=no -- pot_balance
printf '%s\n' "$REFUND_ID" > scripts/.refund-contract-id
