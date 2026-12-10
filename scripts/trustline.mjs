import { Horizon, Keypair, TransactionBuilder, Operation, Asset, Networks, BASE_FEE } from "@stellar/stellar-sdk";
import { execFileSync } from "node:child_process";

const identity = process.argv[2];
if (!identity) {
  console.error("Usage: node scripts/trustline.mjs <identity-name>");
  process.exit(1);
}

const secret = execFileSync("stellar", ["keys", "secret", identity], {
  encoding: "utf8",
}).trim();

const issuer = process.env.USDC_ISSUER || "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const server = new Horizon.Server("https://horizon-testnet.stellar.org");
const keypair = Keypair.fromSecret(secret);
const asset = new Asset("USDC", issuer);

const account = await server.loadAccount(keypair.publicKey());
const already = account.balances.some(
  (balance) => balance.asset_code === "USDC" && balance.asset_issuer === issuer,
);

if (already) {
  const current = account.balances.find(
    (balance) => balance.asset_code === "USDC" && balance.asset_issuer === issuer,
  );
  console.log(`${identity} already trusts USDC, balance ${current?.balance ?? "0"}`);
  process.exit(0);
}

const tx = new TransactionBuilder(account, {
  fee: BASE_FEE,
  networkPassphrase: Networks.TESTNET,
})
  .addOperation(Operation.changeTrust({ asset }))
  .setTimeout(60)
  .build();

tx.sign(keypair);
const response = await server.submitTransaction(tx);
console.log(`${identity} trustline ${response.hash}`);
