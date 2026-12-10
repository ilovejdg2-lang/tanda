export const config = {
  contractId:
    import.meta.env.VITE_CONTRACT_ID ||
    "CAVJIY7TDKHMFMF7MMIWVIUTRKKN4FTNWGIXOPX2BUDJZRGWBYGLX3OU",
  tokenId:
    import.meta.env.VITE_TOKEN_ID ||
    "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  rpcUrl: import.meta.env.VITE_RPC_URL || "https://soroban-testnet.stellar.org",
  networkPassphrase:
    import.meta.env.VITE_NETWORK_PASSPHRASE || "Test SDF Network ; September 2015",
  usdcIssuer:
    import.meta.env.VITE_USDC_ISSUER ||
    "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  horizonUrl: "https://horizon-testnet.stellar.org",
  explorerContract: (id: string) =>
    `https://stellar.expert/explorer/testnet/contract/${id}`,
  explorerTx: (hash: string) =>
    `https://stellar.expert/explorer/testnet/tx/${hash}`,
  explorerAccount: (id: string) =>
    `https://stellar.expert/explorer/testnet/account/${id}`,
};

export const USDC_DECIMALS = 7;
