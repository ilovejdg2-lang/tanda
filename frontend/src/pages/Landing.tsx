import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BadgeCheck,
  Coins,
  Eye,
  LockKeyhole,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";

const steps = [
  {
    icon: Wallet,
    title: "Aprobar",
    text: "Cada miembro autoriza exactamente la cuota. El contrato queda como spender, sin custodia abierta.",
  },
  {
    icon: Coins,
    title: "Aportar",
    text: "El contrato cobra con transfer_from y guarda el pozo. El saldo queda visible para todo el grupo.",
  },
  {
    icon: BadgeCheck,
    title: "Cobrar o reembolso",
    text: "Si todos pagaron, el beneficiario de la ronda recibe el total. Si la ronda vence incompleta, se devuelve lo aportado.",
  },
];

export function Landing() {
  return (
    <div className="space-y-16">
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]"
      >
        <div>
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-primary">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Caja neutral en Soroban · USDC Testnet
          </p>
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Tu tanda, sin que nadie pueda irse con el dinero.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-muted sm:text-lg">
            El grupo aporta una cuota fija. El contrato guarda el pozo y solo lo entrega al
            beneficiario de la ronda cuando todos pagaron. Si la ronda vence incompleta, devuelve
            cada aporte.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link to="/app" className="btn-primary inline-flex items-center justify-center gap-2 px-5">
              Abrir mi tanda
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link to="/transparency" className="btn-ghost inline-flex items-center justify-center px-5">
              Ver transparencia
            </Link>
          </div>
        </div>

        <div className="card relative overflow-hidden p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-muted">Flujo del dinero</p>
          <div className="mt-5 space-y-3">
            {["Miembro aprueba la cuota", "transfer_from hacia el pozo", "Pago al beneficiario o reembolso"].map(
              (label, index) => (
                <motion.div
                  key={label}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.15 * index }}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-surface-2/70 px-3 py-3"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-primary/15 font-mono text-xs text-primary">
                    {index + 1}
                  </span>
                  <span className="text-sm">{label}</span>
                </motion.div>
              ),
            )}
          </div>
          <motion.div
            className="mt-5 h-1.5 overflow-hidden rounded-full bg-surface-2"
            aria-hidden
          >
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-primary to-gold"
              initial={{ width: "12%" }}
              animate={{ width: ["12%", "68%", "100%", "12%"] }}
              transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
            />
          </motion.div>
          <p className="mt-3 font-mono text-xs text-gold">pozo · reglas en código · sin admin</p>
        </div>
      </motion.section>

      <section>
        <h2 className="font-display text-2xl font-semibold">Cómo funciona</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {steps.map((step, index) => (
            <motion.article
              key={step.title}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: index * 0.08 }}
              className="card p-5"
            >
              <step.icon className="h-6 w-6 text-primary" aria-hidden />
              <h3 className="mt-4 font-display text-xl">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{step.text}</p>
            </motion.article>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-display text-2xl font-semibold">Por qué es seguro</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <article className="card p-5">
            <LockKeyhole className="h-6 w-6 text-gold" aria-hidden />
            <h3 className="mt-4 font-display text-lg">Sin administrador</h3>
            <p className="mt-2 text-sm leading-6 text-muted">
              No hay retiro de emergencia ni cambio de beneficiario. Ni el organizador puede mover fondos.
            </p>
          </article>
          <article className="card p-5">
            <Users className="h-6 w-6 text-primary" aria-hidden />
            <h3 className="mt-4 font-display text-lg">Reglas en código</h3>
            <p className="mt-2 text-sm leading-6 text-muted">
              El pozo se paga solo si todos aportaron. Si alguien deja de pagar, la ronda vencida reembolsa.
            </p>
          </article>
          <article className="card p-5">
            <Eye className="h-6 w-6 text-info" aria-hidden />
            <h3 className="mt-4 font-display text-lg">Todo auditable</h3>
            <p className="mt-2 text-sm leading-6 text-muted">
              Saldo, aportes, pagos y reembolsos quedan enlazados a Stellar Expert.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
