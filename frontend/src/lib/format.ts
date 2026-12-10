import { USDC_DECIMALS } from "../config";

export function shorten(value: string, size = 4): string {
  if (!value) return "";
  if (value.length <= size * 2 + 1) return value;
  return `${value.slice(0, size)}…${value.slice(-size)}`;
}

export function fromStroops(value: bigint | number | string): number {
  const raw = typeof value === "bigint" ? value : BigInt(value || 0);
  return Number(raw) / 10 ** USDC_DECIMALS;
}

export function formatUsdc(value: bigint | number | string): string {
  return fromStroops(value).toLocaleString("es-CR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 7,
  });
}

export function toStroops(amount: number): bigint {
  return BigInt(Math.round(amount * 10 ** USDC_DECIMALS));
}

export function formatDate(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleString("es-CR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function remainingLabel(deadlineSecs: number, nowMs = Date.now()): string {
  const diff = deadlineSecs * 1000 - nowMs;
  if (diff <= 0) return "Vencida";
  const total = Math.floor(diff / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}
