import {
  getAddress,
  getNetwork,
  isAllowed,
  isConnected,
  requestAccess,
  signTransaction,
} from "@stellar/freighter-api";
import { config } from "../config";

export type WalletState = {
  address: string;
  network: string;
  networkPassphrase: string;
};

function errorMessage(error: unknown): string {
  if (!error) return "No se pudo completar la solicitud de Freighter.";
  if (typeof error === "string") return error;
  if (typeof error === "object" && error && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Freighter devolvió un error.";
}

export async function freighterAvailable(): Promise<boolean> {
  try {
    const result = await isConnected();
    return Boolean(result.isConnected);
  } catch {
    return false;
  }
}

export const FREIGHTER_URL = "https://www.freighter.app/";

export class WalletError extends Error {
  href?: string;
  linkLabel?: string;

  constructor(message: string, href?: string, linkLabel?: string) {
    super(message);
    this.href = href;
    this.linkLabel = linkLabel;
  }
}

export async function connectWallet(): Promise<WalletState> {
  const available = await freighterAvailable();
  if (!available) {
    throw new WalletError(
      "Instala Freighter y recarga la página para conectar tu wallet.",
      FREIGHTER_URL,
      "Instalar Freighter",
    );
  }

  const allowed = await isAllowed();
  if (!allowed.isAllowed) {
    const access = await requestAccess();
    if (access.error) throw new Error(errorMessage(access.error));
  } else {
    const access = await requestAccess();
    if (access.error) throw new Error(errorMessage(access.error));
  }

  const addressResult = await getAddress();
  if (addressResult.error || !addressResult.address) {
    throw new Error(errorMessage(addressResult.error) || "No se pudo leer la dirección.");
  }

  const network = await getNetwork();
  return {
    address: addressResult.address,
    network: network.network || "",
    networkPassphrase: network.networkPassphrase || "",
  };
}

export async function signWithFreighter(xdr: string, address: string): Promise<string> {
  const signed = await signTransaction(xdr, {
    networkPassphrase: config.networkPassphrase,
    address,
  });
  if (signed.error || !signed.signedTxXdr) {
    throw new Error(errorMessage(signed.error) || "La firma fue cancelada.");
  }
  return signed.signedTxXdr;
}
