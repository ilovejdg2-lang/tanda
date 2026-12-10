import { NavLink, Outlet } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { config } from "../config";

const links = [
  { to: "/", label: "Inicio" },
  { to: "/app", label: "Mi tanda" },
  { to: "/transparency", label: "Transparencia" },
];

export function Layout() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border/80 bg-bg/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <NavLink to="/" className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 text-primary">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </span>
            <span className="font-display text-lg font-semibold tracking-tight">Tanda</span>
          </NavLink>
          <nav className="flex items-center gap-1" aria-label="Principal">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `inline-flex min-h-11 items-center whitespace-nowrap rounded-xl px-2.5 py-2 text-sm sm:px-3 ${
                    isActive ? "bg-surface-2 font-semibold text-ink" : "text-muted hover:text-ink"
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <Outlet />
      </main>
      <footer className="mx-auto flex max-w-6xl flex-col gap-2 px-4 pb-8 text-sm text-muted sm:px-6">
        <p>Caja neutral en Stellar Testnet. Nadie, ni el organizador, puede retirar el pozo fuera de las reglas.</p>
        <p className="flex flex-wrap gap-x-4 gap-y-2">
          <a className="text-info hover:underline" href="https://github.com/ilovejdg2-lang/tanda" target="_blank" rel="noreferrer">
            Repositorio
          </a>
          {config.contractId ? (
            <a
              className="text-info hover:underline"
              href={config.explorerContract(config.contractId)}
              target="_blank"
              rel="noreferrer"
            >
              Contrato en Stellar Expert
            </a>
          ) : null}
          <span>Testnet — sin valor real</span>
        </p>
      </footer>
    </div>
  );
}
