#!/usr/bin/env bash
# Build, deploy, and initialize the Tanda contract on Stellar Testnet.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

NETWORK="${NETWORK:-testnet}"
RPC_URL="${RPC_URL:-https://soroban-testnet.stellar.org}"
PASSPHRASE="${NETWORK_PASSPHRASE:-Test SDF Network ; September 2015}"
USDC_ISSUER="${USDC_ISSUER:-GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5}"
# 0.1 USDC, in stroops (7 decimals). Small enough for faucet balances.
CONTRIBUTION="${CONTRIBUTION:-1000000}"
ROUND_SECS="${ROUND_SECS:-604800}"

echo "Building Tanda contract..."
stellar contract build --manifest-path contracts/tanda/Cargo.toml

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
  WASM="$(find contracts/tanda/target target "${CARGO_TARGET_DIR:-.}" -name tanda.wasm 2>/dev/null | head -n 1 || true)"
fi

if [[ -z "${WASM}" || ! -f "$WASM" ]]; then
  echo "Could not locate tanda.wasm after build." >&2
  exit 1
fi

echo "Using wasm: $WASM"

ensure_identity() {
  local name="$1"
  if ! stellar keys address "$name" >/dev/null 2>&1; then
    echo "Creating identity $name"
    stellar keys generate "$name" --network "$NETWORK" --fund
  else
    echo "Identity $name already exists"
    stellar keys fund "$name" --network "$NETWORK" || true
  fi
}

ensure_identity deployer
ensure_identity tanda-demo-1
ensure_identity tanda-demo-2
ensure_identity tanda-demo-3

TOKEN_ID="${TOKEN_ID:-$(stellar contract id asset --asset "USDC:${USDC_ISSUER}" --network "$NETWORK")}"
echo "USDC Stellar Asset Contract: $TOKEN_ID"

M1="$(stellar keys address tanda-demo-1)"
M2="$(stellar keys address tanda-demo-2)"
M3="$(stellar keys address tanda-demo-3)"
echo "Members:"
echo "  $M1"
echo "  $M2"
echo "  $M3"

CONTRACT_ID="$(stellar contract deploy \
  --wasm "$WASM" \
  --source-account deployer \
  --network "$NETWORK" \
  --alias tanda | tail -n 1)"

echo "Deployed contract: $CONTRACT_ID"

stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account deployer \
  --network "$NETWORK" \
  -- \
  init \
  --token "$TOKEN_ID" \
  --members "[\"$M1\", \"$M2\", \"$M3\"]" \
  --contribution "$CONTRIBUTION" \
  --round_secs "$ROUND_SECS"

mkdir -p frontend scripts
cat > frontend/.env <<EOF
VITE_CONTRACT_ID=$CONTRACT_ID
VITE_TOKEN_ID=$TOKEN_ID
VITE_RPC_URL=$RPC_URL
VITE_NETWORK_PASSPHRASE=$PASSPHRASE
VITE_USDC_ISSUER=$USDC_ISSUER
EOF

printf '%s\n' "$CONTRACT_ID" > scripts/.contract-id
printf '%s\n' "$TOKEN_ID" > scripts/.token-id
printf '%s\n' "$M1" > scripts/.member-1
printf '%s\n' "$M2" > scripts/.member-2
printf '%s\n' "$M3" > scripts/.member-3

echo "Wrote frontend/.env"
echo "CONTRACT_ID=$CONTRACT_ID"
