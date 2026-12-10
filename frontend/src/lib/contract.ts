import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Horizon,
  nativeToScVal,
  rpc,
  scValToNative,
  Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { config } from "../config";
import { signWithFreighter } from "./wallet";

const DUMMY_ACCOUNT = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

export type TandaConfig = {
  token: string;
  contribution: bigint;
  roundSecs: number;
  members: string[];
};

export type TandaRound = {
  index: number;
  deadline: number;
  paid: Record<string, boolean>;
};

export type TandaStatus = "Active" | "Completed" | string;

export type MovementKind = "aporte" | "pago" | "reembolso";

export type Movement = {
  id: string;
  kind: MovementKind;
  member: string;
  amount: bigint;
  hash: string;
  at: string;
  round: number;
};

const server = new rpc.Server(config.rpcUrl);

function requireContract(): string {
  if (!config.contractId) {
    throw new Error("Falta VITE_CONTRACT_ID. Ejecuta scripts/deploy.sh.");
  }
  return config.contractId;
}

function asBigInt(value: unknown): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return BigInt(value);
  if (typeof value === "string" && value !== "") return BigInt(value);
  return 0n;
}

function asString(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "toString" in value) {
    return String(value);
  }
  return "";
}

function normalizeStatus(value: unknown): TandaStatus {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.tag === "string") return record.tag;
    const keys = Object.keys(record);
    if (keys.length === 1) return keys[0];
  }
  return String(value ?? "");
}

function normalizePaid(value: unknown): Record<string, boolean> {
  const paid: Record<string, boolean> = {};
  if (value instanceof Map) {
    for (const [key, flag] of value.entries()) {
      paid[asString(key)] = Boolean(flag);
    }
    return paid;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (Array.isArray(entry) && entry.length >= 2) {
        paid[asString(entry[0])] = Boolean(entry[1]);
      }
    }
    return paid;
  }
  if (value && typeof value === "object") {
    for (const [key, flag] of Object.entries(value as Record<string, unknown>)) {
      paid[key] = Boolean(flag);
    }
  }
  return paid;
}

async function simulate(contractId: string, method: string, args: xdr.ScVal[] = []) {
  const tx = new TransactionBuilder(new Account(DUMMY_ACCOUNT, "0"), {
    fee: BASE_FEE,
    networkPassphrase: config.networkPassphrase,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(sim.error || "No se pudo leer el contrato.");
  }
  if (!sim.result) {
    throw new Error("La simulación no devolvió un resultado.");
  }
  return scValToNative(sim.result.retval);
}

export async function getConfig(): Promise<TandaConfig> {
  const raw = (await simulate(requireContract(), "get_config")) as Record<string, unknown>;
  const members = Array.isArray(raw.members) ? raw.members.map(asString) : [];
  return {
    token: asString(raw.token),
    contribution: asBigInt(raw.contribution),
    roundSecs: Number(raw.round_secs ?? raw.roundSecs ?? 0),
    members,
  };
}

export async function getRound(): Promise<TandaRound> {
  const raw = (await simulate(requireContract(), "get_round")) as Record<string, unknown>;
  return {
    index: Number(raw.index ?? 0),
    deadline: Number(raw.deadline ?? 0),
    paid: normalizePaid(raw.paid),
  };
}

export async function getStatus(): Promise<TandaStatus> {
  return normalizeStatus(await simulate(requireContract(), "get_status"));
}

export async function getPotBalance(): Promise<bigint> {
  return asBigInt(await simulate(requireContract(), "pot_balance"));
}

export async function getTokenBalance(address: string, tokenId = config.tokenId): Promise<bigint> {
  if (!address || !tokenId) return 0n;
  try {
    return asBigInt(await simulate(tokenId, "balance", [new Address(address).toScVal()]));
  } catch {
    return 0n;
  }
}

export async function getUsdcBalance(address: string): Promise<number> {
  try {
    const horizon = new Horizon.Server(config.horizonUrl);
    const account = await horizon.loadAccount(address);
    const line = account.balances.find(
      (balance) =>
        "asset_code" in balance &&
        balance.asset_code === "USDC" &&
        "asset_issuer" in balance &&
        balance.asset_issuer === config.usdcIssuer,
    );
    return line && "balance" in line ? Number(line.balance) : 0;
  } catch {
    return 0;
  }
}

async function submit(
  source: string,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
): Promise<string> {
  const account = await server.getAccount(source);
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: config.networkPassphrase,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(180)
    .build();

  const prepared = await server.prepareTransaction(tx);
  const signedXdr = await signWithFreighter(prepared.toXDR(), source);
  const signed = TransactionBuilder.fromXDR(signedXdr, config.networkPassphrase) as Transaction;
  const sent = await server.sendTransaction(signed);
  if (sent.status === "ERROR") {
    throw new Error("La red rechazó la transacción.");
  }

  const final = await server.pollTransaction(sent.hash);
  if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error("La transacción no se confirmó. Revisa el saldo y la autorización.");
  }
  return sent.hash;
}

