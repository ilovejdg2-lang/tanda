import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Copy, ExternalLink, RefreshCw, ScrollText } from "lucide-react";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { config } from "../config";
import { getMovements, getPotBalance, type Movement, type MovementKind } from "../lib/contract";
import { formatDate, formatUsdc, fromStroops, shorten } from "../lib/format";

const filters: Array<{ id: "todos" | MovementKind; label: string }> = [
  { id: "todos", label: "Todos" },
  { id: "aporte", label: "Aportes" },
  { id: "pago", label: "Pagos" },
  { id: "reembolso", label: "Reembolsos" },
];

export function Transparency() {
  const [pot, setPot] = useState<bigint>(0n);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"todos" | MovementKind>("todos");
  const [copied, setCopied] = useState("");
  const [ready, setReady] = useState(false);
  const [pulse, setPulse] = useState(false);
  const potSeen = useState<{ current: bigint | null }>({ current: null })[0];

  const refresh = useCallback(async () => {
    try {
      const [balance, events] = await Promise.all([getPotBalance(), getMovements()]);
      if (potSeen.current !== null && balance > potSeen.current) {
        setPulse(true);
        window.setTimeout(() => setPulse(false), 1200);
      }
      potSeen.current = balance;
      setPot(balance);
      setMovements(events);
      setReady(true);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo leer la red.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const totals = useMemo(() => {
    const sum = (kind: MovementKind) =>
      movements.filter((item) => item.kind === kind).reduce((acc, item) => acc + item.amount, 0n);
    const contributed = sum("aporte");
    const paid = sum("pago");
    const refunded = sum("reembolso");
    return {
      contributed,
      paid,
      refunded,
      matches: contributed - paid - refunded === pot,
    };
  }, [movements, pot]);

  const visible = movements.filter((item) => filter === "todos" || item.kind === filter);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(value);
    window.setTimeout(() => setCopied(""), 1500);
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold">Transparencia</h1>
          <p className="mt-1 text-sm text-muted">Saldo en vivo y movimientos del contrato en Testnet.</p>
        </div>
        <button type="button" className="btn-ghost inline-flex items-center justify-center gap-2 px-4" onClick={() => void refresh()}>
          <RefreshCw className="h-4 w-4" aria-hidden />
          Actualizar
        </button>
      </div>

      <section className={`card p-6 ${pulse ? "pay-pulse" : ""}`}>
        <p className="text-sm text-muted">Saldo actual del contrato</p>
        {loading ? (
          <div className="skeleton mt-3 h-12 w-48" />
        ) : (
          <p className="mt-2 text-4xl text-gold sm:text-5xl">
            <AnimatedNumber value={fromStroops(pot)} digits={2} suffix=" USDC" />
          </p>
        )}
        {config.contractId ? (
          <a
            className="mt-4 inline-flex items-center gap-2 break-all font-mono text-xs text-info hover:underline"
            href={config.explorerContract(config.contractId)}
            target="_blank"
            rel="noreferrer"
          >
            {config.contractId}
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </a>
        ) : (
          <p className="mt-3 text-sm text-danger">No hay contrato configurado.</p>
        )}
      </section>

      <section className="card p-5">
        <div className="flex items-center gap-2">
          <ScrollText className="h-5 w-5 text-primary" aria-hidden />
          <h2 className="font-display text-xl">Reglas del contrato</h2>
        </div>
        <ul className="mt-3 space-y-2 text-sm leading-6 text-muted">
          <li>Cada miembro autoriza la cuota exacta. El contrato la cobra y la guarda.</li>
          <li>El pozo se paga al beneficiario de la ronda solo cuando todos aportaron.</li>
          <li>Si la ronda vence incompleta, se devuelve la cuota a quienes sí pagaron.</li>
          <li>No existe una función para retirar fondos fuera de esas reglas.</li>
        </ul>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <article className="card p-4">
          <p className="text-xs text-muted">Total aportado</p>
          <p className="mt-1 font-display text-2xl text-primary">{formatUsdc(totals.contributed)} USDC</p>
        </article>
        <article className="card p-4">
          <p className="text-xs text-muted">Total pagado</p>
          <p className="mt-1 font-display text-2xl text-gold">{formatUsdc(totals.paid)} USDC</p>
        </article>
        <article className="card p-4">
          <p className="text-xs text-muted">Total reembolsado</p>
          <p className="mt-1 font-display text-2xl text-danger">{formatUsdc(totals.refunded)} USDC</p>
        </article>
      </section>

      {ready ? (
        <p className={`text-sm ${totals.matches ? "text-primary" : "text-danger"}`}>
          aportado − pagado − reembolsado = saldo del contrato {totals.matches ? "✓" : "no cuadra"}
        </p>
      ) : null}

      {error ? (
        <div className="card p-4">
          <p className="text-sm text-danger">{error}</p>
          <button type="button" className="btn-ghost mt-3 px-4" onClick={() => void refresh()}>
            Reintentar
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`min-h-11 rounded-full px-3 py-2 text-sm ${
              filter === item.id ? "bg-primary text-[#062016]" : "border border-border text-muted"
            }`}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="card overflow-hidden">
        {loading ? (
          <div className="space-y-2 p-4">
            <div className="skeleton h-10" />
            <div className="skeleton h-10" />
            <div className="skeleton h-10" />
          </div>
        ) : visible.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <ScrollText className="mx-auto h-8 w-8 text-muted" aria-hidden />
            <p className="mt-3 font-display text-lg">
              {movements.length === 0 ? "Todavía no hay movimientos" : "No hay movimientos de este tipo"}
            </p>
            <p className="mt-1 text-sm text-muted">
              {movements.length === 0
                ? "Cuando el grupo aporte, el historial aparecerá aquí."
                : "Cambia el filtro para ver el resto del historial."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="px-4 py-3 font-medium">Tipo</th>
                  <th className="px-4 py-3 font-medium">Miembro</th>
                  <th className="px-4 py-3 font-medium">Monto</th>
                  <th className="px-4 py-3 font-medium">Transacción</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDate(item.at)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-1 text-xs ${
                          item.kind === "aporte"
                            ? "bg-primary/15 text-primary"
                            : item.kind === "pago"
                              ? "bg-gold/15 text-gold"
                              : "bg-danger/15 text-danger"
                        }`}
                      >
                        {item.kind}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {item.member ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 font-mono text-xs text-ink"
                          onClick={() => void copy(item.member)}
                          aria-label={`Copiar dirección ${item.member}`}
                        >
                          {shorten(item.member, 5)}
                          <Copy className="h-3.5 w-3.5 text-muted" aria-hidden />
                          {copied === item.member ? <span className="text-primary">copiado</span> : null}
                        </button>
                      ) : (
                        <span className="text-muted">Grupo</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono">{formatUsdc(item.amount)} USDC</td>
                    <td className="px-4 py-3">
                      <a
                        className="inline-flex items-center gap-1 font-mono text-xs text-info hover:underline"
                        href={config.explorerTx(item.hash)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {shorten(item.hash, 6)}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </motion.div>
  );
}
