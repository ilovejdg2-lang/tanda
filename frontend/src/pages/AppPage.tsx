import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Check, Clock3, Crown, LoaderCircle, Wallet } from "lucide-react";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { useToast } from "../components/Toast";
import { config } from "../config";
import {
  approveContribution,
  contribute,
  getUsdcBalance,
  loadTanda,
  payout,
  refundRound,
  type TandaConfig,
  type TandaRound,
  type TandaStatus,
} from "../lib/contract";
import { formatUsdc, fromStroops, remainingLabel, shorten } from "../lib/format";
import { connectWallet, WalletError } from "../lib/wallet";

type Loaded = {
  config: TandaConfig;
  round: TandaRound;
  status: TandaStatus;
  pot: bigint;
};

export function AppPage() {
  const toast = useToast();
  const [address, setAddress] = useState("");
  const [usdc, setUsdc] = useState(0);
  const [data, setData] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"contribute" | "payout" | "refund" | null>(null);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [pulse, setPulse] = useState(false);
  const [networkOk, setNetworkOk] = useState(true);
  const paidSeen = useState<{ current: number | null }>({ current: null })[0];

  const refresh = useCallback(async () => {
    try {
      const next = await loadTanda();
      const paidNow = next.config.members.filter((member) => next.round.paid[member]).length;
      if (paidSeen.current !== null && paidNow > paidSeen.current) {
        setPulse(true);
        window.setTimeout(() => setPulse(false), 1200);
      }
      paidSeen.current = paidNow;
      setData(next);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar la tanda.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function onConnect() {
    try {
      const wallet = await connectWallet();
      setAddress(wallet.address);
      setUsdc(await getUsdcBalance(wallet.address));
      const matchesTestnet =
        !wallet.networkPassphrase || wallet.networkPassphrase === config.networkPassphrase;
      setNetworkOk(matchesTestnet);
      if (!matchesTestnet) {
        toast.push({
          kind: "error",
          title: "Cambia Freighter a Testnet",
          detail: "La red activa no es Test SDF Network ; September 2015. Cambia la red y vuelve a conectar.",
        });
      }
    } catch (err) {
      toast.push({
        kind: "error",
        title: "No se pudo conectar",
        detail: err instanceof Error ? err.message : "Revisa Freighter.",
        href: err instanceof WalletError ? err.href : undefined,
        linkLabel: err instanceof WalletError ? err.linkLabel : undefined,
      });
    }
  }

  const members = data?.config.members ?? [];
  const paidCount = members.filter((member) => data?.round.paid[member]).length;
  const allPaid = members.length > 0 && paidCount === members.length;
  const expired = data ? now > data.round.deadline * 1000 : false;
  const isMember = Boolean(address && members.includes(address));
  const alreadyPaid = Boolean(address && data?.round.paid[address]);
  const active = data?.status === "Active";
  const beneficiary = members[data?.round.index ?? 0] ?? "";
  const progress = members.length ? paidCount / members.length : 0;

  const contributeReason = useMemo(() => {
    if (!address) return "Conecta Freighter para aportar.";
    if (!networkOk) return "Cambia Freighter a Testnet para aportar.";
    if (!active) return "La tanda ya terminó.";
    if (!isMember) return "Esta wallet no es miembro de la tanda demo.";
    if (alreadyPaid) return "Ya aportaste en esta ronda.";
    if (expired) return "La ronda venció. Corresponde reembolsar.";
    return "";
  }, [address, networkOk, active, isMember, alreadyPaid, expired]);

  const payoutReason = !address
    ? "Conecta Freighter para cobrar el pozo."
    : !networkOk
      ? "Cambia Freighter a Testnet para cobrar el pozo."
      : !active
      ? "La tanda ya terminó."
      : !allPaid
        ? "El pozo se libera cuando todos hayan aportado."
        : "";

  const refundReason = !address
    ? "Conecta Freighter para reembolsar."
    : !networkOk
      ? "Cambia Freighter a Testnet para reembolsar."
      : !active
      ? "La tanda ya terminó."
      : !expired
        ? "El reembolso solo aplica después del vencimiento."
        : allPaid
          ? "Todos pagaron: corresponde cobrar el pozo."
          : "";

  async function onContribute() {
    if (!address || !data) return;
    setBusy("contribute");
    const pending = toast.push({
      kind: "pending",
      title: "Aprobando la cuota",
      detail: "Primero autorizas el monto exacto. Luego el contrato lo cobra.",
    });
    try {
      setStep("1/2 Aprobando la cuota exacta en USDC…");
      const approveHash = await approveContribution(address, data.config.contribution);
      toast.update(pending, {
        kind: "pending",
        title: "Cuota aprobada",
        detail: "El contrato ya puede cobrar solo ese monto.",
        hash: approveHash,
      });
      setStep("2/2 Aportando al pozo…");
      const hash = await contribute(address);
      toast.update(pending, {
        kind: "success",
        title: "Aporte confirmado",
        detail: "El pozo recibió tu cuota.",
        hash,
      });
      setPulse(true);
      window.setTimeout(() => setPulse(false), 1200);
      await refresh();
      setUsdc(await getUsdcBalance(address));
    } catch (err) {
      toast.update(pending, {
        kind: "error",
        title: "No se pudo aportar",
        detail: err instanceof Error ? err.message : "Revisa saldo, trustline y aprobación.",
      });
    } finally {
      setBusy(null);
      setStep("");
    }
  }

  async function onPayout() {
    if (!address) return;
    setBusy("payout");
    const pending = toast.push({ kind: "pending", title: "Cobrando el pozo" });
    try {
      const hash = await payout(address);
      toast.update(pending, {
        kind: "success",
        title: "Pozo pagado al beneficiario",
        hash,
      });
      await refresh();
    } catch (err) {
      toast.update(pending, {
        kind: "error",
        title: "No se pudo cobrar",
        detail: err instanceof Error ? err.message : "Intenta de nuevo.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function onRefund() {
    if (!address) return;
    setBusy("refund");
    const pending = toast.push({ kind: "pending", title: "Reembolsando la ronda" });
    try {
      const hash = await refundRound(address);
      toast.update(pending, {
        kind: "success",
        title: "Aportes devueltos",
        hash,
      });
      await refresh();
    } catch (err) {
      toast.update(pending, {
        kind: "error",
        title: "No se pudo reembolsar",
        detail: err instanceof Error ? err.message : "Intenta de nuevo.",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold">Mi tanda</h1>
          <p className="mt-1 text-sm text-muted">
            Conecta Freighter para aportar, cobrar o reembolsar según las reglas.
          </p>
        </div>
        <button type="button" className="btn-primary inline-flex items-center justify-center gap-2 px-4" onClick={() => void onConnect()}>
          <Wallet className="h-4 w-4" aria-hidden />
          {address ? shorten(address, 5) : "Conectar Freighter"}
        </button>
      </div>

      {address ? (
        <p className="font-mono text-xs text-muted">
          Saldo USDC: {usdc.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 7 })}
        </p>
      ) : (
        <p className="text-sm text-muted">
          ¿No tienes Freighter?{" "}
          <a className="text-info hover:underline" href="https://www.freighter.app/" target="_blank" rel="noreferrer">
            Instálalo aquí
          </a>{" "}
          y usa la red Testnet.
        </p>
      )}
      {address && !networkOk ? (
        <p className="text-sm text-danger" role="alert">
          Freighter no está en Testnet. Cambia a Test SDF Network ; September 2015 y vuelve a conectar.
        </p>
      ) : null}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="skeleton h-40 md:col-span-2" />
          <div className="skeleton h-40" />
          <div className="skeleton h-56 md:col-span-3" />
        </div>
      ) : error ? (
        <div className="card p-6">
          <p className="text-danger">{error}</p>
          <button type="button" className="btn-ghost mt-4 px-4" onClick={() => void refresh()}>
            Reintentar
          </button>
        </div>
      ) : data ? (
        <>
          <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
            <article className={`card p-5 ${pulse ? "pay-pulse" : ""}`}>
              <p className="text-sm text-muted">Pozo actual</p>
              <p className="mt-2 text-4xl text-gold sm:text-5xl">
                <AnimatedNumber value={fromStroops(data.pot)} digits={2} suffix=" USDC" />
              </p>
              <div className="mt-5 flex items-center justify-between text-sm">
                <span>
                  Ronda {data.round.index + 1} de {members.length}
                </span>
                <span className="text-muted">{data.status === "Completed" ? "Completada" : "Activa"}</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-muted">
                {paidCount} de {members.length} aportaron · cuota {formatUsdc(data.config.contribution)} USDC
              </p>
            </article>

            <article className="card p-5">
              <div className="flex items-center gap-2 text-sm text-muted">
                <Clock3 className="h-4 w-4" aria-hidden />
                Cuenta regresiva
              </div>
              <p className="mt-3 font-display text-3xl">{remainingLabel(data.round.deadline, now)}</p>
              <p className="mt-3 text-sm text-muted">
                Beneficiario actual
              </p>
              <p className="mt-1 flex items-center gap-2 font-mono text-sm text-gold">
                <Crown className="h-4 w-4" aria-hidden />
                {beneficiary ? shorten(beneficiary, 6) : "—"}
              </p>
            </article>
          </section>

          <section className="card p-5">
            <h2 className="font-display text-xl">Miembros</h2>
            <ul className="mt-4 divide-y divide-border">
              {members.map((member, index) => {
                const paid = Boolean(data.round.paid[member]);
                const current = index === data.round.index && data.status !== "Completed";
                return (
                  <li key={member} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-mono text-sm">{shorten(member, 6)}</p>
                      <p className="text-xs text-muted">Miembro {index + 1}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {current ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2 py-1 text-xs text-gold">
                          <Crown className="h-3.5 w-3.5" aria-hidden />
                          Beneficiario
                        </span>
                      ) : null}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs ${
                          paid ? "bg-primary/15 text-primary" : "bg-surface-2 text-muted"
                        }`}
                      >
                        {paid ? <Check className="h-3.5 w-3.5" aria-hidden /> : null}
                        {paid ? "Pagó" : "Pendiente"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="grid gap-3 md:grid-cols-3">
            <ActionButton
              label="Aprobar y aportar"
              reason={contributeReason}
              busy={busy === "contribute"}
              primary
              onClick={() => void onContribute()}
            />
            <ActionButton
              label="Cobrar pozo"
              reason={payoutReason}
              busy={busy === "payout"}
              hidden={Boolean(address) && !allPaid}
              onClick={() => void onPayout()}
            />
            <ActionButton
              label="Reembolsar ronda"
              reason={refundReason}
              busy={busy === "refund"}
              hidden={Boolean(address) && !expired}
              onClick={() => void onRefund()}
            />
          </section>
          {step ? <p className="text-sm text-primary">{step}</p> : null}
          <p className="text-xs leading-5 text-muted">
            Aprobar y aportar pide dos firmas: primero autorizas el monto exacto y después el contrato
            cobra esa cuota hacia el pozo.
          </p>
        </>
      ) : null}
    </motion.div>
  );
}

function ActionButton({
  label,
  reason,
  busy,
  primary,
  hidden,
  onClick,
}: {
  label: string;
  reason: string;
  busy: boolean;
  primary?: boolean;
  hidden?: boolean;
  onClick: () => void;
}) {
  if (hidden) return null;
  const disabled = Boolean(reason) || busy;
  return (
    <div className="group relative">
      <button
        type="button"
        className={`${primary ? "btn-primary" : "btn-ghost"} inline-flex w-full items-center justify-center gap-2 px-4`}
        disabled={disabled}
        title={reason || label}
        onClick={onClick}
      >
        {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {label}
      </button>
      {reason ? (
        <p className="mt-2 text-xs text-muted" role="note">
          {reason}
        </p>
      ) : null}
    </div>
  );
}