export async function approveContribution(
  member: string,
  amount: bigint,
): Promise<string> {
  const latest = await server.getLatestLedger();
  const expiration = latest.sequence + 100_000;
  return submit(member, config.tokenId, "approve", [
    new Address(member).toScVal(),
    new Address(requireContract()).toScVal(),
    nativeToScVal(amount, { type: "i128" }),
    nativeToScVal(expiration, { type: "u32" }),
  ]);
}

export async function contribute(member: string): Promise<string> {
  return submit(member, requireContract(), "contribute", [new Address(member).toScVal()]);
}

export async function payout(source: string): Promise<string> {
  return submit(source, requireContract(), "payout", []);
}

export async function refundRound(source: string): Promise<string> {
  return submit(source, requireContract(), "refund_round", []);
}

function topicName(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "toString" in value) return String(value);
  return "";
}

function readField(data: unknown, key: string): unknown {
  if (!data || typeof data !== "object") return undefined;
  if (data instanceof Map) return data.get(key);
  return (data as Record<string, unknown>)[key];
}

function classify(name: string): MovementKind | null {
  const normalized = name.toLowerCase();
  if (normalized.includes("contribut")) return "aporte";
  if (normalized.includes("paid") || normalized.includes("payout")) return "pago";
  if (normalized.includes("refund")) return "reembolso";
  return null;
}

export async function getMovements(): Promise<Movement[]> {
  const contractId = requireContract();
  const latest = await server.getLatestLedger();
  let startLedger = Math.max(1, latest.sequence - 10_000);
  let response;
  try {
    response = await server.getEvents({
      startLedger,
      filters: [{ type: "contract", contractIds: [contractId] }],
      limit: 100,
    });
  } catch {
    startLedger = Math.max(1, latest.sequence - 2_000);
    response = await server.getEvents({
      startLedger,
      filters: [{ type: "contract", contractIds: [contractId] }],
      limit: 100,
    });
  }

  const events = [...response.events];
  let cursor = response.cursor;
  for (let page = 0; page < 8; page += 1) {
    if (!cursor) break;
    const next = await server.getEvents({
      cursor,
      filters: [{ type: "contract", contractIds: [contractId] }],
      limit: 100,
    });
    if (!next.events.length) break;
    events.push(...next.events);
    if (next.events.length < 100) break;
    cursor = next.cursor;
  }

  const movements: Movement[] = [];
  for (const event of events) {
    const topics = event.topic.map((topic) => scValToNative(topic));
    const name = topicName(topics[0]);
    const kind = classify(name);
    if (!kind) continue;
    const data = scValToNative(event.value);
    const amount = asBigInt(readField(data, "amount") ?? (Array.isArray(data) ? data[1] : 0));
    const round = Number(readField(data, "round") ?? topics[1] ?? 0);
    const member =
      kind === "reembolso"
        ? ""
        : asString(topics[1] ?? readField(data, kind === "pago" ? "beneficiary" : "member"));
    movements.push({
      id: event.id,
      kind,
      member,
      amount,
      hash: event.txHash,
      at: event.ledgerClosedAt,
      round: Number.isFinite(round) ? round : 0,
    });
  }

  return movements.sort((a, b) => +new Date(b.at) - +new Date(a.at));
}

export async function loadTanda() {
  const [tandaConfig, round, status, pot] = await Promise.all([
    getConfig(),
    getRound(),
    getStatus(),
    getPotBalance(),
  ]);
  return { config: tandaConfig, round, status, pot };
}
